import type { AppPropShape } from '../catalog/app-catalog.js';
import { didYouMean } from '../decode/decoders.js';
import { describeValue, isPlainObject, quoteText } from '../decode/describe-value.js';
import { childPointer } from '../decode/json-pointer.js';

/** The named shapes of one catalog entry, which a shape names with `$ref`. */
export type NamedShapes = { readonly [name: string]: AppPropShape };

/** The compiled patterns of one call, by the text of the pattern. */
export type CompiledPatterns = Map<string, RegExp>;

/**
 * One reason why a value does not fit a shape. `pointer` is a JSON Pointer that starts at the
 * checked value. For a missing key and for an unknown key it is the pointer of the object.
 */
export type ShapeProblem =
  | {
      /** `wrongType` for a value of a JSON type that the shape does not allow. */
      cause: 'wrongType' | 'wrongValue';
      pointer: string;
      /** The words for what the shape allows, such as `a number from 1 to 12`. */
      expected: string;
      /** The words for the value, such as `the number 13`. */
      got: string;
      /** A sentence that starts with a space, or the empty text. */
      hint: string;
    }
  | { cause: 'missingKey'; pointer: string; key: string }
  | { cause: 'unknownKey'; pointer: string; key: string; allowedKeys: readonly string[] };

type TypeName = Extract<NonNullable<AppPropShape['type']>, string>;
type JsonTypeName = Exclude<TypeName, 'integer'>;
type Constant = NonNullable<AppPropShape['enum']>[number];

type Check = {
  namedShapes: NamedShapes;
  /** Takes each problem. With no function, the check stops at the first problem. */
  report: ((problem: ShapeProblem) => void) | undefined;
  patterns: CompiledPatterns;
};

type KeywordCheck = (value: unknown, shape: AppPropShape, pointer: string, check: Check) => boolean;

/** The start of every `$ref` of a shape. The name of the named shape follows it. */
export const SHAPE_REFERENCE_START = '#/$defs/';
const EMPTY_SHAPE: AppPropShape = {};

const TYPE_WORDS: { readonly [Name in TypeName]: string } = {
  string: 'a string',
  number: 'a number',
  integer: 'an integer',
  boolean: 'a boolean',
  null: 'null',
  array: 'an array',
  object: 'an object',
};

function jsonTypeOf(value: unknown): JsonTypeName {
  if (value === null) {
    return 'null';
  }
  if (Array.isArray(value)) {
    return 'array';
  }
  switch (typeof value) {
    case 'string':
      return 'string';
    case 'number':
      return 'number';
    case 'boolean':
      return 'boolean';
    default:
      return 'object';
  }
}

function jsonTypeOfName(name: TypeName): JsonTypeName {
  return name === 'integer' ? 'number' : name;
}

function typeNamesOf(type: NonNullable<AppPropShape['type']>): readonly TypeName[] {
  return typeof type === 'string' ? [type] : type;
}

/**
 * Gives the name of the shape that a `$ref` names.
 *
 * @param reference - A `$ref` that starts with `#/$defs/`.
 * @returns The text after that start.
 */
export function shapeNameOf(reference: string): string {
  return reference.slice(SHAPE_REFERENCE_START.length);
}

function namedShape(reference: string, namedShapes: NamedShapes): AppPropShape {
  const name = shapeNameOf(reference);
  // The check of a catalog refuses a reference to a name that the entry does not have.
  return Object.hasOwn(namedShapes, name) ? namedShapes[name] : EMPTY_SHAPE;
}

function countOf(count: number, noun: string): string {
  return `${count} ${count === 1 ? noun : `${noun}s`}`;
}

/** The words for the limits of a count, such as `of at least 2 items`, or the empty text. */
function countLimits(
  least: number | undefined,
  most: number | undefined,
  noun: string,
  firstWord: string,
): string {
  // A count is never below 0, so that limit says nothing.
  const hasLeast = least !== undefined && least > 0;
  if (hasLeast && most !== undefined) {
    return `${firstWord} ${least} to ${countOf(most, noun)}`;
  }
  if (hasLeast) {
    return `${firstWord} at least ${countOf(least, noun)}`;
  }
  return most === undefined ? '' : `${firstWord} at most ${countOf(most, noun)}`;
}

