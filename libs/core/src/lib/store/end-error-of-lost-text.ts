import type { FormStore } from '../form-store.js';
import { forEachInstance } from '../instances/widget-instance.js';
import type { DotPath } from '../shared.js';
import { get } from '../utils/object.js';
import { isReportedByWidget } from '../utils/reported-by-widget.js';
import type { State } from './model.js';

/**
 * Ends the error that an input reported itself, such as an incomplete date, when a new component
 * shows the input and the form has no value for it. The rejected text stood only in the component
 * before. So the new input is empty, and the error would block the submit with no visible reason.
 *
 * A date after `maxDate` is a value of the form, so its error stays. A message of the app stays too.
 * So does the error of a path with two visible inputs, because the other input can still show the
 * rejected text.
 *
 * @param store - The store of the form.
 * @param path - The path of the input.
 * @param issuesAtStart - The issues of the path before the new component could report one itself.
 * Another list is a new error, so it stays.
 */
export function endErrorOfLostText(
  store: FormStore,
  path: DotPath,
  issuesAtStart: readonly string[] | null | undefined,
): void {
  const state = store.getState();
  if (
    isReportedByWidget(state, path) &&
    state.injectedValidations[path] === issuesAtStart &&
    hasNoValue(get(state.data, path)) &&
    countVisibleInputs(state, path) < 2
  ) {
    store.dispatch({
      type: 'INJECT_VALIDATION_ISSUES',
      payload: { path, issues: null, reportedByWidget: true },
    });
  }
}

/** A list of date ranges is empty when the user completed no range. */
const hasNoValue = (value: unknown): boolean =>
  value === undefined ||
  value === null ||
  value === '' ||
  (Array.isArray(value) && value.length === 0);

function countVisibleInputs(state: State, path: DotPath): number {
  let count = 0;
  forEachInstance(state.instances.root, (instance) => {
    if (instance.path === path && instance.flags?.hidden !== true) {
      count += 1;
    }
  });
  return count;
}
