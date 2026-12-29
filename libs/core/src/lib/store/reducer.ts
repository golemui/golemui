import { errorCodes } from '../errors.js';
import {
  type FormStoreOptions,
  type ResolvedStoreOptions,
  resolveStoreOptions,
} from '../form-store-options.js';
import { type ValidatorFn } from '../form-validator.js';
import { type I18nTranslator } from '../i18n.js';
import { isTreeBuiltFor } from '../instances/build-instances.js';
import { hasWidgetErrorThatBlocksSubmit } from '../instances/errors-of-tree.js';
import { instancesByUid } from '../instances/instances-by-uid.js';
import { validatorsOfInput } from '../instances/validators-of-input.js';
import { failureOfConditions } from '../instances/widget-error.js';
import {
  forEachInstance,
  type WidgetInstance,
  type WidgetInstanceTree,
} from '../instances/widget-instance.js';
import { type DotPath, type ExpressionFunctions, type ValidateOn } from '../shared.js';
import { assertNever } from '../utils/assert-never.js';
import { type ExpressionPolicy } from '../utils/check-expression.js';
import {
  isComputationStopped,
  runComputation,
  runWithOwnBudget,
} from '../utils/computation-budget.js';
import {
  calculateValidationVariables,
  hasSameMessages,
  inputPath,
  isSameErrors,
  visibleInputPaths,
} from '../utils/form.js';
import { isDevMode } from '../utils/dev-mode.js';
import { readMetaScopeRoots } from '../utils/meta-scope-roots.js';
import { isReportedByWidget } from '../utils/reported-by-widget.js';
import { isInputWidget } from '../form-widget.js';
import {
  type Action,
  type ATTEMPT_VALIDATION,
  type INJECT_VALIDATION_ISSUES,
  type OVERRIDE_WIDGET_PROP,
  type REPLACE_DEFINITION,
} from './actions.js';
import { type FormHealth, type State } from './model.js';
import {
  applyDefaultValues,
  calculateCurrentState,
  calculateWidgetFlags,
  calculateWidgetProps,
  dropRemovedWidgetEntries,
  initialize,
  initializeWithConfigError,
  injectValidationIssues,
  overrideWidgetProp,
  recalculateWidgetProps,
  removeIssuesOfApp,
  replaceDefinition,
  setData,
  setFormHealth,
  setLanguage,
  setMeta,
  setWidgetData,
  validateAll,
  withPendingDefinition,
} from './reducers/index.js';
import { isSameComputedValue } from './reducers/utils.js';