function textLimits(shape: AppPropShape): string {
  const lengthLimits = countLimits(shape.minLength, shape.maxLength, 'character', 'of');
  const patternLimit =
    shape.pattern === undefined ? '' : `that matches the pattern ${JSON.stringify(shape.pattern)}`;
  return [lengthLimits, patternLimit].filter((limit) => limit !== '').join(' ');
}

function numberLimits(shape: AppPropShape): string {
  const limits: string[] = [];
  const hasRange = shape.minimum !== undefined && shape.maximum !== undefined;
  if (hasRange) {
    limits.push(`from ${shape.minimum} to ${shape.maximum}`);
  } else if (shape.minimum !== undefined) {
    limits.push(`of ${shape.minimum} or more`);
  }
  if (shape.exclusiveMinimum !== undefined) {
    limits.push(`above ${shape.exclusiveMinimum}`);
  }
  if (!hasRange && shape.maximum !== undefined) {
    limits.push(`of ${shape.maximum} or less`);
  }
  if (shape.exclusiveMaximum !== undefined) {
    limits.push(`below ${shape.exclusiveMaximum}`);
  }
  return limits.join(' and ');
}

function limitsOf(shape: AppPropShape, name: TypeName): string {
  switch (name) {
    case 'string':
      return textLimits(shape);
    case 'number':
    case 'integer':
      return numberLimits(shape);
    case 'array':
      return countLimits(shape.minItems, shape.maxItems, 'item', 'of');
    case 'object':
      return countLimits(shape.minProperties, shape.maxProperties, 'key', 'with');
    default:
      return '';
  }
}

/** The words for a value of one type with the limits of the shape for that type. */
function describeType(shape: AppPropShape, name: TypeName): string {
  const limits = limitsOf(shape, name);
  return limits === '' ? TYPE_WORDS[name] : `${TYPE_WORDS[name]} ${limits}`;
}

function describeConstant(constant: Constant): string {
  return typeof constant === 'string' ? quoteText(constant) : String(constant);
}

function describeConstants(constants: readonly Constant[]): string {
  return `one of ${constants.map(describeConstant).join(', ')}`;
}

function describeBranches(
  branches: readonly AppPropShape[],
  namedShapes: NamedShapes,
  valueType: JsonTypeName,
): string {
  const words = branches.map((branch) => describeShape(branch, namedShapes, valueType));
  return [...new Set(words)].join(' or ');
}

/**
 * Gives the words for what a shape allows. The check of a catalog refuses a shape that reaches
 * itself through `$ref` and `anyOf` alone, so the function ends.
 *
 * @param shape - The shape.
 * @param namedShapes - The named shapes of the entry.
 * @param valueType - The JSON type of the checked value. A shape with no `type` is described
 * with its limits for this type.
 * @returns For example `one of "road", "satellite"` or `a string or an object`.
 */
function describeShape(
  shape: AppPropShape,
  namedShapes: NamedShapes,
  valueType: JsonTypeName,
): string {
  if (shape.const !== undefined) {
    return describeConstant(shape.const);
  }
  if (shape.enum !== undefined) {
    return describeConstants(shape.enum);
  }
  if (shape.type !== undefined) {
    const words = typeNamesOf(shape.type).map((name) => describeType(shape, name));
    return words.join(' or ');
  }
  if (shape.anyOf !== undefined) {
    return describeBranches(shape.anyOf, namedShapes, valueType);
  }
  if (shape.$ref !== undefined) {
    return describeShape(namedShape(shape.$ref, namedShapes), namedShapes, valueType);
  }
  return describeType(shape, valueType);
}

