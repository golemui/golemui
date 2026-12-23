import { REPEATER_TYPE, ROW_TEMPLATE_PROP } from '../decode/decode-widget.js';
import type { PlainObject } from '../decode/describe-value.js';
import { isPlainObject } from '../decode/describe-value.js';
import { nameOfWidget } from '../validate/check-names.js';
import type { AppOperationIssue } from './operation-issue.js';
import { valueOfPart } from './walk-value.js';
import { isBelowBody } from './writable-paths.js';

/** The number of the parts of a widget in the list `body`, such as `/pages/customer/body/0`. */
const PART_COUNT_OF_WIDGET = 4;

/**
 * Gives the page or the dialog of a place of the document.
 *
 * @param parts - The path of the place.
 * @returns An object with the key `page` or `dialog`. It has no key for a place outside both.
 */
export function surfaceOfPlace(
  parts: readonly string[],
): Pick<AppOperationIssue, 'page' | 'dialog'> {
  const [collection, id] = parts;
  if (id === undefined) {
    return {};
  }
  if (collection === 'pages') {
    return { page: `pages.${id}` };
  }
  return collection === 'dialogs' ? { dialog: `dialogs.${id}` } : {};
}

/**
 * Gives the widget that two parts below another widget name: a child or the row of a repeater. A
 * child that is no object is no widget, so an issue about it names the widget around it.
 */
function widgetInside(widget: unknown, key: string, keyInside: string): PlainObject | undefined {
  const isRowTemplate =
    key === 'props' &&
    keyInside === ROW_TEMPLATE_PROP &&
    valueOfPart(widget, 'type') === REPEATER_TYPE;
  if (key !== 'children' && !isRowTemplate) {
    return undefined;
  }
  const value = valueOfPart(valueOfPart(widget, key), keyInside);
  return isPlainObject(value) ? value : undefined;
}

/**
 * Gives the name of the innermost widget around a place of the document.
 *
 * @param document - The document, in any form.
 * @param parts - The path of the place.
 * @returns `undefined` for a place outside a widget and for a widget with no name.
 */
export function widgetNameAt(document: unknown, parts: readonly string[]): string | undefined {
  if (!isBelowBody(parts)) {
    return undefined;
  }
  let widget = parts.slice(0, PART_COUNT_OF_WIDGET).reduce(valueOfPart, document);
  for (let index = PART_COUNT_OF_WIDGET; index + 1 < parts.length; index += 2) {
    const innerWidget = widgetInside(widget, parts[index], parts[index + 1]);
    if (innerWidget === undefined) {
      break;
    }
    widget = innerWidget;
  }
  return isPlainObject(widget) ? nameOfWidget(widget) : undefined;
}
