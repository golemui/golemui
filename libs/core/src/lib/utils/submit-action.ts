// Only type imports: the internals entry re-exports this module, and a value import of the widget
// decoders would add them to every bundle of that entry, also when nothing calls this function.
import type { FormWidget, LayoutWidget } from '../form-widget.js';

/**
 * Tells whether a widget of a decoded form definition is a submit button, or holds one at any
 * depth: in the `children` of a layout or in the row layout of a repeater. The definition decides,
 * so a submit button that `include` or `exclude` hides counts too.
 *
 * @param widget - A decoded widget, such as the root layout `formDef.form` of the form state.
 * @returns `true` when the widget or a widget inside it is an action with `actionType: 'submit'`.
 *
 * @example
 * hasSubmitAction(state.formDef.form); // true for a sign-in form, false for a list of customers
 */
export function hasSubmitAction(widget: FormWidget<string>): boolean {
  switch (widget.kind) {
    case 'action':
      return widget.actionType === 'submit';
    case 'layout':
      return widget.children.some(hasSubmitAction);
    case 'input':
      // A decoded repeater always has its row layout in `props.template`.
      return (
        widget.type === 'repeater' &&
        hasSubmitAction((widget.props as { template: LayoutWidget<string> }).template)
      );
    default:
      return false;
  }
}
