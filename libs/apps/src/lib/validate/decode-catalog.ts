import type { AppCatalog, AppCatalogEntry, AppPropShape } from '../catalog/app-catalog.js';
import type { DecodeContext, Decoder, ObjectRules, Place } from '../decode/decoders.js';
import {
  arrayOf,
  countInFullList,
  decodeBoolean,
  decodeEntries,
  decodeKeys,
  decodeString,
  didYouMean,
  mapOf,
  newDecodeContext,
  oneOf,
  optional,
  rejectType,
  rejectValue,
  reportedIssues,
  reportWrongValue,
  required,
} from '../decode/decoders.js';
import {
  describeValue,
  isPlainObject,
  LONGEST_QUOTED_TEXT,
  quoteText,
} from '../decode/describe-value.js';
import { childPointer } from '../decode/json-pointer.js';
import type { AppWidgetKind } from '../format/app-widget.js';
import type { AppResult } from '../issues/app-issue.js';
import type { NamedShapes } from './check-shape.js';
import { SHAPE_REFERENCE_START, shapeNameOf } from './check-shape.js';

type TypeName = Extract<NonNullable<AppPropShape['type']>, string>;
type Constant = NonNullable<AppPropShape['enum']>[number];
type ShapeReference = NonNullable<AppPropShape['$ref']>;
type Format = NonNullable<AppPropShape['format']>;
type ShapesByName = { [name: string]: AppPropShape };

/** The rule of a name that an entry gives to a prop, to an event or to a shape. */
type NameRule = {
  fits: (name: string) => boolean;
  /** The words for an allowed name. */
  expected: string;
  /** A sentence that starts with a space, or the empty text. */
  hintOf: (name: string) => string;
};

const CATALOG_PLACE: Place = { pointer: '', name: 'catalog' };
const SHAPE_OWNER = 'a shape';
const WIDGET_KINDS: readonly AppWidgetKind[] = ['input', 'action', 'display', 'layout'];
const TYPE_NAMES: readonly TypeName[] = [
  'string',
  'number',
  'integer',
  'boolean',
  'array',
  'object',
  'null',
];

const FORMATS: readonly Format[] = ['image-url', 'link-url'];

const SHAPE_NAME_PATTERN = /^[A-Za-z0-9_.-]+$/;
const SHAPE_NAME_CHARACTERS = 'A-Z, a-z, 0-9, "_", "." and "-"';
const REFERENCE_WORDS = '"#/$defs/<name>" with the name of a shape of the entry';
const BOOLEAN_HINT = ' A shape is always an object, and {} allows every value.';

/** A document writes a state suffix after a dot, so a name with a dot has two meanings. */
const nameWithNoDot: NameRule = {
  fits: (name) => name !== '' && !name.includes('.'),
  expected: 'a name that is not empty and has no dot',
  hintOf: (name) => (name.includes('.') ? ' A dot starts a state suffix.' : ''),
};

/** No character of such a name needs an escape in a `$ref`. */
const nameOfNamedShape: NameRule = {
  fits: (name) => SHAPE_NAME_PATTERN.test(name),
  expected: `a name that is not empty and has only the characters ${SHAPE_NAME_CHARACTERS}`,
  hintOf: () => '',
};

/** A text that is equal for two values with the same keys and values, in any order of the keys. */
function textWithSortedKeys(value: unknown): string {
  if (Array.isArray(value)) {
    return `[${value.map((item) => textWithSortedKeys(item)).join(',')}]`;
  }
  if (isPlainObject(value)) {
    const entries = Object.keys(value)
      .sort()
      .map((key) => `${JSON.stringify(key)}:${textWithSortedKeys(value[key])}`);
    return `{${entries.join(',')}}`;
  }
  return JSON.stringify(value);
}

/**
 * Makes a decoder for a list that has no item two times.
 *
 * @param noun - The word for one item in a message.
 * @param decodeItem - The decoder of one item.
 * @param identityOf - Gives the value that two equal items share. The default is the item.
 * @returns A decoder that reports the second and each later copy of an item at its index.
 */
