import { computeWidgetFlags } from '../../instances/compute-flags.js';
import { type ExpressionFunctions } from '../../shared.js';
import { type ValidationVariables } from '../../utils/form.js';
import { type State } from '../model.js';
import { formExpressionScope } from './form-scope.js';

/**
 * Computes the flags of every widget instance from its include / exclude / disabled / readonly
 * conditions, and writes them to the instances. The conditions of a widget below a hidden widget
 * are not evaluated.
 *
 * @param functions - The functions of the host, which a condition calls as `$fn.<name>(...)`.
 * @param metaScopeRoots - The names of the keys of `meta` that the conditions read as scope
 *   values of their own.
 * @param writesNoValues - True leaves the values of the form out of each message.
 * @returns A function from a state and the validation variables of this pass to the state with
 *   the new flags. It returns the same state object when no flag changed.
 */
export const calculateWidgetFlags =
  (
    functions: ExpressionFunctions,
    metaScopeRoots: readonly string[] = [],
    writesNoValues = false,
  ) =>
  (state: State, validationVariables: ValidationVariables): State => {
    const instances = computeWidgetFlags(
      state.instances,
      state.compiled.root,
      state.data,
      formExpressionScope(state, validationVariables, functions, metaScopeRoots, writesNoValues),
      new Set(state.currentStates),
      writesNoValues,
    );
    if (instances === state.instances) {
      return state;
    }
    return { ...state, instances };
  };
