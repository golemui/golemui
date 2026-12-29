import type { State } from '@golemui/core';
import { copyOnWriteSet, get } from '@golemui/core/internals';
import { isPlainObject } from '../../decode/describe-value.js';
import { childOf, isRowIndex, type ValueShape } from '../compile/surface-shape.js';
import {
  childOrDefault,
  hasSameFixedPart,
  hasSameRows,
  isEmpty,
  isListOrObject,
  isSameValue,
  olderVersionsOf,
  rowFinder,
  rowsNotIn,
  rowsOf,
} from './compare-values.js';
import type { EnteredTimes, TextsOfTimes } from './entered-times.js';

type FormData = State['data'];

/** One value that the user changed. */
export type TypedValue = {
  /** Its path in the form now. */
  readonly path: string;
  /** Its path in the incoming data. The row of a repeater can have another index there. */
  readonly target: string;
  /** The value of the form. For a repeater it is the complete list. */
  readonly value: unknown;
  /** The value of before the change. */
  readonly start: unknown;
  readonly shape: ValueShape;
};

/** Three versions of the data of one form. */
export type TypedSearch = {
  readonly shape: ValueShape;
  /** The data of the form now. */
  readonly current: unknown;
  /** The data of before the changes of the user. */
  readonly start: unknown;
  /** The data in which the changes get a place. */
  readonly incoming: unknown;
  /**
   * The paths of the inputs that report an issue of their own. An empty one of them refused the
   * typed text, such as half a date, and this text is only in the web component.
   */
  readonly refusedPaths: readonly string[];
  /** The paths of the values that the user changed to a value that nobody kept. They are empty. */
  readonly emptiedPaths?: readonly string[];
};

/** One value of the three versions. */
type Place = Omit<TypedSearch, 'refusedPaths' | 'emptiedPaths'> & {
  readonly path: string;
  readonly target: string;
};

/**
 * Adds a key to a path.
 *
 * @param path - The path. It is empty for the complete data.
 * @param key - A key of an object, or an index of a list.
 * @returns For example `lines.0`.
 */
export function pathBelow(path: string, key: string | number): string {
  return path === '' ? String(key) : `${path}.${key}`;
}

/**
 * Says if data has a value at a path.
 *
 * @param data - The data of a form.
 * @param path - The path of a value.
 * @returns `true` also for a key with the value `undefined` or `null`.
 */
export function hasPath(data: unknown, path: string): boolean {
  const cut = path.lastIndexOf('.');
  const parent = cut === -1 ? data : path.slice(0, cut).split('.').reduce<unknown>(childOf, data);
  return (
    typeof parent === 'object' && parent !== null && Object.hasOwn(parent, path.slice(cut + 1))
  );
}

/**
 * Finds what the user changed. A change in a row gives only the input of this row. It gives the
 * complete list when the text could go into another record or get lost: the user added or removed a
 * row, the incoming data does not have the row, a step changed a value of the row with no input, or
 * half a date is in a row that moved.
 *
 * @param search - The three versions of the data.
 * @returns The changed values, also the ones of hidden inputs.
 */
