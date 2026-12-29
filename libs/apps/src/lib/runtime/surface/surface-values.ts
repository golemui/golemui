import type { State } from '@golemui/core';
import { forEachInstance, get, set, type WidgetInstance } from '@golemui/core/internals';
import { isPlainObject } from '../../decode/describe-value.js';
import type { JsonObject, JsonValue } from '../../format/json-value.js';
import {
  childOf,
  inputShapeAt,
  itemShapeOf,
  type SurfaceShape,
  type ValueShape,
} from '../compile/surface-shape.js';
import { isEmpty, rowsOf } from './compare-values.js';
import { type EnteredTimes, withLocalTimes, withZonedTimes } from './entered-times.js';
import { pathBelow } from './typed-values.js';

type FormData = State['data'];

/**
 * Changes data that enters a form: `null` at the path of an input becomes `undefined`, the value
 * of an input that nobody touched, and a time with a zone becomes the local time.
 *
 * @param value - The value at the path. It is JSON.
 * @param shape - What the widgets say about the value.
 * @param path - The path of the value. It is empty for the complete data.
 * @param times - The function writes the texts of the times into it.
 * @returns A copy, in which each key stays.
 */
export function enteringValue(
  value: JsonValue,
  shape: ValueShape | undefined,
  path: string,
  times: EnteredTimes,
): unknown {
  if (value === null) {
    return shape?.isInput === true ? undefined : null;
  }
  if (shape?.dateTime !== undefined) {
    return withLocalTimes(value, shape.dateTime, path, times);
  }
  if (Array.isArray(value)) {
    return value.map((item, index) =>
      enteringValue(item, itemShapeOf(shape, index), pathBelow(path, index), times),
    );
  }
  // A kept value can be an object of a class, such as a `File`.
  if (isPlainObject(value)) {
    const entries = Object.entries(value).map(([key, item]) => [
      key,
      enteringValue(item, shape?.keys.get(key), pathBelow(path, key), times),
    ]);
    return Object.fromEntries(entries);
  }
  return value;
}

/** What `leavingValue` does beside the empty values. */
type Leaving = {
  /** The texts of the times that entered. With none, a time stays the local text. */
  readonly times?: EnteredTimes;
  /** Says for a value of an object that it does not leave, and its key neither. */
  readonly isLeftOut?: (shape: ValueShape, path: string) => boolean;
  /** Says for a value of an object that it leaves as `null`. */
  readonly isEmptied?: (shape: ValueShape, path: string) => boolean;
};

/**
 * Gives a value as it leaves the form, with each input inside it.
 *
 * @param value - The value of the form.
 * @param shape - What the widgets say about the value.
 * @param path - The path of the value.
 * @param leaving - The times that entered, and what stays in the form.
 * @returns A copy, in which an input with no value is `null` and a time has its zone. An object of a
 * class, such as a `File`, stays the same object.
 */
export function leavingValue(
  value: unknown,
  shape: ValueShape | undefined,
  path: string,
  leaving: Leaving,
): unknown {
  if (shape?.isInput === true && isEmpty(value)) {
    return null;
  }
  if (shape?.dateTime !== undefined && leaving.times !== undefined) {
    return withZonedTimes(value, shape.dateTime, leaving.times.get(path));
  }
  if (Array.isArray(value)) {
    return Array.from(value, (item, index) =>
      item === undefined
        ? null
        : leavingValue(item, itemShapeOf(shape, index), pathBelow(path, index), leaving),
    );
  }
  if (isPlainObject(value)) {
    const entries = Object.entries(value)
      .map(([key, item]) => ({
        key,
        item,
        below: shape?.keys.get(key),
        itemPath: pathBelow(path, key),
      }))
      .filter(
        ({ below, itemPath }) =>
          below === undefined || leaving.isLeftOut?.(below, itemPath) !== true,
      )
      .map(({ key, item, below, itemPath }) => [
        key,
        below !== undefined && leaving.isEmptied?.(below, itemPath) === true
          ? null
          : leavingValue(item, below, itemPath, leaving),
      ]);
    return Object.fromEntries(entries);
  }
  return value;
}

