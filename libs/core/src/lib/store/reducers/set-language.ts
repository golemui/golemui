import type { SET_LANGUAGE } from '../actions.js';
import { type State } from '../model.js';

/**
 * Sets the language of the form, and counts the action. After this action the form uses no
 * result of a value that is exactly one `{{ }}` that it kept before. This is true also for a
 * value that the computation of this action does not evaluate, such as the value of a state
 * that is not active.
 *
 * @param state - The state of the form.
 * @param action - The action with the language. It can be the language that the form has already.
 * @returns The state with the language and the new count. The widgets are not computed for it yet.
 */
export const setLanguage = (state: State, action: SET_LANGUAGE): State => {
  return {
    ...state,
    lang: action.payload.lang,
    setLanguageCount: state.setLanguageCount + 1,
  };
};
