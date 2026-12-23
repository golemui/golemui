import { describe, expect, it } from 'vitest';
import { MOST_ITEMS_AND_KEYS, MOST_REPORTED_ISSUES } from '../decode/decoders';
import { decodeOperations } from './decode-operations';

/** The code, the path and the operation of each issue of a batch with a wrong form. */
function faultsOf(input: unknown): unknown[] {
  const batch = decodeOperations(input);
  return batch.ok ? [] : batch.issues.map(({ code, path, operation }) => [code, path, operation]);
}

function messagesOf(input: unknown): string[] {
  const batch = decodeOperations(input);
  return batch.ok ? [] : batch.issues.map((issue) => issue.message);
}

describe('decodeOperations', () => {
  it('accepts each operation of JSON Patch and an empty list', () => {
    const operations = [
      { op: 'add', path: '/app/a', value: 1 },
      { op: 'replace', path: '/app/a', value: { b: [null] } },
      { op: 'remove', path: '/app/a' },
      { op: 'move', from: '/app/a', path: '/app/b' },
      { op: 'copy', from: '/app/a', path: '/app/b' },
      { op: 'test', path: '/app/a', value: '' },
    ];

    expect(decodeOperations(operations)).toEqual({ ok: true, operations });
    expect(decodeOperations([])).toEqual({ ok: true, operations: [] });
  });

  it('gives a copy of each value', () => {
    const value = { b: [{ c: 1 }] };
    const batch = decodeOperations([{ op: 'add', path: '/app/a', value }]);

    expect(batch.ok && batch.operations[0]).toEqual({ op: 'add', path: '/app/a', value });
    value.b[0].c = 2;
    expect(batch.ok && batch.operations[0]).toEqual({
      op: 'add',
      path: '/app/a',
      value: { b: [{ c: 1 }] },
    });
  });

  it('accepts `null` as a value, and counts `undefined` as a missing key', () => {
    expect(decodeOperations([{ op: 'add', path: '/app/a', value: null }]).ok).toBe(true);
    expect(faultsOf([{ op: 'add', path: '/app/a', value: undefined }])).toEqual([
      ['MISSING_KEY', '/0/value', 0],
    ]);
  });

  it('refuses a key that an operation does not have, also with the value `undefined`', () => {
    expect(faultsOf([{ op: 'remove', path: '/app/a', value: undefined }])).toEqual([
      ['UNKNOWN_KEY', '/0/value', 0],
    ]);
  });

  it.each([[null], [undefined], ['[]'], [7], [{}]])('refuses %j, which is no list', (input) => {
    expect(faultsOf(input)).toEqual([['INVALID_TYPE', '', undefined]]);
  });

  it('says that one operation alone needs a list', () => {
    expect(messagesOf({ op: 'remove', path: '/app/a' })).toEqual([
      'Invalid batch: expected an array of operations, got an object. Write one operation as a ' +
        'list with one item.',
    ]);
    expect(messagesOf('text')).toEqual([
      'Invalid batch: expected an array of operations, got the string "text".',
    ]);
  });

  it('points into the operations for a fault of the whole batch', () => {
    const issues = [{ path: '', pathIn: 'operations' }];

    expect(decodeOperations('text')).toMatchObject({ ok: false, issues });
    expect(faultsOf('text')).toHaveLength(1);
  });

  it('gives each fault of the form of every operation', () => {
    expect(
      faultsOf([
        'remove /app/a',
        {},
        { op: 'upsert', path: '/app/a' },
        { op: 7 },
        { op: 'add', path: 7 },
        { op: 'move', path: '/app/a', form: '/app/b' },
        { op: 'remove', path: '/app/a' },
        { op: 'remove', path: '/app/a', value: 1 },
        null,
      ]),
    ).toEqual([
      ['INVALID_TYPE', '/0', 0],
      ['MISSING_KEY', '/1/op', 1],
      ['INVALID_VALUE', '/2/op', 2],
      ['INVALID_TYPE', '/3/op', 3],
      ['INVALID_TYPE', '/4/path', 4],
      ['MISSING_KEY', '/4/value', 4],
      ['UNKNOWN_KEY', '/5/form', 5],
      ['MISSING_KEY', '/5/from', 5],
      ['UNKNOWN_KEY', '/7/value', 7],
      ['INVALID_TYPE', '/8', 8],
    ]);
  });

  it('suggests the right name for a wrong operation and for a wrong key', () => {
    expect(messagesOf([{ op: 'delete' }, { op: 'ad' }, { op: 'test', Path: '' }])).toEqual([
      'Invalid value of "op" on an operation: expected one of "add", "replace", "remove", ' +
        '"move", "copy", "test", got the string "delete".',
      'Invalid value of "op" on an operation: expected one of "add", "replace", "remove", ' +
        '"move", "copy", "test", got the string "ad". Did you mean "add"?',
      'Unknown key "Path" on operation "test". Allowed keys: op, path, value. ' +
        'Did you mean "path"?',
      'Missing required key "path" on operation "test".',
      'Missing required key "value" on operation "test".',
    ]);
  });

  it('refuses a value that is no JSON, at its place', () => {
    const itself: { [key: string]: unknown } = {};
    itself['me'] = itself;

    expect(
      faultsOf([
        { op: 'add', path: '/app/a', value: { deep: [JSON.parse('{ "__proto__": { "x": 1 } }')] } },
        { op: 'add', path: '/app/a', value: [Number.POSITIVE_INFINITY] },
        { op: 'add', path: '/app/a', value: new Date(0) },
        { op: 'add', path: '/app/a', value: () => 1 },
        { op: 'add', path: '/app/a', value: itself },
      ]),
    ).toEqual([
      ['FORBIDDEN_KEY', '/0/value/deep/0/__proto__', 0],
      ['INVALID_TYPE', '/1/value/0', 1],
      ['INVALID_TYPE', '/2/value', 2],
      ['INVALID_TYPE', '/3/value', 3],
      ['INVALID_TYPE', '/4/value/me', 4],
    ]);
  });

  it('refuses the key `__proto__` of an operation', () => {
    const operation = JSON.parse('{ "op": "remove", "path": "/app/a", "__proto__": 1 }');

    expect(faultsOf([operation])).toEqual([['FORBIDDEN_KEY', '/0/__proto__', 0]]);
  });

  it('reads no key that an operation inherits', () => {
    // The decoder accepts an object whose prototype has no prototype.
    const inheritFrom = (operation: object): object =>
      Object.create(Object.assign(Object.create(null), operation));

    expect(faultsOf([inheritFrom({ op: 'remove', path: '/app/a' })])).toEqual([
      ['MISSING_KEY', '/0/op', 0],
    ]);
    expect(faultsOf([Object.assign(inheritFrom({ path: '/app/a' }), { op: 'remove' })])).toEqual([
      ['MISSING_KEY', '/0/path', 0],
    ]);
  });

  it('refuses an operation that gives another name at the second read', () => {
    const names = ['remove', 'test'];
    const operation = {
      get op() {
        return names.shift();
      },
      path: '/app/a',
    };

    expect(faultsOf([operation])).toEqual([['INVALID_VALUE', '/0/op', 0]]);
  });

  it('refuses a batch with more than 1,000,000 items and keys', () => {
    expect(messagesOf(new Array(MOST_ITEMS_AND_KEYS + 1).fill(0))).toEqual([
      'Invalid batch: expected at most 1000000 items and keys in a batch, got more.',
    ]);
  });

  it('does not list the keys of an operation after the limit', () => {
    let listedCount = 0;
    const operation = new Proxy(
      { op: 'remove', path: '/app/a' },
      {
        ownKeys(target) {
          listedCount += 1;
          return Reflect.ownKeys(target);
        },
      },
    );
    const largeValue = new Array(MOST_ITEMS_AND_KEYS).fill(0);

    expect(decodeOperations([operation]).ok).toBe(true);
    expect(listedCount).toBeGreaterThan(0);
    listedCount = 0;
    const batch = [{ op: 'add', path: '/app/a', value: largeValue }, operation, operation];
    expect(decodeOperations(batch).ok).toBe(false);
    expect(listedCount).toBe(0);
  });

  it('ends a list of more than 100 faults with one issue that has their number', () => {
    const batch = decodeOperations(Array.from({ length: 150 }, () => ({ op: 'remove' })));

    expect(batch.ok).toBe(false);
    const issues = batch.ok ? [] : batch.issues;
    expect(issues).toHaveLength(MOST_REPORTED_ISSUES + 1);
    expect(issues.at(-2)).toMatchObject({ code: 'MISSING_KEY', path: '/99/path', operation: 99 });
    expect(issues.at(-1)).toMatchObject({ code: 'TOO_MANY_ISSUES', path: '' });
    expect(issues.at(-1)).not.toHaveProperty('operation');
    expect(issues.at(-1)?.message).toContain('150 issues');
  });

  it('refuses a value with 100,000 levels, and throws nothing', () => {
    let value: unknown = 0;
    for (let level = 0; level < 100_000; level += 1) {
      value = [value];
    }

    expect(faultsOf([{ op: 'add', path: '/app/a', value }])).toEqual([
      ['INVALID_VALUE', `/0/value${'/0'.repeat(98)}`, 0],
    ]);
  });
});
