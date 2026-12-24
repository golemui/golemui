import { newDecodeContext } from '../../decode/decoders.js';
import { isPlainObject, type PlainObject, quoteText } from '../../decode/describe-value.js';
import { childPointer } from '../../decode/json-pointer.js';
import type { JsonObject } from '../../format/json-value.js';
import { partsOfPointer } from '../../operations/parse-pointer.js';
import { type ArgsRules, checkWrittenValue } from '../../validate/check-args.js';
import type { JsonCopy } from '../json-copy.js';

/** The most faults in one text. An arg can be a table with many wrong rows. */
const MOST_FAULTS = 20;

const WRONG_VALUE = 'has a wrong value';

const FILE_CLASSES = ['"File"', '"Blob"'];

/** Says if a value fits its schema. */
type Fits = (value: unknown, schema: PlainObject) => boolean;

/** A value inside another one, with its schema. */
type Part = {
  readonly key: string | number;
  readonly value: unknown;
  readonly schema: PlainObject;
};

/** Joins the faults. After 20 of them the last words are `and more`. */
function firstFaults(faults: Iterable<string>): string[] {
  const first: string[] = [];
  for (const fault of faults) {
    if (first.length === MOST_FAULTS) {
      return [...first, 'and more'];
    }
    first.push(fault);
  }
  return first;
}

/** Writes a place. It is not cut, because the developer needs the complete place. */
function atPlace(pointer: string): string {
  return pointer === '' ? '' : ` at ${JSON.stringify(pointer)}`;
}

function namesOf(required: unknown): string[] {
  return Array.isArray(required) ? required.filter((name) => typeof name === 'string') : [];
}

function schemaOfKey(schema: unknown, key: string): unknown {
  const properties = isPlainObject(schema) ? schema['properties'] : undefined;
  return isPlainObject(properties) && Object.hasOwn(properties, key) ? properties[key] : undefined;
}

function hasRefusedKey(value: unknown, schema: PlainObject): boolean {
  const { additionalProperties, properties = {} } = schema;
  return (
    additionalProperties === false &&
    isPlainObject(value) &&
    isPlainObject(properties) &&
    Object.keys(value).some((key) => !Object.hasOwn(properties, key))
  );
}

/** Lists the parts of a value whose schema stands in the schema of the value. */
function* partsOf(value: unknown, schema: PlainObject): Generator<Part> {
  const { items, prefixItems, properties } = schema;
  if (Array.isArray(value) && isPlainObject(items)) {
    // The check skips the items that have schemas of their own.
    const firstIndex = Array.isArray(prefixItems) ? prefixItems.length : 0;
    for (let index = firstIndex; index < value.length; index += 1) {
      yield { key: index, value: value[index], schema: items };
    }
  }
  if (isPlainObject(value) && isPlainObject(properties)) {
    for (const [name, schemaOfPart] of Object.entries(properties)) {
      if (Object.hasOwn(value, name) && isPlainObject(schemaOfPart)) {
        yield { key: name, value: value[name], schema: schemaOfPart };
      }
    }
  }
}

/**
 * Finds the places of the faults in a wrong value. A place has only names of the schema, because
 * each other key of the value can come from a user or a server.
 */
function* faultsIn(
  value: unknown,
  schema: PlainObject,
  pointer: string,
  fits: Fits,
): Generator<string> {
  let isInside = false;
  if (isPlainObject(value)) {
    for (const name of namesOf(schema['required'])) {
      if (!Object.hasOwn(value, name)) {
        isInside = true;
        yield `has no value${atPlace(childPointer(pointer, name))}`;
      }
    }
  }
  for (const part of partsOf(value, schema)) {
    if (!fits(part.value, part.schema)) {
      isInside = true;
      yield* faultsIn(part.value, part.schema, childPointer(pointer, part.key), fits);
    }
  }
  if (!isInside) {
    yield `${hasRefusedKey(value, schema) ? 'has an unknown key' : WRONG_VALUE}${atPlace(pointer)}`;
  }
}

