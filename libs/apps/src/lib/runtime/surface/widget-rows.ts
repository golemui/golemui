import type { FormEventRow, State } from '@golemui/core';
import { forEachInstance } from '@golemui/core/internals';
import { rowPathsOf, type SurfaceShape } from '../compile/surface-shape.js';
import { GONE_ROW } from './followed-rows.js';
import { nameWithoutRows } from './surface-errors.js';

function listOf(rowPath: string): string {
  return rowPath.slice(0, rowPath.lastIndexOf('.'));
}

/** Says if two widgets are in two rows of one repeater. */
function isInOtherRow(rowPaths: readonly string[], others: readonly string[]): boolean {
  const different = rowPaths.findIndex((rowPath, index) => rowPath !== others[index]);
  return (
    different !== -1 &&
    different < others.length &&
    listOf(rowPaths[different]) === listOf(others[different])
  );
}

/**
 * Finds the lists that a widget and a row share. A repeater can stand below another one, and also
 * below a fixed index such as `teams.0.members`.
 *
 * @returns The positions of the index of the row in its path, the outermost list first.
 */
function sharedListsOf(shape: SurfaceShape, name: string, row: FormEventRow): readonly number[] {
  const widgetKeys = shape.widgets.get(name)?.rowPath?.split('.') ?? [];
  const rowKeys = row.path.split('.');
  const positions = new Set(
    rowPathsOf(shape, row.path).map((rowPath) => rowPath.split('.').length - 1),
  );
  const shared: number[] = [];
  for (const [position, key] of widgetKeys.entries()) {
    if (positions.has(position) && key === 'items') {
      shared.push(position);
    } else if (key !== rowKeys[position]) {
      break;
    }
  }
  return shared;
}

/**
 * Says if a widget is in a repeater around a row, also when the repeater has no such row now.
 *
 * @param shape - The shape of the page.
 * @param name - The name of the widget.
 * @param row - The row of an event.
 * @returns `false` for a widget outside of all repeaters and for a widget of another repeater.
 */
export function isInRepeaterOf(shape: SurfaceShape, name: string, row: FormEventRow): boolean {
  return sharedListsOf(shape, name, row).length > 0;
}

/**
 * Says if a widget is in a row that is gone. A widget of an outer row that is still there is not.
 *
 * @param shape - The shape of the page.
 * @param name - The name of the widget.
 * @param row - The place that a followed row has now.
 * @returns `false` for a row that is not gone.
 */
export function isInGoneRow(shape: SurfaceShape, name: string, row: FormEventRow): boolean {
  const keys = row.path.split('.');
  return sharedListsOf(shape, name, row).some((position) => keys[position] === String(GONE_ROW));
}

/**
 * Lists the widgets of a form by name.
 *
 * @param state - The state of the form.
 * @param shape - The shape of the page.
 * @param row - With a row, a widget of the same repeater counts only in this row. Each other widget
 * always counts.
 * @returns The uids of each name in the order of the document. A repeater gives one for each row.
 */
export function uidsByName(
  state: State,
  shape: SurfaceShape,
  row?: FormEventRow,
): ReadonlyMap<string, readonly string[]> {
  const uids = new Map<string, string[]>();
  const rowPaths = row === undefined ? [] : rowPathsOf(shape, row.path);
  forEachInstance(state.instances.root, ({ uid, rowIndexes, itemPath }) => {
    if (itemPath !== undefined && isInOtherRow(rowPathsOf(shape, itemPath), rowPaths)) {
      return;
    }
    const name = nameWithoutRows(uid, rowIndexes);
    const known = uids.get(name);
    if (known === undefined) {
      uids.set(name, [uid]);
    } else {
      known.push(uid);
    }
  });
  return uids;
}
