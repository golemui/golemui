import type { DecodeContext } from '../decode/decoders.js';
import {
  countInFullList,
  didYouMean,
  reportCostlyIssue,
  reportMissingKey,
  reportWrongValue,
  templateHint,
} from '../decode/decoders.js';
import type { PlainObject } from '../decode/describe-value.js';
import { describeValue, isPlainObject, quoteText, valueOfKey } from '../decode/describe-value.js';
import { childPointer } from '../decode/json-pointer.js';
import { isOneTemplate } from '../decode/one-template.js';

const ONE_TEMPLATE_HINT =
  ' A text passes for an arg of another type only when it is exactly one {{ }}.';
/** At most this number of allowed values stands in one message. */
const MOST_LISTED_VALUES = 20;

const TYPE_WORDS: { readonly [name: string]: string } = {
  string: 'a string',
  number: 'a number',
  integer: 'an integer',
  boolean: 'a boolean',
  null: 'null',
  array: 'an array',
  object: 'an object',
};

type Primitive = string | number | boolean | null;

/** The args of one source or step, with their place. */
export type WrittenArgs = {
  /** `undefined` for a source or a step with no key `args`. */
  args: PlainObject | undefined;
  /** The JSON Pointer of the key `args`. */
  pointer: string;
  /** The words for the source or the step in a message, such as `step "request"`. */
  owner: string;
};

/** The place of one value of the args. */
type ValuePlace = {
  /** The JSON Pointer of the value in the document. */
  pointer: string;
  /** The JSON Pointer of the value that starts at its arg. The arg itself has the empty text. */
  pointerInArg: string;
  /** The words for the arg, such as `arg "notify" of step "request"`. */
  argWords: string;
};

function hasType(value: unknown, typeName: string): boolean {
  switch (typeName) {
    case 'string':
      return typeof value === 'string';
    case 'number':
      return typeof value === 'number';
    case 'integer':
      return Number.isInteger(value);
    case 'boolean':
      return typeof value === 'boolean';
    case 'null':
      return value === null;
    case 'array':
      return Array.isArray(value);
    default:
      return isPlainObject(value);
  }
}

/** The names of the keyword `type`, or `undefined` for a form that the function does not read. */
function typeNamesOf(schema: PlainObject): readonly string[] | undefined {
  const type = valueOfKey(schema, 'type');
  const names: readonly unknown[] = Array.isArray(type) ? type : [type];
  const isKnownName = (name: unknown): name is string => {
    return typeof name === 'string' && Object.hasOwn(TYPE_WORDS, name);
  };
  return names.length > 0 && names.every(isKnownName) ? names : undefined;
}

function isPrimitive(value: unknown): value is Primitive {
  return value === null || ['string', 'number', 'boolean'].includes(typeof value);
}

/** The values of the keyword `enum`, or `undefined` for a form that the function does not read. */
function allowedValuesOf(schema: PlainObject): readonly Primitive[] | undefined {
  const allowedValues = valueOfKey(schema, 'enum');
  return Array.isArray(allowedValues) && allowedValues.every(isPrimitive)
    ? allowedValues
    : undefined;
}

function valueWordsOf(place: ValuePlace): string {
  return place.pointerInArg === ''
    ? place.argWords
    : `value at ${quoteText(place.pointerInArg)} in ${place.argWords}`;
}

function childPlace(place: ValuePlace, key: string | number): ValuePlace {
  return {
    pointer: childPointer(place.pointer, key),
    pointerInArg: childPointer(place.pointerInArg, key),
    argWords: place.argWords,
  };
}

function reportWrongArg(
  code: 'INVALID_TYPE' | 'INVALID_VALUE',
  value: unknown,
  place: ValuePlace,
  expectedOf: () => string,
  context: DecodeContext,
): void {
  if (countInFullList(context)) {
    return;
  }
  const namedPlace = { pointer: place.pointer, name: valueWordsOf(place) };
  const hint = templateHint(value, ONE_TEMPLATE_HINT);
  reportWrongValue(context, code, namedPlace, expectedOf(), describeValue(value), hint);
}

function listedValues(allowedValues: readonly Primitive[]): string {
  const listed = allowedValues.slice(0, MOST_LISTED_VALUES).map((value) => {
    return typeof value === 'string' ? quoteText(value) : String(value);
  });
  const moreCount = allowedValues.length - listed.length;
  return moreCount === 0 ? listed.join(', ') : `${listed.join(', ')}, and ${moreCount} more`;
}

