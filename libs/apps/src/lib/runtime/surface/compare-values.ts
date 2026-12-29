import { isPlainObject } from '../../decode/describe-value.js';
import { childOf, itemShapeOf, type ValueShape } from '../compile/surface-shape.js';
import { isSameLocalTime } from './local-time.js';

/**
 * Says if an input shows nothing for a value.
 *
 * @param value - Any value.
 * @returns `true` for `undefined`, `null` and an empty text. An empty list is a value, because the
 * form sends it.
 */
export function isEmpty(value: unknown): boolean {
  return value === undefined || value === null || value === '';
}

/**
 * Gives the rows of a repeater.
 *
 * @param value - The value of the repeater.
 * @returns An empty list for a value that is no list, because the repeater then shows no row. An
 * empty place of a list becomes `undefined`, because the methods of a list leave it out.
 */
export function rowsOf(value: unknown): readonly unknown[] {
  return Array.isArray(value) ? Array.from(value) : [];
}

/**
 * Says if a value can have values below it.
 *
 * @param value - Any value.
 * @returns `false` for an object of a class, such as a `File`.
 */
export function isListOrObject(value: unknown): value is object {
  return Array.isArray(value) || isPlainObject(value);
}

function hasInputsBelow(shape: ValueShape | undefined): boolean {
  return shape !== undefined && shape.keys.size > 0;
}

/**
 * Says if two values are the same for the user: two empty values, or two texts of one time.
 *
 * @param first - A value of the form or of its data.
 * @param second - The value to compare it with.
 * @param shape - What the widgets say about the value.
 * @param hasTimes - `true` for a part of a date with a time, such as the start of a range.
 * @returns `true` for the same value. A value with no input must be equal.
 */
export function isSameValue(
  first: unknown,
  second: unknown,
  shape: ValueShape | undefined,
  hasTimes = false,
): boolean {
  if (first === second) {
    return true;
  }
  const canHaveTimes = hasTimes || shape?.dateTime !== undefined;
  if (shape?.row !== undefined) {
    return isSameList(rowsOf(first), rowsOf(second), shape, canHaveTimes);
  }
  if ((shape?.isInput === true || canHaveTimes) && !hasInputsBelow(shape) && isEmpty(first)) {
    return isEmpty(second);
  }
  if (canHaveTimes && typeof first === 'string' && typeof second === 'string') {
    return isSameLocalTime(first, second);
  }
  if (hasInputsBelow(shape)) {
    // The form makes the parent of an input, so a missing parent is the same as an empty one.
    return isSameObject(
      isEmpty(first) ? {} : first,
      isEmpty(second) ? {} : second,
      shape,
      canHaveTimes,
    );
  }
  if (Array.isArray(first) && Array.isArray(second)) {
    return isSameList(rowsOf(first), rowsOf(second), shape, canHaveTimes);
  }
  if (isPlainObject(first) && isPlainObject(second)) {
    return isSameObject(first, second, shape, canHaveTimes);
  }
  return Object.is(first, second);
}

function isSameList(
  first: readonly unknown[],
  second: readonly unknown[],
  shape: ValueShape | undefined,
  hasTimes: boolean,
): boolean {
  return (
    first.length === second.length &&
    first.every((item, index) =>
      isSameValue(item, second[index], itemShapeOf(shape, index), hasTimes),
    )
  );
}

/**
 * Gives a value of an object. A missing key counts as the `defaultValue`, because the form writes it
 * there. During an error the form did not write it yet.
 *
 * @param value - An object or a list of the data.
 * @param key - A key of it.
 * @param shape - What the widgets say about the object.
 * @returns `undefined` for a missing key with no `defaultValue`.
 */
export function childOrDefault(
  value: unknown,
  key: string,
  shape: ValueShape | undefined,
): unknown {
  return isListOrObject(value) && Object.hasOwn(value, key)
    ? childOf(value, key)
    : shape?.keys.get(key)?.defaultValue;
}

function isSameObject(
  first: unknown,
  second: unknown,
  shape: ValueShape | undefined,
  hasTimes: boolean,
): boolean {
  if (!isListOrObject(first) || !isListOrObject(second)) {
    return Object.is(first, second);
  }
  return [...new Set([...Object.keys(first), ...Object.keys(second)])].every((key) =>
    isSameValue(
      childOrDefault(first, key, shape),
      childOrDefault(second, key, shape),
      shape?.keys.get(key),
      hasTimes,
    ),
  );
}

/**
 * Gives the parts of a value that no input edits. `undefined` when there is none. The user adds and
 * removes the rows of a repeater, so they are no such part.
 */
function fixedPartOf(value: unknown, shape: ValueShape | undefined): unknown {
  if (value === undefined || value === null || shape?.isInput === true) {
    return undefined;
  }
  if (!isListOrObject(value)) {
    return value;
  }
  const entries = Object.keys(value)
    // Two objects with another order of the keys are the same.
    .sort()
    .map((key) => [key, fixedPartOf(childOf(value, key), shape?.keys.get(key))])
    .filter(([, part]) => part !== undefined);
  return entries.length === 0 && hasInputsBelow(shape) ? undefined : Object.fromEntries(entries);
}

/**
 * Says if two rows have the same values with no input, such as a price that only a step changes.
 *
 * @param first - A row of a repeater.
 * @param second - The row to compare it with.
 * @param shape - The shape of one row.
 * @returns `true` also for two rows with no such value.
 */
export function hasSameFixedPart(first: unknown, second: unknown, shape: ValueShape): boolean {
  return JSON.stringify(fixedPartOf(first, shape)) === JSON.stringify(fixedPartOf(second, shape));
}

/** The key that names the record of a row when no input edits it. */
const ID_KEY = 'id';

