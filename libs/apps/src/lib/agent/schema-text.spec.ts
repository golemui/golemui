import { describe, expect, it } from 'vitest';
import { validateAppDocument } from '../validate/validate-app-document';
import { argsText, schemaText } from './schema-text';

const text = { type: 'string' };
const object = (properties: object, more: object = {}) => ({
  type: 'object',
  properties,
  ...more,
});
/** Puts a schema into lists. */
function listOf(schema: object, count: number): object {
  let list = schema;
  for (let level = 0; level < count; level += 1) {
    list = { type: 'array', items: list };
  }
  return list;
}
/** Puts a schema into the key `in` of objects. */
function inObjects(schema: object, count: number): object {
  let outer = schema;
  for (let level = 0; level < count; level += 1) {
    outer = object({ in: outer });
  }
  return outer;
}

const answerOf = (schema: object, levels = 4) =>
  schemaText(schema, { isArg: false, levels, mostSchemas: 1_500 });
const argOf = (schema: object) =>
  schemaText(schema, { isArg: true, levels: 4, mostSchemas: 1_500 });

describe('the type of a schema', () => {
  it.each<[string, object, string]>([
    ['a text that can be null', { type: 'string', nullable: true }, 'string|null'],
    ['a text that cannot be null', { type: 'string', nullable: false }, 'string'],
    ['an object that can be null', { ...object({ a: text }), nullable: true }, '{a?: string}|null'],
    [
      'an object with null in its types',
      { type: ['object', 'null'], properties: { a: text } },
      '{a?: string}|null',
    ],
    ['a list with null in its types', { type: ['array', 'null'], items: text }, 'string[]|null'],
    ['values with null as a branch', { anyOf: [{ enum: ['a'] }, { type: 'null' }] }, '"a"|null'],
    ['values that can be null', { enum: ['a'], nullable: true }, '"a"|null'],
    [
      'values with null in the values and in the types',
      { type: ['string', 'null'], enum: ['open', null] },
      '"open"|null',
    ],
    [
      'a branch for null inside a branch, where the check of the validator decides nothing',
      { anyOf: [{ anyOf: [object({ a: text }), { type: 'null' }] }, { type: 'null' }] },
      'any',
    ],
    ['an empty list of values', { enum: [] }, 'any'],
    ['a value that is an object', { enum: [{}] }, 'any'],
    ['a needed key that is no text', object({ a: text }, { required: [5] }), '{a?: string}'],
    [
      'an object that has no key',
      object({ a: object({}, { additionalProperties: false }) }),
      '{a?: {}}',
    ],
    ['a number that no JSON text has', { enum: [1, Infinity] }, 'any'],
  ])('is right for %s', (_words, schema, written) => {
    expect(answerOf(schema)).toBe(written);
  });

  it('has complete values with their visible letters', () => {
    const start = 'application/vnd.openxmlformats-officedocument.';
    const values = [`${start}spreadsheetml.sheet`, `${start}wordprocessingml.document`];

    // Two values with the same first letters stay two values.
    expect(answerOf({ enum: values })).toBe(`"${values[0]}"|"${values[1]}"`);
    expect(answerOf({ enum: ['Отправлено клиенту'] })).toBe('"Отправлено клиенту"');
    expect(answerOf({ enum: ['a\u200b"\n'] })).toBe('"a\\u200b\\"\\n"');
  });

  it('has at most 400 characters of all values, and it never cuts one', () => {
    const values = Array.from({ length: 10 }, (_, index) => `${index}`.padEnd(38, 'x'));

    expect(answerOf({ enum: ['x'.repeat(399)] })).toBe('+1 values');
    // Each of these values has 40 characters with its quotes.
    expect(answerOf({ enum: values })).not.toContain('+');
    expect(answerOf({ enum: [...values, 1] })).toMatch(/\|"9x+"\|\+1 values$/);
  });
});

describe('the limits of an arg', () => {
  it('have a pattern of at most 60 characters, and it is complete', () => {
    const quotes = '"'.repeat(60);

    expect(argOf({ ...text, pattern: 'x'.repeat(60) })).toBe(
      `string (pattern "${'x'.repeat(60)}")`,
    );
    expect(argOf({ ...text, pattern: quotes })).toBe(`string (pattern ${JSON.stringify(quotes)})`);
    expect(argOf({ ...text, pattern: 'x'.repeat(61) })).toBe('string');
    expect(argOf({ ...text, pattern: `^${'я'.repeat(50)}$` })).toBe(
      `string (pattern "^${'я'.repeat(50)}$")`,
    );
  });

  it('have no format that is no text, or that is long', () => {
    expect(argOf({ ...text, format: 5 })).toBe('string');
    expect(argOf({ ...text, format: 'x'.repeat(61) })).toBe('string');
  });

  it.each<[object, string]>([
    [{ type: 'number', exclusiveMinimum: 0 }, 'number (more than 0)'],
    [{ type: 'number', minimum: 0, exclusiveMaximum: 1 }, 'number (0 or more) (less than 1)'],
    [{ type: 'number', multipleOf: 0.01 }, 'number (a multiple of 0.01)'],
    // OpenAPI 3.0 has `true` beside the limit.
    [{ type: 'number', minimum: 0, exclusiveMinimum: true }, 'number (more than 0)'],
    [{ type: 'integer', maximum: 9, exclusiveMaximum: true }, 'integer (less than 9)'],
    [{ type: 'integer', maximum: 9, exclusiveMaximum: false }, 'integer (at most 9)'],
    [{ type: 'array', items: text, minItems: 1, maxItems: 3 }, 'string[] (1 to 3 items)'],
    [{ type: ['array', 'null'], items: text, minItems: 1 }, 'string[] (not empty)|null'],
  ])('are right for %j, and an answer has none', (schema, written) => {
    expect(argOf(schema)).toBe(written);
    expect(answerOf(schema)).not.toContain('(');
  });
});

