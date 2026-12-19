import type { AppCatalogEntry } from '../catalog/app-catalog.js';
import { ROW_TEMPLATE_HINT, WIDGET_IN_ROW_HINT, widgetOwner } from '../decode/decode-widget.js';
import { didYouMean, reportCostlyIssue, reportWrongValue } from '../decode/decoders.js';
import { describeValue, quoteText } from '../decode/describe-value.js';
import { childPointer } from '../decode/json-pointer.js';
import type { PlacedWidget } from './page-body.js';
import type { Validation } from './validation.js';

/** The types that a widget at one position can have, and the sentences of a message about them. */
type AllowedTypes = {
  types: readonly string[];
  /** The sentence about the position, or the empty text. */
  positionHint: string;
  /** The sentence that lists the types. */
  sentence: string;
};

function allowedTypesSentence(types: readonly string[], noType: string, listStart: string): string {
  return types.length === 0 ? noType : `${listStart}${types.join(', ')}.`;
}

/** A row template is a layout widget, so its messages name only the layout types. */
function allowedTypesAt(placed: PlacedWidget, validation: Validation): AllowedTypes {
  if (placed.isRowTemplate) {
    const types = validation.allowedLayoutTypes;
    const sentence = allowedTypesSentence(
      types,
      ' No layout type is allowed.',
      ' Allowed layout types: ',
    );
    return { types, positionHint: ROW_TEMPLATE_HINT, sentence };
  }
  const types = validation.allowedTypes;
  const sentence = allowedTypesSentence(types, ' No widget type is allowed.', ' Allowed types: ');
  return { types, positionHint: '', sentence };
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
  const { catalog, context, allowedTypeSet } = validation;
  const owner = widgetOwner(widget, widget.kind);
  const typePointer = childPointer(pointer, 'type');
  // An own key only: `toString` is a member of every object, and it is no widget type.
  const entry = Object.hasOwn(catalog, widget.type) ? catalog[widget.type] : undefined;
  if (entry === undefined) {
    reportCostlyIssue(context, 'UNKNOWN_WIDGET_TYPE', typePointer, () => {
      const { types, positionHint, sentence } = allowedTypesAt(placed, validation);
      const start = `Unknown widget type ${quoteText(widget.type)} on ${owner}.`;
      return `${start}${positionHint}${sentence}${didYouMean(widget.type, types)}`;
    });
    return undefined;
  }
  if (allowedTypeSet !== undefined && !allowedTypeSet.has(widget.type)) {
    reportCostlyIssue(context, 'WIDGET_TYPE_NOT_ALLOWED', typePointer, () => {
      const { positionHint, sentence } = allowedTypesAt(placed, validation);
      const start = `The widget type ${quoteText(widget.type)} on ${owner} is not allowed.`;
      return `${start}${positionHint}${sentence}`;
    });
    return undefined;
  }
  if (entry.kind === widget.kind) {
    return entry;
  }
  const kindPointer = childPointer(pointer, 'kind');
  if (placed.isRowTemplate) {
    // The kind of a row template is right, so the message does not ask for the kind of the type.
    reportCostlyIssue(context, 'INVALID_VALUE', kindPointer, () => {
      const { sentence } = allowedTypesAt(placed, validation);
      const kindOfType = `the widget type ${quoteText(widget.type)} has the kind ${quoteText(entry.kind)}`;
      const start = `Invalid value of "kind" on ${owner}: ${kindOfType}.`;
      return `${start}${ROW_TEMPLATE_HINT}${sentence}${WIDGET_IN_ROW_HINT}`;
    });
    return entry;
  }
  const place = { pointer: kindPointer, name: `value of "kind" on ${owner}` };
  const expected = `${quoteText(entry.kind)}, the kind of the widget type ${quoteText(widget.type)}`;
  reportWrongValue(context, 'INVALID_VALUE', place, expected, describeValue(widget.kind));
  return entry;
}