function listWithNoRepeatedItem<Item>(
  noun: string,
  decodeItem: Decoder<Item>,
  identityOf: (item: Item) => unknown = (item) => item,
): Decoder<Item[]> {
  const decodeList = arrayOf(noun, decodeItem);
  return (input, place, context) => {
    const items = decodeList(input, place, context);
    if (items === undefined) {
      return undefined;
    }
    const firstIndexes = new Map<unknown, number>();
    let hasRepeatedItem = false;
    for (let index = 0; index < items.length; index += 1) {
      const item = items[index];
      const identity = identityOf(item);
      const firstIndex = firstIndexes.get(identity);
      if (firstIndex === undefined) {
        firstIndexes.set(identity, index);
        continue;
      }
      hasRepeatedItem = true;
      const itemPlace = {
        pointer: childPointer(place.pointer, index),
        name: `${noun} at index ${index}`,
      };
      const got = isPlainObject(item) ? `the ${noun} at index ${firstIndex}` : describeValue(item);
      const expected = 'each item one time';
      reportWrongValue(context, 'INVALID_VALUE', itemPlace, expected, `${got} a second time`);
    }
    return hasRepeatedItem ? undefined : items;
  };
}

/** Adds the rule that a list is not empty. */
function withOneItemOrMore<Item>(decodeList: Decoder<Item[]>): Decoder<Item[]> {
  return (input, place, context) => {
    if (Array.isArray(input) && input.length === 0) {
      return rejectValue(context, place, 'a list with one item or more', input);
    }
    return decodeList(input, place, context);
  };
}

function decodeName(rule: NameRule): Decoder<string> {
  return (input, place, context) => {
    if (typeof input !== 'string') {
      return rejectType(context, place, 'a string', input);
    }
    return rule.fits(input)
      ? input
      : rejectValue(context, place, rule.expected, input, rule.hintOf(input));
  };
}

/** Reads the name of an event of a widget: a text that is not empty and has no dot. */
export const decodeEventName = decodeName(nameWithNoDot);

const decodeTypeName = oneOf(TYPE_NAMES);
const decodeTypeNames = withOneItemOrMore(listWithNoRepeatedItem('type name', decodeTypeName));

const decodeType: Decoder<TypeName | TypeName[]> = (input, place, context) => {
  if (typeof input === 'string') {
    return decodeTypeName(input, place, context);
  }
  if (Array.isArray(input)) {
    return decodeTypeNames(input, place, context);
  }
  return rejectType(context, place, 'a type name or a list of type names', input);
};

const decodeConstant: Decoder<Constant> = (input, place, context) => {
  if (input === null || typeof input === 'string' || typeof input === 'boolean') {
    return input;
  }
  if (typeof input === 'number' && Number.isFinite(input)) {
    return input;
  }
  return rejectType(context, place, 'a string, a number, a boolean or null', input);
};

const decodeCount: Decoder<number> = (input, place, context) => {
  const expected = 'a whole number of 0 or more';
  if (typeof input !== 'number') {
    return rejectType(context, place, expected, input);
  }
  return Number.isInteger(input) && input >= 0
    ? input
    : rejectValue(context, place, expected, input);
};

const decodeLimit: Decoder<number> = (input, place, context) => {
  return typeof input === 'number' && Number.isFinite(input)
    ? input
    : rejectType(context, place, 'a finite number', input);
};

const decodePattern: Decoder<string> = (input, place, context) => {
  const expected = 'a regular expression that is valid with the flag "u"';
  if (typeof input !== 'string') {
    return rejectType(context, place, expected, input);
  }
  try {
    // The flag `u` is the rule of JSON Schema, and the check of a value uses it too.
    new RegExp(input, 'u');
  } catch {
    return rejectValue(context, place, expected, input);
  }
  return input;
};

function isShapeReference(text: string): text is ShapeReference {
  return text.startsWith(SHAPE_REFERENCE_START);
}

/** Checks the form of a `$ref`. The check of an entry looks for the named shape later. */
const decodeShapeReference: Decoder<ShapeReference> = (input, place, context) => {
  if (typeof input !== 'string') {
    return rejectType(context, place, REFERENCE_WORDS, input);
  }
  if (isShapeReference(input)) {
    const nameHint = ` A name has only the characters ${SHAPE_NAME_CHARACTERS}.`;
    return SHAPE_NAME_PATTERN.test(shapeNameOf(input))
      ? input
      : rejectValue(context, place, REFERENCE_WORDS, input, nameHint);
  }
  // A message quotes a longer text only in part.
  const isNameAlone = input.length <= LONGEST_QUOTED_TEXT && SHAPE_NAME_PATTERN.test(input);
  const hint = isNameAlone ? ` Write ${JSON.stringify(`${SHAPE_REFERENCE_START}${input}`)}.` : '';
  return rejectValue(context, place, REFERENCE_WORDS, input, hint);
};

