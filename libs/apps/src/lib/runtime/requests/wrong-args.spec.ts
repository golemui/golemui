import { describe, expect, it } from 'vitest';
import type { JsonObject, JsonValue } from '../../format/json-value.js';
import { jsonCopyOf } from '../json-copy.js';
import { messageOfNoJson, wrongArgsOf } from './wrong-args.js';

const SCHEMA = {
  type: 'object',
  properties: {
    id: { type: 'string' },
    page: { type: 'integer' },
    sort: { enum: ['name', 'date'] },
    tags: { type: 'array', items: { type: 'string' } },
  },
  required: ['id'],
};

describe('wrongArgsOf', () => {
  it('accepts args that fit, also with no optional arg', () => {
    expect(wrongArgsOf({ id: '1' }, SCHEMA)).toEqual([]);
    expect(wrongArgsOf({ id: '1', page: 2, sort: 'name', tags: ['a'] }, SCHEMA)).toEqual([]);
  });

  it('accepts all args for a request with no schema', () => {
    expect(wrongArgsOf({ other: [1] }, undefined)).toEqual([]);
  });

  it('names each missing arg and each arg with a wrong value', () => {
    expect(wrongArgsOf({ page: 'two', sort: 'size', tags: [1] }, SCHEMA)).toEqual([
      '"id" is missing',
      '"page" has a wrong value',
      '"sort" has a wrong value',
      '"tags" has a wrong value at "/0"',
    ]);
  });

  describe('inside an arg', () => {
    const order = {
      type: 'object',
      properties: {
        phone: { type: 'string' },
        address: { type: 'object', properties: { zip: { type: 'string' } }, required: ['zip'] },
        rows: { type: 'array', items: { properties: { price: { type: 'number' } } } },
      },
      additionalProperties: false,
    };
    const faultsOf = (value: JsonValue) => wrongArgsOf({ order: value }, { properties: { order } });

    it('names the place of each fault', () => {
      const rows = [{ price: 1 }, { price: 'two' }];

      expect(faultsOf({ phone: null, address: {}, rows })).toEqual([
        '"order" has a wrong value at "/phone"',
        '"order" has no value at "/address/zip"',
        '"order" has a wrong value at "/rows/1/price"',
      ]);
      expect(faultsOf({ address: { zip: 1 } })).toEqual([
        '"order" has a wrong value at "/address/zip"',
      ]);
      expect(faultsOf({ address: 'text' })).toEqual(['"order" has a wrong value at "/address"']);
      expect(faultsOf('text')).toEqual(['"order" has a wrong value']);
      expect(faultsOf([])).toEqual(['"order" has a wrong value']);
    });

    it('never has a key that the schema does not have, because a server can have written it', () => {
      expect(faultsOf({ phone: '1', 'my secret': 1 })).toEqual(['"order" has an unknown key']);
      expect(faultsOf({ 'my secret': 1 })).toEqual(['"order" has an unknown key']);
    });

    it('skips the items that have schemas of their own', () => {
      const list = { type: 'array', prefixItems: [{}], items: { type: 'number' } };

      expect(wrongArgsOf({ list: ['a', 'b'] }, { properties: { list } })).toEqual([
        '"list" has a wrong value at "/1"',
      ]);
    });

    it('names at most 20 places', () => {
      const rows = Array.from({ length: 21 }, () => ({ price: null }));

      expect(faultsOf({ rows: rows.slice(1) })).toHaveLength(20);
      const faults = faultsOf({ rows });
      expect(faults).toHaveLength(21);
      expect(faults.slice(-2)).toEqual([
        '"order" has a wrong value at "/rows/19/price"',
        'and more',
      ]);
    });
  });

  it('refuses an arg that has no schema of its own, when the schema refuses other args', () => {
    const schema = { properties: { id: {} }, additionalProperties: false };

    expect(wrongArgsOf({ id: '1', page: 2 }, schema)).toEqual(['"page" has a wrong value']);
  });

  it('never has the value, because the user can have typed it', () => {
    expect(wrongArgsOf({ id: '1', page: 'my secret' }, SCHEMA).join()).not.toContain('secret');
  });

  it.each(['{{ $app.count }}', '{{', 'a {{ b }} c'])(
    'reads the text %j of a user as a text and never as an expression',
    (typed) => {
      expect(wrongArgsOf({ id: typed }, SCHEMA)).toEqual([]);
      expect(wrongArgsOf({ id: '1', page: typed }, SCHEMA)).toEqual(['"page" has a wrong value']);
    },
  );

  it('reads only own names, so a name of `Object.prototype` is missing', () => {
    const schema = { type: 'object', required: ['constructor', '__proto__'] };

    expect(wrongArgsOf({}, schema)).toEqual(['"constructor" is missing', '"__proto__" is missing']);
    expect(
      wrongArgsOf(JSON.parse('{"constructor":1,"__proto__":2}') as JsonObject, schema),
    ).toEqual([]);
  });
});

describe('messageOfNoJson', () => {
  /** Writes the message for args that `jsonCopyOf` refuses. */
  function messageOf(args: { [name: string]: unknown }, schema?: object): string {
    const copy = jsonCopyOf(args, 'leaveOut');
    return messageOfNoJson(copy.ok ? [] : copy.faults, args as JsonObject, schema);
  }

  const PLACES = 'The complete places are in the console.';
  const customer = {
    type: 'object',
    properties: { 'a/b': {}, rows: { type: 'array', items: { properties: { photo: {} } } } },
  };
  const schema = { type: 'object', properties: { customer } };

  it.each([
    ['File', new File(['text'], 'my secret.pdf')],
    ['Blob', new Blob(['text'])],
  ])('names the place of a %s, and says what the widget must do', (name, file) => {
    const rows = [{ photo: 1 }, { photo: file }];

    expect(messageOf({ size: Number.NaN, customer: { rows } }, schema)).toBe(
      'The args are no JSON: "size" has the number NaN, ' +
        `"customer" has an object of the class "${name}" at "/rows/1/photo". ` +
        `${PLACES} A widget with a file must upload it, and its value must be the address or the ` +
        'id of the file.',
    );
  });

  it('stops the place before a key that the schema does not name', () => {
    const at = new Map();

    expect(messageOf({ customer: { rows: [{ 'my secret': at }] } }, schema)).toBe(
      `The args are no JSON: "customer" has an object of the class "Map" at "/rows/0". ${PLACES}`,
    );
    expect(messageOf({ customer: { 'a/b': at, 'my secret': { rows: at } } }, schema)).toBe(
      'The args are no JSON: "customer" has an object of the class "Map" at "/a~1b", ' +
        `"customer" has an object of the class "Map". ${PLACES}`,
    );
    expect(messageOf({ customer: { 'my secret': at } })).not.toContain('secret');
  });

  it('names at most 20 places', () => {
    const rows = Array.from({ length: 21 }, () => Number.NaN);

    expect(messageOf({ customer: { rows } }, schema)).toMatch(/"\/rows\/19", and more\. The/);
  });

  it('names the place of a list', () => {
    const faults = [{ path: '/customer/rows', found: 'more than 10 levels' }];

    expect(messageOfNoJson(faults, { customer: { rows: [] } }, schema)).toBe(
      `The args are no JSON: "customer" has more than 10 levels at "/rows". ${PLACES}`,
    );
  });

  it('has words for a fault of all args together', () => {
    const faults = [{ path: '', found: 'more than 10 values' }];

    expect(messageOfNoJson(faults, {}, schema)).toBe(
      `The args are no JSON: they have more than 10 values. ${PLACES}`,
    );
  });
});