type RowIds = readonly (string | undefined)[];

/**
 * Gives the id that each row has, also an id that two rows have.
 *
 * @param rows - The rows of a repeater.
 * @param shape - The shape of one row.
 * @returns `undefined` for a row with no id. An `id` that an input edits names no record.
 */
export function writtenIdsOf(rows: readonly unknown[], shape: ValueShape): RowIds {
  const isEdited = shape.isInput || shape.keys.has(ID_KEY);
  return rows.map((row) => {
    const id = isEdited ? undefined : childOf(row, ID_KEY);
    return typeof id === 'number' || (typeof id === 'string' && id !== '') ? String(id) : undefined;
  });
}

/**
 * Gives the id of each row.
 *
 * @param rows - The rows of a repeater.
 * @param shape - The shape of one row.
 * @returns `undefined` for a row with no id. A list with one id two times has no ids.
 */
export function idsOf(rows: readonly unknown[], shape: ValueShape): RowIds {
  const ids = writtenIdsOf(rows, shape);
  const known = ids.filter((id) => id !== undefined);
  return new Set(known).size === known.length ? ids : rows.map(() => undefined);
}

/**
 * Says if two lists of a repeater have the same rows in the same order. The `id` of a row says it.
 * With no `id`, all values with no input must be the same.
 *
 * @param first - The value of a repeater.
 * @param second - The value to compare it with.
 * @param shape - The shape of one row.
 * @returns `true` when nothing says that a row is another record than the row with the same index in
 * the other list.
 */
export function hasSameRows(first: unknown, second: unknown, shape: ValueShape): boolean {
  const rows = rowsOf(first);
  const others = rowsOf(second);
  if (rows.length !== others.length) {
    return false;
  }
  const ids = idsOf(rows, shape);
  const otherIds = idsOf(others, shape);
  return rows.every(
    (row, index) =>
      ids[index] === otherIds[index] &&
      (ids[index] !== undefined || hasSameFixedPart(row, others[index], shape)),
  );
}

/**
 * Gives the rows whose `id` another list does not have.
 *
 * @param rows - The rows of a repeater.
 * @param others - The list to look in.
 * @param shape - The shape of one row.
 * @returns The rows, also each one with no `id`.
 */
export function rowsNotIn(
  rows: readonly unknown[],
  others: readonly unknown[],
  shape: ValueShape,
): readonly unknown[] {
  const otherIds = new Set(writtenIdsOf(others, shape));
  otherIds.delete(undefined);
  const ids = writtenIdsOf(rows, shape);
  return rows.filter((_row, index) => !otherIds.has(ids[index]));
}

/** How `rowFinder` compares rows that can have no key for some values. */
type IncompleteRows = {
  /**
   * Rows of before. A new row has no `id`, so it is no row whose `id` the list had before.
   */
  readonly olderRows: readonly unknown[];
  /**
   * Gives a row the values that it has no key for, from the row at the same index. Only the
   * comparison of the complete rows uses it, because an `id` from there would name a record.
   */
  readonly complete: (row: unknown, other: unknown, index: number) => unknown;
};

const COMPLETE_ROWS: IncompleteRows = { olderRows: [], complete: (row) => row };

/**
 * Finds the rows of one list in another one, so that a text goes only into the row where the user
 * typed it.
 *
 * @param rows - The rows to find.
 * @param others - The list to look in.
 * @param shape - The shape of one row.
 * @param incomplete - What to do with a row that has no key for some values.
 * @returns A function from the index of a row to its index in `others`. It gives `undefined` when
 * the row is not there, and when nothing says which row it is. A row with no `id` is found only at
 * its own index and only when the complete row is the same. Another value with no input, such as a
 * currency, does not name a record.
 */
export function rowFinder(
  rows: readonly unknown[],
  others: readonly unknown[],
  shape: ValueShape,
  { olderRows, complete }: IncompleteRows = COMPLETE_ROWS,
): (index: number) => number | undefined {
  const ids = idsOf(rows, shape);
  const otherIds = idsOf(others, shape);
  const positions = new Map(otherIds.map((id, index) => [id, index]));
  const writtenIds = writtenIdsOf(rows, shape);
  const otherWrittenIds = writtenIdsOf(others, shape);
  const knownIds = new Set([...writtenIds, ...writtenIdsOf(olderRows, shape)]);
  return (index) => {
    if (ids[index] !== undefined && positions.has(ids[index])) {
      return positions.get(ids[index]);
    }
    const other = others[index];
    const otherId = otherWrittenIds[index];
    const isOtherRecord =
      writtenIds[index] === undefined && otherId !== undefined && knownIds.has(otherId);
    return index < others.length &&
      !isOtherRecord &&
      isSameValue(complete(rows[index], other, index), other, shape)
      ? index
      : undefined;
  };
}

/**
 * Finds the version of before of each row.
 *
 * @param rows - The rows of a repeater now.
 * @param olderRows - The rows of before.
 * @param shape - The shape of one row.
 * @returns The older row with the same `id`. For a row with no `id` it is the one at the same index,
 * when this one has no `id` either. In a list with one `id` two times, the index counts too.
 */
export function olderVersionsOf(
  rows: readonly unknown[],
  olderRows: readonly unknown[],
  shape: ValueShape,
): readonly unknown[] {
  const positions = new Map(idsOf(olderRows, shape).map((id, index) => [id, index]));
  const writtenIds = writtenIdsOf(rows, shape);
  const olderWrittenIds = writtenIdsOf(olderRows, shape);
  return idsOf(rows, shape).map((id, index) => {
    if (id !== undefined && positions.has(id)) {
      return olderRows[positions.get(id) as number];
    }
    return writtenIds[index] === olderWrittenIds[index] ? olderRows[index] : undefined;
  });
}
