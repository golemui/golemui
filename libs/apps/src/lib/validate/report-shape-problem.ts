import type { DecodeContext } from '../decode/decoders.js';
import {
  didYouMean,
  reportCostlyIssue,
  reportMissingKey,
  reportWrongValue,
  templateHint,
} from '../decode/decoders.js';
import { quoteText } from '../decode/describe-value.js';
import { childPointer } from '../decode/json-pointer.js';
import type { ShapeProblem } from './check-shape.js';

const ONE_TEMPLATE_HINT =
  ' A text passes for a prop of another type only when it is exactly one {{ }}.';
const WRITTEN_TEXT_HINT =
  ' The text is compared as it is written. Write the whole value as one {{ }}, such as ' +
  "{{ $form.hour + ':00' }}.";

/** A value of a document that has a shape in the catalog, for the issues about it. */
export type WrittenValue = {
  value: unknown;
  /** The JSON Pointer of the value. */
  pointer: string;
  /** The words for the value in a message, such as `prop "zoom" of widget "map"`. */
  words: string;
};

/**
 * Gives the words for a value, or for a value inside it, in a message.
 *
 * @param written - The written value.
 * @param pointerInValue - A JSON Pointer that starts at the written value.
 * @returns For example `prop "zoom" of widget "map"`, or
 * `value at "/0/photo" in prop "people" of widget "team"`.
 */
export function wordsOfPlace({ words }: WrittenValue, pointerInValue: string): string {
  return pointerInValue === '' ? words : `value at ${quoteText(pointerInValue)} in ${words}`;
}

/**
 * Gives the list of the allowed keys as a sentence for a message.
 *
 * @param allowedKeys - The keys.
 * @param noKeySentence - The sentence for an empty list. It starts with a space.
 * @returns A sentence that starts with a space.
 */
export function allowedKeysSentence(allowedKeys: readonly string[], noKeySentence: string): string {
  return allowedKeys.length === 0 ? noKeySentence : ` Allowed keys: ${allowedKeys.join(', ')}.`;
}

/**
 * Reports one reason why a written value does not fit its shape.
 *
 * @param problem - The reason.
 * @param written - The written value and its place.
 * @param context - It holds the list of the issues.
 * @param reason - A sentence for the end of the message, such as one that says where the shape
 * comes from. It starts with a space.
 */
export function reportShapeProblem(
  problem: ShapeProblem,
  written: WrittenValue,
  context: DecodeContext,
  reason = '',
): void {
  const isWholeValue = problem.pointer === '';
  const pointer = `${written.pointer}${problem.pointer}`;
  const valueWords = wordsOfPlace(written, problem.pointer);
  const owner = isWholeValue ? valueWords : `the ${valueWords}`;
  if (problem.cause === 'missingKey') {
    reportMissingKey(context, pointer, problem.key, owner, reason);
    return;
  }
  if (problem.cause === 'unknownKey') {
    const { key, allowedKeys } = problem;
    reportCostlyIssue(context, 'UNKNOWN_KEY', childPointer(pointer, key), () => {
      const allowed = allowedKeysSentence(allowedKeys, ' It allows no key.');
      const hint = didYouMean(key, allowedKeys);
      return `Unknown key ${quoteText(key)} on ${owner}.${allowed}${hint}${reason}`;
    });
    return;
  }
  const hasWrongType = problem.cause === 'wrongType';
  const code = hasWrongType ? 'INVALID_TYPE' : 'INVALID_VALUE';
  const hintOfText = hasWrongType ? ONE_TEMPLATE_HINT : WRITTEN_TEXT_HINT;
  const hint = isWholeValue ? templateHint(written.value, hintOfText) : '';
  const place = { pointer, name: valueWords };
  const hints = `${problem.hint}${hint}${reason}`;
  reportWrongValue(context, code, place, problem.expected, problem.got, hints);
}