export function typedValuesOf({
  refusedPaths,
  emptiedPaths = [],
  ...versions
}: TypedSearch): TypedValue[] {
  const typed: TypedValue[] = [];
  const emptied = new Set(emptiedPaths);
  const pathsAroundEmptied = new Set(emptiedPaths.flatMap(pathsAround));

  const hasRefusedText = (path: string) =>
    refusedPaths.some((refused) => refused === path || refused.startsWith(`${path}.`));
  const isEmptyChange = (path: string) =>
    refusedPaths.includes(path) ||
    (emptied.size > 0 && pathsAround(path).some((around) => emptied.has(around)));

  function visit(place: Place): void {
    const { path, target, current, start, incoming, shape } = place;
    if (shape.row !== undefined) {
      visitRows(place, shape.row);
    } else if (
      shape.isInput &&
      (!isSameValue(current, start, shape) || (isEmpty(current) && isEmptyChange(path)))
    ) {
      typed.push({ path, target, value: current, start, shape });
    }
    for (const [key, below] of shape.keys) {
      if (shape.row !== undefined && isRowIndex(key)) {
        // `visitRows` gives the complete list for it, because the row can have another index now.
        continue;
      }
      visit({
        path: pathBelow(path, key),
        target: pathBelow(target, key),
        current: childOrDefault(current, key, shape),
        start: childOrDefault(start, key, shape),
        incoming: childOf(incoming, key),
        shape: below,
      });
    }
  }

  function visitRows({ path, target, current, start, incoming, shape }: Place, row: ValueShape) {
    const completeList: TypedValue = { path, target, value: current, start, shape };
    if (!hasSameRows(current, start, row)) {
      typed.push(completeList);
      return;
    }
    const startRows = rowsOf(start);
    const incomingRows = rowsOf(incoming);
    const indexOf = incompleteRowFinder(startRows, incomingRows, startRows, row);
    const changedRows = [...rowsOf(current).entries()].filter(
      ([index, value]) =>
        !isSameValue(value, startRows[index], row) ||
        hasRefusedText(pathBelow(path, index)) ||
        pathsAroundEmptied.has(pathBelow(path, index)),
    );
    const places = changedRows.map(([index, value]): Place | undefined => {
      const rowPath = pathBelow(path, index);
      const targetIndex = indexOf(index);
      // Half a date stays in the web component at its position, so its row cannot move.
      return targetIndex === undefined ||
        (targetIndex !== index && hasRefusedText(rowPath)) ||
        !hasSameFixedPart(value, startRows[index], row)
        ? undefined
        : {
            path: rowPath,
            target: pathBelow(target, targetIndex),
            current: value,
            start: startRows[index],
            incoming: incomingRows[targetIndex],
            shape: row,
          };
    });
    const known = places.filter((place) => place !== undefined);
    if (known.length < places.length) {
      typed.push(completeList);
    } else {
      known.forEach(visit);
    }
  }

  visit({ ...versions, path: '', target: '' });
  return typed;
}

/** The data of a form with the texts of the times that entered. */
export type FilledData = { readonly data: FormData; readonly times: EnteredTimes };

/** The paths of the times that move with a changed value: its own one, and each one in a list. */
function timePathsOf(times: EnteredTimes, path: string, shape: ValueShape): string[] {
  if (shape.row === undefined) {
    return times.has(path) ? [path] : [];
  }
  return [...times.keys()].filter((timePath) => timePath.startsWith(`${path}.`));
}

/**
 * Writes the changes of the user into the incoming data.
 *
 * @param typed - The changes, from `typedValuesOf`.
 * @param incoming - The new data. Its times are the ones of its own values.
 * @param times - The texts of the times that the form had before.
 * @param areComplete - `true` when a missing key says that a step removed the value. Else it is a
 * value that nobody kept, and it comes from the incoming data.
 * @returns New data with its times. A changed range keeps the text of the end that the user did not
 * change.
 */
export function withTypedValues(
  typed: readonly TypedValue[],
  incoming: FilledData,
  times: EnteredTimes,
  { areComplete = false } = {},
): FilledData {
  let { data } = incoming;
  const nextTimes: EnteredTimes = new Map(incoming.times);
  for (const { path, target, value, start, shape } of typed) {
    const versions = { value, incoming: get(data, target), start };
    /** The path of each part that comes from the incoming data, and its path in the new data. */
    const taken = new Map<string, string>();
    const place = { ...versions, shape, path: target, incomingPath: target };
    data = copyOnWriteSet(data, target, areComplete ? value : withMissingValues(place, taken));
    for (const timePath of timePathsOf(incoming.times, target, shape)) {
      nextTimes.delete(timePath);
    }
    for (const timePath of timePathsOf(times, path, shape)) {
      nextTimes.set(`${target}${timePath.slice(path.length)}`, times.get(timePath) as TextsOfTimes);
    }
    copyTakenTimes(incoming.times, nextTimes, taken);
  }
  return { data, times: nextTimes };
}

