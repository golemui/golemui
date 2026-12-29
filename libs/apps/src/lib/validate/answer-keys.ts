import type { PlainObject } from '../decode/describe-value.js';
import { isPlainObject, valueOfKey } from '../decode/describe-value.js';

/**
 * The keywords that only describe a value or limit it. They declare no key, and no other form of
 * the value.
 */
const DESCRIBING_KEYWORDS: readonly string[] = [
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
];
/**
 * All keywords that the check knows. Each other one can declare more keys, such as `$ref`, `allOf`
 * or a keyword of a later version of JSON Schema.
 */
const KNOWN_KEYWORDS: ReadonlySet<string> = new Set([
  ...DESCRIBING_KEYWORDS,
  'type',
  'properties',
  'required',
  'items',
  'additionalProperties',
  'unevaluatedProperties',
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
]);
const TYPES_WITH_NO_KEYS = ['array', 'string', 'number', 'integer', 'boolean', 'null'] as const;

/** The JSON types of a value with no declared keys. */
export type TypeWithNoKeys = (typeof TYPES_WITH_NO_KEYS)[number];

/** What the check reads of one schema. */
export type AnswerSchema =
  | { readonly kind: 'object'; readonly object: ObjectSchema }
  | { readonly kind: 'noKeys'; readonly type: TypeWithNoKeys; readonly items: unknown }
  /** The schema can have a rule that the check does not know, so it decides nothing. */
  | { readonly kind: 'undecided' };

type ObjectSchema = {
  readonly properties: PlainObject;
  /** The keys of `properties`. Each message about the schema reads them. */
  readonly keys: readonly string[];
  /** The names in `required`. One of them can be missing in `properties`. */
  readonly neededKeys: ReadonlySet<unknown>;
  /** The schema of each other key, `true` for any other key, and `false` for no other key. */
  readonly otherKeys: PlainObject | boolean;
  /** `true` for a schema with no `type`. The answer can be a list, a text or a number too. */
  readonly canBeNoObject: boolean;
};

/** What the check knows of each schema that one call has read, so it reads a schema one time. */
export type AnswerSchemas = Map<PlainObject, AnswerSchema>;

/** A key of a read that an answer never has. */
export type UnknownAnswerKey = {
  /** The place of the key in the keys of the read. */
  readonly index: number;
  /** The keys that the schema declares at this place, or the type of a value that has no keys. */
  readonly declared: { readonly keys: readonly string[] } | { readonly type: TypeWithNoKeys };
};

const UNDECIDED: AnswerSchema = { kind: 'undecided' };

function isNull(schema: unknown): boolean {
  return isPlainObject(schema) && valueOfKey(schema, 'type') === 'null';
}

function onlyDescribes(keyword: string): boolean {
  return DESCRIBING_KEYWORDS.includes(keyword) || keyword.startsWith('x-');
}

/**
 * Says if the check knows a keyword of a schema. It decides nothing for a schema with another one.
 *
 * @param keyword - The key of the schema.
 * @returns `false` for a keyword that can declare more keys, such as `allOf`.
 */
export function isKnownKeyword(keyword: string): boolean {
  return KNOWN_KEYWORDS.has(keyword) || keyword.startsWith('x-');
}

/**
 * Tools write a value that can be `null` as `anyOf` or `oneOf` with the schema of the value and
 * `{ "type": "null" }`. The function gives the schema of the value.
 *
 * @param schema - The written schema.
 * @returns The schema of the value, or the written schema itself for each other form.
 */
export function withoutNullBranch(schema: PlainObject): PlainObject {
  const [keyword, ...others] = Object.keys(schema).filter((key) => !onlyDescribes(key));
  if ((keyword !== 'anyOf' && keyword !== 'oneOf') || others.length > 0) {
    return schema;
  }
  const branches = schema[keyword];
  if (!Array.isArray(branches) || branches.length !== 2 || !branches.some(isNull)) {
    return schema;
  }
  const branch: unknown = branches.find((candidate) => !isNull(candidate));
  return isPlainObject(branch) ? branch : schema;
}

/** Gives the one type beside `null`. `undefined` for no `type`, and `''` for each other form. */
function typeNameOf(schema: PlainObject): unknown {
  const type = valueOfKey(schema, 'type');
  if (!Array.isArray(type)) {
    return type;
  }
  const names = type.filter((name) => name !== 'null');
  if (names.length === 0 && type.length > 0) {
    return 'null';
  }
  return names.length === 1 ? names[0] : '';
}

function readObjectSchema(schema: PlainObject, canBeNoObject: boolean): AnswerSchema {
  const properties = valueOfKey(schema, 'properties') ?? {};
  const required = valueOfKey(schema, 'required') ?? [];
  const isReadable = isPlainObject(properties) && Array.isArray(required);
  // A written value can have a key that `properties` does not name.
  if (!isReadable || Object.hasOwn(schema, 'enum') || Object.hasOwn(schema, 'const')) {
    return UNDECIDED;
  }
  const keys = Object.keys(properties);
  const additional = valueOfKey(schema, 'additionalProperties');
  const written =
    additional === undefined ? valueOfKey(schema, 'unevaluatedProperties') : additional;
  let otherKeys = isPlainObject(written) ? written : written !== false;
  if (written === undefined) {
    // A schema with no declared key says nothing about the keys of the object.
    otherKeys = keys.length === 0;
  }
  return {
    kind: 'object',
    object: { properties, keys, neededKeys: new Set(required), otherKeys, canBeNoObject },
  };
}

