import type { State } from '@golemui/core';
import { isPlainObject } from '../../decode/describe-value.js';
import type { JsonObject } from '../../format/json-value.js';
import { childOf, itemShapeOf, isRowIndex, type ValueShape } from '../compile/surface-shape.js';
import { isSameJson } from '../handlers/same-json.js';
import { withSecretsInEachRow } from './kept-values.js';
import {
  hasSameRows,
  isSameValue,
  isEmpty,
  isListOrObject,
  rowsOf,
  writtenIdsOf,
} from './compare-values.js';
import { type EnteredTimes, withLocalTimes, withZonedTimes } from './entered-times.js';
import { copyTakenTimes, type FilledData, hasPath, pathBelow } from './typed-values.js';

type FormData = State['data'];

/** The shapes of a value before and after a new definition. */
type Shapes = { readonly before: ValueShape | undefined; readonly after: ValueShape | undefined };

/** `Object.is` also finds the same number `NaN`. */
const isSameList = (first: readonly unknown[], second: readonly unknown[]) =>
  first.every((item, index) => Object.is(item, second[index]));

/**
 * Writes each time as the inputs of a new definition write it. An input with a date and a time has
 * the local text with no zone, and each other input has the text of the server.
 *
 * @param data - The data of the form.
 * @param shapes - What the widgets of the two definitions say about the data.
 * @param times - The texts of the times that entered.
 * @param newTimes - The function writes the texts for the new definition into it.
 * @returns The data itself when no input with a time changed.
 */
export function withTimesOfNewShape(
  data: FormData,
  shapes: Shapes,
  times: EnteredTimes,
  newTimes: EnteredTimes,
): FormData {
  function changed(value: unknown, { before, after }: Shapes, path: string): unknown {
    if (isEmpty(value) || (before === undefined && after === undefined)) {
      return value;
    }
    if (before?.dateTime !== after?.dateTime) {
      newTimes.delete(path);
      // An input of the other definition can edit a part of the range or of the list.
      const text =
        before?.dateTime === undefined
          ? changed(value, { before, after: undefined }, path)
          : withZonedTimes(value, before.dateTime, times.get(path));
      return after?.dateTime === undefined
        ? changed(text, { before: undefined, after }, path)
        : withLocalTimes(text, after.dateTime, path, newTimes);
    }
    if (Array.isArray(value)) {
      const items = value.map((item, index) =>
        changed(
          item,
          { before: itemShapeOf(before, index), after: itemShapeOf(after, index) },
          pathBelow(path, index),
        ),
      );
      return isSameList(items, value) ? value : items;
    }
    if (!isPlainObject(value)) {
      return value;
    }
    const entries = Object.entries(value).map(([key, item]) => [
      key,
      changed(
        item,
        { before: before?.keys.get(key), after: after?.keys.get(key) },
        pathBelow(path, key),
      ),
    ]);
    return entries.every(([key, item]) => Object.is(item, value[key as string]))
      ? value
      : Object.fromEntries(entries);
  }
  return changed(data, shapes, '') as FormData;
}

/**
 * Finds the values that stay secret in a new definition. A value is secret by its place in the
 * data, because the form keeps its text there also when another input shows it.
 *
 * @param shapes - What the widgets of the two definitions say about the data.
 * @param secretValues - The values that a step or an earlier definition made secret.
 * @returns The shapes of the new definition.
 */
export function secretValuesOfNewShape(
  shapes: Shapes,
  secretValues: ReadonlySet<ValueShape>,
): Set<ValueShape> {
  const found = new Set<ValueShape>();
  const isSecretValue = (shape: ValueShape) => shape.isSecret === true || secretValues.has(shape);
  const hasSecretValue = (shape: ValueShape | undefined): boolean =>
    shape !== undefined &&
    (isSecretValue(shape) ||
      hasSecretValue(shape.row) ||
      [...shape.keys.values()].some(hasSecretValue));

  /**
   * @param shownBy - The nearest input of the new definition with the value as a part of its own.
   */
  function visit(
    { before, after }: Shapes,
    isInSecret: boolean,
    shownBy: ValueShape | undefined,
  ): void {
    if (after === undefined) {
      if (shownBy !== undefined && hasSecretValue(before)) {
        found.add(shownBy);
      }
      return;
    }
    if (before === undefined && !isInSecret) {
      return;
    }
    const isSecret = isInSecret || (before !== undefined && isSecretValue(before));
    if (isSecret) {
      found.add(after);
    }
    // `withoutRemovedSecrets` removes the value from the rows of a repeater.
    const input = after.isInput && after.row === undefined ? after : shownBy;
    for (const key of new Set([...(before?.keys.keys() ?? []), ...after.keys.keys()])) {
      // An input can have the path of one item, such as `codes.0`, and a repeater the one of all.
      const isItem = isRowIndex(key);
      const olds = [before?.keys.get(key), ...(isItem ? [before?.row] : [])];
      const news = [after.keys.get(key), ...(isItem ? [after.row] : [])];
      const newValues = news.filter((value) => value !== undefined);
      for (const old of olds) {
        (newValues.length === 0 ? [undefined] : newValues).forEach((value) =>
          visit({ before: old, after: value }, isSecret, input),
        );
      }
    }
    visit({ before: before?.row, after: after.row }, isSecret, input);
  }
  visit(shapes, false, undefined);
  return found;
}

