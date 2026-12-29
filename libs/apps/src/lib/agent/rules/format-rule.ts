/**
 * One rule of the format, in words for a language model. A rule that both texts have can say it in
 * other words for a page body, because a page body has no handler and no source.
 *
 * A rule is a plain object, and no code makes it. A bundler can then leave all rules out of a page
 * that uses only the small functions of the entry.
 */
export type FormatRule = {
  /** The words when they are the same in the text for an app and in the one for a page body. */
  readonly both?: string;
  /** The words in the text for an app. */
  readonly app?: string;
  /** The words in the text for one page body. */
  readonly page?: string;
  /**
   * `true` for a rule that no check finds when a document breaks it. The text marks it, and a spec
   * shows in a running app what happens then.
   */
  readonly hasNoCheck?: true;
};

/** The mark of a rule that no check finds. {@link NO_CHECK_SENTENCE} explains it. */
const NO_CHECK = 'NO CHECK: ';

/** The explanation of the mark. It stands before the first rule. */
export const NO_CHECK_SENTENCE =
  'A rule with the mark `NO CHECK` gives no error when you break it. The page is then wrong, and ' +
  'nothing tells you.';

/**
 * Writes the rules of one part.
 *
 * @param rules - The rules in their order.
 * @param text - The text that gets them.
 * @returns One line for each rule that the text has.
 */
export function linesOfRules(rules: readonly FormatRule[], text: 'app' | 'page'): string[] {
  return rules.flatMap(({ both, [text]: words = both, hasNoCheck }) => {
    return words === undefined ? [] : [`- ${hasNoCheck ? NO_CHECK : ''}${words}`];
  });
}
