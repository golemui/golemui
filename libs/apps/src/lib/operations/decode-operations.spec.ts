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
        '"move", "copy", "test", "upsertWidget", "removeWidget", "setProps", got the string ' +
        '"delete".',
      'Invalid value of "op" on an operation: expected one of "add", "replace", "remove", ' +
        '"move", "copy", "test", "upsertWidget", "removeWidget", "setProps", got the string ' +
        '"ad". Did you mean "add"?',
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

  it.each([
    { op: 'remove', path: '/app/a' },
    { op: 'upsertWidget', page: 'pages.a', widget: {} },
    { op: 'removeWidget', page: 'pages.a', uid: 'a' },
    { op: 'setProps', page: 'pages.a', uid: 'a', props: {} },
  ])('does not list the keys of a `$op` after the limit', (target) => {
    let listedCount = 0;
    const operation = new Proxy(target, {
      ownKeys(object) {
        listedCount += 1;
        return Reflect.ownKeys(object);
      },
    });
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

describe('decodeOperations with an operation on a widget', () => {
  const page = 'pages.customer';
  const widget = { kind: 'display', type: 'heading', uid: 'title' };

  it('accepts each of the three operations, for a page and for a dialog', () => {
    const operations = [
      { op: 'upsertWidget', page, widget },
      { op: 'upsertWidget', page, widget, parent: 'box', after: 'name' },
      { op: 'upsertWidget', dialog: 'dialogs.confirm', widget, before: 'name' },
      { op: 'removeWidget', page, uid: 'title' },
      { op: 'removeWidget', dialog: 'dialogs.confirm', uid: 'title' },
      { op: 'setProps', page, uid: 'title', props: { text: 'x', level: null } },
      { op: 'setProps', dialog: 'dialogs.confirm', uid: 'title', props: {} },
    ];

    expect(decodeOperations(operations)).toEqual({ ok: true, operations });
  });

  it('reads the keys of a widget only as JSON, because the validator checks them later', () => {
    expect(
      decodeOperations([{ op: 'upsertWidget', page, widget: { kind: 7, other: [null] } }]).ok,
    ).toBe(true);
    expect(
      faultsOf([
        { op: 'upsertWidget', page, widget: 'title' },
        { op: 'upsertWidget', page, widget: [widget] },
        { op: 'upsertWidget', page, widget: { props: { size: Number.NaN } } },
        { op: 'upsertWidget', page, widget: { props: JSON.parse('{ "__proto__": 1 }') } },
        { op: 'setProps', page, uid: 'title', props: ['text'] },
        { op: 'setProps', page, uid: 'title', props: { a: () => 1 } },
      ]),
    ).toEqual([
      ['INVALID_TYPE', '/0/widget', 0],
      ['INVALID_TYPE', '/1/widget', 1],
      ['INVALID_TYPE', '/2/widget/props/size', 2],
      ['FORBIDDEN_KEY', '/3/widget/props/__proto__', 3],
      ['INVALID_TYPE', '/4/props', 4],
      ['INVALID_TYPE', '/5/props/a', 5],
    ]);
  });

  it('needs exactly one of `page` and `dialog`', () => {
    const both = { page, dialog: 'dialogs.confirm' };

    expect(
      faultsOf([
        { op: 'removeWidget', uid: 'title' },
        { op: 'removeWidget', uid: 'title', ...both },
        { op: 'setProps', uid: 'title', props: {}, ...both },
        { op: 'upsertWidget', widget, page: undefined },
      ]),
    ).toEqual([
      ['MISSING_KEY', '/0', 0],
      ['INVALID_VALUE', '/1', 1],
      ['INVALID_VALUE', '/2', 2],
      ['MISSING_KEY', '/3', 3],
    ]);
    expect(
      messagesOf([
        { op: 'removeWidget', uid: 'title' },
        { op: 'removeWidget', uid: 'title', ...both },
      ]),
    ).toEqual([
      'Missing required key "page" or "dialog" on operation "removeWidget".',
      'Invalid operation at index 1: expected "page" or "dialog", got both keys. Keep one of them.',
    ]);
  });

  it.each([
    { op: 'upsertWidget', widget },
    { op: 'removeWidget', uid: 'title' },
    { op: 'setProps', uid: 'title', props: {} },
  ])('names the operation in the faults of a `$op`', (operation) => {
    const owner = `operation "${operation.op}"`;

    expect(messagesOf([{ ...operation, color: 'red' }])).toEqual([
      expect.stringContaining(`Unknown key "color" on ${owner}.`),
      `Missing required key "page" or "dialog" on ${owner}.`,
    ]);
  });

  it('counts a key with the value `undefined` as missing, also beside the other one', () => {
    const operation = { op: 'removeWidget', page, uid: 'title' };

    expect(decodeOperations([{ ...operation, dialog: undefined }])).toEqual({
      ok: true,
      operations: [operation],
    });
  });

  it('refuses `after` and `before` together', () => {
    const operation = { op: 'upsertWidget', page, widget, after: 'a', before: 'b' };

    expect(faultsOf([operation])).toEqual([['INVALID_VALUE', '/0', 0]]);
    expect(messagesOf([operation])).toEqual([
      'Invalid operation at index 0: expected "after" or "before", got both keys. Keep one of them.',
    ]);
    expect(decodeOperations([{ ...operation, before: undefined }]).ok).toBe(true);
  });

  it('lists the missing page beside the other faults of the operation', () => {
    expect(faultsOf([{ op: 'removeWidget' }])).toEqual([
      ['MISSING_KEY', '/0/uid', 0],
      ['MISSING_KEY', '/0', 0],
    ]);
    expect(faultsOf([{ op: 'upsertWidget', widget, prent: 'x', after: 'a', before: 'b' }])).toEqual(
      [
        ['UNKNOWN_KEY', '/0/prent', 0],
        ['MISSING_KEY', '/0', 0],
        ['INVALID_VALUE', '/0', 0],
      ],
    );
  });

  it('says how to move a widget, and never suggests to remove it', () => {
    const [message] = messagesOf([{ op: 'moveWidget', page, uid: 'title', after: 'name' }]);

    expect(faultsOf([{ op: 'moveWidget' }])).toEqual([['INVALID_VALUE', '/0/op', 0]]);
    expect(message).toContain(
      'expected one of "add", "replace", "remove", "move", "copy", "test", "upsertWidget", ' +
        '"removeWidget", "setProps", got the string "moveWidget"',
    );
    expect(message).toContain(
      'To move a widget, send an "upsertWidget" with the whole widget and "after", "before" or ' +
        '"parent".',
    );
    expect(message).not.toContain('Did you mean');
  });

  it.each(['path', 'name'])('suggests `uid` for the key `%s` of a widget', (key) => {
    for (const operation of [
      { op: 'removeWidget', page, uid: 'title', [key]: 'x' },
      { op: 'setProps', page, uid: 'title', props: {}, [key]: 'x' },
    ]) {
      expect(messagesOf([operation])).toEqual([expect.stringContaining('Did you mean "uid"?')]);
    }
  });

  it('lists both faults of an operation that has both pairs of keys', () => {
    const surfaces = { page, dialog: 'dialogs.confirm' };
    const operation = { op: 'upsertWidget', ...surfaces, widget, after: 'a', before: 'b' };

    expect(faultsOf([operation])).toEqual([
      ['INVALID_VALUE', '/0', 0],
      ['INVALID_VALUE', '/0', 0],
    ]);
  });

  it('needs the prefix of a page and of a dialog', () => {
    expect(
      faultsOf([
        { op: 'removeWidget', page: 'customer', uid: 'title' },
        { op: 'removeWidget', page: 'dialogs.confirm', uid: 'title' },
        { op: 'removeWidget', dialog: 'pages.customer', uid: 'title' },
        { op: 'removeWidget', page: 7, uid: 'title' },
      ]),
    ).toEqual([
      ['INVALID_REFERENCE', '/0/page', 0],
      ['INVALID_REFERENCE', '/1/page', 1],
      ['INVALID_REFERENCE', '/2/dialog', 2],
      ['INVALID_TYPE', '/3/page', 3],
    ]);
    // The document decides if the page exists.
    expect(decodeOperations([{ op: 'removeWidget', page: 'pages.x', uid: 'a' }]).ok).toBe(true);
  });

  it('lists each missing key, unknown key and wrong type', () => {
    expect(
      faultsOf([
        { op: 'upsertWidget', page },
        { op: 'removeWidget', page },
        { op: 'setProps', page, uid: 'title' },
        { op: 'setProps', page, uid: 'title', props: {}, label: 'x' },
        { op: 'removeWidget', page, uid: 7 },
        { op: 'upsertWidget', page, widget, after: 1, parent: null },
      ]),
    ).toEqual([
      ['MISSING_KEY', '/0/widget', 0],
      ['MISSING_KEY', '/1/uid', 1],
      ['MISSING_KEY', '/2/props', 2],
      ['UNKNOWN_KEY', '/3/label', 3],
      ['INVALID_TYPE', '/4/uid', 4],
      ['INVALID_TYPE', '/5/after', 5],
      ['INVALID_TYPE', '/5/parent', 5],
    ]);
  });
});