/**
 * Removes the secret values whose input the new definition does not have any more, because no later
 * input would know that they are secret. A value stays when a new input shows the complete object
 * or list around it. A secret input at a fixed index removes the value of each row, because its row
 * can have another index now.
 *
 * @param data - The data of the form.
 * @param shapes - What the widgets of the two definitions say about the data.
 * @param secretValues - The values that a step or an earlier definition made secret.
 * @returns The data itself when no value goes away.
 */
export function withoutRemovedSecrets(
  data: FormData,
  shapes: Shapes,
  secretValues: ReadonlySet<ValueShape>,
): FormData {
  /**
   * Gives `undefined` for a value that goes away.
   *
   * @param own - The shapes of the value itself. The first ones have the secrets of a single row in
   * each row. With them alone, the input of one row would keep the secrets of a removed column.
   */
  function remaining(value: unknown, { before, after }: Shapes, own: Shapes): unknown {
    const shownBy = own.before === undefined ? after : own.after;
    if (before?.isSecret === true && shownBy === undefined) {
      return undefined;
    }
    if (before === undefined || (after?.isInput === true && after.row === undefined)) {
      return value;
    }
    if (Array.isArray(value)) {
      const items = value.map((item, index) =>
        remaining(
          item,
          { before: itemShapeOf(before, index), after: itemShapeOf(after, index) },
          { before: itemShapeOf(own.before, index), after: itemShapeOf(own.after, index) },
        ),
      );
      if (isSameList(items, value)) {
        return value;
      }
      return items.every((item) => item === undefined) ? undefined : items;
    }
    if (!isPlainObject(value)) {
      return value;
    }
    const entries = Object.entries(value).map(([key, item]) => [
      key,
      remaining(
        item,
        { before: before.keys.get(key), after: after?.keys.get(key) },
        { before: own.before?.keys.get(key), after: own.after?.keys.get(key) },
      ),
    ]);
    return entries.every(([key, item]) => Object.is(item, value[key as string]))
      ? value
      : Object.fromEntries(entries.filter(([, item]) => item !== undefined));
  }
  const before = shapes.before && withSecretsInEachRow(shapes.before, secretValues);
  const after = shapes.after && withSecretsInEachRow(shapes.after, secretValues);
  return remaining(data, { before, after }, shapes) as FormData;
}

/** Gives the index of each id. It is `'unknown'` for no id and for an id that two rows have. */
function indexesOfIds(ids: readonly (string | undefined)[]) {
  const indexes = new Map<string | undefined, number | 'unknown'>();
  ids.forEach((id, index) => {
    const isOnlyOne = id !== undefined && !indexes.has(id);
    indexes.set(id, isOnlyOne ? index : 'unknown');
  });
  return indexes;
}

/**
 * Finds the row of the record for each row of the form. The `id` of a row says it, and in a list
 * with the same rows the index.
 *
 * @returns A function from the index of a row to the index in the record. `undefined` is a new row.
 * `'unknown'` is a row that can be one of the record, but nothing says which one.
 */
function recordRowFinder(
  rows: readonly unknown[],
  recordRows: readonly unknown[],
  row: ValueShape,
): (index: number) => number | 'unknown' | undefined {
  if (hasSameRows(rows, recordRows, row)) {
    return (index) => index;
  }
  const ids = writtenIdsOf(rows, row);
  const recordIndexes = indexesOfIds(writtenIdsOf(recordRows, row));
  const ownIndexes = indexesOfIds(ids);
  return (index) => {
    const recordIndex = recordIndexes.get(ids[index]);
    return recordIndex === undefined || ownIndexes.get(ids[index]) === index
      ? recordIndex
      : 'unknown';
  };
}

/**
 * Says if the new definition does not have an input any more, or has rows in place of one value.
 */
function isLostInput({ before, after }: Shapes): boolean {
  return (
    before?.isInput === true &&
    (after?.isInput !== true || (before.row === undefined) !== (after.row === undefined))
  );
}