const decodeRuleOfOtherKeys: Decoder<boolean | AppPropShape> = (input, place, context) => {
  if (typeof input === 'boolean') {
    return input;
  }
  return isPlainObject(input)
    ? decodeKeys(input, place, context, SHAPE_OWNER, shapeRules)
    : rejectType(context, place, 'a boolean or a shape object', input);
};

const shapeRules: ObjectRules<AppPropShape> = {
  shape: {
    type: optional(decodeType),
    enum: optional(withOneItemOrMore(listWithNoRepeatedItem('allowed value', decodeConstant))),
    const: optional(decodeConstant),
    anyOf: optional(
      withOneItemOrMore(listWithNoRepeatedItem('shape', decodeShape, textWithSortedKeys)),
    ),
    $ref: optional(decodeShapeReference),
    minLength: optional(decodeCount),
    maxLength: optional(decodeCount),
    pattern: optional(decodePattern),
    format: optional(oneOf(FORMATS)),
    minimum: optional(decodeLimit),
    maximum: optional(decodeLimit),
    exclusiveMinimum: optional(decodeLimit),
    exclusiveMaximum: optional(decodeLimit),
    items: optional(decodeShape),
    minItems: optional(decodeCount),
    maxItems: optional(decodeCount),
    properties: optional(mapOf('key', decodeShape)),
    required: optional(listWithNoRepeatedItem('key name', decodeString)),
    additionalProperties: optional(decodeRuleOfOtherKeys),
    minProperties: optional(decodeCount),
    maxProperties: optional(decodeCount),
  },
};

function decodeShape(
  input: unknown,
  place: Place,
  context: DecodeContext,
): AppPropShape | undefined {
  if (isPlainObject(input)) {
    return decodeKeys(input, place, context, SHAPE_OWNER, shapeRules);
  }
  const hint = typeof input === 'boolean' ? BOOLEAN_HINT : '';
  return rejectType(context, place, 'a shape object', input, hint);
}

/**
 * Makes a decoder for a map from a name to a shape.
 *
 * @param noun - The word for one entry in a message, such as `prop`.
 * @param nameRule - The rule of each name of the map.
 * @returns A decoder that reports a wrong name at its key, and does not read the shape of it.
 */
function shapesByName(noun: string, nameRule: NameRule): Decoder<ShapesByName> {
  const rejectName = (name: string): Decoder<AppPropShape> => {
    return (_input, place, context) => {
      const namePlace = { pointer: place.pointer, name: `name of a ${noun}` };
      return rejectValue(context, namePlace, nameRule.expected, name, nameRule.hintOf(name));
    };
  };
  const decoderOf = (name: string): Decoder<AppPropShape> => {
    return nameRule.fits(name) ? decodeShape : rejectName(name);
  };
  return (input, place, context) => {
    return isPlainObject(input)
      ? decodeEntries(input, place, context, noun, decoderOf)
      : rejectType(context, place, 'an object', input);
  };
}

const decodePropNames = listWithNoRepeatedItem('prop name', decodeString);

const entryRules: ObjectRules<AppCatalogEntry> = {
  shape: {
    kind: required(oneOf(WIDGET_KINDS)),
    events: required(listWithNoRepeatedItem('event', decodeEventName)),
    props: optional(shapesByName('prop', nameWithNoDot)),
    required: optional(decodePropNames),
    dependentRequired: optional(mapOf('needed props of', decodePropNames)),
    defaultValue: optional(decodeShape),
    dateTime: optional(oneOf(['value', 'range', 'ranges'])),
    sensitive: optional(decodeBoolean),
    minChildren: optional(decodeCount),
    maxChildren: optional(decodeCount),
    $defs: optional(shapesByName('shape', nameOfNamedShape)),
  },
};

/**
 * Gives the shapes that stand directly inside a shape. A shape that a `$ref` names is not one of
 * them.
 *
 * @param shape - The shape.
 * @param pointer - The JSON Pointer of the shape.
 * @returns Each inner shape with its JSON Pointer.
 */
