const PART_START = '{{';
const PART_END = '}}';

/** One `{{ }}` part of a text, or a `{{` that no `}}` follows. */
export type TemplatePart = {
  /**
   * The text between the braces, with no white space around it. It is `undefined` for a `{{` that
   * no `}}` follows. A form shows such a `{{` as text.
   */
  expression: string | undefined;
  /** The index of the `{{` of the part in the text. */
  start: number;
  /** The index of the first character after the `}}` of the part. With no `}}`, it is the end. */
  end: number;
};

/**
 * Says if a value is a text with a `{{`, or a list or an object, which can hold such a text.
 *
 * @param value - A value of a document.
 * @returns `false` for a number, a boolean, `null` and a text with no `{{`.
 */
export function canHoldTemplate(value: unknown): boolean {
  return typeof value === 'string'
    ? value.includes(PART_START)
    : typeof value === 'object' && value !== null;
}

/**
 * Reads the `{{ }}` parts of a text, as a form does: a part ends at the first `}}` after its `{{`,
 * and the search for the next part starts after that `}}`.
 *
 * The function reads the text one time. It keeps no list of the parts, because the list of a very
 * long text needs much more memory than the text.
 *
 * @param text - A text of a document.
 * @returns The parts in the order of the text.
 * @example
 * [...templatePartsOf('Hello {{ $form.name }}!')];
 * // [{ expression: '$form.name', start: 6, end: 22 }]
 * [...templatePartsOf('{{ { a: { b: 1 }}.a }}')][0].expression; // '{ a: { b: 1'
 */
export function* templatePartsOf(text: string): Iterable<TemplatePart> {
  let start = text.indexOf(PART_START);
  while (start !== -1) {
    const startOfExpression = start + PART_START.length;
    const endOfExpression = text.indexOf(PART_END, startOfExpression);
    if (endOfExpression === -1) {
      yield { expression: undefined, start, end: text.length };
      return;
    }
    const expression = text.slice(startOfExpression, endOfExpression).trim();
    const end = endOfExpression + PART_END.length;
    yield { expression, start, end };
    start = text.indexOf(PART_START, end);
  }
}
