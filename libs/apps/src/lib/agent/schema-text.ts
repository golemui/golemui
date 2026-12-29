import type { PlainObject } from '../decode/describe-value.js';
import { isPlainObject, valueOfKey } from '../decode/describe-value.js';
import type { AnswerSchema, AnswerSchemas } from '../validate/answer-keys.js';
import { answerSchemaOf, isKnownKeyword, withoutNullBranch } from '../validate/answer-keys.js';
import { canDeclareMoreArgs } from '../validate/check-args.js';
import { jsonOfText, partsWithin } from './data-text.js';
import type { NumberLimits } from './type-text.js';
import {
  limitsText,
  listText,
  nameText,
  numberLimitsText,
  objectText,
  unionText,
} from './type-text.js';

/** The most levels of objects that a text shows. Below them stands `{...}`. */
export const MOST_LEVELS = 4;
/** The most keys of one object that a text shows. */
const MOST_KEYS = 40;
/** The most allowed values of one `enum` that a text shows. */
const MOST_VALUES = 40;
/** The most characters of these values. With more, one `enum` takes the space of other keys. */
const LONGEST_VALUES = 400;
/** A longer `format` or `pattern` is left out. */
const LONGEST_RULE = 60;
const CUT_OBJECT = '{...}';
const EMPTY_OBJECT = '{}';
/** The text of a schema that the check of the validator does not read either. */
const ANY_VALUE = 'any';

type ObjectSchema = Extract<AnswerSchema, { kind: 'object' }>['object'];

/** What one call of {@link schemaText} knows. */
type SchemaWork = {
  /** `true` for the args of a request. Their limits help to write them. */
  readonly isArg: boolean;
  readonly schemas: AnswerSchemas;
  /** The schemas that the call still reads. A schema can contain itself or have very many keys. */
  schemasLeft: number;
};

function isPrimitive(value: unknown): value is string | number | boolean | null {
  // `JSON.parse` gives `Infinity` for a very large number, and no JSON text has it.
  const isNumber = typeof value === 'number' && Number.isFinite(value);
  return value === null || isNumber || ['string', 'boolean'].includes(typeof value);
}

/** Gives the values that `enum` or `const` allows. `undefined` for a schema with none of them. */
function allowedValuesOf(schema: PlainObject): readonly unknown[] | undefined {
  const values = Object.hasOwn(schema, 'const') ? [schema['const']] : valueOfKey(schema, 'enum');
  const isReadable = Array.isArray(values) && values.length > 0 && values.every(isPrimitive);
  return isReadable ? values : undefined;
}

/** Writes the allowed values. Each one is complete, because a part of a value is a wrong value. */
function textOfValues(values: readonly unknown[]): string[] {
  const texts = values.slice(0, MOST_VALUES).map((value) => {
    return typeof value === 'string' ? jsonOfText(value) : String(value);
  });
  const listed = partsWithin(texts, LONGEST_VALUES);
  const moreCount = values.length - listed.length;
  return moreCount === 0 ? listed : [...listed, `+${moreCount} values`];
}

function canBeNull(schema: PlainObject): boolean {
  const type = valueOfKey(schema, 'type');
  return (
    withoutNullBranch(schema) !== schema ||
    valueOfKey(schema, 'nullable') === true ||
    (Array.isArray(type) && type.includes('null'))
  );
}

function numberOf(schema: PlainObject, keyword: string): number | undefined {
  const value = valueOfKey(schema, keyword);
  return typeof value === 'number' && Number.isFinite(value) ? value : undefined;
}

/** Gives a text of a schema, and `undefined` for a long one, because a cut one is wrong. */
function shortTextOf(schema: PlainObject, keyword: string): string | undefined {
  const value = valueOfKey(schema, keyword);
  return typeof value === 'string' && value.length <= LONGEST_RULE ? value : undefined;
}

function limitsOfNumber(schema: PlainObject): NumberLimits {
  const minimum = numberOf(schema, 'minimum');
  const maximum = numberOf(schema, 'maximum');
  // OpenAPI 3.0 writes `exclusiveMinimum: true` beside the limit in `minimum`.
  const isAbove = valueOfKey(schema, 'exclusiveMinimum') === true;
  const isBelow = valueOfKey(schema, 'exclusiveMaximum') === true;
  return {
    minimum: isAbove ? undefined : minimum,
    maximum: isBelow ? undefined : maximum,
    exclusiveMinimum: isAbove ? minimum : numberOf(schema, 'exclusiveMinimum'),
    exclusiveMaximum: isBelow ? maximum : numberOf(schema, 'exclusiveMaximum'),
  };
}

/** Writes the limits of an arg, such as ` (at most 40 characters)`. */
function textOfLimits(schema: PlainObject, typeName: string): string {
  if (typeName === 'array') {
    return limitsText(numberOf(schema, 'minItems'), numberOf(schema, 'maxItems'), ' items');
  }
  if (typeName !== 'string') {
    const step = numberOf(schema, 'multipleOf');
    const stepText = step === undefined ? '' : ` (a multiple of ${step})`;
    return `${numberLimitsText(limitsOfNumber(schema))}${stepText}`;
  }
  const format = shortTextOf(schema, 'format');
  const pattern = shortTextOf(schema, 'pattern');
  return [
    format === undefined ? '' : ` (${nameText(format)})`,
    limitsText(numberOf(schema, 'minLength'), numberOf(schema, 'maxLength'), ' characters'),
    pattern === undefined ? '' : ` (pattern ${jsonOfText(pattern)})`,
  ].join('');
}

