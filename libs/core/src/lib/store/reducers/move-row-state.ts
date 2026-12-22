import { isLayoutWidget } from '../../form-widget.js';
import { sourceInRow } from '../../instances/build-instances.js';
import { copyKeptResults } from '../../instances/kept-results.js';
import {
  forEachInstance,
  innermostRowIndex,
  previousIfSameInstances,
  type WidgetInstance,
  type WidgetInstanceTree,
} from '../../instances/widget-instance.js';
import { type DotPath, type Uid } from '../../shared.js';
import { copyOnWriteSet, isPlainObject, setOwnKey } from '../../utils/object.js';
import { toRepeaterItemUid } from '../../utils/repeater.js';
import { type RepeaterRowChange } from '../actions.js';
import { type PendingDefinition, type State } from '../model.js';

/**
 * Moves the state of the rows of one repeater after a row was removed, so the state stays with its
 * row. The entries of the removed row are deleted. The rows of nested repeaters move too.
 *
 * Only the entries of row widgets move. A static input whose path points into a row keeps its entries.
 * An issue that a widget reported itself stays at its position with its touched state, because
 * rejected text stays in the web component at that position.
 *
 * While a definition waits, the row is also removed from the data that `SET_DATA` set in that
 * time. So the other rows are still compared with their own values in that data.
 *
 * @param state - The state whose `instances` still describe the rows before the removal.
 * @param repeaterPath - The concrete path of the repeater array.
 * @param rowChange - The row that was removed.
 * @returns The same state when no entry moved and the data that `SET_DATA` set while a definition
 *   waits kept its rows. Otherwise a new one. Each record is also returned by reference when none
 *   of its keys changed.
 *
 * @example
 * // Row 0 of `users` is removed.
 * // touchedControls: { 'users.1.name': true } -> { 'users.0.name': true }
 * // widgetPropOverrides: { 'name[1]': { ... } } -> { 'name[0]': { ... } }
 */
export const moveRowState = (
  state: State,
  repeaterPath: DotPath,
  rowChange: RepeaterRowChange,
): State => {
  // The action is public, so a JavaScript caller can send any value.
  if (rowChange.type !== 'removed' || !Number.isInteger(rowChange.index) || rowChange.index < 0) {
    return state;
  }
  const before = state.pendingRowInstances ?? state.instances;
  const { tree, uidMoves, pathMoves } = removeRow(before, repeaterPath, rowChange.index);

  const reportedPaths = new Set(Object.keys(state.widgetReportedIssuePaths));

  const touchedControls = keepReportedPathsTouched(
    renameKeys(state.touchedControls, pathMoves),
    pathMoves,
    reportedPaths,
  );
  const validations = renameKeys(state.validations, pathMoves);
  const validatorErrors = renameKeys(state.validatorErrors, pathMoves);
  const injectedValidations = renameKeys(
    state.injectedValidations,
    issueMoves(pathMoves, reportedPaths),
  );
  const widgetPropOverrides = renameKeys(state.widgetPropOverrides, uidMoves);
  const pendingDefinition = withoutRowInDataSetWhileWaiting(
    state.pendingDefinition,
    repeaterPath,
    rowChange.index,
  );

  if (
    tree === before &&
    touchedControls === state.touchedControls &&
    validations === state.validations &&
    validatorErrors === state.validatorErrors &&
    injectedValidations === state.injectedValidations &&
    widgetPropOverrides === state.widgetPropOverrides &&
    pendingDefinition === state.pendingDefinition
  ) {
    return state;
  }

  const moved: State = {
    ...state,
    touchedControls,
    validations,
    validatorErrors,
    injectedValidations,
    widgetPropOverrides,
  };
  if (tree !== before) {
    moved.pendingRowInstances = tree;
  }
  // Written only when it changed: a state in which no definition waited has no key for one.
  if (pendingDefinition !== state.pendingDefinition) {
    moved.pendingDefinition = pendingDefinition;
  }
  return moved;
};

/**
 * Removes the row from the data that `SET_DATA` set while a definition waited. The removal of the
 * values of the removed inputs compares each value with that data by path. The rows after the
 * removed row have another path now.
 *
 * @param waiting - The definition that waits, or `undefined` when none waits.
 * @param repeaterPath - The concrete path of the repeater array.
 * @param removedIndex - The position of the removed row before the removal.
 * @returns `waiting` itself when that data has no row at that position, or when the list is
 *   inside an object that is not a plain object.
 */
function withoutRowInDataSetWhileWaiting(
  waiting: PendingDefinition | undefined,
  repeaterPath: DotPath,
  removedIndex: number,
): PendingDefinition | undefined {
  const recordedData = waiting?.dataSetWhileWaiting;
  if (waiting === undefined || recordedData === undefined) {
    return waiting;
  }
  try {
    const recordedRows = valueInsideListsAndPlainObjects(recordedData, repeaterPath);
    if (!Array.isArray(recordedRows) || removedIndex >= recordedRows.length) {
      return waiting;
    }
    // A copy, because the list belongs to the host or to an earlier state.
    const remainingRows = recordedRows.slice();
    remainingRows.splice(removedIndex, 1);
    const dataSetWhileWaiting = copyOnWriteSet(recordedData, repeaterPath, remainingRows);
    return { ...waiting, dataSetWhileWaiting };
  } catch {
    // That data cannot be read. The action throws no error.
    return waiting;
  }
}

