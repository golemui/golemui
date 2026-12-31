import { get } from '@golemui/core/internals';
import { isPlainObject } from '../../decode/describe-value.js';
import type { JsonObject } from '../../format/json-value.js';
import { isRowIndex } from '../compile/surface-shape.js';
import { isAtOrAbove } from '../surface/followed-rows.js';
import { isSameJson } from './same-json.js';

/** What says which record a page shows. */
export type RecordOfPage = {
  /** The args of the source that loads the record. One of them can name it, such as `me`. */
  readonly args: JsonObject;
  /** The data of the page that the args of the request were computed from. */
  readonly data: JsonObject;
  /** The record as the source has it. It also has each `id` whose input is hidden. */
  readonly record: unknown;
  /** The data after each step that wrote into the page before the request. */
  readonly written: { readonly [path: string]: JsonObject };
};

/** Some servers give a new record an id with only zeros. */
const NO_ID = /^[0-]*$/;
/** For example `id`, `orderId` and `order_id`, but not `paid`. */
const NAME_OF_ID = /^id$|(Id|ID|_id)$/;
/** An id with only digits can be equal to the id of another kind of record, or to an amount. */
const TEXT_ID = /\D/;

/** An id can be a number in the data and a text in the address. */
function idTextOf(value: unknown): string | undefined {
  const text = typeof value === 'number' || typeof value === 'string' ? String(value) : '';
  return NO_ID.test(text) ? undefined : text;
}

function isSameArg(first: unknown, second: unknown): boolean {
  const text = idTextOf(first);
  return text === undefined ? isSameJson(first, second) : text === idTextOf(second);
}

function idOf(value: unknown): string | undefined {
  return isPlainObject(value) ? idTextOf(value['id']) : undefined;
}

/** Gives the values in a list or an object, and none for another object, such as a file. */
function entriesOf(value: unknown): [string, unknown][] {
  return Array.isArray(value) || isPlainObject(value) ? Object.entries(value) : [];
}

function textsIn(value: unknown): string[] {
  const text = idTextOf(value);
  return text === undefined ? entriesOf(value).flatMap(([, inner]) => textsIn(inner)) : [text];
}

/** A place has no index, because a row can have another one in the record than in the page. */
function placeOf(path: string): string {
  return path
    .split('.')
    .filter((key) => !isRowIndex(key))
    .join('.');
}

/** Gives the paths of the objects with the id. The value itself has an empty path. */
function pathsWithId(value: unknown, id: string, keys: readonly string[] = []): string[] {
  return idOf(value) === id
    ? [keys.join('.')]
    : entriesOf(value).flatMap(([key, inner]) => pathsWithId(inner, id, [...keys, key]));
}

/** Gives the args that can name the record of the page, such as `orderId` in `{ id, orderId }`. */
function namesIn(sent: JsonObject, isInside = false): [string, unknown][] {
  const entries = Object.entries(sent);
  // `{ id }` alone names a record. With more keys, an object can be a copy of the record.
  const isCopy = isInside && entries.length > 1;
  return entries
    .filter(([name]) => !isCopy || name !== 'id')
    .flatMap(([name, value]) => (isPlainObject(value) ? namesIn(value, true) : [[name, value]]));
}

function isOnlyId(value: unknown): boolean {
  return idOf(value) !== undefined && entriesOf(value).length === 1;
}

/** Gives the path of the list of a row, and an empty path for a part that is in no row. */
function listPathOf(path: string): string {
  const keys = path.split('.');
  return keys.slice(0, Math.max(0, keys.findIndex(isRowIndex))).join('.');
}

function lengthOf(value: unknown): number | undefined {
  return Array.isArray(value) ? value.length : undefined;
}

function hasCopyOf(values: readonly unknown[], sent: unknown): boolean {
  return entriesOf(sent).some(
    ([, inner]) =>
      // The length comes first, because a long list has many keys to compare.
      values.some((value) => lengthOf(value) === lengthOf(inner) && isSameJson(value, inner)) ||
      hasCopyOf(values, inner),
  );
}

