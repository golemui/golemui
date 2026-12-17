import { type FormWidget, isActionWidget, isInputWidget, isLayoutWidget } from '../form-widget';
import { isRepeaterWidget } from './repeater';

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
  if (isActionWidget(widget)) {
    return widget.actionType === 'submit';
  }
  if (isLayoutWidget(widget)) {
    return widget.children.some(hasSubmitAction);
  }
  if (isInputWidget(widget) && isRepeaterWidget(widget)) {
    return hasSubmitAction(widget.props.template);
  }
  return false;
}
