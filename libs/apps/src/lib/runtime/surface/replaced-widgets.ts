import { ROW_TEMPLATE_PROP } from '../../decode/decode-widget.js';
import type { AppWidget } from '../../format/app-widget.js';
import { isSameJson } from '../handlers/same-json.js';

/** Leaves out the widgets inside a widget, because each of them is compared itself. */
function ownContentOf(widget: AppWidget): object {
  const { children: _children, props, ...keys } = widget as AppWidget & { children?: unknown };
  const { [ROW_TEMPLATE_PROP]: _template, ...ownProps } = props ?? {};
  return { ...keys, props: ownProps };
}

/**
 * Says if a new definition has the same widget.
 *
 * @param before - The widget of the definition before.
 * @param after - The widget with the same name in the new one.
 * @returns `true` also when only a widget inside it is different.
 */
export function isSameWidget(before: AppWidget, after: AppWidget | undefined): boolean {
  return (
    before === after ||
    (after !== undefined && isSameJson(ownContentOf(before), ownContentOf(after)))
  );
}

/**
 * Says if the component of a widget stays on the page with a new definition.
 *
 * @param before - The widget of the definition before.
 * @param after - The widget with the same name in the new one.
 * @returns `false` for another kind or type, and for an input of another value.
 */
export function isSameComponent(before: AppWidget, after: AppWidget): boolean {
  const pathOf = (widget: AppWidget) => (widget.kind === 'input' ? widget.path : undefined);
  return (
    before.kind === after.kind && before.type === after.type && pathOf(before) === pathOf(after)
  );
}

/**
 * Says if a value that a step wrote into a prop stays after a new definition. The form engine has
 * the same rule for the widgets that are on the page now.
 *
 * @param before - The widget of the definition before.
 * @param after - The widget with the same name in the new one.
 * @param prop - The name of the prop with no state.
 * @returns `false` for another kind or type, and when the prop has another value in the document.
 */
export function keepsPropOfStep(
  before: AppWidget,
  after: AppWidget | undefined,
  prop: string,
): boolean {
  if (after === undefined || before.kind !== after.kind || before.type !== after.type) {
    return false;
  }
  const valuesOf = ({ props = {} }: AppWidget) =>
    Object.fromEntries(
      Object.entries(props).filter(([key]) => key === prop || key.startsWith(`${prop}.`)),
    );
  return isSameJson(valuesOf(before), valuesOf(after));
}