export const reducer = ({
  validators,
  validateOn,
  localization,
  functions,
  expressionPolicy = 'warn',
  metaScopeRoots,
  options = {},
}: {
  validators: ValidatorFn<any>;
  validateOn: ValidateOn;
  localization: I18nTranslator;
  functions: ExpressionFunctions;
  expressionPolicy?: ExpressionPolicy;
  /**
   * The names of the keys of `meta` that the expressions read as scope values of their own. A
   * list that is not valid gives each `INITIALIZE` an errored form health, and no exception.
   */
  metaScopeRoots?: readonly string[];
  options?: FormStoreOptions;
}) => {
  // The list is read one time. Every compile of the form uses these names, also after the host
  // changed its array, because a kept compiled widget was compiled with them. A list that is not
  // valid gives no name.
  const { names: scopeNames, issue: scopeNamesIssue } = readMetaScopeRoots(metaScopeRoots);
  const metaScopeRootsError =
    scopeNamesIssue === undefined ? undefined : configErrorHealth(scopeNamesIssue);
  const storeOptions = resolveStoreOptions(options, expressionPolicy);
  const { missingReadsGiveUndefined, computationLimits, injectedIssuesDoNotBlock, writesNoValues } =
    storeOptions;
  const derive = makeDerive(localization, functions, expressionPolicy, scopeNames, storeOptions);
  const validateInputs = validateAll(validators, localization, writesNoValues);
  // The texts of a form can use up the budget before the validation. With the same budget, a rule
  // that is an arrow function would then fail for a correct value.
  const validate = (state: State): State => runWithOwnBudget(() => validateInputs(state));
  const applyWidgetPropsAgain = recalculateWidgetProps(
    localization,
    functions,
    expressionPolicy,
    scopeNames,
    storeOptions,
  );
  const withFormValidity = (state: State): State =>
    calculateIsFormValid(state, injectedIssuesDoNotBlock);
  const deriveAndKeepEntries = (state: State): State => derive(state, false);
  // Every action that changes the inputs goes through this wrapper. SET_LANGUAGE does not use it.
  const deriveAndValidateAppearingInputs = (
    state: State,
    deriveState: (state: State) => State = derive,
  ): State => {
    if (state.pendingRowInstances === undefined) {
      return validateInputsAppearingAfterSubmit(state, deriveState, validate, withFormValidity);
    }
    const { pendingRowInstances, ...rest } = state;
    const next = validateInputsAppearingAfterSubmit(
      { ...rest, instances: pendingRowInstances },
      deriveState,
      validate,
      withFormValidity,
    );
    // Keep the published tree on a whole-form failure. The rebased history is still needed
    // by the next derive, including when another row is removed before the form recovers.
    return next.formHealth.status === 'ok'
      ? next
      : { ...next, instances: state.instances, pendingRowInstances };
  };

  const replaceDefinitionAndDerive = (state: State, action: REPLACE_DEFINITION): State => {
    const keepsHealth = hasHealthThatNewDefinitionKeeps(state);
    const replacement = replaceDefinition(
      state,
      action,
      expressionPolicy,
      scopeNames,
      missingReadsGiveUndefined,
    );
    if (replacement.status === 'rejected') {
      const rejectedHealth = replacement.formHealth;
      const rejected =
        rejectedHealth.status === 'errored' &&
        rejectedHealth.code === errorCodes.initializeUidCollisionError
          ? { ...state, definitionHasDuplicateUids: true, isFormValid: false }
          : state;
      if (!keepsHealth) {
        return { ...rejected, formHealth: rejectedHealth };
      }
      // An error that only the host can clear stays the health of the form. So the form health
      // does not report the definition, and this message is its only report.
      if (rejectedHealth.status === 'errored') {
        console.error(
          '[GolemUI] The new form definition cannot be used, and the form keeps the definition ' +
            `that it has: ${rejectedHealth.message}`,
        );
      }
      return rejected;
    }
    if (replacement.status === 'unchanged') {
      return state.definitionHasDuplicateUids
        ? deriveAndValidateAppearingInputs({ ...state, definitionHasDuplicateUids: false })
        : state;
    }
    // A definition that can be used clears the error of a definition and an error of the derive.
    // With an error that stays, the derive does not run, and the definition waits.
    const accepted: State =
      keepsHealth || state.formHealth.status === 'ok'
        ? replacement.state
        : { ...replacement.state, formHealth: { status: 'ok' } };
    return deriveAndValidateAppearingInputs(
      accepted.definitionHasDuplicateUids
        ? { ...accepted, definitionHasDuplicateUids: false }
        : accepted,
    );
  };

  const reduce = (state: State, action: Action): State => {
    switch (action.type) {
      case 'INITIALIZE':
        if (metaScopeRootsError !== undefined) {
          // Code 24 is not a code of the derive or of a definition. So no derive runs, and a new
          // definition does not clear it.
          return initializeWithConfigError(state, action, metaScopeRootsError);
        }
        // Decode and compile only. The SET_DATA every binding dispatches next runs the first derive.
        return initialize(state, action, expressionPolicy, scopeNames, missingReadsGiveUndefined);

      case 'REPLACE_DEFINITION':
        return replaceDefinitionAndDerive(state, action);

      case 'SET_DATA':
        return deriveAndValidateAppearingInputs(setData(state, action));

      case 'SET_META':
        return deriveAndValidateAppearingInputs(setMeta(state, action));

      case 'SET_WIDGET_DATA':
        return deriveAndValidateAppearingInputs(
          setWidgetData(
            injectedIssuesDoNotBlock ? removeIssuesOfApp(state, action.payload.path) : state,
            action,
          ),
        );

      case 'SET_LANGUAGE': {
        // A language change evaluates no state and no condition, also not one that reads the text
        // of a message. It translates the validation messages, then it resolves the translated
        // props.
        const translated = translateValidationMessages(setLanguage(state, action), validate);
        // No state and no condition is computed here, so a limit mark of before stays.
        const next = applyWidgetPropsAgain(translated);
        // A translation that throws, or that works again, can change which widgets stop the
        // submit. A failed props pass must not replace a health that only the app can clear.
        return withFormValidity(
          erroredOutsideDerive(translated) ? { ...next, formHealth: translated.formHealth } : next,
        );
      }

      case 'OVERRIDE_WIDGET_PROP': {
        const overridden = overrideWidgetProp(state, action);
        // An unknown target was already warned about, there is nothing to derive.
        if (overridden === state) {
          return state;
        }
        const next = deriveAndValidateAppearingInputs(overridden);
        if (!overrideTargetsTouchedInput(next, action)) {
          return next;
        }
        // A data write does not re-validate a touched input, so its validation can be stale here.
        const validated = validate(next);
        // Conditions, states and props can all read the messages found by this validation.
        return validated.validatorErrors === next.validatorErrors &&
          sameValidationResults(next.validations, validated.validations)
          ? validated
          : deriveAndValidateAppearingInputs(validated);
      }

      case 'SET_FORM_HEALTH': {
        const next = setFormHealth(state, action);
        // The state can have changes that no derive computed, because the error of before stopped
        // the derive.
        const hasChangesToCompute =
          erroredOutsideDerive(state) ||
          state.pendingDefinition !== undefined ||
          state.pendingRowInstances !== undefined;
        return hasChangesToCompute && next.formHealth.status === 'ok'
          ? deriveAndValidateAppearingInputs(next)
          : next;
      }

      case 'VALIDATE_ALL': {
        const submitted = injectedIssuesDoNotBlock ? removeIssuesOfApp(state) : state;
        return deriveAndValidateAppearingInputs(validate(touchAllInputs(submitted)));
      }

      case 'ATTEMPT_VALIDATION': {
        if (!shouldValidate(validateOn, action.payload.reason)) {
          return state;
        }
        const touched: State = {
          ...state,
          touched: true,
          touchedControls: { ...state.touchedControls, [action.payload.path]: true },
        };
        return deriveAndValidateAppearingInputs(validate(touched));
      }

      case 'INJECT_VALIDATION_ISSUES': {
        const injected = injectValidationIssues(state, action, injectedIssuesDoNotBlock);
        if (injected === state) {
          return state;
        }
        const { path } = action.payload;
        // Only an issue that a widget reported can block here. So the same message changes the
        // validity when the widget sends it after the app.
        const changesValidity =
          injectedIssuesDoNotBlock &&
          isReportedByWidget(state, path) !== isReportedByWidget(injected, path);
        if (!changesValidity && !changesMessagesOfVisibleInput(state, action)) {
          // The date and select widgets send `null` at each change of their value. That must not
          // add a derive to the change, and the validity of the form is the same.
          return injected;
        }
        // The app can inject the issues of a row before it adds the row, so the derive keeps them.
        // A derive that can show a new definition drops the entries of the inputs that it removed.
        return injected.pendingDefinition === undefined
          ? deriveAndValidateAppearingInputs(injected, deriveAndKeepEntries)
          : deriveAndValidateAppearingInputs(injected);
      }

      default:
        return assertNever(action);
    }
  };

  return (state: State, action: Action): State =>
    runComputation(computationLimits, () => {
      const next = reduce(state, action);
      // One place for the mark, because a validation can pass a limit too, before the derive or
      // after it.
      return isComputationStopped() ? withLimitMark(next, true) : next;
    });
};

