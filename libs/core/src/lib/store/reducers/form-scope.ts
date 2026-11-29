import { type ExpressionScope } from '../../compile/compiled-form';
import { type ExpressionFunctions } from '../../shared';
import { Debug } from '../../utils/debug';
import { type ValidationVariables } from '../../utils/form';
import { type State } from '../model';

/**
 * The scope that the expressions of a form read outside a repeater row. The states, the flags and
 * the props of a derive read the same names.
 *
 * @param state - The state whose data and meta the expressions read.
 * @param validationVariables - The validation variables of the pass.
 * @param functions - The functions of the host, which an expression calls as `$fn.<name>(...)`.
 * @returns A new scope. A row of a repeater adds its `$item` and `$index` to it.
 *
 * @example
 * ```ts
 * const scope = formExpressionScope(state, calculateValidationVariables(state), {});
 * // scope.$form is state.data, and scope.$item is undefined
 * ```
 */
export function formExpressionScope(
  state: State,
  { $formIsInvalid, $errors }: ValidationVariables,
  functions: ExpressionFunctions,
): ExpressionScope {
  return {
    $form: state.data,
    $meta: state.meta,
    $errors,
    $formIsInvalid,
    $log: Debug.log,
    // Outside a repeater row the two names of a row have no value.
    $item: undefined,
    $index: undefined,
    $fn: functions,
  };
}
