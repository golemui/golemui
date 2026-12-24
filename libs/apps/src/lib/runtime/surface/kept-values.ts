import type { State } from '@golemui/core';
import { copyOnWriteSet, get } from '@golemui/core/internals';
import type { JsonObject, JsonValue } from '../../format/json-value.js';
import {
  childOf,
  inputShapeAt,
  isRowIndex,
  rowPathsOf,
  type SurfaceShape,
  type ValueShape,
} from '../compile/surface-shape.js';
import { idsOf, isEmpty, isSameValue, olderVersionsOf, rowsOf } from './compare-values.js';
import { type EnteredTimes, removeTimesAt } from './entered-times.js';
import { enteringValue, leavingValue } from './surface-values.js';
import { type FilledData, type TypedValue, typedValuesOf } from './typed-values.js';

type FormData = State['data'];

/** One kept value. */
type KeptValue = {
  readonly value: JsonValue;
  /**
   * The rows of a repeater of before the changes, so that a later visit can see which row of its
   * new data is the same record.
   */
  readonly startRows?: JsonValue;
  /** The paths of the values that are `null` here, because nobody kept what the user typed. */
  readonly emptiedPaths?: string[];
};

/**
 * Adds each value that has a secret one in it and that cannot leave out only this one: a list with
 * a secret item, and an input whose own value has the secret one.
 */
function withListsOfSecrets(
  page: ValueShape,
  secretValues: ReadonlySet<ValueShape>,
): ReadonlySet<ValueShape> {
  const secret = new Set(secretValues);
  const isSecret = (shape: ValueShape) => shape.isSecret === true || secret.has(shape);
  const hasSecret = (shape: ValueShape): boolean =>
    isSecret(shape) ||
    (shape.row !== undefined && hasSecret(shape.row)) ||
    [...shape.keys.values()].some(hasSecret);
  const isUnkept = (shape: ValueShape): boolean => {
    const { row, keys, isInput } = shape;
    // An input can have the path of one item, such as `codes.0` or `cards.0.number`.
    const items = [...keys].filter(([key]) => isRowIndex(key)).map(([, item]) => item);
    return (
      isSecret(shape) ||
      (row !== undefined && (isSecret(row) || items.some(hasSecret))) ||
      items.some(isSecret) ||
      (isInput && [...keys.values()].some(isSecret))
    );
  };
  const visit = (shape: ValueShape): void => {
    shape.keys.forEach(visit);
    if (shape.row !== undefined) {
      visit(shape.row);
    }
    if (isUnkept(shape)) {
      secret.add(shape);
    }
  };
  visit(page);
  return secret;
}

/** Says for the path of a value if each row around it has an `id`. */
function rowsWithIdsOf(shape: SurfaceShape, data: FormData): (path: string) => boolean {
  const idsOfLists = new Map<string, readonly (string | undefined)[]>();
  const idsOfList = (listPath: string) => {
    const row = inputShapeAt(shape, listPath, data)?.row as ValueShape;
    return idsOf(rowsOf(get(data, listPath)), row);
  };
  return (path) =>
    rowPathsOf(shape, path).every((rowPath) => {
      const listPath = rowPath.slice(0, rowPath.lastIndexOf('.'));
      const ids = idsOfLists.get(listPath) ?? idsOfList(listPath);
      idsOfLists.set(listPath, ids);
      return ids[Number(rowPath.slice(listPath.length + 1))] !== undefined;
    });
}

/** Gives the start value of a path. A row with an `id` can have another index in the start data. */
function startValuesOf(
  shape: SurfaceShape,
  data: FormData,
  startData: FormData,
): (path: string) => unknown {
  const startRowsOf = new Map<string, readonly unknown[]>();
  return (path) => {
    let start: unknown = startData;
    let end = 0;
    for (const rowPath of rowPathsOf(shape, path)) {
      const listEnd = rowPath.lastIndexOf('.');
      const listPath = rowPath.slice(0, listEnd);
      const startRows =
        startRowsOf.get(listPath) ??
        olderVersionsOf(
          rowsOf(get(data, listPath)),
          rowsOf(valueBelow(start, listPath.slice(end))),
          inputShapeAt(shape, listPath, data)?.row as ValueShape,
        );
      startRowsOf.set(listPath, startRows);
      start = startRows[Number(rowPath.slice(listEnd + 1))];
      end = rowPath.length + 1;
    }
    return valueBelow(start, path.slice(end));
  };
}

function valueBelow(value: unknown, path: string): unknown {
  return path === '' ? value : path.split('.').reduce(childOf, value);
}

/** The outermost repeater around a value, or the value itself. */
function placeToKeep({ path }: TypedValue, shape: SurfaceShape): string {
  const [rowPath] = rowPathsOf(shape, path);
  return rowPath === undefined ? path : rowPath.slice(0, rowPath.lastIndexOf('.'));
}

/**
 * Gives the values that the user changed, so that a later visit of the page can have them again.
 *
 * @param state - The state of the form.
 * @param shape - The shape of the page.
 * @param startData - The data that the user changed.
 * @param times - The texts of the times that entered.
 * @param secretValues - The values that are secret since a step changed a prop of their input.
 * @returns One key for the path of each changed input. A change in a row gives the path of its
 * repeater. It is empty when the user changed nothing. It has no secret value and no input that
 * refused its text, such as half a date, so a later visit takes these values from its new data. In a
 * row with no `id`, such a value is `null` when the user changed it, because the new data can have
 * another record at the index. Only `withKeptValues` reads the result.
 */