// -----------------------------------------------------------------------------
// The derive: everything computed from (formDef, data, meta, overrides, validations, ...)
// -----------------------------------------------------------------------------

/**
 * Error codes the derive itself produces. A form errored with one of them is computed again on the
 * next derive, so it recovers as soon as the data allows. Any other code (decode errors, a widget
 * that could not be loaded, a code that the host set) freezes the derive until `SET_FORM_HEALTH`
 * or `INITIALIZE` clears it. `REPLACE_DEFINITION` clears only a decode error.
 */
const deriveOwnedErrorCodes = new Set<number>([
  errorCodes.calculateCurrentStateError,
  errorCodes.calculateWidgetFlagsError,
  errorCodes.calculateWidgetPropsError,
  errorCodes.resolveStringInterpolationError,
  // An expression of `states` that passes a run limit can work with other data.
  errorCodes.expressionRejectedError,
]);

/**
 * The limit of the states and flags passes of one derive. A form can have no stable result, for
 * example when an input has `include: { when: '!$formIsInvalid' }` and a validation error. Such a
 * form changes between two results on each pass. The limit is even, so the derive ends with the
 * result it started from, and the input does not appear and disappear on each derive.
 */
const MAX_STATES_AND_FLAGS_PASSES = 6;

const erroredOutsideDerive = (state: State): boolean =>
  state.formHealth.status === 'errored' && !deriveOwnedErrorCodes.has(state.formHealth.code);

