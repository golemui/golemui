import type { AppPropShape } from '../catalog/app-catalog.js';
import { didYouMean } from '../decode/decoders.js';
import { describeValue, isPlainObject, quoteText } from '../decode/describe-value.js';
import { childPointer } from '../decode/json-pointer.js';

/** The named shapes of one catalog entry, which a shape names with `$ref`. */
export type NamedShapes = { readonly [name: string]: AppPropShape };

/** The compiled patterns of one catalog, by the text of the pattern. */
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

/** Takes a function that builds the problem, so that a caller can count a problem only. */
export type ReportShapeProblem = (problemOf: () => ShapeProblem) => void;

/** The answers for a named shape, each for one value or for one JSON type. */
type KnownAnswers<Subject> = Map<AppPropShape, Map<Subject, boolean>>;

/**
 * The answers that one call keeps. Two branches of an `anyOf` can lead to the same named shape,
 * for the same value. With no memory, the work doubles at each level at which that happens.
 */
type Memory = {
  fits: KnownAnswers<unknown>;
  allowsType: KnownAnswers<JsonTypeName>;
};

type Check = {
  namedShapes: NamedShapes;
  /** Takes each problem. With no function, the check stops at the first problem. */
  report: ReportShapeProblem | undefined;
  patterns: CompiledPatterns;
  memory: Memory;
  /**
   * `false` while the check collects the problems of one shape for the message of a union. A
   * union inside that shape then gets a short problem, so the text of a message has a limit.
   */
  listsShapes: boolean;
};

type KeywordCheck = (value: unknown, shape: AppPropShape, pointer: string, check: Check) => boolean;

/** The start of every `$ref` of a shape. The name of the named shape follows it. */
export const SHAPE_REFERENCE_START = '#/$defs/';
const EMPTY_SHAPE: AppPropShape = {};
/** The most problems that the message of a union names for one of its shapes. */
const MOST_LISTED_PROBLEMS = 3;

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

function hasOneKeyword(shape: AppPropShape): boolean {
  return Object.keys(shape).length === 1;
}

/**
 * Gives the shape that a `$ref` names. When that shape is only a `$ref` too, it gives the shape
 * at the end of the chain. The check of a catalog refuses a chain with no end.
 */
function namedShape(reference: string, namedShapes: NamedShapes): AppPropShape {
  let shape: AppPropShape = EMPTY_SHAPE;
  let nextReference: string | undefined = reference;
  while (nextReference !== undefined) {
    const name = shapeNameOf(nextReference);
    // The check of a catalog refuses a reference to a name that the entry does not have.
    shape = Object.hasOwn(namedShapes, name) ? namedShapes[name] : EMPTY_SHAPE;
    nextReference = hasOneKeyword(shape) ? shape.$ref : undefined;
  }
  return shape;
}

/** The shape itself, or the named shape when the shape is only a `$ref`. */
function shapeBehind(shape: AppPropShape, namedShapes: NamedShapes): AppPropShape {
  return shape.$ref !== undefined && hasOneKeyword(shape)
    ? namedShape(shape.$ref, namedShapes)
    : shape;
}

/** The branches of a shape that is only an `anyOf`, directly or behind a `$ref`. */
function branchesOfUnion(
  shape: AppPropShape,
  namedShapes: NamedShapes,
): readonly AppPropShape[] | undefined {
  const target = shapeBehind(shape, namedShapes);
  return hasOneKeyword(target) ? target.anyOf : undefined;
}

/**
 * Replaces each inner union of a list of branches with the branches of that union. Each shape is
 * in the result one time. With this list, a value needs one call for all its unions. With one
 * call for each union, a deep value of a grammar with many named unions fills the call stack.
 */
