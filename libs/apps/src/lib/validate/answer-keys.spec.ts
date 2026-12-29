import { describe, expect, it, vi } from 'vitest';
import { unknownKeyOfAnswer, unknownKeyOfPick } from './answer-keys.js';

const TEXT = { type: 'string' };

/** The schema of an object with these keys. */
const objectOf = (properties: object, more: object = {}): object => ({
  type: 'object',
  properties,
  ...more,
});
const listOf = (items: unknown): object => ({ type: 'array', items });

const CUSTOMER = objectOf({
  id: TEXT,
  company: TEXT,
  vip: { type: 'boolean' },
  total: { type: 'number' },
  count: { type: 'integer' },
  nothing: { type: 'null' },
  address: { type: ['object', 'null'], properties: { city: TEXT } },
  tags: listOf(TEXT),
  orders: listOf(objectOf({ number: TEXT })),
  extra: { type: 'object' },
  any: {},
});
const PAGE = objectOf({ rows: listOf(CUSTOMER), total: { type: 'integer' } });

/**
 * Checks one read.
 *
 * @param path - The keys after the answer, such as `rows.0.id`. It ends with `()` for a call.
 * @returns The path up to the first key that the answer never has, or `ok`.
 */
function check(result: unknown, path: string): string {
  const isCalled = path.endsWith('()');
  const names = path.replace('()', '').split('.');
  const keys = names.map((name) => (/^\d+$/.test(name) ? Number(name) : name));
  const unknown = unknownKeyOfAnswer(result, keys, isCalled, new Map());
  if (unknown === undefined) {
    return 'ok';
  }
  const isLast = unknown.index === names.length - 1;
  return names.slice(0, unknown.index + 1).join('.') + (isCalled && isLast ? '()' : '');
}

/** One schema with reads that can have a value, and with reads that never have one. */
type Case = { name: string; result: unknown; right: string[]; wrong: string[] };

function describeCases(cases: Case[]): void {
  it.each(cases)('$name', ({ result, right, wrong }) => {
    expect(right.map((path) => [path, check(result, path)])).toEqual(
      right.map((path) => [path, 'ok']),
    );
    expect(wrong.map((path) => [path, check(result, path)])).toEqual(
      wrong.map((path) => [path, path]),
    );
  });
}

describe('a read of an answer that is an object', () => {
  describeCases([
    {
      name: 'has the keys of `properties`, with no `additionalProperties: false`',
      result: CUSTOMER,
      right: ['company', 'address.city', 'tags', 'orders.0.number'],
      wrong: ['companyName', 'address.town', 'orders.0.id', 'length', '0', 'map()'],
    },
    {
      name: 'has the keys of `properties`, with `additionalProperties: false`',
      result: { ...CUSTOMER, additionalProperties: false },
      right: ['company'],
      wrong: ['companyName'],
    },
    {
      name: 'has no key for an empty list of keys that is closed',
      result: objectOf({}, { additionalProperties: false }),
      right: [],
      wrong: ['id'],
    },
    {
      name: 'can have every key with `additionalProperties: true`',
      result: objectOf({ id: TEXT }, { additionalProperties: true }),
      right: ['company', 'company.name', 'map()'],
      wrong: ['id.name'],
    },
    {
      name: 'has the keys of the schema in `additionalProperties` below another key',
      result: objectOf({ id: TEXT }, { additionalProperties: objectOf({ net: TEXT }) }),
      right: ['eur', 'eur.net'],
      wrong: ['eur.nett'],
    },
    {
      name: 'reads `unevaluatedProperties` in the same way',
      result: objectOf({ id: TEXT }, { unevaluatedProperties: objectOf({ net: TEXT }) }),
      right: ['eur.net'],
      wrong: ['eur.nett'],
    },
    {
      name: 'has no other key when `additionalProperties: false` stands beside another keyword',
      result: objectOf({}, { additionalProperties: false, unevaluatedProperties: true }),
      right: [],
      wrong: ['id'],
    },
    {
      name: 'can have a key that only `required` names, and the check ends there',
      result: objectOf({ id: TEXT }, { required: ['id', 'vat'], additionalProperties: false }),
      right: ['vat', 'vat.number'],
      wrong: ['company'],
    },
    {
      name: 'decides nothing below a key that only `required` names, also with a schema for it',
      result: objectOf({}, { required: ['vat'], additionalProperties: objectOf({ net: TEXT }) }),
      right: ['vat.number'],
      wrong: ['eur.number'],
    },
    {
      name: 'can have every key when the schema declares none',
      result: objectOf({ free: { type: 'object' }, empty: objectOf({}), any: {} }),
      right: ['free.x', 'empty.x', 'any.x', 'any.map()'],
      wrong: ['x'],
    },
    {
      name: 'with no `type` can be a list, a text or a number too',
      // The first item of a list is not the value of the key "0".
      result: { properties: { id: TEXT, 0: TEXT, length: TEXT } },
      right: ['id', 'length', 'length.x', '0', '0.id', '1.id', 'map()', 'aNewMethod()'],
      wrong: ['company', 'id.name', 'map', 'trim', 'toFixed'],
    },
  ]);

  it('gives the declared keys of the place', () => {
    expect(unknownKeyOfAnswer(PAGE, ['rows', 0, 'address', 'town'], false, new Map())).toEqual({
      index: 3,
      declared: { keys: ['city'] },
    });
  });
});

