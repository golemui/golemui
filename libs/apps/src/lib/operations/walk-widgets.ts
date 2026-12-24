import { REPEATER_TYPE, ROW_TEMPLATE_PROP } from '../decode/decode-widget.js';
import type { PlainObject } from '../decode/describe-value.js';
import { isPlainObject, valueOfKey } from '../decode/describe-value.js';
import type { BatchWork } from './walk-value.js';
import { checkLevel, countPlaces } from './walk-value.js';

/**
 * What a walk over widgets does with each one.
 *
 * @param value - The widget. In a document that nobody checked, it can be any value.
 * @param around - What the visit of the widget around it returned.
 * @param trail - The path of the widget. The walk changes this list, so copy it to keep it.
 * @returns The value of `around` for the widgets inside it.
 */
export type VisitOfWidget<Around> = (
  value: unknown,
  around: Around,
  trail: readonly string[],
) => Around;

/**
 * Gives the row template of a repeater.
 *
 * @param widget - A widget. The keys can have wrong values, because nobody checked them.
 * @returns `undefined` for a widget of another type and for a repeater with no row template.
 */
export function rowTemplateOf(widget: PlainObject): unknown {
  const props = valueOfKey(widget, 'type') === REPEATER_TYPE && valueOfKey(widget, 'props');
  return isPlainObject(props) ? valueOfKey(props, ROW_TEMPLATE_PROP) : undefined;
}

/**
 * Visits the widgets inside one widget at every level: the children of a layout and the row
 * template of a repeater. A widget comes before the ones inside it. A value with a wrong form has
 * no widgets.
 *
 * @param work - The work of the batch. Each visited widget counts.
 * @param widget - The widget.
 * @param around - What `visit` gets for the widgets directly inside it.
 * @param visit - The visit of one widget.
 * @param trail - The path of the widget.
 * @throws An `OperationFault` for widgets with too many levels, and for a batch above its limit.
 */
export function walkWidgetsInside<Around>(
  work: BatchWork,
  widget: PlainObject,
  around: Around,
  visit: VisitOfWidget<Around>,
  trail: string[],
): void {
  checkLevel(trail.length);
  const children = valueOfKey(widget, 'children');
  if (Array.isArray(children)) {
    trail.push('children');
    walkWidgets(work, children, around, visit, trail);
    trail.pop();
  }
  const rowTemplate = rowTemplateOf(widget);
  if (rowTemplate !== undefined) {
    trail.push('props', ROW_TEMPLATE_PROP);
    walkWidget(work, rowTemplate, around, visit, trail);
    trail.length -= 2;
  }
}

function walkWidget<Around>(
  work: BatchWork,
  value: unknown,
  around: Around,
  visit: VisitOfWidget<Around>,
  trail: string[],
): void {
  countPlaces(work, 1);
  const aroundInside = visit(value, around, trail);
  if (isPlainObject(value)) {
    walkWidgetsInside(work, value, aroundInside, visit, trail);
  }
}

/**
 * Visits each widget of a list and every widget inside one, in the order of the document.
 *
 * @param work - The work of the batch. Each visited widget counts.
 * @param widgets - A `body` or the `children` of a layout.
 * @param around - What `visit` gets for the widgets of the list.
 * @param visit - The visit of one widget.
 * @param trail - The path of the list.
 * @throws An `OperationFault` for widgets with too many levels, and for a batch above its limit.
 */
export function walkWidgets<Around>(
  work: BatchWork,
  widgets: readonly unknown[],
  around: Around,
  visit: VisitOfWidget<Around>,
  trail: string[],
): void {
  for (const [index, value] of widgets.entries()) {
    trail.push(String(index));
    walkWidget(work, value, around, visit, trail);
    trail.pop();
  }
}