/** Says if a shape can allow some value of one JSON type. It reads no limit and no content. */
function allowsJsonType(
  shape: AppPropShape,
  jsonType: JsonTypeName,
  namedShapes: NamedShapes,
): boolean {
  if (shape.type !== undefined) {
    const hasType = typeNamesOf(shape.type).some((name) => jsonTypeOfName(name) === jsonType);
    if (!hasType) {
      return false;
    }
  }
  if (shape.const !== undefined && jsonTypeOf(shape.const) !== jsonType) {
    return false;
  }
  if (shape.enum !== undefined && !shape.enum.some((item) => jsonTypeOf(item) === jsonType)) {
    return false;
  }
  if (shape.anyOf !== undefined) {
    const hasBranch = shape.anyOf.some((branch) => allowsJsonType(branch, jsonType, namedShapes));
    if (!hasBranch) {
      return false;
    }
  }
  if (shape.$ref !== undefined) {
    return allowsJsonType(namedShape(shape.$ref, namedShapes), jsonType, namedShapes);
  }
  return true;
}

function reportWrong(
  check: Check,
  cause: 'wrongType' | 'wrongValue',
  pointer: string,
  expected: string,
  got: string,
  hint = '',
): false {
  check.report?.({ cause, pointer, expected, got, hint });
  return false;
}

const fitsType: KeywordCheck = (value, shape, pointer, check) => {
  if (shape.type === undefined) {
    return true;
  }
  const jsonType = jsonTypeOf(value);
  const names = typeNamesOf(shape.type);
  const hasJsonType = names.some((name) => jsonTypeOfName(name) === jsonType);
  // Only `integer` allows a part of the values of its JSON type.
  const isInteger = typeof value === 'number' && Number.isInteger(value);
  const fits = hasJsonType && (isInteger || names.includes(jsonType));
  if (fits) {
    return true;
  }
  const expected = describeShape(shape, check.namedShapes, jsonType);
  const cause = hasJsonType ? 'wrongValue' : 'wrongType';
  return reportWrong(check, cause, pointer, expected, describeValue(value));
};

function fitsConstantList(
  value: unknown,
  constants: readonly Constant[],
  expected: string,
  pointer: string,
  check: Check,
): boolean {
  if (constants.some((constant) => constant === value)) {
    return true;
  }
  const jsonType = jsonTypeOf(value);
  const cause = constants.some((constant) => jsonTypeOf(constant) === jsonType)
    ? 'wrongValue'
    : 'wrongType';
  const texts = constants.filter((constant): constant is string => typeof constant === 'string');
  const hint = typeof value === 'string' ? didYouMean(value, texts) : '';
  return reportWrong(check, cause, pointer, expected, describeValue(value), hint);
}

const fitsConstants: KeywordCheck = (value, shape, pointer, check) => {
  if (shape.const !== undefined) {
    const expected = describeConstant(shape.const);
    if (!fitsConstantList(value, [shape.const], expected, pointer, check)) {
      return false;
    }
  }
  if (shape.enum === undefined) {
    return true;
  }
  return fitsConstantList(value, shape.enum, describeConstants(shape.enum), pointer, check);
};

/** Counts the characters of a text as JSON Schema does: one for each Unicode code point. */
function characterCount(text: string): number {
  let count = 0;
  for (const _character of text) {
    count += 1;
  }
  return count;
}

function compiledPattern(pattern: string, patterns: CompiledPatterns): RegExp {
  let compiled = patterns.get(pattern);
  if (compiled === undefined) {
    // The flag `u` is the rule of JSON Schema: a pattern is read by Unicode code points.
    compiled = new RegExp(pattern, 'u');
    patterns.set(pattern, compiled);
  }
  return compiled;
}