function readSchema(written: PlainObject): AnswerSchema {
  const schema = withoutNullBranch(written);
  if (!Object.keys(schema).every(isKnownKeyword)) {
    return UNDECIDED;
  }
  const typeName = typeNameOf(schema);
  if (typeName === 'object' || (typeName === undefined && Object.hasOwn(schema, 'properties'))) {
    return readObjectSchema(schema, typeName === undefined);
  }
  const type = TYPES_WITH_NO_KEYS.find((name) => name === typeName);
  return type === undefined
    ? UNDECIDED
    : { kind: 'noKeys', type, items: valueOfKey(schema, 'items') };
}

/**
 * Reads one level of the schema of an answer.
 *
 * @param schema - The schema. Each value that is no plain object decides nothing.
 * @param schemas - The schemas that the call has read. The function adds to it.
 * @returns What the check reads of the schema.
 */
export function answerSchemaOf(schema: unknown, schemas: AnswerSchemas): AnswerSchema {
  if (!isPlainObject(schema)) {
    return UNDECIDED;
  }
  const known = schemas.get(schema);
  if (known !== undefined) {
    return known;
  }
  const read = readSchema(schema);
  schemas.set(schema, read);
  return read;
}

/**
 * Says if a key is the index of an item, such as the keys of `data[0]` and of `data['0']`.
 *
 * @param key - A key of a read.
 * @returns `true` for a number, and for a text that has only digits.
 */
export function isIndex(key: string | number): boolean {
  return typeof key === 'number' || /^\d+$/.test(key);
}

/** Says if a list and a text have a value for the key: the length, an item or a character. */
function isLengthOrIndex(key: string | number): boolean {
  return key === 'length' || isIndex(key);
}

/** Gives the schema below a key. It is `undefined` for a place that the check cannot decide. */
function schemaBelow(
  key: string,
  { properties, neededKeys, otherKeys }: ObjectSchema,
): { schema: unknown } | 'unknownKey' {
  if (Object.hasOwn(properties, key)) {
    return { schema: properties[key] };
  }
  if (otherKeys === false && !neededKeys.has(key)) {
    return 'unknownKey';
  }
  return { schema: neededKeys.has(key) ? undefined : otherKeys };
}

/**
 * Finds the first key of a read that the answer of a request never has.
 *
 * `properties` counts as the list of all keys of an object, also with no
 * `additionalProperties: false`. The function decides nothing below a schema with a keyword or with
 * a form that it does not know, and then it gives `undefined`. It visits only the schemas on the
 * way of the keys. So a schema can contain itself, and a large schema costs nothing.
 *
 * @param result - The JSON Schema of the answer.
 * @param keys - The keys that the read has after the answer.
 * @param isCalled - `true` when the expression calls the value of the last key.
 * @param schemas - The schemas that the call has read. The function adds to it.
 * @returns The key, or `undefined` for a read that can have a value.
 * @example
 * const result = { type: 'object', properties: { company: { type: 'string' } } };
 * unknownKeyOfAnswer(result, ['companyName'], false, new Map());
 * // { index: 0, declared: { keys: ['company'] } }
 * unknownKeyOfAnswer(result, ['company', 'length'], false, new Map()); // undefined
 */
export function unknownKeyOfAnswer(
  result: unknown,
  keys: readonly (string | number)[],
  isCalled: boolean,
  schemas: AnswerSchemas,
): UnknownAnswerKey | undefined {
  let schema = result;
  for (const [index, key] of keys.entries()) {
    const answer = answerSchemaOf(schema, schemas);
    if (answer.kind === 'undecided') {
      return undefined;
    }
    const isMethod = isCalled && index === keys.length - 1;
    if (answer.kind === 'noKeys') {
      const { type, items } = answer;
      if (type === 'array' && isIndex(key)) {
        schema = items;
        continue;
      }
      const canHaveLength = type === 'array' || type === 'string';
      // Each call passes, because the engine here can be older than the browser of the user. A
      // method with no call is a wrong key: the user would see the code of the function.
      return isMethod || (canHaveLength && isLengthOrIndex(key))
        ? undefined
        : { index, declared: { type } };
    }
    if (answer.object.canBeNoObject && (isMethod || isLengthOrIndex(key))) {
      return undefined;
    }
    const below = schemaBelow(String(key), answer.object);
    if (below === 'unknownKey') {
      return { index, declared: { keys: answer.object.keys } };
    }
    schema = below.schema;
  }
  return undefined;
}

/**
 * Finds an item of the `pick` of a source that the answer of its request never has. For a list,
 * `pick` names the keys of each item.
 *
 * @param result - The JSON Schema of the answer.
 * @param key - The item of `pick`.
 * @param schemas - The schemas that the call has read. The function adds to it.
 * @returns The keys that the schema declares, or `undefined` when the answer can have the key. The
 * `index` is the place of the key in a read: 0 for an object, and 1 for a list, after the index of
 * the item.
 * @example
 * const rows = { type: 'array', items: { type: 'object', properties: { id: {} } } };
 * unknownKeyOfPick(rows, 'idd', new Map()); // { index: 1, declared: { keys: ['id'] } }
 */
export function unknownKeyOfPick(
  result: unknown,
  key: string,
  schemas: AnswerSchemas,
): UnknownAnswerKey | undefined {
  const answer = answerSchemaOf(result, schemas);
  const isList = answer.kind === 'noKeys' && answer.type === 'array';
  const row = isList ? answerSchemaOf(answer.items, schemas) : answer;
  // `pick` changes no answer that is a text or a number, so its item does no harm there.
  if (row.kind !== 'object' || row.object.canBeNoObject) {
    return undefined;
  }
  return schemaBelow(key, row.object) === 'unknownKey'
    ? { index: isList ? 1 : 0, declared: { keys: row.object.keys } }
    : undefined;
}