describe('a read of an answer that is a list, a text or another single value', () => {
  describeCases([
    {
      name: 'goes to the items of a list with an index',
      result: listOf(CUSTOMER),
      right: ['0', '0.company', 'length', 'map()', 'find()', '0.tags.0.length'],
      wrong: ['company', '0.companyName', 'rows', '0.tags.first', 'map', 'values'],
    },
    {
      name: 'goes to the items below a key',
      result: PAGE,
      right: ['rows.length', 'rows.0.id', 'rows.map()', 'total.toFixed()'],
      wrong: ['rows.id', 'rows.0.idd', 'length', 'map()', 'items', 'total.cents'],
    },
    {
      name: 'has no key below a text, a number, a boolean and `null`',
      result: CUSTOMER,
      right: [
        'company.length',
        'company.0',
        'company.trim()',
        'company.length.x',
        'total.toFixed()',
        'count.toFixed()',
        'vip.toString()',
      ],
      wrong: [
        'company.name',
        'company.trim',
        'company.link',
        'total.length',
        'total.0',
        'total.toFixed',
        'count.x',
        'vip.length',
        'nothing.id',
        'nothing.0',
      ],
    },
    {
      name: 'is decided for a schema with no other keyword than `type`',
      result: { type: 'string' },
      right: ['length'],
      wrong: ['name'],
    },
    {
      name: 'is `null` for a list of types with only `null`',
      result: { type: ['null'] },
      right: [],
      wrong: ['name', 'length'],
    },
    {
      name: 'has each method that is called, because an older engine does not know a newer one',
      result: PAGE,
      right: ['rows.aNewMethod()', 'total.aNewMethod()', 'rows.0.company.aNewMethod()'],
      wrong: ['rows.aNewMethod', 'total.aNewMethod'],
    },
  ]);

  it('reports a wrong key before the method that the expression calls', () => {
    expect(check(CUSTOMER, 'company.name.trim()')).toBe('company.name');
    expect(check(CUSTOMER, 'total.cents.value.toFixed()')).toBe('total.cents');
  });

  it('gives the type of the value', () => {
    const declaredOf = (path: string) =>
      unknownKeyOfAnswer(CUSTOMER, path.split('.'), false, new Map())?.declared;

    expect(declaredOf('tags.first')).toEqual({ type: 'array' });
    expect(declaredOf('company.name')).toEqual({ type: 'string' });
    expect(declaredOf('count.x')).toEqual({ type: 'integer' });
    expect(declaredOf('nothing.x')).toEqual({ type: 'null' });
  });
});

describe('a value that can be `null`', () => {
  const address = objectOf({ city: TEXT });
  const isNull = { type: 'null' };

  it.each<[string, object]>([
    ['`type` with two names', { ...address, type: ['object', 'null'] }],
    ['`type` with the names in the other order', { ...address, type: ['null', 'object'] }],
    ['`nullable: true`', { ...address, nullable: true }],
    ['`anyOf` with a branch `null`', { anyOf: [address, isNull] }],
    ['`oneOf` with a branch `null` at the start', { oneOf: [isNull, address] }],
    [
      '`anyOf` beside keywords that only describe',
      { anyOf: [address, isNull], title: 'Address', description: 'x', default: null, 'x-id': 1 },
    ],
  ])('is checked in the form %s', (_name, schema) => {
    const result = objectOf({ address: schema });

    expect(check(result, 'address.city')).toBe('ok');
    expect(check(result, 'address.town')).toBe('address.town');
  });

  it.each<[string, object]>([
    ['with the keyword `allOf`', { allOf: [address, isNull] }],
    ['with a third branch', { anyOf: [address, isNull, TEXT] }],
    ['with no branch `null`', { oneOf: [address, objectOf({ street: TEXT })] }],
    ['with one branch', { anyOf: [address] }],
    ['with two branches `null`', { anyOf: [isNull, isNull] }],
    ['with a branch that is no schema', { anyOf: [true, isNull] }],
    ['with `$ref` in the branch', { anyOf: [{ $ref: '#/$defs/address' }, isNull] }],
    ['beside more keys', { anyOf: [address, isNull], properties: { street: TEXT } }],
    ['beside `required`', { anyOf: [address, isNull], required: ['town'] }],
    ['beside a `type`', { anyOf: [address, isNull], type: 'object' }],
    ['beside another union', { anyOf: [address, isNull], oneOf: [address, isNull] }],
    ['that is no list', { anyOf: address }],
  ])('is not checked for a union %s', (_name, schema) => {
    expect(check(objectOf({ address: schema }), 'address.town')).toBe('ok');
  });
});