const fitsText: KeywordCheck = (value, shape, pointer, check) => {
  if (typeof value !== 'string') {
    return true;
  }
  if (shape.minLength !== undefined || shape.maxLength !== undefined) {
    const count = characterCount(value);
    const isTooShort = shape.minLength !== undefined && count < shape.minLength;
    const isTooLong = shape.maxLength !== undefined && count > shape.maxLength;
    if (isTooShort || isTooLong) {
      const expected = describeType(shape, 'string');
      return reportWrong(check, 'wrongValue', pointer, expected, countOf(count, 'character'));
    }
  }
  if (shape.pattern === undefined || compiledPattern(shape.pattern, check.patterns).test(value)) {
    return true;
  }
  const expected = describeType(shape, 'string');
  return reportWrong(check, 'wrongValue', pointer, expected, describeValue(value));
};

/** `integer` when the shape allows an integer and no other number. */
function numberNameOf(shape: AppPropShape): TypeName {
  const names = shape.type === undefined ? [] : typeNamesOf(shape.type);
  return names.includes('integer') && !names.includes('number') ? 'integer' : 'number';
}

const fitsNumber: KeywordCheck = (value, shape, pointer, check) => {
  if (typeof value !== 'number') {
    return true;
  }
  const isBelow =
    (shape.minimum !== undefined && value < shape.minimum) ||
    (shape.exclusiveMinimum !== undefined && value <= shape.exclusiveMinimum);
  const isAbove =
    (shape.maximum !== undefined && value > shape.maximum) ||
    (shape.exclusiveMaximum !== undefined && value >= shape.exclusiveMaximum);
  if (!isBelow && !isAbove) {
    return true;
  }
  const expected = describeType(shape, numberNameOf(shape));
  return reportWrong(check, 'wrongValue', pointer, expected, describeValue(value));
};

const fitsList: KeywordCheck = (value, shape, pointer, check) => {
  if (!Array.isArray(value)) {
    return true;
  }
  let fits = true;
  const isTooShort = shape.minItems !== undefined && value.length < shape.minItems;
  const isTooLong = shape.maxItems !== undefined && value.length > shape.maxItems;
  if (isTooShort || isTooLong) {
    const expected = describeType(shape, 'array');
    fits = reportWrong(check, 'wrongValue', pointer, expected, describeValue(value));
  }
  if (shape.items === undefined) {
    return fits;
  }
  for (let index = 0; index < value.length && (fits || check.report !== undefined); index += 1) {
    const itemFits = fitsShapeAt(value[index], shape.items, childPointer(pointer, index), check);
    fits = fits && itemFits;
  }
  return fits;
};

function fitsKey(
  object: { [key: string]: unknown },
  key: string,
  shape: AppPropShape,
  pointer: string,
  check: Check,
): boolean {
  const properties = shape.properties ?? {};
  if (Object.hasOwn(properties, key)) {
    return fitsShapeAt(object[key], properties[key], childPointer(pointer, key), check);
  }
  const otherKeys = shape.additionalProperties;
  if (otherKeys === undefined || otherKeys === true) {
    return true;
  }
  if (otherKeys !== false) {
    return fitsShapeAt(object[key], otherKeys, childPointer(pointer, key), check);
  }
  check.report?.({
    cause: 'unknownKey',
    pointer,
    key,
    allowedKeys: Object.keys(properties),
  });
  return false;
}

const fitsObject: KeywordCheck = (value, shape, pointer, check) => {
  if (!isPlainObject(value)) {
    return true;
  }
  let fits = true;
  const keys = Object.keys(value);
  const hasTooFewKeys = shape.minProperties !== undefined && keys.length < shape.minProperties;
  const hasTooManyKeys = shape.maxProperties !== undefined && keys.length > shape.maxProperties;
  if (hasTooFewKeys || hasTooManyKeys) {
    const expected = describeType(shape, 'object');
    const got = `an object with ${countOf(keys.length, 'key')}`;
    fits = reportWrong(check, 'wrongValue', pointer, expected, got);
  }
  for (const key of keys) {
    if (!fits && check.report === undefined) {
      return false;
    }
    const keyFits = fitsKey(value, key, shape, pointer, check);
    fits = fits && keyFits;
  }
  for (const key of shape.required ?? []) {
    if (!Object.hasOwn(value, key)) {
      check.report?.({ cause: 'missingKey', pointer, key });
      fits = false;
    }
  }
  return fits;
};