/**
 * Visits each input that the user can see now.
 *
 * @param state - The state of the form.
 * @param visit - The function gets each input one time, in the order of the document.
 */
export function forEachVisibleInput(
  state: State,
  visit: (instance: WidgetInstance & { path: string }) => void,
): void {
  forEachInstance(state.instances.root, (instance) => {
    if (instance.path !== undefined && instance.flags?.hidden !== true) {
      visit(instance as WidgetInstance & { path: string });
    }
  });
}

/**
 * Gives the data of a form as a request, a submit and the host get it.
 *
 * @param state - The state of the form.
 * @param visibleData - A copy of its data with no value of a hidden input. The function changes it.
 * @param shape - The shape of the page.
 * @param times - The texts of the times that entered.
 * @returns `visibleData`, in which each visible input has a value: `null` for an input with no
 * value, and the time zone in a date with a time.
 */
export function leavingData(
  state: State,
  visibleData: FormData,
  shape: SurfaceShape,
  times: EnteredTimes,
): JsonObject {
  const write = (path: string, valueShape: ValueShape | undefined) => {
    const value: unknown = get(visibleData, path);
    if (isEmpty(value)) {
      set(visibleData, path, null);
    } else if (valueShape?.dateTime !== undefined) {
      set(visibleData, path, withZonedTimes(value, valueShape.dateTime, times.get(path)));
    } else if (Array.isArray(value)) {
      // A hidden row of plain values leaves an empty place, and JSON has none.
      set(
        visibleData,
        path,
        Array.from(value, (item) => (item === undefined ? null : item)),
      );
    }
  };
  forEachVisibleInput(state, ({ path }) => {
    const valueShape = inputShapeAt(shape, path, state.data);
    // During an error the form computes nothing, so it can still have the input of a removed row.
    if (valueShape !== undefined) {
      write(path, valueShape);
    }
  });
  if (state.formHealth.status !== 'ok') {
    completeNewInputs(state, visibleData, shape.data, times);
  }
  return visibleData as JsonObject;
}

/**
 * Changes the values that came during an error, because the form has no widget for them yet: the
 * ones of a new row, and the ones of an input that only the definition that waits has.
 */
function completeNewInputs(
  state: State,
  visibleData: FormData,
  shape: ValueShape,
  times: EnteredTimes,
): void {
  const pathsWithWidgets = new Set<string | undefined>();
  forEachInstance(state.instances.root, ({ path, itemPath }) => {
    pathsWithWidgets.add(path).add(itemPath);
  });
  function visit({ row, keys }: ValueShape, path: string): void {
    const rows = row === undefined ? [] : rowsOf(get(visibleData, path));
    const places = [
      ...[...keys].map(([key, below]) => ({ key, below, isRow: false })),
      ...rows.map((_, index) => ({ key: index, below: row as ValueShape, isRow: true })),
    ];
    for (const { key, below, isRow } of places) {
      const belowPath = pathBelow(path, key);
      const value: unknown = get(visibleData, belowPath);
      // Each row of a list that has rows gets its own values.
      const isOneValue = isRow || (below.isInput && (below.row === undefined || isEmpty(value)));
      if (isOneValue && !pathsWithWidgets.has(belowPath)) {
        const leaving = leavingValue(value, below, belowPath, { times });
        set(visibleData, belowPath, withEmptyInputs(leaving, below));
      } else {
        visit(below, belowPath);
      }
    }
  }
  visit(shape, '');
}

/** Adds `null` for each input that a new row has no key for. */
function withEmptyInputs(value: unknown, shape: ValueShape): unknown {
  if (shape.isInput || !(value === undefined || isPlainObject(value))) {
    return value ?? null;
  }
  const entries = [...shape.keys].map(([key, below]) => [
    key,
    withEmptyInputs(childOf(value, key), below),
  ]);
  return { ...value, ...Object.fromEntries(entries) };
}
