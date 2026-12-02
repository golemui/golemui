import type { SET_DATA } from '../actions';
import { type State } from '../model';

/**
 * Replaces the data of the form with a copy of the data of the action.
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
  const waiting = state.pendingDefinition;
  if (waiting === undefined) {
    return { ...state, data };
  }
  return { ...state, data, pendingDefinition: { ...waiting, dataSetWhileWaiting: data } };
};
