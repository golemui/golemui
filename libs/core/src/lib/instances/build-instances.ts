import { type CompiledWidget, pathInRow } from '../compile/compiled-form.js';
import { type FormWidget, isInputWidget } from '../form-widget.js';
import { type DotPath, type Uid } from '../shared.js';
import { get } from '../utils/object.js';
import { toRepeaterItemUid } from '../utils/repeater.js';
import { instancesByUid } from './instances-by-uid.js';
import {
  emptyWidgetInstanceTree,
  hasSameInstances,
  innermostRowIndex,
  previousIfSameInstances,
  type WidgetInstance,
  type WidgetInstanceTree,
} from './widget-instance.js';

// One list for every instance without children or rows, so "no entries" is one object. Every
// form of the process shares the two lists. The readonly types reject a write in TypeScript code.
const NO_INSTANCES: readonly WidgetInstance[] = [];
const NO_ROW_INDEXES: readonly number[] = [];

/**
 * Builds the widget instances of a form for the current data: one for each widget outside a
 * repeater, and one for each widget of a row layout in each row of its repeater.
 *
 * An instance of the tree before is used again when the widget still exists. Only a repeater
 * whose rows changed gets a new instance, together with the widgets above it. So a build that
 * changes no row returns `previous` itself.
 *
 * The tree before can come from another definition of the form. Then an instance is used again
 * only for the compiled widget that it was built from, and it is found by its uid, so a widget
 * keeps its instance when the new definition gives it another place. A widget that the new
 * definition changed gets a new instance, and so does each layout and each repeater above it.
 *
 * @param compiledRoot - The compiled root layout. `undefined` gives a tree with no instance.
 * @param data - The form data. The array at the path of a repeater gives its rows.
 * @param previous - The tree of the build before, for this definition or for another definition
 *   of the same form. A tree with instances must be built for the compiled form of `compiledRoot`
 *   or for an earlier compiled form of the same form, where each compile got the compiled form
 *   before it. Only then do a uid and a revision name one compiled widget.
 * @param older - A tree that is older than `previous`. An instance of it is used again for a
 *   widget that `previous` does not have, and for a widget whose children and rows are its own
 *   again. The loop of the default values gives the tree of the last derive here. So a row that
 *   one build of the loop removes, and that the next build adds again, keeps its instance, and so
 *   does each widget above it when nothing else below that widget changed. `previous` must be the
 *   result of builds from `older`, with no computation of flags or props between them, because
 *   the build can return an instance of `older` in the place of the instance of `previous`. An
 *   older tree that was built for another definition is not used.
 * @returns The tree for the data. It is `previous` itself or `older` itself when that tree has
 *   every instance of the result.
 * @throws The error of a path that is not inside the row of its repeater, when a row has an
 *   input with that path.
 *
 * @example
 * ```ts
 * const first = buildWidgetInstances(compiled.root, { users: [{}] }, emptyWidgetInstanceTree());
 * const second = buildWidgetInstances(compiled.root, { users: [{ name: 'Ada' }] }, first);
 * // The data has the same rows, so `second` is the object `first`.
 * ```
 */
export function buildWidgetInstances(
  compiledRoot: CompiledWidget | undefined,
  data: Record<string, any>,
  previous: WidgetInstanceTree,
  older: WidgetInstanceTree = previous,
): WidgetInstanceTree {
  if (compiledRoot === undefined) {
    return previous.root === undefined ? previous : emptyWidgetInstanceTree();
  }
  const previousRoot = previous.root;
  if (previousRoot !== undefined && !isBuiltFrom(previousRoot, compiledRoot)) {
    const root = buildForNewDefinition(
      compiledRoot,
      data,
      NO_ROW_INDEXES,
      undefined,
      instancesByUid(previous),
    );
    return { root, errors: previous.errors };
  }
  // A tree of another definition has the instances of other widgets at the same places.
  const olderRoot =
    older.root !== undefined && isBuiltFrom(older.root, compiledRoot) ? older.root : previousRoot;
  const root = buildInstance(
    compiledRoot,
    data,
    NO_ROW_INDEXES,
    undefined,
    previousRoot,
    olderRoot,
  );
  if (root === previousRoot) {
    return previous;
  }
  // The computation of the values writes the errors of this tree.
  return root === older.root ? older : { root, errors: previous.errors };
}

/**
 * Tells if a tree of widget instances was built for a compiled form. The derive that computes a
 * new definition starts from the instances of the definition before. Code that pairs the
 * instances with the compiled widgets by their place must not run on such a tree.
 *
 * @param tree - The widget instances of a form.
 * @param compiledRoot - The compiled root layout of a definition of the same form.
 * @returns False when the tree was built for the compiled widgets of another definition. True
 *   also when the tree has no instance, or when `compiledRoot` is `undefined`.
 *
 * @example
 * ```ts
 * if (isTreeBuiltFor(previousInstances, next.compiled.root)) {
 *   // The instance at each place belongs to the compiled widget at that place.
 * }
 * ```
 */