export function innerShapesOf(
  shape: AppPropShape,
  pointer: string,
): { shape: AppPropShape; pointer: string }[] {
  const innerShapes: { shape: AppPropShape; pointer: string }[] = [];
  const branchesPointer = childPointer(pointer, 'anyOf');
  (shape.anyOf ?? []).forEach((branch, index) => {
    innerShapes.push({ shape: branch, pointer: childPointer(branchesPointer, index) });
  });
  if (shape.items !== undefined) {
    innerShapes.push({ shape: shape.items, pointer: childPointer(pointer, 'items') });
  }
  const properties = shape.properties ?? {};
  const propertiesPointer = childPointer(pointer, 'properties');
  for (const key of Object.keys(properties)) {
    innerShapes.push({ shape: properties[key], pointer: childPointer(propertiesPointer, key) });
  }
  if (typeof shape.additionalProperties === 'object') {
    const otherKeysPointer = childPointer(pointer, 'additionalProperties');
    innerShapes.push({ shape: shape.additionalProperties, pointer: otherKeysPointer });
  }
  return innerShapes;
}

/**
 * Reports a `format` on a shape that allows a list or an object, or that does not name the type of
 * a text. No rule would check the addresses inside such a value, and the host would not know it.
 */
function reportFormatOfOtherType(
  shape: AppPropShape,
  pointer: string,
  context: DecodeContext,
): void {
  if (shape.format === undefined) {
    return;
  }
  const types = typeof shape.type === 'string' ? [shape.type] : (shape.type ?? []);
  const isText = types.includes('string') && !types.includes('array') && !types.includes('object');
  if (isText || countInFullList(context)) {
    return;
  }
  const place = { pointer: childPointer(pointer, 'format'), name: '"format" on a shape' };
  const expected =
    'it only on a shape with the type "string", and with no type "array" and no type "object" beside it';
  const names = types.map((name) => JSON.stringify(name)).join(', ');
  const wordsOfTypes = `the ${types.length === 1 ? 'type' : 'types'} ${names}`;
  const got = types.length === 0 ? 'a shape with no "type"' : wordsOfTypes;
  const hint =
    ' Write the format on the shape of the text itself, such as the shape in "items", the shape of a key, or one branch of "anyOf".';
  reportWrongValue(context, 'INVALID_VALUE', place, expected, got, hint);
}

/**
 * Checks the rules of a shape that need more than one key, at every depth: a `$ref` names a shape
 * of the entry, and a `format` stands on a text.
 */
function checkShape(
  shape: AppPropShape,
  pointer: string,
  namedShapes: NamedShapes,
  context: DecodeContext,
): void {
  reportFormatOfOtherType(shape, pointer, context);
  const reference = shape.$ref;
  const isMissing = reference !== undefined && !Object.hasOwn(namedShapes, shapeNameOf(reference));
  // The hint compares the name with every shape. So a full list only counts the issue.
  if (isMissing && !countInFullList(context)) {
    const place = { pointer: childPointer(pointer, '$ref'), name: 'value of "$ref" on a shape' };
    const expected = 'the name of a shape in "$defs" of the entry';
    const hint = didYouMean(shapeNameOf(reference), Object.keys(namedShapes));
    reportWrongValue(context, 'INVALID_VALUE', place, expected, describeValue(reference), hint);
  }
  for (const inner of innerShapesOf(shape, pointer)) {
    checkShape(inner.shape, inner.pointer, namedShapes, context);
  }
}

function checkEachShape(
  shapes: NamedShapes,
  pointer: string,
  namedShapes: NamedShapes,
  context: DecodeContext,
): void {
  for (const name of Object.keys(shapes)) {
    checkShape(shapes[name], childPointer(pointer, name), namedShapes, context);
  }
}

/**
 * The names of the shapes that a check reads for the same value as a shape: the name of its
 * `$ref`, and the names of each branch of its `anyOf`.
 */
function namesReadForTheSameValue(shape: AppPropShape, names: string[] = []): string[] {
  if (shape.$ref !== undefined) {
    names.push(shapeNameOf(shape.$ref));
  }
  for (const branch of shape.anyOf ?? []) {
    namesReadForTheSameValue(branch, names);
  }
  return names;
}

/**
 * Finds the named shapes that no check of a value can finish. Such a shape leads back to itself
 * through `$ref` and `anyOf` alone, or it leads to a shape that does.
 *
 * A shape has an end when each shape that it reads for the same value has an end. The function
 * starts at the shapes that read no other shape, and goes on to the shapes that wait for them.
 */