/**
 * Gives the part of some saved data that still belongs to a form with a new definition. A place
 * whose input is gone is left out, because the form has the value of the record there. An empty
 * input and an old `defaultValue` are left out when the form wrote another `defaultValue` there.
 * The source loads again after a save and gives the value of each of these places.
 *
 * @param saved - The data that a request sent before the new definition.
 * @param shapes - What the widgets of the two definitions say about the data.
 * @param record - The record of the form when the new definition came. The form writes no
 * `defaultValue` over a value of the record.
 * @returns The data itself when nothing is left out.
 */
export function withoutLostInputs(
  saved: JsonObject,
  shapes: Shapes,
  record: JsonObject,
): JsonObject {
  const isLeftOut = (value: unknown, { before, after }: Shapes, hasValue: boolean) =>
    isLostInput({ before, after }) ||
    (!hasValue &&
      before?.isInput === true &&
      !isSameJson(before.defaultValue, after?.defaultValue) &&
      isSameValue(value, before.defaultValue, before));

  /** Gives `undefined` for an object or a list with no part that is left. */
  function remaining(value: unknown, { before, after }: Shapes, recordValue: unknown): unknown {
    const isKeptInput =
      before?.isInput === true && before.row === undefined && !isLostInput({ before, after });
    if (before === undefined || isKeptInput || !isListOrObject(value)) {
      return value;
    }
    // The server has each sent row, also one with no part that is left.
    const emptyItem = before.row === undefined ? undefined : {};
    const recordRows = rowsOf(recordValue);
    const recordIndexOf =
      before.row && Array.isArray(value)
        ? recordRowFinder(value, recordRows, before.row)
        : undefined;
    const items = Object.entries(value).map(([key, item]) => {
      const below = { before: shapeBelow(before, key), after: shapeBelow(after, key) };
      const recordIndex = recordIndexOf?.(Number(key));
      const recordItem =
        recordIndexOf === undefined
          ? childOf(recordValue, key)
          : recordRows[Number(recordIndex ?? -1)];
      // The form writes no `defaultValue` over a value of the record or in place of a row.
      const hasValue = recordIndexOf !== undefined || hasPath(recordValue, key);
      const left = isLeftOut(item, below, hasValue)
        ? undefined
        : remaining(item, below, recordItem);
      // The form has the complete value of the record for an input with a start and an end.
      const isPartOfDates = left !== item && below.after?.dateTime !== undefined;
      return [key, left === undefined || isPartOfDates ? emptyItem : left] as const;
    });
    // A secret value that went away before can be `undefined` in a list.
    if (items.every(([key, item]) => item !== undefined && Object.is(item, childOf(value, key)))) {
      return value;
    }
    const left = items.filter(([, item]) => item !== undefined);
    if (left.length === 0) {
      return undefined;
    }
    if (!Array.isArray(value)) {
      return Object.fromEntries(left);
    }
    // An item that is left out is a gap, so each other item keeps its index.
    const list: unknown[] = [];
    left.forEach(([key, item]) => {
      list[Number(key)] = item;
    });
    return list;
  }
  return (remaining(saved, shapes, record) ?? {}) as JsonObject;
}

/**
 * Joins the shapes of two definitions, for data that was sent with the first one. The input that
 * the first one has decides, because it says if the complete value was sent or only its parts.
 *
 * @param first - The shape of the earlier definition.
 * @param second - The shape of the later definition.
 * @returns A shape with each place that has an input in one of the definitions.
 */
export function joinedShapeOf(first: ValueShape, second: ValueShape): ValueShape {
  if (first.isInput && first.row === undefined) {
    return first;
  }
  const keys = new Map(second.keys);
  first.keys.forEach((below, key) => {
    const later = keys.get(key);
    keys.set(key, later === undefined ? below : joinedShapeOf(below, later));
  });
  const row = first.row && second.row ? joinedShapeOf(first.row, second.row) : first.row;
  return { ...first, keys, row: row ?? second.row };
}

/** Gives the shape of a key. The key can also be the index of a row. */
function shapeBelow(shape: ValueShape | undefined, key: string): ValueShape | undefined {
  return isRowIndex(key) ? itemShapeOf(shape, Number(key)) : shape?.keys.get(key);
}

/** What the record has at one place of the form. */
type RecordPlace = {
  readonly value: unknown;
  /** `undefined` for a row that the record does not have. */
  readonly path: string | undefined;
};

function placeBelow({ value, path }: RecordPlace, key: string | number): RecordPlace {
  return {
    value: childOf(value, String(key)),
    path: path === undefined ? undefined : pathBelow(path, key),
  };
}