function flatBranchesOf(
  branches: readonly AppPropShape[],
  namedShapes: NamedShapes,
): readonly AppPropShape[] {
  const flatBranches: AppPropShape[] = [];
  const seen = new Set<AppPropShape>();
  const waiting = [...branches];
  // The list grows inside the loop.
  for (const branch of waiting) {
    const target = shapeBehind(branch, namedShapes);
    if (seen.has(target)) {
      continue;
    }
    seen.add(target);
    const innerBranches = branchesOfUnion(target, namedShapes);
    if (innerBranches === undefined) {
      flatBranches.push(branch);
      continue;
    }
    for (const innerBranch of innerBranches) {
      waiting.push(innerBranch);
    }
  }
  return flatBranches;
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

/**
 * Gives the words for what one or more shapes allow. Each shape and each word counts one time.
 *
 * @param shapes - The shapes. A value has to fit one of them.
 * @param namedShapes - The named shapes of the entry.
 * @param valueType - The JSON type of the checked value. A shape with no `type` is described
 * with its limits for this type.
 * @returns For example `one of "road", "satellite"` or `a string or an object`.
 */
function describeShapes(
  shapes: readonly AppPropShape[],
  namedShapes: NamedShapes,
  valueType: JsonTypeName,
): string {
  const words = new Set<string>();
  const seen = new Set<AppPropShape>();
  const addWordsOf = (shape: AppPropShape): void => {
    if (seen.has(shape)) {
      return;
    }
    seen.add(shape);
    if (shape.const !== undefined) {
      words.add(describeConstant(shape.const));
    } else if (shape.enum !== undefined) {
      words.add(describeConstants(shape.enum));
    } else if (shape.type !== undefined) {
      typeNamesOf(shape.type).forEach((name) => words.add(describeType(shape, name)));
    } else if (shape.anyOf !== undefined) {
      shape.anyOf.forEach(addWordsOf);
    } else if (shape.$ref !== undefined) {
      addWordsOf(namedShape(shape.$ref, namedShapes));
    } else {
      words.add(describeType(shape, valueType));
    }
  };
  shapes.forEach(addWordsOf);
  return [...words].join(' or ');
}

/** Gives the answers for one named shape, to read one and to add one. */
function answersFor<Subject>(
  known: KnownAnswers<Subject>,
  shape: AppPropShape,
): Map<Subject, boolean> {
  let answers = known.get(shape);
  if (answers === undefined) {
    answers = new Map();
    known.set(shape, answers);
  }
  return answers;
}

/** Says if a shape can allow some value of one JSON type. It reads no limit and no content. */
function allowsJsonType(shape: AppPropShape, jsonType: JsonTypeName, check: Check): boolean {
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
    const hasBranch = shape.anyOf.some((branch) => allowsJsonType(branch, jsonType, check));
    if (!hasBranch) {
      return false;
    }
  }
  if (shape.$ref === undefined) {
    return true;
  }
  const target = namedShape(shape.$ref, check.namedShapes);
  const answers = answersFor(check.memory.allowsType, target);
  const allows = answers.get(jsonType) ?? allowsJsonType(target, jsonType, check);
  answers.set(jsonType, allows);
  return allows;
}

function reportWrong(
  check: Check,
  cause: 'wrongType' | 'wrongValue',
  pointer: string,
  textsOf: () => { expected: string; got: string; hint?: string },
): false {
  check.report?.(() => ({ cause, pointer, hint: '', ...textsOf() }));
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
  const cause = hasJsonType ? 'wrongValue' : 'wrongType';
  return reportWrong(check, cause, pointer, () => ({
    expected: describeShapes([shape], check.namedShapes, jsonType),
    got: describeValue(value),
  }));
};

function fitsConstantList(
  value: unknown,
  constants: readonly Constant[],
  describe: () => string,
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
  return reportWrong(check, cause, pointer, () => {
    const texts = constants.filter((constant): constant is string => typeof constant === 'string');
    const hint = typeof value === 'string' ? didYouMean(value, texts) : '';
    return { expected: describe(), got: describeValue(value), hint };
  });
}

const fitsConstants: KeywordCheck = (value, shape, pointer, check) => {
  const { const: constant, enum: constants } = shape;
  if (constant !== undefined) {
    const describe = () => describeConstant(constant);
    if (!fitsConstantList(value, [constant], describe, pointer, check)) {
      return false;
    }
  }
  if (constants === undefined) {
    return true;
  }
  return fitsConstantList(value, constants, () => describeConstants(constants), pointer, check);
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
      return reportWrong(check, 'wrongValue', pointer, () => ({
        expected: describeType(shape, 'string'),
        got: countOf(count, 'character'),
      }));
    }
  }
  if (shape.pattern === undefined || compiledPattern(shape.pattern, check.patterns).test(value)) {
    return true;
  }
  return reportWrong(check, 'wrongValue', pointer, () => ({
    expected: describeType(shape, 'string'),
    got: describeValue(value),
  }));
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
  return reportWrong(check, 'wrongValue', pointer, () => ({
    expected: describeType(shape, numberNameOf(shape)),
    got: describeValue(value),
  }));
};