function shapesWithNoEnd(namedShapes: NamedShapes): Set<string> {
  const names = Object.keys(namedShapes);
  const openCountOf = new Map<string, number>();
  const waitingNamesOf = new Map<string, string[]>();
  const namesWithEnd: string[] = [];
  for (const name of names) {
    const readNames = namesReadForTheSameValue(namedShapes[name]).filter((readName) => {
      return Object.hasOwn(namedShapes, readName);
    });
    openCountOf.set(name, readNames.length);
    if (readNames.length === 0) {
      namesWithEnd.push(name);
    }
    for (const readName of readNames) {
      waitingNamesOf.set(readName, [...(waitingNamesOf.get(readName) ?? []), name]);
    }
  }
  const namesWithNoEnd = new Set(names);
  // The list grows inside the loop.
  for (let index = 0; index < namesWithEnd.length; index += 1) {
    const name = namesWithEnd[index];
    namesWithNoEnd.delete(name);
    for (const waitingName of waitingNamesOf.get(name) ?? []) {
      const openCount = (openCountOf.get(waitingName) ?? 0) - 1;
      openCountOf.set(waitingName, openCount);
      if (openCount === 0) {
        namesWithEnd.push(waitingName);
      }
    }
  }
  return namesWithNoEnd;
}

function reportShapesWithNoEnd(
  namedShapes: NamedShapes,
  pointer: string,
  context: DecodeContext,
): void {
  const namesWithNoEnd = shapesWithNoEnd(namedShapes);
  for (const name of Object.keys(namedShapes)) {
    if (!namesWithNoEnd.has(name)) {
      continue;
    }
    const place = { pointer: childPointer(pointer, name), name: `shape ${quoteText(name)}` };
    const expected = 'a shape that does not lead back to itself through "$ref" and "anyOf" alone';
    const got = 'one that does, or one that leads to such a shape';
    const hint = ' No value can be checked against it.';
    reportWrongValue(context, 'INVALID_VALUE', place, expected, got, hint);
  }
}

function reportUnknownProp(
  name: string,
  place: Place,
  props: NamedShapes,
  context: DecodeContext,
): void {
  // The hint compares the name with every prop. So a full list only counts the issue.
  if (Object.hasOwn(props, name) || countInFullList(context)) {
    return;
  }
  const expected = 'the name of a prop of the entry';
  const hint = didYouMean(name, Object.keys(props));
  reportWrongValue(context, 'INVALID_VALUE', place, expected, describeValue(name), hint);
}

function reportUnknownProps(
  names: readonly string[],
  listPointer: string,
  props: NamedShapes,
  context: DecodeContext,
): void {
  names.forEach((name, index) => {
    const place = {
      pointer: childPointer(listPointer, index),
      name: `prop name at index ${index}`,
    };
    reportUnknownProp(name, place, props, context);
  });
}

/** Reports a key that says something about a widget of another kind, so that no rule reads it. */
function reportKeyOfOtherKind(
  entry: AppCatalogEntry,
  key: keyof AppCatalogEntry,
  kindOfKey: AppWidgetKind,
  entryPlace: Place,
  context: DecodeContext,
): void {
  if (entry[key] === undefined || entry.kind === kindOfKey) {
    return;
  }
  const place = {
    pointer: childPointer(entryPlace.pointer, key),
    name: `key ${quoteText(key)} on ${entryPlace.name}`,
  };
  const expected = `it only on an entry of the kind ${quoteText(kindOfKey)}`;
  const got = `the kind ${quoteText(entry.kind)}`;
  reportWrongValue(context, 'INVALID_VALUE', place, expected, got);
}

/** Reports a pair of numbers that no list of children fits, except the empty one. */
function checkNumbersOfChildren(
  { minChildren, maxChildren }: AppCatalogEntry,
  entryPlace: Place,
  context: DecodeContext,
): void {
  if (minChildren === undefined || maxChildren === undefined || minChildren <= maxChildren) {
    return;
  }
  const place = {
    pointer: childPointer(entryPlace.pointer, 'minChildren'),
    name: `value of "minChildren" on ${entryPlace.name}`,
  };
  const expected = `at most ${maxChildren}, the value of "maxChildren"`;
  reportWrongValue(context, 'INVALID_VALUE', place, expected, describeValue(minChildren));
}

