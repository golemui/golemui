import { type FormWidget } from '../form-widget.js';

/**
 * The fields that the engine writes into the `templateData` of a widget, by kind of widget. A prop
 * with one of these names would hide the field, so a prop cannot have one of them: the bindings
 * throw in dev mode, and the type `WidgetExtraProps` refuses such a props type.
 *
 * A display widget gets no field of the engine, so its props can use any of these names.
 */
export const ENGINE_FIELDS = {
  input: ['value', 'errors', 'touched', 'rows'],
  layout: ['children'],
  action: ['invalid'],
  display: [],
} as const satisfies Record<FormWidget['kind'], readonly string[]>;

/**
 * The names of the fields of the engine for one kind of widget.
 *
 * @param kind - The kind of the widget. A kind that the engine does not know has no field.
 * @returns The names, or an empty list.
 */
export function engineFieldsOf(kind: string | undefined): readonly string[] {
  if (kind === undefined || !Object.prototype.hasOwnProperty.call(ENGINE_FIELDS, kind)) {
    return [];
  }
  return ENGINE_FIELDS[kind as FormWidget['kind']];
}
