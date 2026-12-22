import { get } from '../../utils/object.js';
import type { SET_DATA } from '../actions.js';
import { type State } from '../model.js';
import { deepEqual } from './utils.js';

/**
 * Replaces the data of the form with a copy of the data of the action. Only the root object is
 * copied, so a row of the new data can be the object of a row of before, with other content.
 * The state counts the action, and the form evaluates each value that is exactly one `{{ }}`
 * and reads `$item` again.
 *
 * While a definition waits, that definition also records the new data. The data came after the
 * host asked for the new definition, so the derive that computes the definition does not remove
 * its values.
 *
 * An issue that a widget reported itself is removed when the new data has another value at its
 * path. An issue that the app injected stays.
 *
 * @param state - The state of the form.
 * @param action - The action with the new data.
 * @returns The state with the new data. The derive has not run for it yet.
 */
export const setData = (state: State, action: SET_DATA): State => {
  const data = { ...action.payload.data };
  const setDataCount = state.setDataCount + 1;
  const next = { ...withoutIssuesOfReplacedValues(state, data), data, setDataCount };
  const waiting = state.pendingDefinition;
  return waiting === undefined
    ? next
    : { ...next, pendingDefinition: { ...waiting, dataSetWhileWaiting: data } };
};

/**
 * A widget reports an issue for what the user entered, such as an incomplete date. When it gets
 * another value it shows that value, and most widgets do not report that the issue is gone.
 */
function withoutIssuesOfReplacedValues(state: State, data: State['data']): State {
  const paths = Object.keys(state.widgetReportedIssuePaths).filter(
    // An input with no value has `null` or no key.
    (path) => !deepEqual(get(state.data, path) ?? null, get(data, path) ?? null),
  );
  if (paths.length === 0) {
    return state;
  }
  const injectedValidations = { ...state.injectedValidations };
  const widgetReportedIssuePaths = { ...state.widgetReportedIssuePaths };
  for (const path of paths) {
    delete injectedValidations[path];
    delete widgetReportedIssuePaths[path];
  }
  return { ...state, injectedValidations, widgetReportedIssuePaths };
}
