import type { SET_META } from '../actions.js';
import { type State } from '../model.js';

export const setMeta = (state: State, action: SET_META): State => {
  return {
    ...state,
    meta: { ...action.payload.meta },
  };
};
