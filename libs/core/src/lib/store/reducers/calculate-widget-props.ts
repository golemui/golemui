import { errorCodes } from '../../errors';
import { type I18nTranslator } from '../../i18n';
import { computeWidgets, forgetResultsOfWidgetsNotComputed } from '../../instances/compute-props';
import { type ExpressionFunctions } from '../../shared';
import { type ExpressionPolicy } from '../../utils/check-expression';
import {
  calculateValidationVariables,
  isSameErrors,
  type ValidationVariables,
} from '../../utils/form';
import { type State } from '../model';
import { formExpressionScope } from './form-scope';

/**
 * Computes every visible widget of a form, and writes the result to the instances. A failure
 * gives the same state with an errored form health.
 *
 * @param localization - The translator of the host.
 * @param functions - The functions of the host, which an expression calls as `$fn.<name>(...)`.
 * @param expressionPolicy - Which issues of the expression check make an expression fail. It is
 *   used only for a translation config that a translator returns inside its result.
 * @param metaScopeRoots - The names of the keys of `meta` that the expressions read as scope
 *   values of their own, also the params of a translation config that a translator returns.
 * @returns A function from a state and the validation variables of the derive to the state with
 *   the computed widgets.
 */
export const calculateWidgetProps =
  (
    localization: I18nTranslator,
    functions: ExpressionFunctions,
    expressionPolicy: ExpressionPolicy = 'warn',
    metaScopeRoots: readonly string[] = [],
  ) =>
  (state: State, validationVariables: ValidationVariables): State =>
    computeIntoState(
      state,
      () => validationVariables,
      localization,
      functions,
      expressionPolicy,
      metaScopeRoots,
      false,
    );

/**
 * Computes again the widgets that are computed already, for example after a language change. A
 * widget that the last derive did not compute stays so, and no state and no flag is computed.
 *
 * @param localization - The translator of the host.
 * @param functions - The functions of the host, which an expression calls as `$fn.<name>(...)`.
 * @param expressionPolicy - Which issues of the expression check make an expression fail.
 * @param metaScopeRoots - The names of the keys of `meta` that the expressions read as scope
 *   values of their own.
 * @returns A function from a state to the state with the computed widgets. The validation
 *   variables come from the validations of the state.
 */
export const recalculateWidgetProps =
  (
    localization: I18nTranslator,
    functions: ExpressionFunctions,
    expressionPolicy: ExpressionPolicy = 'warn',
    metaScopeRoots: readonly string[] = [],
  ) =>
  (state: State): State =>
    computeIntoState(
      state,
      () => calculateValidationVariables(state),
      localization,
      functions,
      expressionPolicy,
      metaScopeRoots,
      true,
    );

/**
 * @param validationVariablesOf - Gives the validation variables. It is called inside the try,
 *   so that an error of the variables gives an errored form health, as every other error does.
 */
function computeIntoState(
  state: State,
  validationVariablesOf: () => ValidationVariables,
  localization: I18nTranslator,
  functions: ExpressionFunctions,
  expressionPolicy: ExpressionPolicy,
  metaScopeRoots: readonly string[],
  onlyComputedWidgets: boolean,
): State {
  try {
    const { $formIsInvalid, $errors } = validationVariablesOf();
    // The variables are built again for each computation. An expression that reads `$errors`
    // keeps its result only while `$errors` is the same object. The comparison needs time for
    // each message, so only a form with such an expression compares. When the two are the same,
    // every expression of the computation reads the object of before. So the comparison must be
    // exact, also for the key order.
    const expressionScopeErrors =
      state.compiled.root?.readsErrorsBelow === true &&
      isSameErrors(state.expressionScopeErrors, $errors)
        ? state.expressionScopeErrors
        : $errors;
    const instances = computeWidgets(
      state.instances,
      state.compiled.root,
      formExpressionScope(
        state,
        { $formIsInvalid, $errors: expressionScopeErrors },
        functions,
        metaScopeRoots,
      ),
      {
        data: state.data,
        activeStates: new Set(state.currentStates),
        translator: localization,
        overrides: state.widgetPropOverrides,
        expressionPolicy,
        metaScopeRoots,
        // Not `state.lang`: a host function and a translation give the language of the
        // translator, also when the form got no language change for it.
        lang: localization.lang,
        setLanguageCount: state.setLanguageCount,
        setDataCount: state.setDataCount,
        onlyComputedWidgets,
      },
    );
    return { ...state, instances, expressionScopeErrors };
  } catch (err) {
    // The computation can have shown a widget and kept its results. The form keeps the widgets
    // of before, where that widget has no computed widget, so it must hold no results.
    forgetResultsOfWidgetsNotComputed(state.instances);
    const error = err as Error & { code?: number };
    const code = error.code ?? errorCodes.calculateWidgetPropsError;
    return {
      ...state,
      formHealth: {
        status: 'errored',
        message: `[${code}] ${error.message}`,
        code,
      },
    };
  }
}
