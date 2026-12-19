import type { SET_DATA } from '../actions.js';
import { type State } from '../model.js';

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
 * @param state - The state of the form.
 * @param action - The action with the new data.
 * @returns The state with the new data. The derive has not run for it yet.
 */
export const setData = (state: State, action: SET_DATA): State => {
  const data = { ...action.payload.data };
  const setDataCount = state.setDataCount + 1;
  const waiting = state.pendingDefinition;
  if (waiting === undefined) {
    return { ...state, data, setDataCount };
  }
  return {
    ...state,
    data,
    setDataCount,
    pendingDefinition: { ...waiting, dataSetWhileWaiting: data },
  };
};
