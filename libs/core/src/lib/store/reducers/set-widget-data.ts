import { copyOnWriteSet } from '../../utils/object.js';
import type { SET_WIDGET_DATA } from '../actions.js';
import { type State } from '../model.js';
import { moveRowState } from './move-row-state.js';

export const setWidgetData = (state: State, action: SET_WIDGET_DATA): State => {
  const { path, data, rowChange } = action.payload;
  const written: State = { ...state, data: copyOnWriteSet(state.data, path, data) };
  return rowChange === undefined ? written : moveRowState(written, path, rowChange);
};