/**
 * Reads the value at a path the way `copyOnWriteSet` writes it: each segment is a key, also an
 * empty segment, which `get` skips.
 *
 * @returns `undefined` when a container on the path is not a list and not a plain object.
 *   `copyOnWriteSet` would copy that container, and the copy would lose its type.
 */
function valueInsideListsAndPlainObjects(data: Record<string, any>, path: DotPath): unknown {
  let value: unknown = data;
  for (const segment of path.split('.')) {
    if (!Array.isArray(value) && !isPlainObject(value)) {
      return undefined;
    }
    value = (value as Record<string, unknown>)[segment];
  }
  return value;
}

/** The new key of each key that changes. An undefined value deletes the entry. */
type KeyMoves = Map<string, string | undefined>;

/**
 * The keys of every widget below the rows of each repeater instance at the path. Two repeaters can
 * have one path, and a repeater inside a row has one instance for each row around it.
 */
function removeRow(
  before: WidgetInstanceTree,
  repeaterPath: DotPath,
  removedIndex: number,
): { tree: WidgetInstanceTree; uidMoves: KeyMoves; pathMoves: KeyMoves } {
  const uidMoves: KeyMoves = new Map();
  const pathMoves: KeyMoves = new Map();
  function shiftRow(row: WidgetInstance, level: number, index: number): WidgetInstance {
    const previousPath = row.itemPath as DotPath;
    const movePath = (path: DotPath) =>
      `${repeaterPath}.${index}${path.slice(previousPath.length)}`;
    function shift(widget: WidgetInstance): WidgetInstance {
      const rowIndexes = [...widget.rowIndexes];
      rowIndexes[level] = index;
      const oldSuffix = toRepeaterItemUid('' as Uid, widget.rowIndexes);
      const uid = toRepeaterItemUid(widget.uid.slice(0, -oldSuffix.length) as Uid, rowIndexes);
      uidMoves.set(widget.uid, uid);
      const path = widget.path === undefined ? undefined : movePath(widget.path);
      if (widget.path !== undefined) {
        pathMoves.set(widget.path, path);
      }
      const source = sourceInRow(widget.source, uid, path);
      copyKeptResults(widget.source, source);
      const children = widget.children.length ? widget.children.map(shift) : widget.children;
      const rows = widget.rows.length ? widget.rows.map(shift) : widget.rows;
      let calculated = widget.calculated;
      if (calculated !== undefined) {
        const current = sourceInRow(calculated.current, uid, path);
        if (isLayoutWidget(current)) {
          current.children = children
            .filter((child) => child.flags?.hidden !== true)
            .map((child) => child.source);
        }
        calculated = { ...calculated, source, current };
      }
      return {
        ...widget,
        uid,
        path,
        source,
        calculated,
        children,
        rows,
        rowIndexes,
        itemPath: movePath(widget.itemPath as DotPath),
      };
    }
    return shift(row);
  }
  function visit(widget: WidgetInstance): WidgetInstance {
    const children = previousIfSameInstances(widget.children, widget.children.map(visit));
    const builtRows: WidgetInstance[] = [];
    for (const row of widget.rows) {
      const index = innermostRowIndex(row);
      if (widget.path !== repeaterPath) {
        builtRows.push(visit(row));
      } else if (index < removedIndex) {
        builtRows.push(row);
      } else if (index === removedIndex) {
        forEachInstance(row, (removed) => {
          uidMoves.set(removed.uid, undefined);
          if (removed.path !== undefined) {
            pathMoves.set(removed.path, undefined);
          }
        });
      } else {
        builtRows.push(shiftRow(row, widget.rowIndexes.length, index - 1));
      }
    }
    const rows = previousIfSameInstances(widget.rows, builtRows);
    return children === widget.children && rows === widget.rows
      ? widget
      : { ...widget, children, rows };
  }
  const root = before.root === undefined ? undefined : visit(before.root);
  const tree = root === before.root ? before : { ...before, root };
  return { tree, uidMoves, pathMoves };
}

/** A reported issue stays at its path, and an issue that would move onto that path is deleted. */
function issueMoves(pathMoves: KeyMoves, reportedPaths: Set<string>): KeyMoves {
  const moves: KeyMoves = new Map();
  for (const [path, newPath] of pathMoves) {
    if (reportedPaths.has(path)) {
      continue;
    }
    moves.set(path, newPath !== undefined && reportedPaths.has(newPath) ? undefined : newPath);
  }
  return moves;
}

function keepReportedPathsTouched(
  touchedControls: State['touchedControls'],
  pathMoves: KeyMoves,
  reportedPaths: Set<string>,
): State['touchedControls'] {
  const pathsToKeep = [...reportedPaths].filter((path) => pathMoves.has(path));
  if (pathsToKeep.length === 0) {
    return touchedControls;
  }
  const touched = { ...touchedControls };
  for (const path of pathsToKeep) {
    setOwnKey(touched, path, true);
  }
  return touched;
}

function renameKeys<T>(record: Record<string, T>, moves: KeyMoves): Record<string, T> {
  if (!Object.keys(record).some((key) => moves.has(key))) {
    return record;
  }
  const renamed: Record<string, T> = {};
  for (const [key, value] of Object.entries(record)) {
    const newKey = moves.has(key) ? moves.get(key) : key;
    if (newKey !== undefined) {
      setOwnKey(renamed, newKey, value);
    }
  }
  return renamed;
}