/** Error codes of a definition that cannot be used. A definition that can be used clears them. */
const definitionErrorCodes = new Set<number>([
  errorCodes.initializeParseError,
  errorCodes.initializeUidCollisionError,
  errorCodes.initializeUnknownError,
  errorCodes.initializeMalformedFormShapeError,
]);

/**
 * True for a health error that `REPLACE_DEFINITION` does not clear: a widget that could not be
 * loaded, and every code that the host set. Only the host knows when such an error is over.
 */
const hasHealthThatNewDefinitionKeeps = (state: State): boolean =>
  state.formHealth.status === 'errored' &&
  !deriveOwnedErrorCodes.has(state.formHealth.code) &&
  !definitionErrorCodes.has(state.formHealth.code);

/**
 * @param issue - The message of a `metaScopeRoots` list that is not valid.
 * @returns The errored form health with code 24.
 */
function configErrorHealth(issue: string): FormHealth {
  const code = errorCodes.initializeConfigError;
  return { status: 'errored', code, message: `[${code}] ${issue}` };
}

function makeDerive(
  localization: I18nTranslator,
  functions: ExpressionFunctions,
  expressionPolicy: ExpressionPolicy,
  metaScopeRoots: readonly string[],
  storeOptions: ResolvedStoreOptions,
) {
  const { injectedIssuesDoNotBlock, writesNoValues } = storeOptions;
  const applyCurrentState = calculateCurrentState(functions, metaScopeRoots, writesNoValues);
  const applyWidgetFlags = calculateWidgetFlags(functions, metaScopeRoots, writesNoValues);
  const applyWidgetProps = calculateWidgetProps(
    localization,
    functions,
    expressionPolicy,
    metaScopeRoots,
    storeOptions,
  );

  /**
   * @param dropsEntries - False keeps the entries of the paths and the uids that no widget has.
   */
  return function derive(state: State, dropsEntries = true): State {
    if (erroredOutsideDerive(state)) {
      return state;
    }
    if (isComputationStopped()) {
      // An action can run the derive two times. When the first one passed a limit of the
      // computation, the second one could evaluate nothing.
      return state;
    }
    // A failed pass publishes the input state with only the new health, so the result of a
    // pass that did not end never reaches a renderer. The next derive computes everything again.
    const discardPass = (formHealth: State['formHealth']): State => ({ ...state, formHealth });

    try {
      let next: State =
        state.formHealth.status === 'ok' ? state : { ...state, formHealth: { status: 'ok' } };
      next = applyDefaultValues(next);
      if (dropsEntries) {
        next = dropRemovedWidgetEntries(next);
      }
      // The flags read the validation variables, and the variables count only the visible inputs.
      // So a flag that hides an input can change the variables that other flags read.
      let validationVariables = calculateValidationVariables(next, injectedIssuesDoNotBlock);
      let variablesChanged = true;
      for (let pass = 0; variablesChanged && pass < MAX_STATES_AND_FLAGS_PASSES; pass++) {
        next = applyCurrentState(next, validationVariables);
        if (next.formHealth.status !== 'ok') {
          return discardPass(next.formHealth);
        }
        next = applyWidgetFlags(next, validationVariables);
        const variablesAfterPass = calculateValidationVariables(next, injectedIssuesDoNotBlock);
        // No pass changes the messages of a path, so the same `$errors` has the same
        // `$formIsInvalid`, and the comparison covers it too.
        variablesChanged = !isSameErrors(validationVariables.$errors, variablesAfterPass.$errors);
        validationVariables = variablesAfterPass;
      }
      if (variablesChanged && isDevMode()) {
        console.warn(
          `[GolemUI] The conditions of this form have no stable result after ${MAX_STATES_AND_FLAGS_PASSES} passes. An include, exclude, disabled or readonly condition reads $errors or $formIsInvalid, and its result changes them.`,
        );
      }
      next = applyWidgetProps(next, validationVariables);
      return next.formHealth.status === 'ok'
        ? withLimitMark(next, false)
        : discardPass(next.formHealth);
    } catch (err) {
      // The flags walk catches the conditions of each widget, so they do not reach this catch.
      // The defaults, the build of the instances and the validation variables report the flags
      // code here. The next derive computes every derive code again, so only the name of the code
      // is wrong.
      const { code, message } = failureOfConditions(err, undefined, writesNoValues);
      return discardPass({ status: 'errored', code, message });
    }
  };
}

