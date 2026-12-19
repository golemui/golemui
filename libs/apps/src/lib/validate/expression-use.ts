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
  /** The issues that the expression has, so that two equal reads give one issue. */
  reported: Set<string> | undefined;
};

/**
 * Reports an issue of an expression, unless the expression has an equal issue already.
 *
 * @param use - The expression.
 * @param code - The cause of the issue.
 * @param what - The name or the key that the issue is about.
 * @param messageOf - Builds the full message. It runs only when the list has room.
 */
export function reportOnce(
  use: ExpressionUse,
  code: AppIssueCode,
  what: string,
  messageOf: () => string,
): void {
  const key = `${code} ${what}`;
  use.reported ??= new Set();
  if (use.reported.has(key)) {
    return;
  }
  use.reported.add(key);
  reportCostlyIssue(use.context, code, use.pointer, messageOf);
}