describe('the levels of a type', () => {
  it('count the objects, also the ones of the other keys', () => {
    const cut = '{in?: {in?: {in?: {...}}}}';

    expect(answerOf(inObjects(text, 4))).toBe('{in?: {in?: {in?: {in?: string}}}}');
    expect(answerOf({ type: 'object', additionalProperties: inObjects(text, 4) })).toBe(
      `{[key]: ${cut}}`,
    );
  });

  it('do not count a list, so its items keep their type', () => {
    expect(answerOf(listOf(text, 5))).toBe(`string${'[]'.repeat(5)}`);
    expect(answerOf(inObjects(listOf(text, 1), 1), 1)).toBe('{in?: string[]}');
    expect(answerOf(listOf(object({ a: text }), 1), 0)).toBe('{...}[]');
  });

  it('give `any` below level 0', () => {
    expect(answerOf(text, -1)).toBe('any');
  });
});

describe('the args of a request', () => {
  const argsOf = (args: object) => argsText(args, { levels: 4, mostSchemas: 1_500 });

  it('are all args when only `properties` names them', () => {
    expect(argsOf(object({ a: text }))).toBe('{a?: string}');
    expect(argsOf(object({}))).toBe('{}');
  });

  it('can have other keys when the schema says so, or names no arg', () => {
    expect(argsOf(object({ a: text }, { unevaluatedProperties: true }))).toBe(
      '{a?: string, [key]: any}',
    );
    expect(argsOf({ type: 'object' })).toBe('object');
  });

  it('keep their names beside a keyword that the text does not show', () => {
    const args = object({ from: text, to: text }, { required: ['from'] });
    const known = 'from: string, to?: string';

    expect(argsOf({ ...args, dependentRequired: { from: ['to'] } })).toBe(`{${known}}`);
    expect(argsOf({ ...args, unevaluatedProperties: false, not: {} })).toBe(`{${known}}`);
    expect(argsOf(object({ range: { ...args, not: {} } }))).toBe(`{range?: {${known}}}`);
    for (const more of [
      { allOf: [{ required: ['to'] }] },
      { anyOf: [{}] },
      { $ref: '#/$defs/more' },
      { patternProperties: { '^x-': text } },
    ]) {
      expect(argsOf({ ...args, ...more })).toBe(`{${known}, [key]: any}`);
      expect(argsOf({ ...args, ...more, additionalProperties: false })).toBe(`{${known}}`);
      // The same holds for an object inside an arg, and an answer still says nothing.
      expect(argsOf(object({ range: { ...args, ...more } }))).toBe(
        `{range?: {${known}, [key]: any}}`,
      );
      expect(answerOf({ ...args, ...more })).toBe('any');
    }
    expect(argsOf({ allOf: [args] })).toBe('any');
  });

  it('are the ones that the check of a document accepts', () => {
    const issuesOf = (schema: object, args: object) => {
      const document = {
        formatVersion: 1,
        start: 'pages.a',
        sources: { a: { request: 'requests.a', args } },
        pages: { a: { path: '/', body: [] } },
      };
      const requests = { a: { args: schema } };
      return validateAppDocument(document, { catalog: {}, requests }).issues.map(
        ({ code }) => code,
      );
    };
    const args = object({ from: text }, { required: ['from'] });

    for (const [more, takesOther] of [
      [{ dependentRequired: { from: ['to'] } }, false],
      [{ allOf: [{}] }, true],
      [{ patternProperties: { '^x-': text } }, true],
      [{}, false],
    ] as const) {
      const schema = { ...args, ...more };
      expect(argsOf(schema)).toBe(takesOther ? '{from: string, [key]: any}' : '{from: string}');
      expect(issuesOf(schema, {})).toEqual(['MISSING_KEY']);
      expect(issuesOf(schema, { from: 'a', other: 1 })).toEqual(takesOther ? [] : ['UNKNOWN_KEY']);
    }
  });
});