// -----------------------------------------------------------------------------
// Inputs that appear after a submit attempt
// -----------------------------------------------------------------------------

/**
 * Runs the derive. When a submit attempt already validated everything (`allControlsValidated`),
 * an input that this derive makes appear (a new repeater row, a revealed field) is touched and
 * validated right away so its errors show without interaction, then the derive runs once more so
 * `$errors` and `$formIsInvalid` see the new validation result.
 *
 * The derive that computes a new definition also validates a form that the user touched, when an
 * input that stays visible has another validator or another path, or when the state keeps a
 * result for a visible input that another validator gave: the validation results of the state
 * belong to the definition before.
 *
 * Every exit computes `isFormValid`, because a derive can hide or show an input.
 */
function validateInputsAppearingAfterSubmit(
  state: State,
  derive: (state: State) => State,
  validate: (state: State) => State,
  withFormValidity: (state: State) => State,
): State {
  const previousInstances = state.instances;
  let next = deriveWithPendingDefinition(state, derive);
  if (next.formHealth.status !== 'ok') {
    return withFormValidity(next);
  }

  if (state.stoppedAtLimit === true && next.touched && !isComputationStopped()) {
    return withFormValidity(validateAfterLimit(next, derive, validate));
  }

  // A definition waits only until a derive computes it, and this derive succeeded.
  const hasNewDefinition = state.pendingDefinition !== undefined;
  // False for a new definition that changes only its states: it keeps every compiled widget.
  const hasNewWidgets = !isTreeBuiltFor(previousInstances, next.compiled.root);
  const appearing = next.allControlsValidated
    ? pathsOfInputsAppearingIn(next, previousInstances, hasNewWidgets)
    : [];
  const hasNewValidation =
    hasNewDefinition && next.touched && hasVisibleInputWithNewValidation(previousInstances, next);
  if (appearing.length === 0 && !hasNewValidation) {
    return withFormValidity(next);
  }

  if (appearing.length > 0) {
    const touchedControls = { ...next.touchedControls };
    for (const path of appearing) {
      touchedControls[path] = true;
    }
    next = { ...next, touchedControls };
  }
  return withFormValidity(derive(validate(next)));
}