function* faultsOfArgs(args: JsonObject, schema: PlainObject, fits: Fits): Generator<string> {
  const { required, ...schemaOfOneArg } = schema;
  for (const name of namesOf(required)) {
    if (!Object.hasOwn(args, name)) {
      yield `${quoteText(name)} is missing`;
    }
  }
  for (const name of Object.keys(args)) {
    // One arg at a time, because the messages of the check quote the values.
    if (!fits({ [name]: args[name] }, schemaOfOneArg)) {
      const own = schemaOfKey(schema, name);
      const faults = isPlainObject(own) ? faultsIn(args[name], own, '', fits) : [WRONG_VALUE];
      for (const fault of faults) {
        yield `${quoteText(name)} ${fault}`;
      }
    }
  }
}

/**
 * Checks the values of computed args with the JSON Schema of their request, with the rules that the
 * validator has for the args of a document. It does not check the names of the args, because they
 * stand in the document and the validator checked them. A computed text is never an expression,
 * also when a user typed `{{ }}`.
 *
 * @param args - The args after their expressions are computed.
 * @param schema - The key `args` of the request.
 * @returns Words for each fault, and `and more` after 20 of them. They have the names of the args
 * and the places inside them. They have no value, because the user can have typed it.
 * @example
 * const customer = { type: 'object', properties: { phone: { type: 'string' } } };
 * wrongArgsOf({ customer: { phone: null } }, { properties: { customer }, required: ['id'] });
 * // ['"id" is missing', '"customer" has a wrong value at "/phone"']
 */
export function wrongArgsOf(args: JsonObject, schema: object | undefined): string[] {
  if (!isPlainObject(schema)) {
    return [];
  }
  const rules: ArgsRules = { context: newDecodeContext('the args'), listsOfSchemas: new Map() };
  const fits: Fits = (value, itsSchema) => {
    const { errorCount } = rules.context;
    checkWrittenValue(value, itsSchema, '', () => 'args', rules);
    return rules.context.errorCount === errorCount;
  };
  return firstFaults(faultsOfArgs(args, schema, fits));
}

/**
 * Gives the start of a place that has only names of the schema and indexes of lists. Each other key
 * can come from a user or a server.
 */
function knownPlaceOf(value: unknown, keys: readonly string[], schema: unknown): string {
  const [key, ...keysInside] = keys;
  if (key === undefined) {
    return '';
  }
  const isList = Array.isArray(value);
  const schemaOfPart = isList && isPlainObject(schema) ? schema['items'] : schemaOfKey(schema, key);
  if (!isList && schemaOfPart === undefined) {
    return '';
  }
  const part = (value as { [key: string]: unknown })[key];
  return childPointer('', key) + knownPlaceOf(part, keysInside, schemaOfPart);
}

/**
 * Writes the message for args that are no JSON, such as a form with a `File`.
 *
 * @param faults - The places that `jsonCopyOf` found, or none when a getter threw.
 * @param args - The computed args.
 * @param schema - The key `args` of the request.
 * @returns Sentences with the name of each such arg and the place inside it. The place stops before
 * a key that the schema does not name, because a user or a server can have written this key.
 * @example
 * messageOfNoJson([{ path: '/size', found: 'the number NaN' }], { size: Number.NaN }, undefined);
 * // 'The args are no JSON: "size" has the number NaN. The complete places are in the console.'
 */
export function messageOfNoJson(
  faults: Extract<JsonCopy, { ok: false }>['faults'],
  args: { readonly [name: string]: unknown },
  schema: object | undefined,
): string {
  if (faults.length === 0) {
    return 'The args cannot be read. The cause is in the console.';
  }
  const words = faults.map(({ path, found }) => {
    const [name, ...keys] = partsOfPointer(path);
    if (name === undefined) {
      return `they have ${found}`;
    }
    const place = knownPlaceOf(args[name], keys, schemaOfKey(schema, name));
    return `${quoteText(name)} has ${found}${atPlace(place)}`;
  });
  const hasFile = faults.some(({ found }) => FILE_CLASSES.some((name) => found.endsWith(name)));
  const advice = hasFile
    ? ' A widget with a file must upload it, and its value must be the address or the id of the file.'
    : '';
  return (
    `The args are no JSON: ${firstFaults(words).join(', ')}. ` +
    `The complete places are in the console.${advice}`
  );
}