const fitsList: KeywordCheck = (value, shape, pointer, check) => {
  if (!Array.isArray(value)) {
    return true;
  }
  let fits = true;
  const isTooShort = shape.minItems !== undefined && value.length < shape.minItems;
  const isTooLong = shape.maxItems !== undefined && value.length > shape.maxItems;
  if (isTooShort || isTooLong) {
    fits = reportWrong(check, 'wrongValue', pointer, () => ({
      expected: describeType(shape, 'array'),
      got: describeValue(value),
    }));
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
  check.report?.(() => ({
    cause: 'unknownKey',
    pointer,
    key,
    allowedKeys: Object.keys(properties),
  }));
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
    fits = reportWrong(check, 'wrongValue', pointer, () => ({
      expected: describeType(shape, 'object'),
      got: `an object with ${countOf(keys.length, 'key')}`,
    }));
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
      check.report?.(() => ({ cause: 'missingKey', pointer, key }));
      fits = false;
    }
  }
  return fits;
};

/** The words for one problem of a value, inside the message of a union. */
function describeProblem(problem: ShapeProblem): string {
  const place = problem.pointer === '' ? '' : ` at ${quoteText(problem.pointer)}`;
  if (problem.cause === 'missingKey') {
    return `missing key ${quoteText(problem.key)}${place}`;
  }
  if (problem.cause === 'unknownKey') {
    return `unknown key ${quoteText(problem.key)}${place}`;
  }
  return `wrong value${place} (expected ${problem.expected}, got ${problem.got})`;
}

/**
 * Gives one sentence for each shape, with the first problems of the value against that shape.
 * It reads the value one time for each shape, so a caller builds it only for a message.
 */
function problemsByShape(value: unknown, shapes: readonly AppPropShape[], check: Check): string {
  const sentences = shapes.map((shape, index) => {
    const listedProblems: string[] = [];
    let problemCount = 0;
    const report: ReportShapeProblem = (problemOf) => {
      problemCount += 1;
      if (problemCount <= MOST_LISTED_PROBLEMS) {
        listedProblems.push(describeProblem(problemOf()));
      }
    };
    // The pointers of these problems start at the value.
    fitsShapeAt(value, shape, '', { ...check, report, listsShapes: false });
    const otherCount = problemCount - listedProblems.length;
    const others = otherCount === 0 ? '' : `, and ${otherCount} more`;
    return ` Shape ${index + 1}: ${listedProblems.join(', ')}${others}.`;
  });
  return sentences.join('');
}

/**
 * Gives a check whose problems of the value itself also name the other shapes of a union. With
 * it, `"3"` for `"auto"` or an integer gets `expected "auto" or an integer of 1 or more`.
 */
function namingOtherShapes(
  check: Check,
  pointer: string,
  otherShapes: readonly AppPropShape[],
  valueType: JsonTypeName,
): Check {
  const { report, namedShapes } = check;
  if (report === undefined || otherShapes.length === 0) {
    return check;
  }
  const reportWithOtherShapes: ReportShapeProblem = (problemOf) => {
    report(() => {
      const problem = problemOf();
      if (problem.cause !== 'wrongValue' || problem.pointer !== pointer) {
        return problem;
      }
      const otherWords = describeShapes(otherShapes, namedShapes, valueType);
      return { ...problem, expected: `${problem.expected} or ${otherWords}` };
    });
  };
  return { ...check, report: reportWithOtherShapes };
}