/**
 * Validates a form again when the computation before it passed a limit and this derive computed
 * everything. The last validation read the widgets of that computation: an input could have no
 * computed values yet, or the rule of old data.
 *
 * @returns The validated state. It is derived again only when a message changed, because a second
 *   derive in one action can pass the limit again.
 */
function validateAfterLimit(
  state: State,
  derive: (state: State) => State,
  validate: (state: State) => State,
): State {
  const { touchedControls } = state;
  const all = touchAllInputs(state);
  const validated = validate(
    state.allControlsValidated
      ? { ...all, touchedControls: { ...touchedControls, ...all.touchedControls } }
      : state,
  );
  return validated.validatorErrors === state.validatorErrors &&
    sameValidationResults(state.validations, validated.validations)
    ? validated
    : derive(validated);
}

/**
 * Runs the derive. A definition that waits is computed first: when its derive succeeds, it is the
 * definition of the form, and the values that it removes are removed.
 *
 * @returns The derived state. When the derive of a definition that waits fails, it is `state`
 *   with the form health of that derive: the form keeps the definition that it shows, its data
 *   and what the user did, and the definition waits for the next derive. A health error that the
 *   derive does not own stops the derive, and gives `state` itself.
 */
function deriveWithPendingDefinition(state: State, derive: (state: State) => State): State {
  const pending = state.pendingDefinition;
  // A health error that the derive does not own stops the derive.
  if (pending === undefined || erroredOutsideDerive(state)) {
    return derive(state);
  }
  const derived = derive(withPendingDefinition(state, pending));
  return derived.formHealth.status === 'ok'
    ? derived
    : { ...state, formHealth: derived.formHealth };
}

/**
 * The paths of the visible inputs that are new, were hidden before this derive, or have another
 * path than before, without the touched inputs that have a validation result. An injected issue
 * touches a path with no validation, also before the input exists. An instance is new when the
 * tree before has no instance with its uid.
 *
 * @param hasNewWidgets - True when the tree before was built for the compiled widgets of
 *   another definition. Only such a definition gives the input of a uid another path.
 */
function pathsOfInputsAppearingIn(
  next: State,
  previousInstances: WidgetInstanceTree,
  hasNewWidgets: boolean,
): DotPath[] {
  // A derive that changed no instance gives the same tree.
  if (next.instances === previousInstances) {
    return [];
  }
  const previousByUid = instancesByUid(previousInstances);
  const appearing: DotPath[] = [];
  forEachInstance(next.instances.root, ({ uid, path, calculated }) => {
    if (path === undefined || calculated === undefined) {
      return;
    }
    const hasResult = Object.prototype.hasOwnProperty.call(next.validations, path);
    if (hasResult && next.touchedControls[path] === true) {
      return;
    }
    const previous = previousByUid.get(uid);
    if (
      previous === undefined ||
      previous.flags?.hidden === true ||
      (hasNewWidgets && previous.path !== path)
    ) {
      appearing.push(path);
    }
  });
  return appearing;
}

// -----------------------------------------------------------------------------
// The validation after a new definition
// -----------------------------------------------------------------------------

/**
 * @param previousInstances - The instances of the definition before.
 * @param next - The state after deriving the new definition.
 * @returns True when an input that stays visible has another validator or another path, or when
 *   the state keeps a result for a path that another validator gave.
 */
function hasVisibleInputWithNewValidation(
  previousInstances: WidgetInstanceTree,
  { instances, validations, validatorErrors }: State,
): boolean {
  return (
    hasInputThatStaysWithNewValidation(previousInstances, instances) ||
    hasResultOfOtherValidator(previousInstances, instances, validations, validatorErrors)
  );
}

/**
 * @returns True when an input that is visible in both trees, with one uid, has other validators or
 *   another path. An instance without a computed widget is hidden.
 */
