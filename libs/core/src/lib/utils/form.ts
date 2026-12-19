import { type FormWidget, isInputWidget } from '../form-widget.js';
import { forEachInstance } from '../instances/widget-instance.js';
import { type $Errors, type DotPath } from '../shared.js';
import { type State } from '../store/model.js';
import { cloneObject, isPlainObject, set, unset } from './object.js';

/**
 * The validation variables reactive expressions can read.
 */
export type ValidationVariables = {
  $formIsInvalid: boolean;
  $errors: $Errors;
};

/**
 * Calculates validation variables to be used in reactive expressions
 * e.g. `{ invalidAge: '!!$errors.age' }` or { disabled { when: '$formIsInvalid' } }
 * An error counts only when a visible input owns its path. The entry of a hidden input stays in
 * `state.validations` until the next validation, and counts again if the input is shown before it.
 */
export function calculateValidationVariables(state: State): ValidationVariables {
  const failing = Object.entries(state.validations).filter(
    (entry): entry is [DotPath, string[]] => entry[1] !== null,
  );
  if (failing.length === 0) {
    return { $formIsInvalid: false, $errors: {} };
  }

  const visiblePaths = visibleInputPaths(state);
  // Shallow paths first, so a container written before its descendants makes the collision below
  // deterministic instead of dependent on widget order.
  const byDepth = failing
    .filter(([dotPath]) => visiblePaths.has(dotPath))
    .sort(([a], [b]) => a.split('.').length - b.split('.').length);
  const result = byDepth.reduce(
    (acc, [dotPath, errors]) => {
      acc.$formIsInvalid = true;
      // Copy the array so `set` can't mutate the entry shared with state.validations
      // when a nested path (e.g. `users.1.firstName`) walks through this one (`users`).
      // Known limit: when both `users` and `users.1.firstName` have errors, the nested write
      // replaces element 1 of the container's array. One slot cannot hold both a message and a
      // child object, so fixing it means changing the public `$errors` shape.
      set(acc.$errors, dotPath, [...errors]);
      return acc;
    },
    { $formIsInvalid: false, $errors: {} },
  );
  return result;
}

/**
 * Tells if two `$errors` objects are the same for every expression that reads them: the same
 * keys in the same order, with the same messages.
 *
 * The comparison of computed values is not exact enough for a value that expressions read. It
 * ignores the order of the keys, and it reads only the items of a list. The message of a path
 * below a path that has messages too (`a.b` below `a`) is a key of the list of the messages of
 * `a`, not an item.
 *
 * @param previous - The `$errors` of the computation before.
 * @param current - The `$errors` of this computation.
 * @returns True when every list and every plain object of the two values has the same keys in
 *   the same order, and each other value is the same (`===`). False when the comparison throws,
 *   for example for a message that holds itself.
 *
 * @example
 * ```ts
 * isSameErrors({ a: ['required'], b: ['required'] }, { a: ['required'], b: ['required'] }); // true
 * isSameErrors({ a: ['required'], b: ['required'] }, { b: ['required'], a: ['required'] }); // false
 * ```
 */
export function isSameErrors(previous: $Errors, current: $Errors): boolean {
  try {
    return haveSameKeysAndValues(previous, current);
  } catch {
    // A validator written in JavaScript can give a message that is no text, for example an
    // object that holds itself. False is the safe result: every expression that reads `$errors`
    // is evaluated again.
    return false;
  }
}

function haveSameKeysAndValues(one: unknown, other: unknown): boolean {
  if (one === other) {
    return true;
  }
  if (Array.isArray(one)) {
    // Two lists with the same keys can have two lengths, when their last places are empty.
    if (!Array.isArray(other) || one.length !== other.length) {
      return false;
    }
  } else if (!isPlainObject(one) || !isPlainObject(other)) {
    return false;
  }
  const keys = Object.keys(one);
  const otherKeys = Object.keys(other as object);
  if (keys.length !== otherKeys.length) {
    return false;
  }
  const values = one as Record<string, unknown>;
  const otherValues = other as Record<string, unknown>;
  for (let position = 0; position < keys.length; position += 1) {
    const key = keys[position];
    if (key !== otherKeys[position] || !haveSameKeysAndValues(values[key], otherValues[key])) {
      return false;
    }
  }
  return true;
}