/** The rules between two keys of an entry. They run on an entry whose keys have no issue. */
function checkEntry(entry: AppCatalogEntry, entryPlace: Place, context: DecodeContext): void {
  const entryPointer = entryPlace.pointer;
  const namedShapes = entry.$defs ?? {};
  const props = entry.props;
  // An entry with no `props` says nothing about its props, so every prop name is allowed.
  if (props !== undefined) {
    const propsPointer = childPointer(entryPointer, 'props');
    checkEachShape(props, propsPointer, namedShapes, context);
    const requiredPointer = childPointer(entryPointer, 'required');
    reportUnknownProps(entry.required ?? [], requiredPointer, props, context);
    const neededPropsOf = entry.dependentRequired ?? {};
    const neededPropsPointer = childPointer(entryPointer, 'dependentRequired');
    for (const name of Object.keys(neededPropsOf)) {
      const listPointer = childPointer(neededPropsPointer, name);
      reportUnknownProp(name, { pointer: listPointer, name: 'name of a prop' }, props, context);
      reportUnknownProps(neededPropsOf[name], listPointer, props, context);
    }
  }
  reportKeyOfOtherKind(entry, 'defaultValue', 'input', entryPlace, context);
  if (entry.defaultValue !== undefined) {
    const defaultValuePointer = childPointer(entryPointer, 'defaultValue');
    checkShape(entry.defaultValue, defaultValuePointer, namedShapes, context);
  }
  reportKeyOfOtherKind(entry, 'dateTime', 'input', entryPlace, context);
  reportKeyOfOtherKind(entry, 'sensitive', 'input', entryPlace, context);
  reportKeyOfOtherKind(entry, 'minChildren', 'layout', entryPlace, context);
  reportKeyOfOtherKind(entry, 'maxChildren', 'layout', entryPlace, context);
  checkNumbersOfChildren(entry, entryPlace, context);
  const namedShapesPointer = childPointer(entryPointer, '$defs');
  checkEachShape(namedShapes, namedShapesPointer, namedShapes, context);
  reportShapesWithNoEnd(namedShapes, namedShapesPointer, context);
}

const decodeEntry: Decoder<AppCatalogEntry> = (input, place, context) => {
  if (!isPlainObject(input)) {
    return rejectType(context, place, 'a catalog entry object', input);
  }
  const entry = decodeKeys(input, place, context, place.name, entryRules);
  if (entry === undefined) {
    return undefined;
  }
  const issueCountAtStart = context.issueCount;
  checkEntry(entry, place, context);
  return context.issueCount === issueCountAtStart ? entry : undefined;
};

const decodeCatalogEntries = mapOf('catalog entry', decodeEntry);

/**
 * Checks a value against the rules of a catalog.
 *
 * TypeScript checks only a part of these rules, and a catalog can come from a JSON text. The
 * function checks the form of each entry and of each shape, and these rules:
 *
 * - A list of `type`, `enum` or `anyOf` has one item or more, and no item two times.
 * - A shape is always an object.
 * - A count such as `minLength` is a whole number of 0 or more.
 * - A `pattern` is a regular expression that is valid with the flag `u`.
 * - The name of a prop and of an event has no dot. The name of a shape in `$defs` has only the
 *   characters `A-Z`, `a-z`, `0-9`, `_`, `.` and `-`.
 * - A `$ref` names a shape in `$defs` of the same entry.
 * - A `format` stands on a shape with the type `string`, and with no type `array` and no type
 *   `object` beside it.
 * - `required` and each list of `dependentRequired` name a prop of the entry one time, when the
 *   entry has `props`.
 * - Only an entry of the kind `input` has `defaultValue`, `dateTime` and `sensitive`. Only one of
 *   the kind `layout` has `minChildren` and `maxChildren`, and `minChildren` is not above
 *   `maxChildren`.
 * - No shape leads back to itself through `$ref` and `anyOf` alone. A check of a value against
 *   such a shape never ends.
 *
 * The function reads the value and never changes it. It has the limits of the decoder of a
 * document for the size of the value and for the number of the issues.
 *
 * @param catalog - The value to check.
 * @returns A copy of the catalog with `ok: true`, or the issues with `ok: false`. The path of an
 * issue is a JSON Pointer that starts at the catalog.
 * @example
 * const result = decodeCatalog({ divider: { kind: 'display', events: [], props: {} } });
 * // { ok: true, value: { divider: { kind: 'display', events: [], props: {} } }, issues: [] }
 */
export function decodeCatalog(catalog: unknown): AppResult<AppCatalog> {
  const context = newDecodeContext();
  const value = decodeCatalogEntries(catalog, CATALOG_PLACE, context);
  const issues = reportedIssues(context, 'check of the catalog');
  return value === undefined ? { ok: false, issues } : { ok: true, value, issues };
}
