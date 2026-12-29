import type { DecodeContext } from '../decode/decoders.js';
import {
  countInFullList,
  didYouMean,
  missingKeyMessage,
  reportCostlyIssue,
  reportIssue,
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
/** With one of these keywords, a schema can declare more keys than the ones of `properties`. */
const KEYWORDS_WITH_MORE_KEYS: readonly string[] = [
  '$ref',
  '$dynamicRef',
  'allOf',
  'anyOf',
  'oneOf',
  'if',
  'dependentSchemas',
  'dependencies',
];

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

/** What the check reads from the lists and the maps of one schema. */
export type ListsOfSchema = {
  /**
   * The values of `enum`. `undefined` for a schema with no `enum`, or with a form of it that the
   * check does not read.
   */
  allowedValues: ReadonlySet<unknown> | undefined;
  /** The names in `required`. */
  neededKeys: ReadonlySet<string>;
  /** `true` for a schema with a pattern in `patternProperties`. */
  hasPatterns: boolean;
};

/** What the check of the args reads and writes in one call. */
export type ArgsRules = {
  /** It holds the list of the issues. */
  context: DecodeContext;
  /**
   * The lists of each schema that the call has used. A document can hold many values for one
   * schema with long lists, so the call reads each list one time.
   */
  listsOfSchemas: Map<PlainObject, ListsOfSchema>;
};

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
  /** Builds the words for the arg, such as `arg "notify" of step "request"`. */
  argWordsOf: () => string;
  /**
   * `true` for a value that an expression writes out. Its parts have no place of their own in
   * the document, and a `{{ }}` in one of its texts is text.
   */
  isInExpression: boolean;
};

