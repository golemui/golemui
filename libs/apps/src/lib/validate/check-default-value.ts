import type { AppCatalogEntry } from '../catalog/app-catalog.js';
import { widgetOwner } from '../decode/decode-widget.js';
import { countInFullList } from '../decode/decoders.js';
import { childPointer } from '../decode/json-pointer.js';
import { checkImageUrls } from './check-image-urls.js';
import { reportShapeProblemsOfData } from './check-shape.js';
import type { PlacedWidget } from './page-body.js';
import type { WrittenValue } from './report-shape-problem.js';
import { reportShapeProblem } from './report-shape-problem.js';
import type { Validation } from './validation.js';

const NO_FIRST_VALUE_HINT = ' Leave out the key "defaultValue" for an input with no first value.';

/**
 * Checks the `defaultValue` of an input against the catalog entry of its type. An entry with no
 * shape for it says nothing.
 *
 * Another rule reports each `{{` in the value, so a text with a `{{` fits every shape here. The
 * check of the address of an image still reads such a text.
 *
 * @param placed - The widget and its place.
 * @param entry - The catalog entry of the type of the widget.
 * @param validation - The state of the call.
 */
export function checkDefaultValue(
  { widget, pointer }: PlacedWidget,
  entry: AppCatalogEntry,
  validation: Validation,
): void {
  const { context, patterns } = validation;
  const shape = entry.defaultValue;
  if (widget.kind !== 'input' || widget.defaultValue === undefined || shape === undefined) {
    return;
  }
  const written: WrittenValue = {
    value: widget.defaultValue,
    pointer: childPointer(pointer, 'defaultValue'),
    words: `"defaultValue" of ${widgetOwner(widget, widget.kind)}`,
  };
  const hint = written.value === null ? NO_FIRST_VALUE_HINT : '';
  const namedShapes = entry.$defs ?? {};
  reportShapeProblemsOfData(written.value, shape, namedShapes, patterns, (problemOf) => {
    if (!countInFullList(context)) {
      reportShapeProblem(problemOf(), written, context, hint);
    }
  });
  checkImageUrls(written, shape, namedShapes, validation);
}