/**
 * Gives the data that the form has with a new definition. Each input that is gone gives its place
 * back to the record, so the form has no value of the user that no input shows. Each other value
 * stays, also one that a step wrote and that no input edits.
 *
 * @param current - The data of the form, with the times as the new definition writes them.
 * @param record - The record, as it enters a form with the new definition.
 * @param shapes - What the widgets of the two definitions say about the data.
 * @returns The data with its times. It is the same data when nothing changes.
 */
export function withRecordAtLostInputs(
  current: FilledData,
  record: FilledData,
  shapes: Shapes,
): FilledData {
  const taken = new Map<string, string>();

  function valueOfRecord({ value, path: recordPath }: RecordPlace, path: string): unknown {
    if (recordPath !== undefined) {
      taken.set(recordPath, path);
    }
    return value;
  }

  function newValueOf(
    value: unknown,
    place: RecordPlace,
    { before, after }: Shapes,
    path: string,
  ): unknown {
    const isLost = isLostInput({ before, after });
    if (before === undefined || (before.isInput && before.row === undefined && !isLost)) {
      return value;
    }
    const valueNow = isLost ? valueOfRecord(place, path) : value;
    if (before.row === undefined) {
      return withNewKeys(value, valueNow, place, { before, after }, path);
    }
    return isLost || !Array.isArray(value)
      ? valueNow
      : withNewRows(value, place, { before, after, row: before.row }, path);
  }

  /** For the rows of a repeater that both definitions have. */
  function withNewRows(
    rows: readonly unknown[],
    place: RecordPlace,
    { before, after, row }: Shapes & { readonly row: ValueShape },
    path: string,
  ): readonly unknown[] {
    const recordRows = rowsOf(place.value);
    const recordIndexOf = recordRowFinder(rows, recordRows, row);
    const newRows = Array.from(rows, (item, index) => {
      const recordIndex = recordIndexOf(index);
      if (recordIndex === 'unknown') {
        return item;
      }
      const recordPath =
        recordIndex === undefined || place.path === undefined
          ? undefined
          : pathBelow(place.path, recordIndex);
      return newValueOf(
        item,
        { value: recordRows[recordIndex ?? -1], path: recordPath },
        { before: itemShapeOf(before, index), after: itemShapeOf(after, index) },
        pathBelow(path, index),
      );
    });
    return isSameList(newRows, rows) ? rows : newRows;
  }

  /**
   * For an object or a list with an input for each of its values, and for a lost input around it.
   *
   * @param valueNow - The value of the lost input. Without a lost input it is the value itself.
   */
  function withNewKeys(
    value: unknown,
    valueNow: unknown,
    place: RecordPlace,
    { before, after }: { before: ValueShape; after: ValueShape | undefined },
    path: string,
  ): unknown {
    const items = new Map(Object.entries(isListOrObject(valueNow) ? valueNow : {}));
    // A new range writes a key also for an end with no value, and a key stops a `defaultValue`.
    // The loop below writes the key again for an end that an input or a step cleared.
    if (after?.dateTime === 'range') {
      items.forEach((item, key) => {
        if (item === undefined && !hasPath(place.value, key)) {
          items.delete(key);
        }
      });
    }
    for (const [key, below] of before.keys) {
      const shapesBelow = { before: below, after: shapeBelow(after, key) };
      const isKept = below.isInput && !isLostInput(shapesBelow);
      const oldItem = childOf(value, key);
      const item = newValueOf(oldItem, placeBelow(place, key), shapesBelow, pathBelow(path, key));
      // With a key, the form would not write the `defaultValue` of the new definition.
      const isOldDefault = isSameJson(oldItem, below.defaultValue) && !hasPath(place.value, key);
      const isGone = item === undefined && !hasPath(value, key);
      if (isKept ? isOldDefault || isGone : item === undefined) {
        items.delete(key);
      } else {
        items.set(key, item);
      }
    }
    if (items.size === 0 && after === undefined && place.value === undefined) {
      // The form made this object for its inputs, and none of them is left.
      return undefined;
    }
    const oldKeys = isListOrObject(valueNow) ? Object.keys(valueNow) : [];
    if (
      items.size === oldKeys.length &&
      [...items].every(([key, item]) => Object.is(item, childOf(valueNow, key)))
    ) {
      return valueNow;
    }
    if (!Array.isArray(isListOrObject(valueNow) ? valueNow : value)) {
      return Object.fromEntries(items);
    }
    const list: unknown[] = [];
    items.forEach((item, key) => {
      list[Number(key)] = item;
    });
    return Array.from(list);
  }

  const place = { value: record.data, path: '' };
  const data = newValueOf(current.data, place, shapes, '') as FormData;
  const times: EnteredTimes = new Map(current.times);
  copyTakenTimes(record.times, times, taken);
  return { data, times };
}
