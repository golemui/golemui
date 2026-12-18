import type { AppCatalogEntry } from '../catalog/app-catalog.js';
import { widgetOwner } from '../decode/decode-widget.js';
import { didYouMean, reportCostlyIssue, reportWrongValue } from '../decode/decoders.js';
import { describeValue, quoteText } from '../decode/describe-value.js';
import { childPointer } from '../decode/json-pointer.js';
import type { PlacedWidget } from './page-body.js';
import type { Validation } from './validation.js';

function allowedTypesSentence(allowedTypes: readonly string[]): string {
  if (allowedTypes.length === 0) {
    return ' No widget type is allowed.';
  }
  return ` Allowed types: ${allowedTypes.join(', ')}.`;
}

/**
 * Finds the catalog entry of a widget. It reports a type that the catalog does not have, a type
 * that the host does not allow, and a kind that differs from the kind of the entry.
 *
 * @param placed - The widget and its place.
 * @param validation - The state of the call.
 * @returns The entry. `undefined` for a type that the widget cannot have, and then no rule of
 * the catalog runs on the widget.
 */
export function entryOfWidget(
  placed: PlacedWidget,
  validation: Validation,
): AppCatalogEntry | undefined {
  const { widget, pointer } = placed;
  const { catalog, context, allowedTypes, allowedTypeSet } = validation;
  const owner = widgetOwner(widget, widget.kind);
  const typePointer = childPointer(pointer, 'type');
  // An own key only: `toString` is a member of every object, and it is no widget type.
  const entry = Object.hasOwn(catalog, widget.type) ? catalog[widget.type] : undefined;
  if (entry === undefined) {
    reportCostlyIssue(context, 'UNKNOWN_WIDGET_TYPE', typePointer, () => {
      const hint = didYouMean(widget.type, allowedTypes);
      const allowed = allowedTypesSentence(allowedTypes);
      return `Unknown widget type ${quoteText(widget.type)} on ${owner}.${allowed}${hint}`;
    });
    return undefined;
  }
  if (allowedTypeSet !== undefined && !allowedTypeSet.has(widget.type)) {
    reportCostlyIssue(context, 'WIDGET_TYPE_NOT_ALLOWED', typePointer, () => {
      const allowed = allowedTypesSentence(allowedTypes);
      return `The widget type ${quoteText(widget.type)} on ${owner} is not allowed.${allowed}`;
    });
    return undefined;
  }
  if (entry.kind !== widget.kind) {
    const place = { pointer: childPointer(pointer, 'kind'), name: `value of "kind" on ${owner}` };
    const expected = `${quoteText(entry.kind)}, the kind of the widget type ${quoteText(widget.type)}`;
    reportWrongValue(context, 'INVALID_VALUE', place, expected, describeValue(widget.kind));
  }
  return entry;
}
