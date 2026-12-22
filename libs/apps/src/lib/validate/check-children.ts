import type { AppCatalogEntry } from '../catalog/app-catalog.js';
import { widgetOwner } from '../decode/decode-widget.js';
import { countInFullList, reportWrongValue } from '../decode/decoders.js';
import { childPointer } from '../decode/json-pointer.js';
import type { PlacedWidget } from './page-body.js';
import type { Validation } from './validation.js';

const HIDDEN_WIDGET_HINT = ' A widget that "include" or "exclude" hides counts too.';
const LAYOUT_WIDGET_HINT = ' One layout widget can hold several of them.';

function countOfWidgets(count: number): string {
  return `${count} ${count === 1 ? 'widget' : 'widgets'}`;
}

function wordsOfLimits(least: number, most: number): string {
  if (least === most) {
    return `exactly ${countOfWidgets(most)}`;
  }
  if (most === Infinity) {
    return `at least ${countOfWidgets(least)}`;
  }
  // Each list that gets a message has a child, so the number 1 is no limit.
  return least <= 1 ? `at most ${countOfWidgets(most)}` : `${least} to ${countOfWidgets(most)}`;
}

/**
 * Checks the number of children of a layout against the catalog entry of its type. An empty list
 * is always valid. Each written child counts, also one that `include` or `exclude` hides.
 *
 * @param placed - The widget and its place.
 * @param entry - The catalog entry of the type of the widget.
 * @param validation - The state of the call.
 */
export function checkChildren(
  { widget, pointer }: PlacedWidget,
  { minChildren = 0, maxChildren = Infinity }: AppCatalogEntry,
  { context }: Validation,
): void {
  if (widget.kind !== 'layout' || widget.children.length === 0) {
    return;
  }
  const count = widget.children.length;
  const isInRange = count >= minChildren && count <= maxChildren;
  if (isInRange || countInFullList(context)) {
    return;
  }
  const place = {
    pointer: childPointer(pointer, 'children'),
    name: `"children" of ${widgetOwner(widget, widget.kind)}`,
  };
  const expected = wordsOfLimits(minChildren, maxChildren);
  let hint = '';
  if (count > maxChildren) {
    hint = maxChildren === 0 ? HIDDEN_WIDGET_HINT : `${HIDDEN_WIDGET_HINT}${LAYOUT_WIDGET_HINT}`;
  }
  reportWrongValue(context, 'INVALID_VALUE', place, expected, countOfWidgets(count), hint);
}