/**
 * Says if a request saves the record of a page. It does not when it has the `id` of another record.
 * In doubt it is a save, because a question about unsaved changes after a good save is the worse
 * mistake.
 *
 * @param args - The args of the request.
 * @param sentPaths - The paths of the values that the args read. An empty text is the complete data.
 * @param page - What says which record the page shows.
 * @returns `true` also for a request that saves only a part of the record, such as the customer of
 * an order, when it sends a value of this part.
 * @example
 * const data = { id: 'r_1', notes: 'typed', customer: { id: 'c_1', name: 'typed' } };
 * const page = { args: { id: 'r_1' }, data, record: data, written: {} };
 * isSaveOfPage({ id: 'r_2', notes: 'typed' }, ['notes'], page); // false
 * isSaveOfPage({ id: 'c_1', name: 'typed' }, ['customer.name'], page); // true
 */
export function isSaveOfPage(
  args: JsonObject,
  sentPaths: readonly string[],
  { args: sourceArgs, data, record, written }: RecordOfPage,
): boolean {
  const [onlyArg, ...otherArgs] = Object.values(args);
  // Many requests have only one arg, the object that they send. With more args, such as
  // `{ orderId, notes, customer }`, an object can be a part of the record.
  const sent = Object.hasOwn(args, 'id') || otherArgs.length > 0 ? args : onlyArg;
  const id = idOf(sent);
  const idOfPage = idOf(record);
  // The data has no key for a hidden input.
  const isIdChanged = [data, ...Object.values(written)].some(
    (values) => Object.hasOwn(values, 'id') && idOf(values) !== idOfPage,
  );
  // A new record has no id yet.
  if (!isPlainObject(sent) || id === undefined || idOfPage === undefined || isIdChanged) {
    return true;
  }
  // The source can load the record by another id, such as `me`.
  if (id === idOf(sourceArgs)) {
    return true;
  }

  const idsInSource = Object.entries(sourceArgs)
    .filter(([name]) => NAME_OF_ID.test(name))
    .map(([, value]) => idTextOf(value));
  // Without its id, the source can have another name of the record, such as `me`.
  const names = idsInSource.includes(idOfPage) ? [idOfPage] : [idOfPage, ...textsIn(sourceArgs)];
  // A new line of an order has an `id` of its own, and the `orderId` of the page.
  const namesPage = namesIn(sent).some(([name, value]) =>
    NAME_OF_ID.test(name)
      ? names.includes(idTextOf(value) ?? '')
      : TEXT_ID.test(idOfPage) && value === idOfPage,
  );
  // A source can load the page by a name such as `slug`.
  const hasArgsOfSource =
    Object.keys(sourceArgs).length > 0 &&
    Object.entries(sourceArgs).every(([name, value]) => isSameArg(value, sent[name]));
  if (namesPage || hasArgsOfSource) {
    return true;
  }

  const parts = [data, record, ...Object.values(written)].flatMap((value) =>
    pathsWithId(value, id),
  );
  const placesOfParts = [...new Set(parts.map(placeOf))];
  // The id of the other record says nothing about the values of it.
  const sendsPart = [
    ...sentPaths.filter((path) => !isOnlyId(get(data, path))),
    ...Object.keys(written),
  ]
    .filter((path) => !path.endsWith('.id'))
    .map(placeOf)
    .some((place) =>
      placesOfParts.some(
        (part) => place === '' || isAtOrAbove(part, place) || isAtOrAbove(place, part),
      ),
    );
  if (!sendsPart || TEXT_ID.test(id)) {
    return sendsPart;
  }

  // A row of the page can have the same number as the other record that gets a copy of all rows. One
  // row alone is no copy, because a save of this row sends it.
  const lists = [...new Set(parts.map(listPathOf))]
    .map((path) => get(data, path))
    .filter((list) => entriesOf(list).length > 1);
  return !hasCopyOf([data, ...lists], sent);
}