function checkKeys(
  object: PlainObject,
  schema: PlainObject,
  objectPointer: string,
  ownerOf: () => string,
  placeOfKey: (key: string) => ValuePlace,
  isArgs: boolean,
  context: DecodeContext,
): void {
  const writtenProperties = valueOfKey(schema, 'properties');
  const properties = isPlainObject(writtenProperties) ? writtenProperties : undefined;
  const otherKeys = valueOfKey(schema, 'additionalProperties');
  // In JSON Schema an object takes every other key unless the schema says `false`. For the args
  // themselves, a schema with `properties` is a closed list unless it says `true`.
  const takesNoOtherKey =
    otherKeys === false || (isArgs && properties !== undefined && otherKeys !== true);
  for (const key of Object.keys(object)) {
    if (properties !== undefined && Object.hasOwn(properties, key)) {
      const schemaOfKey = properties[key];
      if (isPlainObject(schemaOfKey)) {
        checkValue(object[key], schemaOfKey, placeOfKey(key), context);
      }
    } else if (isPlainObject(otherKeys)) {
      checkValue(object[key], otherKeys, placeOfKey(key), context);
    } else if (takesNoOtherKey) {
      reportCostlyIssue(context, 'UNKNOWN_KEY', childPointer(objectPointer, key), () => {
        const allowedKeys = Object.keys(properties ?? {});
        const allowed =
          allowedKeys.length === 0
            ? ' It allows no key.'
            : ` Allowed keys: ${allowedKeys.join(', ')}.`;
        const hint = didYouMean(key, allowedKeys);
        return `Unknown key ${quoteText(key)} on ${ownerOf()}.${allowed}${hint}`;
      });
    }
  }
  const neededKeys = valueOfKey(schema, 'required');
  for (const key of Array.isArray(neededKeys) ? neededKeys : []) {
    if (typeof key === 'string' && !Object.hasOwn(object, key) && !countInFullList(context)) {
      reportMissingKey(context, objectPointer, key, ownerOf());
    }
  }
}

function checkValue(
  value: unknown,
  schema: PlainObject,
  place: ValuePlace,
  context: DecodeContext,
): void {
  // The result of one template has its type only when the app runs.
  if (typeof value === 'string' && isOneTemplate(value)) {
    return;
  }
  const typeNames = typeNamesOf(schema);
  if (typeNames !== undefined && !typeNames.some((typeName) => hasType(value, typeName))) {
    const expectedOf = () => typeNames.map((typeName) => TYPE_WORDS[typeName]).join(' or ');
    reportWrongArg('INVALID_TYPE', value, place, expectedOf, context);
    return;
  }
  const allowedValues = allowedValuesOf(schema);
  // A text with a template gets its content when the app runs.
  const hasTemplate = typeof value === 'string' && value.includes('{{');
  if (allowedValues !== undefined && !hasTemplate && !allowedValues.includes(value as Primitive)) {
    const expectedOf = () => `one of ${listedValues(allowedValues)}`;
    reportWrongArg('INVALID_VALUE', value, place, expectedOf, context);
    return;
  }
  if (Array.isArray(value)) {
    const schemaOfItems = valueOfKey(schema, 'items');
    if (isPlainObject(schemaOfItems)) {
      value.forEach((item, index) => {
        checkValue(item, schemaOfItems, childPlace(place, index), context);
      });
    }
    return;
  }
  if (isPlainObject(value)) {
    const ownerOf = () => {
      return place.pointerInArg === '' ? valueWordsOf(place) : `the ${valueWordsOf(place)}`;
    };
    const placeOfKey = (key: string) => childPlace(place, key);
    checkKeys(value, schema, place.pointer, ownerOf, placeOfKey, false, context);
  }
}

/**
 * Checks the args of a source or of a step against the JSON Schema that the host declared for
 * the request: the name of each arg, each arg that the request needs, and the type of each
 * value that the document writes out.
 *
 * The function reads these keywords: `type`, `enum`, `properties`, `required`, `items` and
 * `additionalProperties`. It reads no other keyword, and it skips a keyword whose value has a
 * form that it does not know, such as a `type` with a name outside JSON Schema. So a host can
 * pass a schema that another tool wrote.
 *
 * For a schema with `properties`, the name of an arg is one of its keys, unless
 * `additionalProperties` is `true` or a schema. An object inside an arg takes every other key
 * unless its schema has `additionalProperties: false`, as in JSON Schema.
 *
 * A text that is exactly one `{{ }}` passes for every type. A text with a `{{ }}` and other
 * characters is a string, and `enum` does not check it.
 *
 * @param written - The args and their place.
 * @param schema - The JSON Schema of the args of the request.
 * @param context - The state of the call.
 * @example
 * const schema = { type: 'object', properties: { id: { type: 'string' } }, required: ['id'] };
 * checkArgs({ args: { idd: 1 }, pointer: '/sources/customer/args', owner }, schema, context);
 * // Two issues: the unknown key "idd" and the missing key "id".
 */
export function checkArgs(written: WrittenArgs, schema: PlainObject, context: DecodeContext): void {
  const { pointer, owner } = written;
  const ownerOf = () => `the args of ${owner}`;
  const placeOfKey = (key: string): ValuePlace => ({
    pointer: childPointer(pointer, key),
    pointerInArg: '',
    argWords: `arg ${quoteText(key)} of ${owner}`,
  });
  checkKeys(written.args ?? {}, schema, pointer, ownerOf, placeOfKey, true, context);
}
