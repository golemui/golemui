const PART_START = '{{';
const PART_END = '}}';

/** One `{{ }}` part of a text. */
export type TemplatePart = {
  /** The text between the braces, with no white space around it. */
  expression: string;
  /** The index of the `{{` of the part in the text. */
  start: number;
  /** The index of the first character after the `}}` of the part. */
  end: number;
};

/** The `{{ }}` parts of a text. */
export type TemplateParts = {
  parts: TemplatePart[];
  /** The index of a `{{` that no `}}` follows. A form shows it as text. */
  openStart: number | undefined;
};

/**
 * Splits a text into its `{{ }}` parts, as a form does: a part ends at the first `}}` after its
 * `{{`, and the search for the next part starts after that `}}`.
 *
 * The function reads the text one time.
 *
 * @param text - A text of a document.
 * @returns The parts in the order of the text.
 * @example
 * templatePartsOf('Hello {{ $form.name }}!');
 * // { parts: [{ expression: '$form.name', start: 6, end: 22 }], openStart: undefined }
 * templatePartsOf('{{ { a: { b: 1 }}.a }}').parts[0].expression; // '{ a: { b: 1'
 */
export function templatePartsOf(text: string): TemplateParts {
  const parts: TemplatePart[] = [];
  let searchStart = 0;
  for (;;) {
    const start = text.indexOf(PART_START, searchStart);
    if (start === -1) {
      return { parts, openStart: undefined };
    }
    const endOfExpression = text.indexOf(PART_END, start + PART_START.length);
    if (endOfExpression === -1) {
      return { parts, openStart: start };
    }
    const end = endOfExpression + PART_END.length;
    const expression = text.slice(start + PART_START.length, endOfExpression).trim();
    parts.push({ expression, start, end });
    searchStart = end;
  }
}
