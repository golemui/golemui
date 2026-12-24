import { type FormWidget, isInputWidget } from '../form-widget.js';
import { forEachInstance } from '../instances/widget-instance.js';
import { type $Errors, type DotPath, type ValidationStatus } from '../shared.js';
import { type State } from '../store/model.js';
import { cloneObject, isPlainObject, unset } from './object.js';

/**
 * The validation variables reactive expressions can read.
 */
export type ValidationVariables = {
  $formIsInvalid: boolean;
  $errors: $Errors;
};

/**
 * Calculates the validation variables of the reactive expressions, for example
 * `{ invalidAge: '!!$errors.age' }` or `{ disabled: { when: '$formIsInvalid' } }`.
 *
 * A message counts only when a visible input owns its path. The validation result of a hidden
 * input stays in the state until the next validation, and its injected issue until an action
 * removes it. Both count again when the input is shown.
 *
 * @param state - The form state, with the widget instances and their flags to read.
 * @param injectedIssuesDoNotBlock - True leaves the issues that the app injected out of
 *   `$formIsInvalid`. An issue that a widget reported itself still counts.
 * @returns `$errors` has one key for each visible input with messages, in the order of the inputs
 *   in the form. A path that is a whole number comes first, as in every object. The value of a key
 *   has the messages of the validator first, then the injected issues.
 *   `$formIsInvalid` is true when `$errors` has a key with a message that counts.
 *
 * @example
 * ```ts
 * calculateValidationVariables(state).$errors;
 * // { users: ['At least 2 rows'], 'users.0.name': ['Required'] }
 * ```
 */
export function calculateValidationVariables(
  state: State,
  injectedIssuesDoNotBlock = false,
): ValidationVariables {
  const $errors: $Errors = {};
  let $formIsInvalid = false;
  // Most forms have no message for most of the time, and then no visit is needed.
  if (hasMessages(state.validations) || hasMessages(state.injectedValidations)) {
    forEachInstance(state.instances.root, ({ path, flags }) => {
      if (path === undefined || flags?.hidden === true) {
        return;
      }
      const messages = messagesOf(state.validations[path]);
      const injectedMessages = messagesOf(state.injectedValidations[path]);
      if (messages.length > 0 || injectedMessages.length > 0) {
        // A new list, because a function of the host can change the list that it gets.
        $errors[path] = [...messages, ...injectedMessages];
        $formIsInvalid ||=
          !injectedIssuesDoNotBlock || messages.length > 0 || isReportedByWidget(state, path);
      }
    });
  }
  return { $formIsInvalid, $errors };
}

/**
 * @param state - The form state.
 * @param path - The path of an input.
 * @returns True when the injected issue of the path is one that a widget reported itself.
 */
export function isReportedByWidget(state: State, path: DotPath): boolean {
  return Object.prototype.hasOwnProperty.call(state.widgetReportedIssuePaths, path);
}

function hasMessages(statuses: Record<DotPath, ValidationStatus>): boolean {
  return Object.values(statuses).some((status) => messagesOf(status).length > 0);
}

const NO_MESSAGES: readonly string[] = [];

function messagesOf(status: ValidationStatus | undefined): readonly string[] {
  // Without an entry, a path such as `toString` reads a function that every object has.
  return Array.isArray(status) ? status : NO_MESSAGES;
}

/**
 * Tells if two `$errors` objects are the same for every expression that reads them: the same
 * paths in the same order, with the same messages.
 *
 * The comparison of computed values is not exact enough here, because it ignores the order of the
 * keys.
 *
 * @param previous - The `$errors` of the computation before.
 * @param current - The `$errors` of this computation.
 * @returns True when the paths, their order and each message (`===`) are the same.
 *
 * @example
 * ```ts
 * isSameErrors({ a: ['required'], b: ['required'] }, { a: ['required'], b: ['required'] }); // true
 * isSameErrors({ a: ['required'], b: ['required'] }, { b: ['required'], a: ['required'] }); // false
 * ```
 */
export function isSameErrors(previous: $Errors, current: $Errors): boolean {
  const previousPaths = Object.keys(previous);
  const paths = Object.keys(current);
  return (
    paths.length === previousPaths.length &&
    paths.every(
      (path, position) =>
        path === previousPaths[position] && hasSameMessages(previous[path], current[path]),
    )
  );
}

/**
 * Tells if two validation statuses show the same messages. `null`, no entry and an empty list are
 * all "no message".
 *
 * @param previous - The status before.
 * @param current - The status now.
 * @returns True when both have the same messages (`===`) in the same order.
 */
export function hasSameMessages(
  previous: ValidationStatus | undefined,
  current: ValidationStatus | undefined,
): boolean {
  const previousMessages = messagesOf(previous);
  const messages = messagesOf(current);
  return (
    messages.length === previousMessages.length &&
    messages.every((message, position) => message === previousMessages[position])
  );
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
