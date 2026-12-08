/** The characters that start a `{{ }}` in a text of a form definition. */
export const TEMPLATE_START = '{{';

/** The characters that end a `{{ }}` in a text of a form definition. */
export const TEMPLATE_END = '}}';

/**
 * Tests whether a text is exactly one `{{ }}`: it starts with `{{`, and its first `}}` is its
 * end. The form gives the result of such a value with its type. Any other text gives a text.
 *
 * @param text - The text of a prop or of a `validator`.
 * @returns True when the text is exactly one `{{ }}`.
 *
 * @example
 * ```typescript
 * isOneTemplate('{{ $form.count }}'); // true
 * isOneTemplate(' {{ $form.count }}'); // false: the space before the `{{` is text
 * isOneTemplate('{{ $form.a }}{{ $form.b }}'); // false: the first `}}` is not the end
 * ```
 */
export function isOneTemplate(text: string): boolean {
  return (
    text.startsWith(TEMPLATE_START) &&
    text.indexOf(TEMPLATE_END) === text.length - TEMPLATE_END.length
  );
}
