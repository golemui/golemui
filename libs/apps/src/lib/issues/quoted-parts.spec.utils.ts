/** A text in double quotes, as a reader finds it who does not know who wrote the text. */
const QUOTED_PART = /"(?:[^"\\]|\\.)*"/g;

/**
 * Removes each part in double quotes, so that the words outside of the quotes stay.
 *
 * @param text - A message, or a text with several messages.
 * @returns The other words. They have a `"` only when a quote has no partner.
 * @throws A `SyntaxError` for a quoted part that is no JSON text.
 * @example
 * withoutQuotedParts('Unknown page "a\\"b".'); // 'Unknown page .'
 */
export function withoutQuotedParts(text: string): string {
  return text.replace(QUOTED_PART, (part) => {
    JSON.parse(part);
    return '';
  });
}
