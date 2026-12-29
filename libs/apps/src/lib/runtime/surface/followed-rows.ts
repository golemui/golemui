import type { FormEventRow, State } from '@golemui/core';
import { get } from '@golemui/core/internals';
import {
  isRowIndex,
  itemShapeOf,
  rowPathsOf,
  type SurfaceShape,
  type ValueShape,
} from '../compile/surface-shape.js';
import { childOrDefault, isSameValue, rowsOf, writtenIdsOf } from './compare-values.js';
import { hasPath } from './typed-values.js';

type FormData = State['data'];

/** A row of a repeater. It stays the same row while the user adds and removes other rows. */
export type FollowedRow = {
  /** Names the row in its form. No other row gets this text. */
  readonly key: string;
  /** The place of the row now. A row that is gone has an index that no list has. */
  now(): FormEventRow;
};

/** The rows of one form that the runs of handlers need later. */
export type FollowedRows = {
  /**
   * Follows a row until the owner releases its rows.
   *
   * @param row - The row of an event, at the moment of the event.
   * @param owner - The name of the handler.
   * @returns The same object for each call with the same row.
   */
  follow(row: FormEventRow, owner: string): FollowedRow;
  /** Ends the work for the rows of an owner. */
  release(owner: string): void;
};

/** What the form tells about its lists, and what it asks. */
export type RowFollower = FollowedRows & {
  /** The number of followed rows. */
  count(): number;
  /** The repeater at the path removes the row with this index, a whole number from 0 on. */
  removeRow(listPath: string, removedIndex: number): void;
  /**
   * The form has new values.
   *
   * @param before - The data of before.
   * @param after - The data of now.
   * @param paths - Where the values were written. With no paths, each value can be new.
   * @param shapeBefore - The shape of the data of before, when a new definition writes the values.
   */
  write(
    before: FormData,
    after: FormData,
    paths?: Iterable<string>,
    shapeBefore?: SurfaceShape,
  ): void;
  /** The form starts again, for another record. */
  forgetAll(): void;
  /** Names the moment of now for `hasMoved`. */
  moment(): number;
  /** Says if an index of the list can name another row than at that moment. */
  hasMoved(listPath: string, moment: number): boolean;
  /** The form has another definition. A row whose repeater is gone is gone too. */
  replaceShape(newShape: SurfaceShape): void;
};

type Row = {
  path: string;
  readonly owners: Set<string>;
  readonly followed: FollowedRow;
  /** `true` when the definition of now has no repeater for the row. */
  isRepeaterGone?: boolean;
};

/** The index of a row that is gone. No list is so long. */
export const GONE_ROW = Number.MAX_SAFE_INTEGER;

/**
 * Says if a followed row is gone, or a row around it.
 *
 * @param row - What `now()` gave.
 * @returns `false` for a row that is still in its list.
 */
export function isGoneRow({ indexes }: FormEventRow): boolean {
  return indexes.includes(GONE_ROW);
}

/**
 * Says if a value contains another one.
 *
 * @param path - The path of the value.
 * @param innerPath - The path of the other value.
 * @returns `true` also for the same path.
 */
export function isAtOrAbove(path: string, innerPath: string): boolean {
  return path === innerPath || innerPath.startsWith(`${path}.`);
}

/** Says if each row is still at its index. The list can have more rows at its end. */
function hasEachRow(rows: readonly unknown[], newRows: readonly unknown[], list: ValueShape) {
  return (
    newRows.length >= rows.length &&
    rows.every((row, index) => isSameValue(row, newRows[index], itemShapeOf(list, index)))
  );
}

/**
 * Finds the rows of a list in a new list. A row is gone when nothing says which row it is, because
 * a run must not write into another record.
 *
 * @returns A function from the index of a row to its new index. It compares the two lists one time,
 * because many rows can wait for an answer.
 */
function indexFinder(
  rows: readonly unknown[],
  newRows: readonly unknown[],
  list: ValueShape,
): (index: number) => number {
  if (hasEachRow(rows, newRows, list)) {
    return (index) => index;
  }
  return (index) => {
    const row = itemShapeOf(list, index) as ValueShape;
    const [id] = writtenIdsOf([rows[index]], row);
    if (id !== undefined) {
      const newIds = writtenIdsOf(newRows, row);
      const isOneRow = [writtenIdsOf(rows, row), newIds].every(
        (ids) => ids.filter((other) => other === id).length === 1,
      );
      return isOneRow ? newIds.indexOf(id) : GONE_ROW;
    }
    const isSame = (other: unknown) => isSameValue(rows[index], other, row);
    const isThere = index < newRows.length && isSame(newRows[index]);
    return isThere && rows.filter(isSame).length === 1 ? index : GONE_ROW;
  };
}

/**
 * Follows the rows of a form, so that a run writes only into the row of its event.
 *
 * Two versions of a list do not say which row is which: a row with no `id` can be the one of before
 * with a new text, or another one. So the form tells each change at once. A repeater names the
 * row that it removes.
 *
 * @param firstShape - The shape of the page.
 * @returns The follower of one form.
 * @example
 * const rows = createRowFollower(shape);
 * const row = rows.follow({ index: 1, indexes: [1], path: 'lines.1' }, 'findPrice');
 * rows.removeRow('lines', 0);
 * row.now(); // { index: 0, indexes: [0], path: 'lines.0' }
 */
