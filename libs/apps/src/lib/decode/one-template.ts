import type { AppOneTemplate } from '../format/app-widget.js';

const TEMPLATE_START = '{{';
const TEMPLATE_END = '}}';

/**
 * Says if a text is exactly one `{{ }}`, with no character before or after it. Only such a text
 * gives the result of its expression with its type, for example an object.
 *
 * It is the rule of `@golemui/core` for the same question, so the decoder and the runtime agree.
 *
 * @param text Any text.
 * @returns `true` when the text starts with `{{` and its first `}}` is its end.
 *
 * @example
 * ```ts
 * isOneTemplate('{{ $error.fields }}'); // true
 * isOneTemplate('{{ $form.a }}{{ $form.b }}'); // false
 * ```
 */
export function isOneTemplate(text: string): text is AppOneTemplate {
  return (
    text.startsWith(TEMPLATE_START) &&
    text.indexOf(TEMPLATE_END) === text.length - TEMPLATE_END.length
  );
}
