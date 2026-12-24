/** A value that a spec changes freely. It has no type of the format. */
export type Json = any;

/**
 * Makes an input.
 *
 * @param path - The path of its value.
 * @param more - Other keys of the widget. With no `type` it is a text input.
 * @returns The widget as a document has it.
 */
export function input(path: string, more: Json = {}): Json {
  return { kind: 'input', type: 'textinput', path, ...more };
}

/**
 * Makes a button that sends an event.
 *
 * @param uid - Its name, which is also its label.
 * @param more - Other keys of the widget, such as `on`.
 * @returns The widget as a document has it.
 */
export function button(uid: string, more: Json = {}): Json {
  return { kind: 'action', type: 'button', uid, label: uid, ...more };
}

/**
 * Makes a text that shows the value of an expression.
 *
 * @param uid - Its name.
 * @param value - The prop `value`.
 * @param more - Other keys of the widget. Its `props` come beside `value`.
 * @returns The widget as a document has it.
 */
export function text(uid: string, value: Json, more: Json = {}): Json {
  return { kind: 'display', type: 'text', uid, ...more, props: { value, ...more.props } };
}

/**
 * Makes a repeater.
 *
 * @param path - The path of its list.
 * @param children - The widgets of each row.
 * @param more - Other keys of the widget. Its `props` come beside the row template.
 * @returns The widget as a document has it.
 */
export function repeater(path: string, children: Json[], more: Json = {}): Json {
  const template = {
    kind: 'layout',
    type: 'stack',
    uid: `${path.replaceAll('.', '_')}Row`,
    children,
  };
  return { kind: 'input', type: 'repeater', path, ...more, props: { ...more.props, template } };
}