export function createRowFollower(firstShape: SurfaceShape): RowFollower {
  let shape = firstShape;
  let rows: Row[] = [];
  let createdRows = 0;
  let moves = 0;
  /** The last move in each value. */
  const lastMoves = new Map<string, number>();

  function shapeAt(path: string, { data }: SurfaceShape = shape): ValueShape | undefined {
    let current: ValueShape | undefined = data;
    for (const key of path.split('.')) {
      const isRow: boolean = current?.row !== undefined && isRowIndex(key);
      current = isRow ? itemShapeOf(current, Number(key)) : current?.keys.get(key);
    }
    return current;
  }

  /** The form writes a `defaultValue` later, so a missing list already has its rows here. */
  const valueAt = (data: FormData, path: string, dataShape = shape): unknown =>
    hasPath(data, path) ? get(data, path) : shapeAt(path, dataShape)?.defaultValue;

  function noteMove(path: string): void {
    moves += 1;
    lastMoves.set(path, moves);
  }

  /** Notes each list in a written value that has other rows than before. */
  function noteMovesIn(
    { before, after: written }: { before: ValueShape | undefined; after: ValueShape | undefined },
    path: string,
    value: unknown,
    newValue: unknown,
  ): void {
    if (written === undefined || value === newValue) {
      return;
    }
    if (written.row === undefined) {
      written.keys.forEach((child, key) =>
        noteMovesIn(
          { before: before?.keys.get(key), after: child },
          `${path}.${key}`,
          childOrDefault(value, key, before),
          childOrDefault(newValue, key, written),
        ),
      );
    } else if (!hasEachRow(rowsOf(value), rowsOf(newValue), written)) {
      noteMove(path);
    }
  }

  /** Gives each followed row its new index in each list of its path, the outermost list first. */
  function moveRows(
    newIndexOf: (index: number, listPath: string, newListPath: string) => number,
  ): void {
    for (const row of rows) {
      const keys = row.path.split('.');
      const newKeys = [...keys];
      for (const rowPath of rowPathsOf(shape, row.path)) {
        const position = rowPath.split('.').length - 1;
        const index = Number(keys[position]);
        const listPath = keys.slice(0, position).join('.');
        const newListPath = newKeys.slice(0, position).join('.');
        newKeys[position] = String(
          index === GONE_ROW ? GONE_ROW : newIndexOf(index, listPath, newListPath),
        );
      }
      row.path = newKeys.join('.');
    }
  }

  function rowAt({ path, isRepeaterGone }: Row): FormEventRow {
    if (isRepeaterGone === true) {
      return { index: GONE_ROW, indexes: [GONE_ROW], path };
    }
    const indexes = rowPathsOf(shape, path).map((rowPath) =>
      Number(rowPath.slice(rowPath.lastIndexOf('.') + 1)),
    );
    return { index: indexes[indexes.length - 1], indexes, path };
  }

  return {
    follow({ path }, owner) {
      const known = rows.find((row) => row.path === path);
      if (known !== undefined) {
        known.owners.add(owner);
        return known.followed;
      }
      createdRows += 1;
      const followed = { key: String(createdRows), now: () => rowAt(created) };
      const created: Row = { path, owners: new Set([owner]), followed };
      rows.push(created);
      return followed;
    },
    release(owner) {
      rows.forEach(({ owners }) => owners.delete(owner));
      rows = rows.filter(({ owners }) => owners.size > 0);
    },
    count: () => rows.length,
    removeRow(listPath, removedIndex) {
      noteMove(listPath);
      moveRows((index, path) => {
        if (path !== listPath || index < removedIndex) {
          return index;
        }
        return index === removedIndex ? GONE_ROW : index - 1;
      });
    },
    write(before, after, paths = shape.data.keys.keys(), shapeBefore = shape) {
      const writtenPaths = [...paths];
      for (const path of writtenPaths) {
        noteMovesIn(
          { before: shapeAt(path, shapeBefore), after: shapeAt(path) },
          path,
          valueAt(before, path, shapeBefore),
          valueAt(after, path),
        );
      }
      const finders = new Map<string, (index: number) => number>();
      moveRows((index, listPath, newListPath) => {
        const list = shapeAt(listPath);
        if (list === undefined || !writtenPaths.some((path) => isAtOrAbove(path, listPath))) {
          return index;
        }
        const newIndexOf =
          finders.get(listPath) ??
          indexFinder(
            rowsOf(valueAt(before, listPath, shapeBefore)),
            rowsOf(valueAt(after, newListPath)),
            list,
          );
        finders.set(listPath, newIndexOf);
        return newIndexOf(index);
      });
    },
    forgetAll() {
      [...shape.data.keys.keys()].forEach(noteMove);
      moveRows(() => GONE_ROW);
    },
    replaceShape(newShape) {
      const oldRowPaths = new Map(rows.map((row) => [row, rowPathsOf(shape, row.path)]));
      shape = newShape;
      for (const row of rows) {
        const rowPaths = rowPathsOf(shape, row.path);
        const lostPaths = oldRowPaths.get(row)?.filter((path) => !rowPaths.includes(path)) ?? [];
        const keys = row.path.split('.');
        for (const lostPath of lostPaths) {
          // A later repeater with this path has other rows.
          keys[lostPath.split('.').length - 1] = String(GONE_ROW);
        }
        row.path = keys.join('.');
        row.isRepeaterGone ||= lostPaths.length > 0;
      }
    },
    moment: () => moves,
    hasMoved: (listPath, moment) =>
      [...lastMoves].some(([path, move]) => move > moment && isAtOrAbove(path, listPath)),
  };
}