describe('a schema that the check cannot decide', () => {
  it.each([
    '$ref',
    '$dynamicRef',
    'allOf',
    'anyOf',
    'oneOf',
    'not',
    'if',
    'then',
    'else',
    'patternProperties',
    'dependentSchemas',
    'dependencies',
    'dependentRequired',
    'propertyNames',
    'prefixItems',
    'contains',
    'discriminator',
    'extends',
    'aKeywordOfLater',
  ])('has the keyword `%s`', (keyword) => {
    const schema = objectOf({ id: TEXT }, { [keyword]: {}, additionalProperties: false });

    expect(check(schema, 'company')).toBe('ok');
    expect(check(objectOf({ customer: schema }), 'customer.company')).toBe('ok');
    // The part above it is decided.
    expect(check(objectOf({ customer: schema }), 'company')).toBe('company');
    expect(check({ type: 'array', items: CUSTOMER, [keyword]: {} }, 'company')).toBe('ok');
  });

  const describing = [
    'title',
    'description',
    'default',
    'example',
    'examples',
    'nullable',
    'deprecated',
    'readOnly',
    'writeOnly',
    '$schema',
    '$id',
    '$comment',
    '$defs',
    'definitions',
    'x-origin',
  ];
  const limiting = [
    'enum',
    'const',
    'format',
    'minimum',
    'maximum',
    'exclusiveMinimum',
    'exclusiveMaximum',
    'multipleOf',
    'minLength',
    'maxLength',
    'pattern',
    'minItems',
    'maxItems',
    'uniqueItems',
    'minProperties',
    'maxProperties',
  ];

  it.each([...describing, ...limiting])('is not one with the keyword `%s`', (keyword) => {
    expect(check({ ...TEXT, [keyword]: 'x' }, 'id')).toBe('id');
  });

  it.each(describing)('is not a union with `null` beside the keyword `%s`', (keyword) => {
    const union = { anyOf: [objectOf({ id: TEXT }), { type: 'null' }], [keyword]: 'x' };

    expect(check(union, 'company')).toBe('company');
  });

  it.each<[string, unknown]>([
    ['no schema', undefined],
    ['`null`', null],
    ['`true`', true],
    ['`false`', false],
    ['a list', [CUSTOMER]],
    ['no keyword', {}],
    ['only `required`', { required: ['id'] }],
    ['only `additionalProperties: false`', { additionalProperties: false }],
    ['a list of types', { type: ['object', 'string'], properties: { id: TEXT } }],
    ['an empty list of types', { type: [], properties: { id: TEXT } }],
    ['a type that is no type of JSON', { type: 'file', properties: { id: TEXT } }],
    ['a type with the name of a member of each object', { type: 'toString' }],
    ['a type that is no text', { type: { a: 1 }, properties: { id: TEXT } }],
    ['a type that is `null`', { type: null, properties: { id: TEXT } }],
    ['`properties` that are a list', { type: 'object', properties: [TEXT] }],
    [
      '`properties` that are a text',
      objectOf({}, { properties: 'id', additionalProperties: false }),
    ],
    ['`properties` that are `null`', { type: 'object', properties: null }],
    ['`required` that is a text', objectOf({ id: TEXT }, { required: 'company' })],
    [
      '`additionalProperties` that are a text',
      objectOf({ id: TEXT }, { additionalProperties: 'no' }),
    ],
    [
      '`additionalProperties` that are `null`',
      objectOf({ id: TEXT }, { additionalProperties: null }),
    ],
    ['an `enum` beside the keys', objectOf({ id: TEXT }, { enum: [{ id: 'a', company: 'b' }] })],
    ['a `const` beside the keys', objectOf({ id: TEXT }, { const: { id: 'a', company: 'b' } })],
  ])('is %s', (_name, result) => {
    expect(check(result, 'company')).toBe('ok');
    expect(check(result, 'company.name.0')).toBe('ok');
    expect(check(objectOf({ customer: result }), 'customer.company')).toBe('ok');
    expect(unknownKeyOfPick(result, 'company', new Map())).toBeUndefined();
  });

  it.each([undefined, true, false, null, [CUSTOMER], 'CUSTOMER'])(
    'is the item of a list whose `items` are %j',
    (items) => {
      expect(check({ type: 'array', items }, '0.nothing')).toBe('ok');
      expect(unknownKeyOfPick({ type: 'array', items }, 'nothing', new Map())).toBeUndefined();
    },
  );
});

