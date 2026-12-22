import type { DecodeContext } from '../decode/decoders.js';
import { countInFullList, reportWrongValue } from '../decode/decoders.js';
import type { PlainObject } from '../decode/describe-value.js';
import { describeValue, isPlainObject, quoteText } from '../decode/describe-value.js';
import { childPointer } from '../decode/json-pointer.js';
import { canHoldTemplate, templatePartsOf } from './template-parts.js';

const NO_BRACES_EXPECTED = 'a text with no "{{"';
const NO_EXPRESSION_EXPECTED = 'a text with no expression in {{ }}';
/** A name with a `$` at its start, as each name that an expression reads from its scope. */
const NAME_WITH_SIGN = /(?:^|[^\p{L}\p{N}_$])\$[\p{L}_]/u;
/** The keys of a translation that a form reads. */
export const TRANSLATION_KEYS: ReadonlySet<string> = new Set(['key', 'params', 'default']);

/** A value that nothing evaluates, or a part of it, with its place. */
export type Constant = {
  /** The JSON Pointer of the value in the document. */
  pointer: string;
  /**
   * The JSON Pointer that starts at the value that `ownerOf` names. That value has the empty
   * text.
   */
  pointerInValue: string;
  /** Builds the words for the value, such as `prop "options" of widget "menu"`. */
  ownerOf: () => string;
  /** The sentence that says why nothing evaluates a `{{ }}` here. It starts with a space. */
  hint: string;
  /** `true` when an object of the value can be a translation for the translator of the host. */
  canHoldTranslation?: boolean;
};

/**
 * Gives the place of an item of a list or of a value of an object.
 *
 * @param constant - The list or the object.
 * @param key - The index of the item or the key of the value.
 * @returns The place, with the owner and the hint of the list or the object.
 */
export function childConstant(constant: Constant, key: string | number): Constant {
  return {
    ...constant,
    pointer: childPointer(constant.pointer, key),
    pointerInValue: childPointer(constant.pointerInValue, key),
  };
}

/**
 * Gives the words for a value in a message.
 *
 * @param constant - The value.
 * @returns For example `prop "size" of widget "map"`, or
 * `text at "/0/label" in prop "options" of widget "menu"`.
 */
export function wordsOfConstant({ pointerInValue, ownerOf }: Constant): string {
  return pointerInValue === '' ? ownerOf() : `text at ${quoteText(pointerInValue)} in ${ownerOf()}`;
}

/**
 * Says if an object inside another value is a translation. At such a place, a form reads only an
 * object with no other key as a translation.
 *
 * @param value - The object.
 * @returns `true` for a text `key` with an optional text `default` and an optional object `params`.
 */
export function isNestedTranslation(value: PlainObject): boolean {
  const { default: fallbackText, params } = value;
  return (
    typeof value['key'] === 'string' &&
    (fallbackText === undefined || typeof fallbackText === 'string') &&
    (params === undefined || isPlainObject(params)) &&
    Object.keys(value).every((key) => TRANSLATION_KEYS.has(key))
  );
}

function reportText(
  text: string,
  expected: string,
  constant: Constant,
  context: DecodeContext,
): void {
  if (!countInFullList(context)) {
    const place = { pointer: constant.pointer, name: wordsOfConstant(constant) };
    const got = describeValue(text);
    reportWrongValue(context, 'INVALID_VALUE', place, expected, got, constant.hint);
  }
}

/** Says if a text has a name such as `$form` between the braces of a `{{ }}`. */
function holdsExpression(text: string): boolean {
  for (const { expression, start } of templatePartsOf(text)) {
    if (NAME_WITH_SIGN.test(expression ?? text.slice(start))) {
      return true;
    }
  }
  return false;
}

/**
 * Checks the `default` of a translation. A form gives this text unchanged to the translator of the
 * host, which can fill a placeholder of its own syntax, such as `{{name}}`. So only a `{{ }}` with
 * a name that starts with `$` is an issue: nothing evaluates it.
 *
 * @param value - The value of `default`.
 * @param constant - The place of the value.
 * @param context - It holds the list of the issues.
 * @example
 * checkFallbackText('Hello {{name}}', constant, context); // No issue.
 * checkFallbackText('Hello {{ $form.name }}', constant, context); // INVALID_VALUE
 */
export function checkFallbackText(
  value: unknown,
  constant: Constant,
  context: DecodeContext,
): void {
  if (typeof value !== 'string') {
    checkConstant(value, constant, context);
  } else if (holdsExpression(value)) {
    reportText(value, NO_EXPRESSION_EXPECTED, constant, context);
  }
}

/**
 * Reports each text with a `{{` in a value that nothing evaluates, at each depth.
 *
 * @param value - The value.
 * @param constant - The place of the value.
 * @param context - It holds the list of the issues.
 */
export function checkConstant(value: unknown, constant: Constant, context: DecodeContext): void {
  if (typeof value === 'string') {
    if (canHoldTemplate(value)) {
      reportText(value, NO_BRACES_EXPECTED, constant, context);
    }
  } else if (Array.isArray(value)) {
    value.forEach((item, index) => {
      // Most values hold no `{{`, so only the other ones get a place.
      if (canHoldTemplate(item)) {
        checkConstant(item, childConstant(constant, index), context);
      }
    });
  } else if (isPlainObject(value)) {
    const isTranslation = constant.canHoldTranslation === true && isNestedTranslation(value);
    for (const key of Object.keys(value)) {
      if (!canHoldTemplate(value[key])) {
        continue;
      }
      const checkText = isTranslation && key === 'default' ? checkFallbackText : checkConstant;
      checkText(value[key], childConstant(constant, key), context);
    }
  }
}