export function isTreeBuiltFor(
  tree: WidgetInstanceTree,
  compiledRoot: CompiledWidget | undefined,
): boolean {
  return (
    tree.root === undefined || compiledRoot === undefined || isBuiltFrom(tree.root, compiledRoot)
  );
}

/**
 * The root layout is compiled again whenever a widget of the definition is. So the test of the
 * root instance tells if a whole tree was built for a compiled form.
 *
 * @returns True when the instance was built from this compiled widget, and not from a compiled
 *   widget of another definition that has the same uid.
 */
function isBuiltFrom(instance: WidgetInstance, widget: CompiledWidget): boolean {
  return instance.compiledRevision === widget.revision;
}

/**
 * Builds the instance of a widget from a tree that was built for another definition. The
 * instance of before is found by its uid, because the widget can have another place now.
 *
 * @param previousByUid - Every instance of the tree before, by its uid.
 */
function buildForNewDefinition(
  widget: CompiledWidget,
  data: Record<string, any>,
  rowIndexes: readonly number[],
  itemPath: DotPath | undefined,
  previousByUid: ReadonlyMap<Uid, WidgetInstance>,
): WidgetInstance {
  const previous = previousByUid.get(uidOfInstance(widget, rowIndexes));
  // The type of an input without a written uid ends its uid, so the uid can end with an index in
  // brackets: `a-b[0]` is also the uid of the widget `a-b` in the first row. The number of rows
  // around the instance tells the two apart.
  if (
    previous !== undefined &&
    previous.rowIndexes.length === rowIndexes.length &&
    isBuiltFrom(previous, widget)
  ) {
    // Every compiled widget below an unchanged compiled widget is unchanged too. So the
    // instances below this one are at their places, as in a build for the same definition.
    return buildInstance(widget, data, previous.rowIndexes, previous.itemPath, previous, previous);
  }

  // Created before the instances below it, so the error of its path comes first.
  const instance = createInstance(widget, rowIndexes, itemPath);
  // The shared empty list, as in `buildInstance`.
  const children =
    widget.children.length === 0
      ? NO_INSTANCES
      : widget.children.map((child) =>
          buildForNewDefinition(child, data, rowIndexes, itemPath, previousByUid),
        );
  const rows = buildRowsForNewDefinition(widget, data, instance, previousByUid);
  // An instance without children and rows keeps the two shared empty lists.
  if (children.length === 0 && rows.length === 0) {
    return instance;
  }
  return { ...instance, children, rows };
}

/**
 * Builds the row layouts of a repeater that the new definition changed: one for each entry of
 * the array at its path.
 *
 * @param instance - The new instance of the repeater.
 */
function buildRowsForNewDefinition(
  widget: CompiledWidget,
  data: Record<string, any>,
  instance: WidgetInstance,
  previousByUid: ReadonlyMap<Uid, WidgetInstance>,
): readonly WidgetInstance[] {
  if (widget.repeater === undefined || instance.path === undefined) {
    return NO_INSTANCES;
  }
  const rowValues: unknown = get(data, instance.path);
  if (!Array.isArray(rowValues)) {
    return NO_INSTANCES;
  }
  const rowLayout = widget.repeater.rowLayout;
  const repeaterPath = instance.path;

  const rows: WidgetInstance[] = [];
  // `forEach` skips an empty place of the array, so such a place gets no row.
  rowValues.forEach((_rowValue, rowIndex) => {
    rows.push(
      buildForNewDefinition(
        rowLayout,
        data,
        [...instance.rowIndexes, rowIndex],
        `${repeaterPath}.${rowIndex}`,
        previousByUid,
      ),
    );
  });
  return rows;
}

/**
 * @param rowIndexes - The index of each row around the widget, the outermost first.
 * @param itemPath - The data path of the innermost row around the widget.
 * @param previous - The instance of the same widget in the same row, from the build before.
 * @param older - The instance of the same widget in the same row, from the older tree.
 */
function buildInstance(
  widget: CompiledWidget,
  data: Record<string, any>,
  rowIndexes: readonly number[],
  itemPath: DotPath | undefined,
  previous: WidgetInstance | undefined,
  older: WidgetInstance | undefined,
): WidgetInstance {
  // The uid, the path and the source depend only on the widget and its row, so the previous
  // instance has the right ones. A new instance is created before the instances below it, so
  // the error of its path comes before an error of a widget below it.
  const instance = previous ?? older ?? createInstance(widget, rowIndexes, itemPath);

  // Most widgets have no children, and this check is faster than a `map` of an empty list.
  const builtChildren =
    widget.children.length === 0
      ? NO_INSTANCES
      : widget.children.map((child, position) =>
          buildInstance(
            child,
            data,
            rowIndexes,
            itemPath,
            instance.children[position],
            older?.children[position],
          ),
        );
  const children = previousIfSameInstances(instance.children, builtChildren);
  const rows = previousIfSameInstances(instance.rows, buildRows(widget, data, instance, older));

  if (children === instance.children && rows === instance.rows) {
    return instance;
  }
  // A row that one build of the loop of the default values removes, and the next build adds
  // again, is the instance of the older tree. So a widget above it can be its older instance too.
  if (
    older !== undefined &&
    older !== instance &&
    hasSameInstances(older.children, children) &&
    hasSameInstances(older.rows, rows)
  ) {
    return older;
  }
  return { ...instance, children, rows };
}

