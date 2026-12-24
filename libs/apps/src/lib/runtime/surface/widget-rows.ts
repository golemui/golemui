import type { FormEventRow, State } from '@golemui/core';
import { forEachInstance } from '@golemui/core/internals';
import { rowPathsOf, type SurfaceShape } from '../compile/surface-shape.js';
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
 * Says if a widget is in the outermost repeater of a row, also when the repeater has no such row now.
 *
 * @param shape - The shape of the page.
 * @param name - The name of the widget.
 * @param row - The row of an event.
 * @returns `false` for a widget outside of all repeaters and for a widget of another repeater.
 */
export function isInRepeaterOf(shape: SurfaceShape, name: string, row: FormEventRow): boolean {
  const [outermost] = rowPathsOf(shape, row.path);
  const rowPath = shape.widgets.get(name)?.rowPath;
  return outermost !== undefined && `${rowPath}.`.startsWith(`${listOf(outermost)}.items.`);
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
