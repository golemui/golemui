import type { DecodeContext } from '../decode/decoders.js';
import { reportCostlyIssue } from '../decode/decoders.js';
import type { AppIssueCode } from '../issues/app-issue.js';

/** The place of a text of a document that holds one expression or more. */
export type TextPlace = {
  /** The JSON Pointer of the text. */
  pointer: string;
  /** Builds the words for the text in a message, such as `"label" of widget "name"`. */
  wordsOf: () => string;
  /** `true` for a text of a widget in the row template of a repeater. */
  isInRow: boolean;
};

/** One expression of a text, for the issues about its reads. */
export type ExpressionUse = {
  /** It holds the list of the issues. */
  context: DecodeContext;
  /** The JSON Pointer of the text that holds the expression. */
  pointer: string;
  /** Builds the words for the expression in a message: `the expression "..." in <place>`. */
  subjectOf: () => string;
  /** The checks of the rules, each as a JSON text, so that two equal reads give one issue. */
  checked: Set<string> | undefined;
};

/**
 * Notes a check of an expression, and says if the expression had no equal check before.
 *
 * @param use - The expression.
 * @param check - What the check is about, such as the code of an issue and a name. Two equal
 * lists give the same issues. The values are JSON values.
 * @returns `false` when the expression had an equal check before.
 * @example
 * isFirstCheck(use, ['UNKNOWN_APP_KEY', 'total']); // true
 * isFirstCheck(use, ['UNKNOWN_APP_KEY', 'total']); // false
 */
export function isFirstCheck(use: ExpressionUse, check: readonly unknown[]): boolean {
  use.checked ??= new Set();
  // A name can hold a space, so the names joined by a space can be equal for two checks.
  const text = JSON.stringify(check);
  if (use.checked.has(text)) {
    return false;
  }
  use.checked.add(text);
  return true;
}

/**
 * Reports an issue of an expression, unless the expression has an equal issue already.
 *
 * @param use - The expression.
 * @param code - The cause of the issue.
 * @param names - The names and the keys that the issue is about.
 * @param messageOf - Builds the full message. It runs only when the list has room.
 */
export function reportOnce(
  use: ExpressionUse,
  code: AppIssueCode,
  names: readonly (string | number)[],
  messageOf: () => string,
): void {
  if (isFirstCheck(use, [code, ...names])) {
    reportCostlyIssue(use.context, code, use.pointer, messageOf);
  }
}