/** The place of an object whose keys the check reads. */
type KeysPlace = {
  /** Builds the words for the object in a message. */
  ownerOf: () => string;
  placeOfKey: (key: string) => ValuePlace;
  /** `true` for the args themselves, and `false` for an object inside an arg. */
  isArgs: boolean;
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

function listsOf(schema: PlainObject, { listsOfSchemas }: ArgsRules): ListsOfSchema {
  const knownLists = listsOfSchemas.get(schema);
  if (knownLists !== undefined) {
    return knownLists;
  }
  const values = valueOfKey(schema, 'enum');
  const isReadable = Array.isArray(values) && values.every(isPrimitive);
  const names = valueOfKey(schema, 'required');
  const neededKeys: unknown[] = Array.isArray(names) ? names : [];
  const patterns = valueOfKey(schema, 'patternProperties');
  const lists: ListsOfSchema = {
    allowedValues: isReadable ? new Set(values) : undefined,
    neededKeys: new Set(neededKeys.filter((name) => typeof name === 'string')),
    hasPatterns: isPlainObject(patterns) && Object.keys(patterns).length > 0,
  };
  listsOfSchemas.set(schema, lists);
  return lists;
}

function valueWordsOf(place: ValuePlace): string {
  return place.pointerInArg === ''
    ? place.argWordsOf()
    : `value at ${quoteText(place.pointerInArg)} in ${place.argWordsOf()}`;
}

function childPlace(place: ValuePlace, key: string | number): ValuePlace {
  return {
    pointer: place.isInExpression ? place.pointer : childPointer(place.pointer, key),
    pointerInArg: childPointer(place.pointerInArg, key),
    argWordsOf: place.argWordsOf,
    isInExpression: place.isInExpression,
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
  const hint = place.isInExpression ? '' : templateHint(value, ONE_TEMPLATE_HINT);
  reportWrongValue(context, code, namedPlace, expectedOf(), describeValue(value), hint);
}

/** The words for the values of an `enum` in a message. */
function describeAllowedValues(allowedValues: ReadonlySet<unknown>): string {
  if (allowedValues.size === 0) {
    return 'no value, because the "enum" of its schema is empty';
  }
  const listed = [...allowedValues].slice(0, MOST_LISTED_VALUES).map((value) => {
    return typeof value === 'string' ? quoteText(value) : String(value);
  });
  const moreCount = allowedValues.size - listed.length;
  const more = moreCount === 0 ? '' : `, and ${moreCount} more`;
  return `one of ${listed.join(', ')}${more}`;
}

/**
 * Says if a schema can declare args that its key `properties` does not have.
 *
 * @param schema - The schema of the args.
 * @returns `true` for a schema with a keyword such as `allOf`. The function does not read
 * `additionalProperties` and `patternProperties`.
 */
export function canDeclareMoreArgs(schema: PlainObject): boolean {
  const otherArgs = valueOfKey(schema, 'unevaluatedProperties');
  return (
    (otherArgs !== undefined && otherArgs !== false) ||
    KEYWORDS_WITH_MORE_KEYS.some((keyword) => valueOfKey(schema, keyword) !== undefined)
  );
}

function checkKeys(
  object: PlainObject,
  schema: PlainObject,
  { ownerOf, placeOfKey, isArgs }: KeysPlace,
  rules: ArgsRules,
): void {
  const { context } = rules;
  const writtenProperties = valueOfKey(schema, 'properties');
  const properties = isPlainObject(writtenProperties) ? writtenProperties : undefined;
  const { neededKeys, hasPatterns } = listsOf(schema, rules);
  // `additionalProperties` is not for a key that a pattern matches, and this function tests no
  // pattern. So with patterns it accepts every other key.
  const otherKeys = hasPatterns || valueOfKey(schema, 'additionalProperties');
  // In JSON Schema an object takes every other key unless the schema says `false`. For the args
  // themselves, a schema with `properties` is a closed list unless it can declare more keys.
  const isClosedList =
    isArgs && properties !== undefined && otherKeys !== true && !canDeclareMoreArgs(schema);
  let missingCount = neededKeys.size;
  for (const key of Object.keys(object)) {
    const isNeeded = neededKeys.has(key);
    if (isNeeded) {
      missingCount -= 1;
    }
    if (properties !== undefined && Object.hasOwn(properties, key)) {
      const schemaOfKey = properties[key];
      if (isPlainObject(schemaOfKey)) {
        checkValue(object[key], schemaOfKey, placeOfKey(key), rules);
      }
    } else if (isPlainObject(otherKeys)) {
      checkValue(object[key], otherKeys, placeOfKey(key), rules);
    } else if (otherKeys === false || (isClosedList && !isNeeded)) {
      reportCostlyIssue(context, 'UNKNOWN_KEY', placeOfKey(key).pointer, () => {
        const declaredKeys = Object.keys(properties ?? {});
        // `additionalProperties: false` also refuses a key that only `required` names.
        const allowedKeys =
          otherKeys === false ? declaredKeys : [...new Set([...declaredKeys, ...neededKeys])];
        const allowed =
          allowedKeys.length === 0
            ? ' It allows no key.'
            : ` Allowed keys: ${allowedKeys.join(', ')}.`;
        const hint = didYouMean(key, allowedKeys);
        return `Unknown key ${quoteText(key)} on ${ownerOf()}.${allowed}${hint}`;
      });
    }
  }
  for (const key of neededKeys) {
    // Many objects can have a schema that needs many keys. So a full list ends the loop.
    if (missingCount === 0 || countInFullList(context, missingCount)) {
      return;
    }
    if (!Object.hasOwn(object, key)) {
      const message = missingKeyMessage(key, ownerOf());
      reportIssue(context, 'MISSING_KEY', placeOfKey(key).pointer, message);
      missingCount -= 1;
    }
  }
}

function checkValue(
  value: unknown,
  schema: PlainObject,
  place: ValuePlace,
  rules: ArgsRules,
): void {
  const { context } = rules;
  const canHoldTemplate = typeof value === 'string' && !place.isInExpression;
  // The result of one template has its type only when the app runs.
  if (canHoldTemplate && isOneTemplate(value)) {
    return;
  }
  // OpenAPI 3.0 has no type `null`. It writes `nullable: true` next to the type of the value.
  if (value === null && valueOfKey(schema, 'nullable') === true) {
    return;
  }
  const typeNames = typeNamesOf(schema);
  if (typeNames !== undefined && !typeNames.some((typeName) => hasType(value, typeName))) {
    const expectedOf = () => typeNames.map((typeName) => TYPE_WORDS[typeName]).join(' or ');
    reportWrongArg('INVALID_TYPE', value, place, expectedOf, context);
    return;
  }
  const { allowedValues } = listsOf(schema, rules);
  // A text with a template gets its content when the app runs.
  const hasTemplate = canHoldTemplate && value.includes('{{');
  if (allowedValues !== undefined && !hasTemplate && !allowedValues.has(value)) {
    const expectedOf = () => describeAllowedValues(allowedValues);
    reportWrongArg('INVALID_VALUE', value, place, expectedOf, context);
    return;
  }
  if (Array.isArray(value)) {
    const schemaOfItems = valueOfKey(schema, 'items');
    if (isPlainObject(schemaOfItems)) {
      // With `prefixItems`, the first items have schemas of their own.
      const firstSchemas = valueOfKey(schema, 'prefixItems');
      const firstIndex = Array.isArray(firstSchemas) ? firstSchemas.length : 0;
      value.forEach((item, index) => {
        if (index >= firstIndex) {
          checkValue(item, schemaOfItems, childPlace(place, index), rules);
        }
      });
    }
    return;
  }
  if (isPlainObject(value)) {
    const ownerOf = () => {
      return place.pointerInArg === '' ? valueWordsOf(place) : `the ${valueWordsOf(place)}`;
    };
    const placeOfKey = (key: string) => childPlace(place, key);
    checkKeys(value, schema, { ownerOf, placeOfKey, isArgs: false }, rules);
  }
}

/**
 * Checks one value that an expression writes out against the JSON Schema of its place, with the
 * rules of {@link checkArgs}. Each issue stands at the text that holds the expression.
 *
 * @param value - The JSON value that the expression writes out.
 * @param schema - The JSON Schema of the value.
 * @param pointer - The JSON Pointer of the text.
 * @param wordsOf - Builds the words for the value in a message.
 * @param rules - The state of the call.
 * @example
 * const wordsOf = () => 'arg "field" of the function "sumOf"';
 * checkWrittenValue(1, { type: 'string' }, '/body/0/label', wordsOf, rules);
 * // INVALID_TYPE: Invalid arg "field" of the function "sumOf": expected a string, got the
 * // number 1.
 */
export function checkWrittenValue(
  value: unknown,
  schema: PlainObject,
  pointer: string,
  wordsOf: () => string,
  rules: ArgsRules,
): void {
  const place: ValuePlace = {
    pointer,
    pointerInArg: '',
    argWordsOf: wordsOf,
    isInExpression: true,
  };
  checkValue(value, schema, place, rules);
}

/**
 * Checks the args of a source or of a step against the JSON Schema that the host declared for
 * the request: the name of each arg, each arg that the request needs, and the type of each
 * value that the document writes out.
 *
 * The function checks the rules of these keywords: `type`, `enum`, `properties`, `required`,
 * `items` and `additionalProperties`, and `nullable` of OpenAPI 3.0. It checks no rule of another
 * keyword, and it skips a keyword whose value has a form that it does not know, such as a `type`
 * with a name outside JSON Schema. So a host can pass a schema that another tool wrote.
 *
 * For a schema with `properties`, the name of an arg is one of its keys or a name in `required`,
 * unless `additionalProperties` is `true` or a schema, or another keyword can declare more args,
 * such as `allOf` or `patternProperties`. An object inside an arg takes every other key unless its
 * schema has `additionalProperties: false`, as in JSON Schema.
 *
 * A text that is exactly one `{{ }}` passes for every type. A text with a `{{ }}` and other
 * characters is a string, and `enum` does not check it.
 *
 * @param written - The args and their place.
 * @param schema - The JSON Schema of the args of the request.
 * @param rules - The state of the call.
 * @example
 * const schema = { type: 'object', properties: { id: { type: 'string' } }, required: ['id'] };
 * checkArgs({ args: { idd: 1 }, pointer: '/sources/customer/args', owner }, schema, rules);
 * // Two issues: the unknown key "idd" and the missing key "id".
 */
export function checkArgs(written: WrittenArgs, schema: PlainObject, rules: ArgsRules): void {
  const { pointer, owner } = written;
  const ownerOf = () => `the args of ${owner}`;
  const placeOfKey = (key: string): ValuePlace => ({
    pointer: childPointer(pointer, key),
    pointerInArg: '',
    argWordsOf: () => `arg ${quoteText(key)} of ${owner}`,
    isInExpression: false,
  });
  checkKeys(written.args ?? {}, schema, { ownerOf, placeOfKey, isArgs: true }, rules);
}