/**
 * Gives the start values of a form: its data with no change of the user.
 *
 * @param data - The data of the form.
 * @param typed - The changes, from `typedValuesOf`.
 * @param incoming - The data in which the changes got a place.
 * @returns New data. A value that `incoming` does not have is the `defaultValue`.
 */
export function withoutTypedValues(
  data: FormData,
  typed: readonly TypedValue[],
  incoming: FormData,
): FormData {
  return typed.reduce<FormData>(
    (start, { target, shape: { defaultValue } }) =>
      copyOnWriteSet(
        start,
        target,
        hasPath(incoming, target) ? get(incoming, target) : defaultValue,
      ),
    data,
  );
}

/**
 * Copies the texts of the times in the values that a form took from other data.
 *
 * @param from - The times of the other data.
 * @param to - The times of the form.
 * @param taken - The path of each taken value there, and its path in the form.
 */
export function copyTakenTimes(
  from: EnteredTimes,
  to: EnteredTimes,
  taken: ReadonlyMap<string, string>,
): void {
  for (const [timePath, texts] of taken.size === 0 ? [] : from) {
    const takenPath = pathsAround(timePath).find((around) => taken.has(around));
    if (takenPath !== undefined) {
      to.set(`${taken.get(takenPath)}${timePath.slice(takenPath.length)}`, texts);
    }
  }
}

/** Gives a path and each path above it, such as `lines.0.at`, `lines.0` and `lines`. */
function pathsAround(path: string): string[] {
  return path.split('.').map((_, index, keys) => keys.slice(0, keys.length - index).join('.'));
}

/** A value of the user that can have no key for a part of it. */
type IncompleteValue = {
  readonly value: unknown;
  readonly incoming: unknown;
  /** The value of before the changes of the user. */
  readonly start: unknown;
  readonly shape: ValueShape;
  readonly path: string;
  /** The path of `incoming` in the incoming data. */
  readonly incomingPath: string;
};

/**
 * Finds the rows of a list that can have no key for some values: a list that was kept with no secret
 * value, and a new row to which the server gave a new `id`.
 */
function incompleteRowFinder(
  rows: readonly unknown[],
  incomingRows: readonly unknown[],
  startRows: readonly unknown[],
  row: ValueShape,
) {
  const starts = olderVersionsOf(rows, startRows, row);
  return rowFinder(rows, incomingRows, row, {
    olderRows: startRows,
    complete: (value, incoming, index) =>
      completeRow({
        value,
        incoming,
        start: starts[index],
        shape: row,
        path: '',
        incomingPath: '',
      }),
  });
}

/** Gives a row each value that it has no key for, also one with no input, such as an `id`. */
function completeRow(row: IncompleteValue, taken?: Map<string, string>): unknown {
  const { incoming } = row;
  const complete = withMissingValues(row, taken);
  if (!isPlainObject(complete) || !isPlainObject(incoming)) {
    return complete;
  }
  const isComplete = Object.keys(incoming).every((key) => Object.hasOwn(complete, key));
  return isComplete ? complete : { ...incoming, ...complete };
}

/**
 * Gives a value the parts of the incoming data that it has no key for: a secret value that was not
 * kept, and a value that the server added.
 *
 * @param place - The value.
 * @param taken - The function writes the path of each part that it takes into it.
 */