const fitsSomeBranch: KeywordCheck = (value, shape, pointer, check) => {
  if (shape.anyOf === undefined) {
    return true;
  }
  const { namedShapes } = check;
  const branches = shape.anyOf;
  // An inner union counts as its branches, so the rules below read one list.
  const flatBranches = flatBranchesOf(branches, namedShapes);
  const firstProblemOnly: Check = { ...check, report: undefined };
  for (const branch of flatBranches) {
    if (fitsShapeAt(value, branch, pointer, firstProblemOnly)) {
      return true;
    }
  }
  if (check.report === undefined) {
    return false;
  }
  const jsonType = jsonTypeOf(value);
  const branchesOfType = flatBranches.filter((branch) => allowsJsonType(branch, jsonType, check));
  if (branchesOfType.length === 1) {
    // The one branch that has the type of the value says what is wrong inside the value.
    const [branchOfType] = branchesOfType;
    const otherBranches = flatBranches.filter((branch) => branch !== branchOfType);
    const checkOfBranch = namingOtherShapes(check, pointer, otherBranches, jsonType);
    return fitsShapeAt(value, branchOfType, pointer, checkOfBranch);
  }
  if (branchesOfType.length === 0) {
    return reportWrong(check, 'wrongType', pointer, () => ({
      expected: describeShapes(branches, namedShapes, jsonType),
      got: describeValue(value),
    }));
  }
  return reportWrong(check, 'wrongValue', pointer, () => {
    const expected = describeShapes(branches, namedShapes, jsonType);
    // The words for a text or a number say what each branch allows. For an object and a list
    // they are the same for each branch, so the message says why the value fits no branch.
    if (jsonType !== 'object' && jsonType !== 'array') {
      return { expected, got: describeValue(value) };
    }
    const shapeCount = branchesOfType.length;
    const got = `${describeValue(value)} that fits none of the ${shapeCount} ${jsonType} shapes`;
    const hint = check.listsShapes ? problemsByShape(value, branchesOfType, check) : '';
    return { expected, got, hint };
  });
};

const fitsReference: KeywordCheck = (value, shape, pointer, check) => {
  if (shape.$ref === undefined) {
    return true;
  }
  const target = namedShape(shape.$ref, check.namedShapes);
  const answers = answersFor(check.memory.fits, target);
  const known = answers.get(value);
  // A value that does not fit is read again for its problems.
  if (known === true || (known === false && check.report === undefined)) {
    return known;
  }
  const fits = fitsShapeAt(value, target, pointer, check);
  answers.set(value, fits);
  return fits;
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
  for (const keywordCheck of KEYWORD_CHECKS) {
    if (!keywordCheck(value, shape, pointer, check)) {
      return false;
    }
  }
  return true;
}

function newMemory(): Memory {
  return { fits: new Map(), allowsType: new Map() };
}

/**
 * Says if a value fits a shape. Each keyword has its meaning of JSON Schema draft 2020-12.
 *
 * @param value - A JSON value.
 * @param shape - The shape. It must pass the check of a catalog.
 * @param namedShapes - The named shapes of the catalog entry of the shape.
 * @param patterns - The compiled patterns of the catalog. The function adds the missing ones.
 * @returns `true` when the value fits.
 */
export function fitsShape(
  value: unknown,
  shape: AppPropShape,
  namedShapes: NamedShapes,
  patterns: CompiledPatterns,
): boolean {
  const check = {
    namedShapes,
    report: undefined,
    patterns,
    memory: newMemory(),
    listsShapes: true,
  };
  return fitsShapeAt(value, shape, '', check);
}

/**
 * Reports each reason why a value does not fit a shape, in the order of the value.
 *
 * A value gets the problems of the first group of keywords that it does not fit: its type, then
 * its allowed values, then its limits and its content, then `anyOf`, then `$ref`.
 *
 * A value that fits no branch of an `anyOf` gets the problems of the one branch that has its
 * JSON type. A problem of the value itself then also names the other branches. With no such
 * branch, or with several, the value gets one problem that names all branches. For an object or
 * a list with several such branches, the hint of that problem has the first problems of the
 * value against each of them. An inner `anyOf` counts as its branches.
 *
 * The function keeps no list of the problems, so a large value with many problems needs no
 * memory for them. It builds the texts of a problem only when `report` asks for the problem.
 *
 * @param value - A JSON value.
 * @param shape - The shape. It must pass the check of a catalog.
 * @param namedShapes - The named shapes of the catalog entry of the shape.
 * @param patterns - The compiled patterns of the catalog. The function adds the missing ones.
 * @param report - Called one time for each problem, with a function that builds the problem.
 * @returns `true` when the value fits, and then `report` was not called.
 * @example
 * reportShapeProblems(0, { type: 'integer', minimum: 1 }, {}, new Map(), (problemOf) => {
 *   const problem = problemOf();
 *   // { cause: 'wrongValue', pointer: '', expected: 'an integer of 1 or more',
 *   //   got: 'the number 0', hint: '' }
 * });
 */
export function reportShapeProblems(
  value: unknown,
  shape: AppPropShape,
  namedShapes: NamedShapes,
  patterns: CompiledPatterns,
  report: ReportShapeProblem,
): boolean {
  const check = { namedShapes, report, patterns, memory: newMemory(), listsShapes: true };
  return fitsShapeAt(value, shape, '', check);
}