const fitsSomeBranch: KeywordCheck = (value, shape, pointer, check) => {
  if (shape.anyOf === undefined) {
    return true;
  }
  const branches = shape.anyOf;
  const firstProblemOnly: Check = { ...check, report: undefined };
  if (branches.some((branch) => fitsShapeAt(value, branch, pointer, firstProblemOnly))) {
    return true;
  }
  if (check.report === undefined) {
    return false;
  }
  const jsonType = jsonTypeOf(value);
  const branchesOfType = branches.filter((branch) => {
    return allowsJsonType(branch, jsonType, check.namedShapes);
  });
  // The one branch that has the type of the value says what is wrong inside the value.
  if (branchesOfType.length === 1) {
    return fitsShapeAt(value, branchesOfType[0], pointer, check);
  }
  const expected = describeBranches(branches, check.namedShapes, jsonType);
  const cause = branchesOfType.length === 0 ? 'wrongType' : 'wrongValue';
  return reportWrong(check, cause, pointer, expected, describeValue(value));
};

const fitsReference: KeywordCheck = (value, shape, pointer, check) => {
  if (shape.$ref === undefined) {
    return true;
  }
  return fitsShapeAt(value, namedShape(shape.$ref, check.namedShapes), pointer, check);
};

/** In this order, so that a value of a wrong type gets the problem of its type and no other. */
const KEYWORD_CHECKS: readonly KeywordCheck[] = [
  fitsType,
  fitsConstants,
  fitsText,
  fitsNumber,
  fitsList,
  fitsObject,
  fitsSomeBranch,
  fitsReference,
];

/** A value gets the problems of the first group of keywords that it does not fit. */
function fitsShapeAt(value: unknown, shape: AppPropShape, pointer: string, check: Check): boolean {
  return KEYWORD_CHECKS.every((keywordCheck) => keywordCheck(value, shape, pointer, check));
}

/**
 * Says if a value fits a shape. Each keyword has its meaning of JSON Schema draft 2020-12.
 *
 * @param value - A JSON value.
 * @param shape - The shape. It must pass the check of a catalog.
 * @param namedShapes - The named shapes of the catalog entry of the shape.
 * @param patterns - The compiled patterns of the call.
 * @returns `true` when the value fits.
 */
export function fitsShape(
  value: unknown,
  shape: AppPropShape,
  namedShapes: NamedShapes,
  patterns: CompiledPatterns,
): boolean {
  return fitsShapeAt(value, shape, '', { namedShapes, report: undefined, patterns });
}

/**
 * Reports each reason why a value does not fit a shape, in the order of the value.
 *
 * A value gets the problems of the first group of keywords that it does not fit: its type, then
 * its allowed values, then its limits and its content, then `anyOf`, then `$ref`. A value that
 * fits no branch of an `anyOf` gets the problems of the one branch that has its JSON type. With
 * no such branch, or with several, it gets one problem that names all branches.
 *
 * The function keeps no list of the problems, so a large value with many problems needs no
 * memory for them.
 *
 * @param value - A JSON value.
 * @param shape - The shape. It must pass the check of a catalog.
 * @param namedShapes - The named shapes of the catalog entry of the shape.
 * @param patterns - The compiled patterns of the call.
 * @param report - Takes each problem.
 * @returns `true` when the value fits, and then `report` was not called.
 * @example
 * reportShapeProblems(0, { type: 'integer', minimum: 1 }, {}, new Map(), (problem) => {
 *   // { cause: 'wrongValue', pointer: '', expected: 'an integer of 1 or more',
 *   //   got: 'the number 0', hint: '' }
 * });
 */
export function reportShapeProblems(
  value: unknown,
  shape: AppPropShape,
  namedShapes: NamedShapes,
  patterns: CompiledPatterns,
  report: (problem: ShapeProblem) => void,
): boolean {
  return fitsShapeAt(value, shape, '', { namedShapes, report, patterns });
}
