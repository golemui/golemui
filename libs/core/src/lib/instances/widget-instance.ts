import { type FormWidget } from '../form-widget.js';
import { type DotPath, type Uid } from '../shared.js';
import { type DerivedWidget } from '../store/model.js';
import {
  NO_WIDGET_ERRORS,
  type WidgetError,
  type WidgetErrors,
  type WidgetFailure,
} from './widget-error.js';

/**
 * What the conditions of a widget give. A flag has a key only when the widget has that
 * condition, so a widget with only `disabled: { when }` has `{ disabled: true }` or
 * `{ disabled: false }`. A widget below a hidden widget has `{ hidden: true }` and no other key.
 */
export type WidgetFlags = { hidden?: boolean; disabled?: boolean; readonly?: boolean };

/**
 * One widget that exists for the current form data. A widget outside a repeater has one
 * instance. A widget of a repeater row has one instance for each row.
 *
 * An instance is never changed after it is built. A derive gives a new instance only to a
 * repeater whose rows changed and to a widget whose flags or computed widget changed, together
 * with the widgets above them. Every other instance stays the same object.
 */
export type WidgetInstance = {
  /** The uid of the widget, with the index of each row around it, for example `name[2][1]`. */
  uid: Uid;
  /**
   * The widget of the form definition. Outside a repeater it is the `source` of the compiled
   * widget that the instance was built from, the same object. In a row it is a copy with the uid
   * and the path of that row, made one time.
   */
  source: FormWidget<string>;
  /**
   * The `revision` of the compiled widget that this instance was built from. A build uses an
   * instance again only for that compiled widget. So a widget that a new definition changes gets
   * a new instance, with no flags and no computed widget of the definition before.
   */
  compiledRevision: number;
  /** The data path of an input, for example `teams.2.devs.1.name`. `undefined` for other kinds. */
  path: DotPath | undefined;
  /** The index of each row around the widget, the outermost first. Empty outside a repeater. */
  rowIndexes: readonly number[];
  /** The data path of the innermost row around the widget, for example `teams.2.devs.1`. */
  itemPath: DotPath | undefined;
  /** The children of a layout, in the order of the definition. Empty for the other kinds. */
  children: readonly WidgetInstance[];
  /**
   * The row layouts of a repeater, in the order of its array. Empty for every other widget. An
   * empty place of the array has no row. So the index of a row is the last entry of its
   * `rowIndexes`, and it can differ from the position of the row in this list.
   */
  rows: readonly WidgetInstance[];
  /**
   * The flags that the form uses for the widget: its `ownFlags`, or the flags of a widget below
   * a hidden widget. A widget whose conditions throw keeps the flags of its `ownFlags`, so they
   * can be older than the last derive. `undefined` for a widget with no condition that is not
   * below a hidden widget, and for an instance that no derive has computed yet. Also `undefined`
   * for a widget whose conditions throw and that has no `ownFlags`.
   */
  flags: WidgetFlags | undefined;
  /**
   * The result of the conditions of the widget in the last derive that evaluated all of them
   * without an error. A widget whose conditions throw keeps it. `undefined` for a widget with no
   * condition, and for a widget below a hidden widget, whose conditions are not evaluated.
   */
  ownFlags: WidgetFlags | undefined;
  /**
   * What failed in the conditions of the widget in the last derive. `undefined` when they were
   * evaluated without an error, and for a widget below a hidden widget.
   */
  flagsError: WidgetFailure | undefined;
  /**
   * The computed widget of the last derive or language change that computed it without an
   * error: every field and prop has its value for the active states, each text with `{{ }}` is
   * evaluated, and each translation config is translated. A widget whose values throw keeps it.
   * `undefined` while the widget is hidden, for an instance that no derive has computed yet, and
   * for a widget with an error that was never computed without one.
   */
  calculated: DerivedWidget<FormWidget<string>> | undefined;
  /**
   * The error of the conditions or of the values of the widget, written by the computation of
   * the values. The error of the conditions comes first. It is the same object while its values
   * are the same. `undefined` for a widget without such an error, and for a widget below a
   * hidden widget.
   */
  error: WidgetError | undefined;
};

/** The widget instances of a form, as a tree below the root layout. */
export type WidgetInstanceTree = {
  /** The instance of the root layout. `undefined` when the form has no usable definition. */
  root: WidgetInstance | undefined;
  /**
   * The error of each widget that has one, by uid, in the order of the document: the `error` of
   * each instance, and the error of each visible input whose validator threw. It is the same
   * object while no entry changed.
   */
  errors: WidgetErrors;
};

/**
 * @returns The tree of a store that has no definition, or whose definition has an error. It has
 *   no instance.
 */
export function emptyWidgetInstanceTree(): WidgetInstanceTree {
  return { root: undefined, errors: NO_WIDGET_ERRORS };
}

/**
 * @param first - A list of instances.
 * @param second - Another list of instances.
 * @returns True when the two lists hold the same instances, in the same order.
 */
export function hasSameInstances(
  first: readonly WidgetInstance[],
  second: readonly WidgetInstance[],
): boolean {
  if (first === second) {
    return true;
  }
  return (
    first.length === second.length &&
    second.every((instance, position) => instance === first[position])
  );
}

/**
 * Gives the previous list when a new list holds the same instances. So an instance whose
 * children or rows did not change keeps the same array.
 *
 * @param previous - The previous list.
 * @param built - The new list.
 * @returns `previous` when it holds exactly the instances of `built`, in the same order.
 *   Otherwise `built`.
 */
export function previousIfSameInstances(
  previous: readonly WidgetInstance[],
  built: readonly WidgetInstance[],
): readonly WidgetInstance[] {
  return hasSameInstances(previous, built) ? previous : built;
}

/**
 * @param instance - An instance inside a repeater row.
 * @returns The index of the innermost row around the instance, in the array of its repeater.
 */
export function innermostRowIndex(instance: WidgetInstance): number {
  return instance.rowIndexes[instance.rowIndexes.length - 1];
}

/**
 * Calls a function for every instance below and including one instance, in the order of the
 * document: a widget, then each of its children with everything below it, then each of its rows
 * with everything below it.
 *
 * @param instance - The first instance. `undefined` calls nothing.
 * @param visit - The function to call with each instance.
 *
 * @example
 * ```ts
 * const uids: string[] = [];
 * forEachInstance(tree.root, (instance) => uids.push(instance.uid));
 * // ['#0', 'users', 'row[0]', 'name[0]', 'row[1]', 'name[1]', 'save']
 * ```
 */
export function forEachInstance(
  instance: WidgetInstance | undefined,
  visit: (instance: WidgetInstance) => void,
): void {
  if (instance === undefined) {
    return;
  }
  visit(instance);
  for (const child of instance.children) {
    forEachInstance(child, visit);
  }
  for (const row of instance.rows) {
    forEachInstance(row, visit);
  }
}