describe('a name that every JavaScript object has', () => {
  it.each(['__proto__', 'constructor', 'toString', 'hasOwnProperty'])(
    'is a key like each other one: %s',
    (name) => {
      const withKey = objectOf(JSON.parse(`{ "id": {}, "${name}": { "type": "string" } }`));

      expect(check(CUSTOMER, name)).toBe(name);
      expect(check(CUSTOMER, `address.${name}`)).toBe(`address.${name}`);
      expect(check(withKey, name)).toBe('ok');
      expect(check(withKey, `${name}.company`)).toBe(`${name}.company`);
      expect(unknownKeyOfPick(CUSTOMER, name, new Map())).toBeDefined();
      expect(unknownKeyOfPick(withKey, name, new Map())).toBeUndefined();
    },
  );
});

describe('an item of `pick`', () => {
  const { properties } = CUSTOMER as { properties: object };
  const wrongAt = (index: number) => ({ index, declared: { keys: Object.keys(properties) } });

  it('names a key of the object, or of each item of a list', () => {
    expect(unknownKeyOfPick(CUSTOMER, 'id', new Map())).toBeUndefined();
    expect(unknownKeyOfPick(CUSTOMER, 'idd', new Map())).toEqual(wrongAt(0));
    expect(unknownKeyOfPick(listOf(CUSTOMER), 'id', new Map())).toBeUndefined();
    expect(unknownKeyOfPick(listOf(CUSTOMER), 'idd', new Map())).toEqual(wrongAt(1));
    expect(unknownKeyOfPick(CUSTOMER, 'length', new Map())).toEqual(wrongAt(0));
  });

  it('can be a key that the schema leaves open', () => {
    const open = objectOf({ id: TEXT }, { additionalProperties: true });
    const needed = objectOf({ id: TEXT }, { required: ['company'] });

    expect(unknownKeyOfPick(open, 'company', new Map())).toBeUndefined();
    expect(unknownKeyOfPick(needed, 'company', new Map())).toBeUndefined();
    expect(unknownKeyOfPick({ properties: { id: TEXT } }, 'company', new Map())).toBeUndefined();
  });

  it('does no harm for an answer with no keys', () => {
    expect(unknownKeyOfPick(TEXT, 'id', new Map())).toBeUndefined();
    expect(unknownKeyOfPick(listOf(TEXT), 'id', new Map())).toBeUndefined();
    expect(unknownKeyOfPick(listOf(listOf(CUSTOMER)), 'idd', new Map())).toBeUndefined();
  });
});

describe('a schema that is very large, very deep or without an end', () => {
  it('ends with the keys of the read for a schema that contains itself', () => {
    const node: { [key: string]: unknown } = { type: 'object' };
    node['properties'] = { child: node, name: TEXT };
    const list: { [key: string]: unknown } = { type: 'array' };
    list['items'] = list;
    const union: { [key: string]: unknown } = {};
    union['anyOf'] = [union, { type: 'null' }];

    expect(check(node, `${'child.'.repeat(200)}name`)).toBe('ok');
    expect(check(node, `${'child.'.repeat(200)}nme`)).toBe(`${'child.'.repeat(200)}nme`);
    expect(check(list, `${'0.'.repeat(200)}name`)).toBe(`${'0.'.repeat(200)}name`);
    expect(unknownKeyOfPick(list, 'name', new Map())).toBeUndefined();
    expect(check(union, 'name')).toBe('ok');
  });

  it('visits only the schemas on the way of the keys, and each one time', () => {
    const many = Object.fromEntries(
      Array.from({ length: 10_000 }, (_item, index) => [`key${index}`, CUSTOMER]),
    );
    let deep: object = CUSTOMER;
    for (let level = 0; level < 100_000; level += 1) {
      deep = objectOf({ child: deep });
    }
    const result = objectOf({ ...many, deep });
    const schemas = new Map();
    const objectKeys = vi.spyOn(Object, 'keys');
    try {
      for (let index = 0; index < 1000; index += 1) {
        unknownKeyOfAnswer(result, [`key${index}`, 'company'], false, schemas);
        unknownKeyOfAnswer(result, [`ky${index}`], false, schemas);
        unknownKeyOfAnswer(result, ['deep', 'child', 'child', 'chld'], false, schemas);
      }
    } finally {
      const callCount = objectKeys.mock.calls.length;
      objectKeys.mockRestore();
      // The answer, `CUSTOMER` and three levels of `deep`.
      expect(schemas.size).toBe(5);
      expect(callCount).toBeLessThan(40);
    }
  });
});
