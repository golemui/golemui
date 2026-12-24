import { type ExpressionScope } from '../../compile/compiled-form.js';
import { type ExpressionFunctions } from '../../shared.js';
import { Debug } from '../../utils/debug.js';
import { type ValidationVariables } from '../../utils/form.js';
import { type State } from '../model.js';

/**
 * The scope that the expressions of a form read outside a repeater row. The states, the flags and
 * the props of a derive read the same names.
 *
 * @param state - The state whose data and meta the expressions read.
 * @param validationVariables - The validation variables of the pass.
 * @param functions - The functions of the host, which an expression calls as `$fn.<name>(...)`.
 * @param metaScopeRoots - The names of the form config key `metaScopeRoots`. Each name `n` gives
 *   the scope value `$n`, which is `state.meta[n]` when `state.meta` has `n` as an own key, and
 *   `undefined` otherwise. The function does not check the names, and a name never replaces a
 *   scope value of core such as `$fn`.
 * @param writesNoValues - True gives a `$log` that writes nothing to the console.
 * @returns A new scope. A row of a repeater adds its `$item` and `$index` to it.
 *
 * @example
 * ```ts
 * const scope = formExpressionScope(state, calculateValidationVariables(state), {});
 * // scope.$form is state.data, and scope.$item is undefined
 * const withNames = formExpressionScope(state, calculateValidationVariables(state), {}, ['user']);
 * // withNames.$user is state.meta.user
 * ```
 */
export function formExpressionScope(
  state: State,
  { $formIsInvalid, $errors }: ValidationVariables,
  functions: ExpressionFunctions,
  metaScopeRoots: readonly string[] = [],
  writesNoValues = false,
): ExpressionScope {
  const coreValues: ExpressionScope = {
    $form: state.data,
    $meta: state.meta,
    $errors,
    $formIsInvalid,
    $log: writesNoValues ? Debug.pass : Debug.log,
    // Outside a repeater row the two names of a row have no value.
    $item: undefined,
    $index: undefined,
    $fn: functions,
  };
  // This runs up to 13 times in one derive, so a form without names builds one object only.
  if (metaScopeRoots.length === 0) {
    return coreValues;
  }
  const { meta } = state;
  const scope: ExpressionScope = {};
  for (const name of metaScopeRoots) {
    // An own key only: a value that every object has, such as `constructor`, is no scope value.
    scope[`$${name}`] = Object.prototype.hasOwnProperty.call(meta, name) ? meta[name] : undefined;
  }
  // The values of core are written last, so that a name never replaces one of them.
  return Object.assign(scope, coreValues);
}