export function keptValuesOf(
  state: State,
  shape: SurfaceShape,
  startData: FormData,
  times: EnteredTimes,
  secretValues: ReadonlySet<ValueShape>,
): JsonObject {
  const secret = withListsOfSecrets(shape.data, secretValues);
  const isUnkept = (valueShape: ValueShape, path: string) =>
    secret.has(valueShape) ||
    (Object.hasOwn(state.widgetReportedIssuePaths, path) && isEmpty(get(state.data, path)));
  const typed = typedValuesOf({
    shape: shape.data,
    current: state.data,
    start: startData,
    incoming: startData,
    refusedPaths: [],
  });
  const paths = new Set(
    typed
      .filter(({ shape: valueShape, path }) => !isUnkept(valueShape, path))
      .map((value) => placeToKeep(value, shape)),
  );
  return entriesToKeep([...paths], { shape, data: state.data, startData, times, isUnkept });
}

type ValuesToKeep = {
  readonly shape: SurfaceShape;
  readonly data: FormData;
  readonly startData: FormData;
  readonly times: EnteredTimes;
  /** Says for a value that a later visit takes it from its new data. */
  readonly isUnkept: (shape: ValueShape, path: string) => boolean;
  /** The values that are empty already, because nobody kept them. */
  readonly emptiedPaths?: ReadonlySet<string>;
};

/** Gives the entry of each path. A path with a secret value has none. */
function entriesToKeep(
  paths: readonly string[],
  { shape, data, startData, times, isUnkept, emptiedPaths }: ValuesToKeep,
): JsonObject {
  const isInRowsWithIds = rowsWithIdsOf(shape, data);
  const startValueAt = startValuesOf(shape, data, startData);
  const isEmptied = (valueShape: ValueShape, path: string) =>
    emptiedPaths?.has(path) === true ||
    (isUnkept(valueShape, path) &&
      !isInRowsWithIds(path) &&
      !isSameValue(get(data, path), startValueAt(path), valueShape));
  const entries = paths.flatMap((path): [string, KeptValue][] => {
    const valueShape = inputShapeAt(shape, path, data);
    if (valueShape !== undefined && isUnkept(valueShape, path)) {
      return [];
    }
    const emptied: string[] = [];
    const value = leavingValue(get(data, path), valueShape, path, {
      times,
      isLeftOut: (below, belowPath) => isUnkept(below, belowPath) && !isEmptied(below, belowPath),
      isEmptied(below, belowPath) {
        const isEmptiedNow = isEmptied(below, belowPath);
        if (isEmptiedNow) {
          emptied.push(belowPath);
        }
        return isEmptiedNow;
      },
    }) as JsonValue;
    if (valueShape?.row === undefined) {
      return [[path, { value }]];
    }
    // The times get a zone in both lists. An unchanged time is then the same one after it enters.
    const startRows = leavingValue(get(startData, path), valueShape, path, {
      times: new Map(),
      isLeftOut: isUnkept,
    }) as JsonValue;
    return [[path, { value, startRows, ...(emptied.length > 0 ? { emptiedPaths: emptied } : {}) }]];
  });
  return Object.fromEntries(entries);
}

/**
 * Removes the values that got secret after they were kept, because a step changed a prop.
 *
 * @param kept - The result of `keptValuesOf`.
 * @param shape - The shape of the page.
 * @param secretValues - The values that are secret since a step changed a prop of their input.
 * @returns The kept values with no secret one.
 */
export function withoutSecretValues(
  kept: JsonObject,
  shape: SurfaceShape,
  secretValues: ReadonlySet<ValueShape>,
): JsonObject {
  const secret = withListsOfSecrets(shape.data, secretValues);
  let data: FormData = {};
  let startData: FormData = {};
  const emptiedPaths = new Set<string>();
  for (const [path, entry] of Object.entries(kept)) {
    const { value, startRows, emptiedPaths: emptied = [] } = entry as KeptValue;
    data = copyOnWriteSet(data, path, value);
    startData = copyOnWriteSet(startData, path, startRows);
    emptied.forEach((emptiedPath) => emptiedPaths.add(emptiedPath));
  }
  const isUnkept = (valueShape: ValueShape) => secret.has(valueShape);
  const versions = { shape, data, startData, times: new Map(), isUnkept, emptiedPaths };
  return entriesToKeep(Object.keys(kept), versions);
}

/**
 * Puts kept values over the data of a new visit, as if the user changed this data.
 *
 * @param kept - The result of `keptValuesOf`.
 * @param filled - The data of the form now.
 * @param startData - The start values of the form now.
 * @param shape - The shape of the page.
 * @returns The data with the kept values and the data that they changed. `emptiedPaths` has each
 * value of the user that nobody kept. `unknownPaths` has each path with no input, because the page
 * can be another one now.
 */
export function withKeptValues(
  kept: JsonObject,
  filled: FilledData,
  startData: FormData,
  shape: SurfaceShape,
): {
  current: FilledData;
  start: FormData;
  emptiedPaths: string[];
  unknownPaths: string[];
} {
  let { data } = filled;
  let start = startData;
  const times: EnteredTimes = new Map(filled.times);
  const emptiedPaths: string[] = [];
  const unknownPaths: string[] = [];
  for (const [path, entry] of Object.entries(kept)) {
    const { value, startRows, emptiedPaths: emptied = [] } = entry as KeptValue;
    const valueShape = inputShapeAt(shape, path, filled.data);
    if (valueShape === undefined) {
      unknownPaths.push(path);
      continue;
    }
    removeTimesAt(times, path);
    data = copyOnWriteSet(data, path, enteringValue(value, valueShape, path, times));
    if (startRows !== undefined) {
      start = copyOnWriteSet(start, path, enteringValue(startRows, valueShape, path, new Map()));
    }
    emptiedPaths.push(...emptied);
  }
  return { current: { data, times }, start, emptiedPaths, unknownPaths };
}
