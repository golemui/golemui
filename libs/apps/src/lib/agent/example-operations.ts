import type { AppDocument } from '../format/app-document.js';
import type { AppPatchOperation } from '../operations/app-operation.js';
import type { AppPageBody } from '../validate/page-body.js';
import { widgetsOf } from '../validate/page-body.js';
import { describeData } from './data-text.js';

/** A longer value stands on several lines, so that a line stays easy to read. */
const LONGEST_JSON_LINE = 200;
/** The page of a new app. Its `body` is empty. */
const START_PAGE = 'home';
/** The maps of a document that a new app does not have. */
const OPTIONAL_MAPS = ['app', 'sources', 'handlers', 'dialogs'] as const;

/**
 * Writes an example app as the list of the operations that make it. The start is a new app: its one
 * page `home` has an empty `body`, and it has no other map than `pages`.
 *
 * @param document - The example app.
 * @returns The operations.
 */
export function operationsOf(document: AppDocument): AppPatchOperation[] {
  const { pages, start } = document;
  const maps = OPTIONAL_MAPS.filter((key) => document[key] !== undefined);
  return [
    ...maps.map((key) => ({ op: 'add', path: `/${key}`, value: document[key] })),
    ...Object.entries(pages).map(([id, page]) => ({
      op: 'add',
      path: `/pages/${id}`,
      value: page,
    })),
    ...(start === `pages.${START_PAGE}` ? [] : [{ op: 'replace', path: '/start', value: start }]),
    ...(Object.hasOwn(pages, START_PAGE) ? [] : [{ op: 'remove', path: `/pages/${START_PAGE}` }]),
  ] as AppPatchOperation[];
}

/**
 * Gives the widget types that an example uses, also inside a layout and inside a row.
 *
 * @param example - An app or one page body.
 * @returns The types. One type can stand in the list several times.
 */
export function widgetTypesOf(example: AppDocument | AppPageBody): string[] {
  const surfaces =
    'pages' in example
      ? [...Object.values(example.pages), ...Object.values(example.dialogs ?? {})]
      : [example];
  return surfaces.flatMap((surface) => widgetsOf(surface).map(({ widget }) => widget.type));
}

/**
 * Writes a JSON value with a new line only where a line would be long.
 *
 * @param value - The value.
 * @returns The JSON text.
 */
export function textOfJson(value: unknown): string {
  const text = describeData(value);
  if (text.length <= LONGEST_JSON_LINE || typeof value !== 'object' || value === null) {
    return text;
  }
  if (Array.isArray(value)) {
    return `[\n${value.map(textOfJson).join(',\n')}\n]`;
  }
  const entries = Object.entries(value).filter(([, item]) => item !== undefined);
  const lines = entries.map(([key, item]) => `${describeData(key)}:${textOfJson(item)}`);
  return `{\n${lines.join(',\n')}\n}`;
}