function hasInputThatStaysWithNewValidation(
  previousInstances: WidgetInstanceTree,
  nextInstances: WidgetInstanceTree,
): boolean {
  const previousByUid = instancesByUid(previousInstances);
  const hasNewValidation = (instance: WidgetInstance): boolean => {
    const { calculated } = instance;
    const previous = previousByUid.get(instance.uid)?.calculated;
    const isInputWithNewValidation =
      calculated !== undefined &&
      previous !== undefined &&
      calculated !== previous &&
      isInputWidget(calculated.current) &&
      isInputWidget(previous.current) &&
      (previous.current.path !== calculated.current.path ||
        !isSameComputedValue(validatorsOfInput(previous), validatorsOfInput(calculated)));
    return (
      isInputWithNewValidation ||
      instance.children.some(hasNewValidation) ||
      instance.rows.some(hasNewValidation)
    );
  };
  return nextInstances.root !== undefined && hasNewValidation(nextInstances.root);
}

/**
 * The results are kept by path, so the input that gave a result can have another uid now, or a
 * condition hid it after the validation.
 *
 * @returns True when the state keeps a result for a path, and the validator of that path in the
 *   new tree is not the one of the tree before, or the tree before had no visible input there.
 */
function hasResultOfOtherValidator(
  previousInstances: WidgetInstanceTree,
  nextInstances: WidgetInstanceTree,
  validations: State['validations'],
  validatorErrors: State['validatorErrors'],
): boolean {
  const failedPaths = new Set(Object.keys(validatorErrors));
  const previousValidators = validatorsOfVisibleInputs(previousInstances, failedPaths);
  for (const [path, validators] of validatorsOfVisibleInputs(nextInstances, failedPaths)) {
    if (
      Object.prototype.hasOwnProperty.call(validations, path) &&
      (!previousValidators.has(path) ||
        !isSameComputedValue(previousValidators.get(path), validators))
    ) {
      return true;
    }
  }
  return false;
}

/**
 * @returns The validators that can have produced each path's result. The last visible input
 *   supplies a normal result. Any visible validator at the path could have thrown.
 */
function validatorsOfVisibleInputs(
  tree: WidgetInstanceTree,
  failedPaths: ReadonlySet<DotPath>,
): Map<DotPath, unknown[]> {
  const validators = new Map<DotPath, unknown[]>();
  forEachInstance(tree.root, ({ calculated }) => {
    if (calculated !== undefined && isInputWidget(calculated.current)) {
      const { path } = calculated.current;
      const earlier = failedPaths.has(path) ? validators.get(path) : undefined;
      if (earlier === undefined) {
        validators.set(path, [validatorsOfInput(calculated)]);
      } else {
        earlier.push(validatorsOfInput(calculated));
      }
    }
  });
  return validators;
}

// -----------------------------------------------------------------------------
// Validation helpers
// -----------------------------------------------------------------------------

/**
 * Marks the form submitted and replaces the touched set with every visible input path.
 *
 * `current` is what `validateAll` keys the validations by, so it is read first and the touched
 * key always matches the validation key. The props pass gives every computed widget a `current`,
 * so `source` is only a fallback.
 */
function touchAllInputs(state: State): State {
  const touchedControls: State['touchedControls'] = {};
  forEachInstance(state.instances.root, ({ calculated }) => {
    if (calculated === undefined) {
      return;
    }
    const path = inputPath(calculated.current) ?? inputPath(calculated.source);
    if (path !== undefined) {
      touchedControls[path] = true;
    }
  });
  return { ...state, touched: true, allControlsValidated: true, touchedControls };
}

/**
 * Writes the validation messages of the inputs that have an error again, in the current language.
 * The validators translate their messages when they run. An input without an error keeps its
 * result, so a language change never creates an error or changes which inputs are valid.
 *
 * The one exception is a validator that throws. A path whose validator threw before, or throws in
 * this validation, gets the result of this validation, because that result is no translation of
 * the result before.
 */
