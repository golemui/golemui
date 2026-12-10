import {
  forEachInstance,
  innermostRowIndex,
  type WidgetInstance,
} from '../../instances/widget-instance';
import { type DotPath, type Uid } from '../../shared';
import { copyOnWriteSet, isPlainObject, setOwnKey } from '../../utils/object';
import { toRepeaterItemUid } from '../../utils/repeater';
import { type RepeaterRowChange } from '../actions';
import { type PendingDefinition, type State } from '../model';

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
  const { uidMoves, pathMoves } = collectKeyMoves(state, repeaterPath, rowChange.index);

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
function collectKeyMoves(
  state: State,
  repeaterPath: DotPath,
  removedIndex: number,
): { uidMoves: KeyMoves; pathMoves: KeyMoves } {
  const uidMoves: KeyMoves = new Map();
  const pathMoves: KeyMoves = new Map();

  forEachInstance(state.instances.root, (repeater) => {
    if (repeater.path !== repeaterPath) {
      return;
    }
    // The index of a row of this repeater is at this level of the indexes of each widget below it.
    const level = repeater.rowIndexes.length;
    for (const row of repeater.rows) {
      const index = innermostRowIndex(row);
      if (index < removedIndex) {
        continue;
      }
      // A row layout always has the path of its row.
      const itemPath = row.itemPath as DotPath;
      forEachInstance(row, (widget) => {
        if (index === removedIndex) {
          uidMoves.set(widget.uid, undefined);
          if (widget.path !== undefined) {
            pathMoves.set(widget.path, undefined);
          }
          return;
        }
        const newIndex = index - 1;
        uidMoves.set(widget.uid, uidAtRowIndex(widget, level, newIndex));
        if (widget.path !== undefined) {
          pathMoves.set(
            widget.path,
            `${repeaterPath}.${newIndex}${widget.path.slice(itemPath.length)}`,
          );
        }
      });
    }
  });

  return { uidMoves, pathMoves };
}

/** `name[1]` -> `name[0]`. The uid of the template can have brackets, so only its end changes. */
function uidAtRowIndex(widget: WidgetInstance, level: number, newIndex: number): string {
  const indexSuffix = toRepeaterItemUid('' as Uid, widget.rowIndexes);
  const templateUid = widget.uid.slice(0, widget.uid.length - indexSuffix.length);
  const indexes = [...widget.rowIndexes];
  indexes[level] = newIndex;
  return toRepeaterItemUid(templateUid as Uid, indexes);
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