function createInstance(
  widget: CompiledWidget,
  rowIndexes: readonly number[],
  itemPath: DotPath | undefined,
): WidgetInstance {
  const isInRow = rowIndexes.length > 0;
  const uid = uidOfInstance(widget, rowIndexes);
  const path = pathOfInstance(widget, rowIndexes);
  return {
    uid,
    source: isInRow ? sourceInRow(widget.source, uid, path) : widget.source,
    compiledRevision: widget.revision,
    path,
    rowIndexes,
    itemPath,
    children: NO_INSTANCES,
    rows: NO_INSTANCES,
    flags: undefined,
    ownFlags: undefined,
    flagsError: undefined,
    calculated: undefined,
    error: undefined,
  };
}

/** The uid of the widget, with the index of each row around it. */
function uidOfInstance(widget: CompiledWidget, rowIndexes: readonly number[]): Uid {
  return rowIndexes.length > 0
    ? toRepeaterItemUid(widget.source.uid, rowIndexes)
    : widget.source.uid;
}

function pathOfInstance(
  widget: CompiledWidget,
  rowIndexes: readonly number[],
): DotPath | undefined {
  if (widget.path === undefined) {
    return undefined;
  }
  if ('error' in widget.path) {
    throw widget.path.error;
  }
  return pathInRow(widget.path.parts, rowIndexes);
}

/** The widget of a row layout as one row has it: with the uid and the path of that row. */
export function sourceInRow(
  source: FormWidget<string>,
  uid: Uid,
  path: DotPath | undefined,
): FormWidget<string> {
  // Only an input has a path, so both conditions are true for the same widgets. The types
  // need both.
  if (isInputWidget(source) && path !== undefined) {
    return { ...source, uid, path };
  }
  return { ...source, uid };
}

/**
 * Builds the row layouts of a repeater: one for each entry of the array at its path. A value
 * that is no array gives no row.
 *
 * @param instance - The instance of the repeater, with the rows of the build before.
 * @param older - The instance of the repeater in the older tree.
 */
function buildRows(
  widget: CompiledWidget,
  data: Record<string, any>,
  instance: WidgetInstance,
  older: WidgetInstance | undefined,
): readonly WidgetInstance[] {
  if (widget.repeater === undefined || instance.path === undefined) {
    return NO_INSTANCES;
  }
  const rowValues: unknown = get(data, instance.path);
  if (!Array.isArray(rowValues)) {
    return NO_INSTANCES;
  }
  const rowLayout = widget.repeater.rowLayout;
  const repeaterPath = instance.path;
  const previousRowAt = readerOfRows(instance.rows);
  const olderRowAt = readerOfRows(
    older === undefined || older === instance ? NO_INSTANCES : older.rows,
  );

  const rows: WidgetInstance[] = [];
  // `forEach` skips an empty place of the array, so such a place gets no row.
  rowValues.forEach((_rowValue, rowIndex) => {
    const previousRow = previousRowAt(rowIndex);
    const olderRow = olderRowAt(rowIndex);
    const knownRow = previousRow ?? olderRow;
    rows.push(
      knownRow === undefined
        ? buildInstance(
            rowLayout,
            data,
            [...instance.rowIndexes, rowIndex],
            `${repeaterPath}.${rowIndex}`,
            undefined,
            undefined,
          )
        : buildInstance(
            rowLayout,
            data,
            knownRow.rowIndexes,
            knownRow.itemPath,
            previousRow,
            olderRow,
          ),
    );
  });
  return rows;
}

/**
 * @param rows - The rows of a repeater. They are in the order of their indexes.
 * @returns A function that gives the row with a given index, or `undefined`. The indexes must
 *   be asked for in rising order, because the function only moves forward in the list.
 */
function readerOfRows(
  rows: readonly WidgetInstance[],
): (rowIndex: number) => WidgetInstance | undefined {
  let position = 0;
  return (rowIndex) => {
    while (position < rows.length && innermostRowIndex(rows[position]) < rowIndex) {
      position += 1;
    }
    const candidate: WidgetInstance | undefined = rows[position];
    return candidate !== undefined && innermostRowIndex(candidate) === rowIndex
      ? candidate
      : undefined;
  };
}