function translateValidationMessages(state: State, validate: (state: State) => State): State {
  const hasMessages = Object.values(state.validations).some((status) => status !== null);
  if (!hasMessages) {
    return state;
  }

  const validated = validate(state);
  const validations = { ...state.validations };
  const validatorErrors = { ...state.validatorErrors };
  let hasNewValidatorErrors = false;
  // A hidden input is not validated, so it has no new result and keeps its entries.
  for (const path of Object.keys(validated.validations)) {
    const messages = validated.validations[path];
    const cause = validatorCauseOf(validated, path);
    const causeBefore = validatorCauseOf(state, path);
    if (cause !== undefined || causeBefore !== undefined) {
      validations[path] = messages;
      if (cause !== causeBefore) {
        hasNewValidatorErrors = true;
        if (cause === undefined) {
          delete validatorErrors[path];
        } else {
          validatorErrors[path] = cause;
        }
      }
    } else if (messages !== null && Array.isArray(state.validations[path])) {
      // An input that is valid now keeps its old entry until the next validation, so the
      // language change does not decide the result.
      validations[path] = messages;
    }
  }
  // The computation of the values that follows a language change gives each of these errors to
  // its widget.
  return hasNewValidatorErrors
    ? { ...state, validations, validatorErrors }
    : { ...state, validations };
}

/**
 * @returns The message of what the validator of the path threw in the last validation of the
 *   state, or `undefined`. A path such as `toString` reads a function that every object has.
 */
function validatorCauseOf(state: State, path: DotPath): string | undefined {
  const cause: unknown = state.validatorErrors[path];
  return typeof cause === 'string' ? cause : undefined;
}

function shouldValidate(
  validateOn: ValidateOn,
  reason: ATTEMPT_VALIDATION['payload']['reason'],
): boolean {
  return (
    validateOn === 'eager' ||
    reason === validateOn ||
    (Array.isArray(validateOn) && validateOn.includes(reason))
  );
}

/** True when the override targets an input the user already touched on a touched form. */
function overrideTargetsTouchedInput(state: State, action: OVERRIDE_WIDGET_PROP): boolean {
  if (!state.touched) {
    return false;
  }
  let path: string | undefined;
  if ('path' in action.payload) {
    path = action.payload.path;
  } else {
    const current = instancesByUid(state.instances).get(action.payload.uid)?.calculated?.current;
    if (current && isInputWidget(current)) {
      path = current.path;
    }
  }
  return path !== undefined && state.touchedControls[path] === true;
}

function sameValidationResults(before: State['validations'], after: State['validations']): boolean {
  const keys = Object.keys(after);
  const previous = Object.keys(before);
  // validateAll keeps each equal message array.
  return (
    keys.length === previous.length &&
    keys.every((path, index) => previous[index] === path && before[path] === after[path])
  );
}

/** True when the action changes what the expressions read in `$errors` and `$formIsInvalid`. */
function changesMessagesOfVisibleInput(state: State, action: INJECT_VALIDATION_ISSUES): boolean {
  const { path, issues } = action.payload;
  return (
    !hasSameMessages(state.injectedValidations[path], issues) && visibleInputPaths(state).has(path)
  );
}

function calculateIsFormValid(state: State, injectedIssuesDoNotBlock: boolean): State {
  const isFormValid =
    !state.definitionHasDuplicateUids &&
    !hasWidgetErrorThatBlocksSubmit(state.instances) &&
    !calculateValidationVariables(state, injectedIssuesDoNotBlock).$formIsInvalid;
  return { ...state, isFormValid };
}

/**
 * Writes `stoppedAtLimit`. A form that never passes a limit never gets the key, so its state has
 * the keys of a form without the limits.
 */
function withLimitMark(state: State, isStopped: boolean): State {
  if ((state.stoppedAtLimit === true) === isStopped) {
    return state;
  }
  if (isStopped) {
    return { ...state, stoppedAtLimit: true };
  }
  const { stoppedAtLimit: _removed, ...rest } = state;
  return rest;
}