/**
 * Gives the schema of an arg with only the keywords that the text can show. The check of the args
 * reads `properties` and `required` also beside a keyword such as `allOf`, so the text has them.
 */
function readableArg(schema: PlainObject): PlainObject {
  const entries = Object.entries(schema);
  const known = entries.filter(([keyword]) => isKnownKeyword(keyword));
  if (known.length === entries.length) {
    return schema;
  }
  const saysOtherKeys = ['additionalProperties', 'unevaluatedProperties'].some((keyword) => {
    return valueOfKey(schema, keyword) !== undefined;
  });
  const hasMoreKeys = !saysOtherKeys && takesMoreKeys(schema);
  return Object.fromEntries([...known, ...(hasMoreKeys ? [['additionalProperties', true]] : [])]);
}

/** Says if another keyword than `additionalProperties` can declare more keys. */
function takesMoreKeys(schema: PlainObject): boolean {
  return canDeclareMoreArgs(schema) || valueOfKey(schema, 'patternProperties') !== undefined;
}

function textOfObject(
  { properties, keys, neededKeys, otherKeys }: ObjectSchema,
  levels: number,
  work: SchemaWork,
): string {
  if (levels === 0) {
    return CUT_OBJECT;
  }
  // The check accepts a read of a needed key that `properties` does not have.
  const otherNeededKeys = [...neededKeys].filter((key): key is string => {
    return typeof key === 'string' && !Object.hasOwn(properties, key);
  });
  const allKeys = [...keys, ...otherNeededKeys];
  const texts = allKeys.slice(0, MOST_KEYS).map((key) => {
    const mark = neededKeys.has(key) ? '' : '?';
    const schema = Object.hasOwn(properties, key) ? properties[key] : undefined;
    return `${nameText(key)}${mark}: ${textOfSchema(schema, levels - 1, work)}`;
  });
  const moreCount = allKeys.length - texts.length;
  if (moreCount > 0) {
    texts.push(`+${moreCount} keys`);
  }
  if (allKeys.length === 0 && typeof otherKeys === 'boolean') {
    return otherKeys ? objectText([], undefined) : EMPTY_OBJECT;
  }
  if (otherKeys === false) {
    return objectText(texts, undefined);
  }
  const otherKeysText = otherKeys === true ? ANY_VALUE : textOfSchema(otherKeys, levels - 1, work);
  return objectText(texts, otherKeysText);
}

function textOfSchema(written: unknown, levels: number, work: SchemaWork): string {
  work.schemasLeft -= 1;
  if (work.schemasLeft < 0 || levels < 0 || !isPlainObject(written)) {
    return ANY_VALUE;
  }
  const schema = withoutNullBranch(written);
  const nullTexts = canBeNull(written) ? ['null'] : [];
  const values = allowedValuesOf(schema);
  if (values !== undefined) {
    return unionText([...textOfValues(values), ...nullTexts]);
  }
  const answer = answerSchemaOf(work.isArg ? readableArg(schema) : written, work.schemas);
  if (answer.kind === 'undecided') {
    return ANY_VALUE;
  }
  if (answer.kind === 'object') {
    return unionText([textOfObject(answer.object, levels, work), ...nullTexts]);
  }
  const { type, items } = answer;
  const text = type === 'array' ? listText(textOfSchema(items, levels, work)) : type;
  return unionText([`${text}${work.isArg ? textOfLimits(schema, type) : ''}`, ...nullTexts]);
}

/** What a caller of {@link schemaText} says about the schema. */
export type SchemaPlace = {
  /** `true` for args: a model writes them, so the text has their limits. */
  readonly isArg: boolean;
  /** The most levels of objects. With -1, the text is only `any`. */
  readonly levels: number;
  /** The most schemas that the function reads. Each one gives at least one character. */
  readonly mostSchemas: number;
};

/**
 * Writes a JSON Schema of the host as a type, such as `{id: string, total?: number}`. A schema with
 * `enum` or `const` gives its values. Each other schema follows the rules by which the validator
 * checks a read of an answer: where that check decides nothing, the text is `any`. An arg also has
 * the keys that stand beside a keyword such as `allOf`. No other text of the schema is in the type,
 * such as its `title`.
 *
 * @param schema - The schema.
 * @param place - What the caller says about the schema.
 * @returns The type on one line.
 * @example
 * const row = { type: 'object', properties: { id: { type: 'string' } } };
 * const schema = { type: 'array', items: row };
 * schemaText(schema, { isArg: false, levels: 4, mostSchemas: 1_500 }); // '{id?: string}[]'
 */
export function schemaText(schema: object, { isArg, levels, mostSchemas }: SchemaPlace): string {
  const work = { isArg, schemas: new Map(), schemasLeft: mostSchemas };
  return textOfSchema(schema, levels, work);
}

/**
 * Writes the args of a request as a type. For the args themselves, `properties` is the list of all
 * args, as in the check of the validator. For an object inside an arg it is not.
 *
 * @param args - The JSON Schema of the args.
 * @param place - What the caller says about the schema.
 * @returns The type on one line. It is `{}` for a request that takes no args.
 * @example
 * argsText({ type: 'object', properties: {} }, { levels: 4, mostSchemas: 1_500 }); // '{}'
 */
export function argsText(args: object, place: Omit<SchemaPlace, 'isArg'>): string {
  const schema = args as PlainObject;
  const isClosedList =
    isPlainObject(valueOfKey(schema, 'properties')) &&
    valueOfKey(schema, 'additionalProperties') === undefined &&
    !takesMoreKeys(schema);
  return schemaText(isClosedList ? { ...args, additionalProperties: false } : args, {
    ...place,
    isArg: true,
  });
}