function withMissingValues(place: IncompleteValue, taken?: Map<string, string>): unknown {
  const { value, incoming, start, shape, path, incomingPath } = place;
  const { row } = shape;
  if (row !== undefined) {
    const rows = rowsOf(value);
    const incomingRows = rowsOf(incoming);
    const starts = olderVersionsOf(rows, rowsOf(start), row);
    const indexOf = incompleteRowFinder(rows, incomingRows, rowsOf(start), row);
    const complete = rows.map((item, index) => {
      const incomingIndex = indexOf(index);
      if (incomingIndex === undefined) {
        return item;
      }
      const rowPlace = {
        value: item,
        incoming: incomingRows[incomingIndex],
        start: starts[index],
        shape: row,
        path: pathBelow(path, index),
        incomingPath: pathBelow(incomingPath, incomingIndex),
      };
      return completeRow(rowPlace, taken);
    });
    return complete.every((item, index) => item === rows[index]) ? value : complete;
  }
  if (!isPlainObject(value) || !isPlainObject(incoming)) {
    return value;
  }
  let complete = value;
  for (const [key, below] of shape.keys) {
    if (!Object.hasOwn(incoming, key)) {
      continue;
    }
    const keyPath = pathBelow(path, key);
    const incomingKeyPath = pathBelow(incomingPath, key);
    if (!Object.hasOwn(value, key)) {
      taken?.set(incomingKeyPath, keyPath);
      complete = { ...complete, [key]: incoming[key] };
      continue;
    }
    const keyPlace = {
      value: value[key],
      incoming: incoming[key],
      start: childOf(start, key),
      shape: below,
      path: keyPath,
      incomingPath: incomingKeyPath,
    };
    const item = withMissingValues(keyPlace, taken);
    if (item !== value[key]) {
      complete = { ...complete, [key]: item };
    }
  }
  return complete;
}

/**
 * Puts saved values over the start values. An input that was not sent, because it was hidden,
 * keeps its start value.
 *
 * @param start - The start value.
 * @param saved - The value that was sent, as it enters a form.
 * @param current - The value of the form. A reload before the save can have an `id` for a sent row.
 * @param shape - What the widgets say about the value.
 * @returns The new start value.
 */
export function withSavedValues(
  start: unknown,
  saved: unknown,
  current: unknown,
  shape: ValueShape | undefined,
): unknown {
  const row = shape?.row;
  if (row !== undefined && isListOrObject(saved)) {
    const startRows = rowsOf(start);
    const savedRows = rowsOf(saved);
    const currentRows = rowsOf(current);
    const isSameList = hasSameRows(savedRows, startRows, row);
    const removedRows = rowsNotIn(startRows, currentRows, row);
    const indexOf = incompleteRowFinder(savedRows, startRows, removedRows, row);
    const currentVersions = olderVersionsOf(savedRows, currentRows, row);
    const startIndexes = savedRows.map((_row, index) => (isSameList ? index : indexOf(index)));
    const newRows = savedRows.map((item, index) => {
      const startIndex = startIndexes[index];
      const currentRow = currentVersions[index] ?? currentRows[index];
      return startIndex === undefined
        ? item
        : withSavedValues(startRows[startIndex], item, currentRow, row);
    });
    if (startIndexes.includes(undefined) || !hasSameRows(currentRows, startRows, row)) {
      return newRows;
    }
    // A reload before the save can have more rows and another order, and the form shows them.
    const savedAt = new Map(startIndexes.map((startIndex, index) => [startIndex, index]));
    return startRows.map((startRow, startIndex) => {
      const index = savedAt.get(startIndex);
      return index === undefined ? startRow : newRows[index];
    });
  }
  if (shape === undefined || shape.keys.size === 0) {
    return saved;
  }
  if (Array.isArray(saved)) {
    // An input with an index in its path. A hidden one, or one that was not sent, has no item.
    const length = Math.max(saved.length, rowsOf(start).length);
    return Array.from({ length }, (_, index) => {
      const startItem = childOf(start, String(index));
      return index in saved
        ? withSavedValues(
            startItem,
            saved[index],
            childOf(current, String(index)),
            shape.keys.get(String(index)),
          )
        : startItem;
    });
  }
  if (!isPlainObject(saved)) {
    return saved;
  }
  const entries = Object.entries(saved).map(([key, item]) => [
    key,
    withSavedValues(childOf(start, key), item, childOf(current, key), shape.keys.get(key)),
  ]);
  return { ...(isPlainObject(start) ? start : {}), ...Object.fromEntries(entries) };
}