/**
 * Collects the paths that at least one visible input owns. Two inputs can own the same path, so
 * a hidden input does not remove a path that another input shows.
 *
 * @param state - The form state, with the widget instances and their flags to read.
 * @returns The paths of the visible inputs.
 */
export function visibleInputPaths(state: State): Set<DotPath> {
  const paths = new Set<DotPath>();
  forEachInstance(state.instances.root, ({ path, flags }) => {
    if (path !== undefined && flags?.hidden !== true) {
      paths.add(path);
    }
  });
  return paths;
}

/**
 * The data path a widget owns: the `path` of an input widget.
 *
 * @param widget - The `source` of a widget instance, or the `current` or `source` of a computed
 *   widget.
 * @returns The path, or `undefined` for a widget that owns none.
 */
export function inputPath(widget: FormWidget<string> | undefined): DotPath | undefined {
  return widget !== undefined && isInputWidget(widget) ? widget.path : undefined;
}

/**
 * Returns a copy of the form data with values for currently-hidden input widgets removed.
 * Paths come from the widget instances, so hidden repeater row inputs are pruned too, and so are
 * the hidden widgets that have no computed widget.
 * A hidden row of plain values leaves an empty slot at its index, so a row index in the pruned
 * data names the same row as in the form.
 * A hidden path stays when a visible input has the same path, a path below it, or a path above
 * it. A hidden row of a visible repeater is still removed.
 */
export function pruneHiddenData(state: State): Record<string, any> {
  const pruned = cloneObject(state.data);

  // `rowItemPath` is the path of the innermost row around the input.
  const hiddenInputs: { path: DotPath; rowItemPath: DotPath | undefined }[] = [];
  const visiblePaths = new Set<DotPath>();
  const pathsAboveVisiblePaths = new Set<DotPath>();
  forEachInstance(state.instances.root, ({ path, flags, itemPath }) => {
    if (path === undefined) {
      return;
    }
    if (flags?.hidden === true) {
      hiddenInputs.push({ path, rowItemPath: itemPath });
    } else {
      visiblePaths.add(path);
      for (const pathAbove of pathsAbove(path)) {
        pathsAboveVisiblePaths.add(pathAbove);
      }
    }
  });

  for (const { path, rowItemPath } of hiddenInputs) {
    if (visiblePaths.has(path) || pathsAboveVisiblePaths.has(path)) {
      continue;
    }
    const isBelowVisibleValue = pathsAbove(path).some(
      (pathAbove) =>
        visiblePaths.has(pathAbove) &&
        // A visible repeater does not keep its hidden rows.
        !(rowItemPath !== undefined && rowItemPath.startsWith(`${pathAbove}.`)),
    );
    if (isBelowVisibleValue || !isInsideCopiedContainers(pruned, path)) {
      continue;
    }
    unset(pruned, path);
  }

  return pruned;
}

/**
 * @param path - A dot-separated path.
 * @returns The path of each container above it, the outermost first.
 *
 * @example
 * ```ts
 * pathsAbove('a.b.c'); // ['a', 'a.b']
 * ```
 */
export function pathsAbove(path: DotPath): DotPath[] {
  const segments = path.split('.');
  const result: DotPath[] = [];
  for (let length = 1; length < segments.length; length++) {
    result.push(segments.slice(0, length).join('.'));
  }
  return result;
}

// `cloneObject` keeps a `Date` or a class instance as the same object. A delete inside it would
// change the form state and the object of the app.
function isInsideCopiedContainers(data: Record<string, any>, path: DotPath): boolean {
  let current: unknown = data;
  for (const segment of path.split('.').slice(0, -1)) {
    if (!Array.isArray(current) && !isPlainObject(current)) {
      return false;
    }
    current = (current as Record<string, unknown>)[segment];
  }
  return Array.isArray(current) || isPlainObject(current);
}
