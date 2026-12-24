import { compileNestedTranslationsOf } from '../compile/compile-fields.js';
import {
  type CompiledCandidate,
  type CompiledExpression,
  type CompiledField,
  type CompiledNestedTranslations,
  type CompiledPropField,
  type CompiledTranslation,
  type CompiledValidatorObject,
  type CompiledValue,
  type CompiledWidget,
  type ExpressionScope,
  pickCandidate,
} from '../compile/compiled-form.js';
import { errorCodes, errorMessage } from '../errors.js';
import { type ChangeProp } from '../form-store-options.js';
import { type FormWidget, isLayoutWidget } from '../form-widget.js';
import { type I18nParams, type I18nTranslator } from '../i18n.js';
import { type DotPath, type Uid } from '../shared.js';
import { type DerivedWidget } from '../store/model.js';
import { isSameComputedValue } from '../store/reducers/utils.js';
import { type ExpressionPolicy } from '../utils/check-expression.js';
import {
  assertBuiltSizeIsLeft,
  chargeBuiltSize,
  ComputationTooLargeError,
} from '../utils/computation-budget.js';
import { ExpressionRejectedError } from '../utils/justin.js';
import { forbiddenPathSegmentIssue, get, isPlainObject, set, setOwnKey } from '../utils/object.js';
import { withinPlaces } from '../utils/value-places.js';
import { forgetKeptResults, keepResult, keptResultOf, NO_KEPT_RESULT } from './kept-results.js';
import { scopeOfRow } from './row-scope.js';
import {
  FailedField,
  failureOfValues,
  validatorErrorOf,
  type WidgetError,
  widgetErrorOf,
  type WidgetErrors,
  widgetErrorsOf,
  type WidgetFailure,
} from './widget-error.js';
import {
  forEachInstance,
  previousIfSameInstances,
  type WidgetInstance,
  type WidgetInstanceTree,
} from './widget-instance.js';

/** What the computation of the widgets needs next to the scope of the expressions. */
export type ComputeWidgetsContext = {
  /** The form data. A row reads its `$item` from it. */
  data: Record<string, any>;
  /** The names of the states that are active now. */
  activeStates: ReadonlySet<string>;
  translator: I18nTranslator;
  /** The prop overrides of the host, by the uid of the widget and by the name of the prop. */
  overrides: Record<string, Record<string, any>>;
  /** For the translation configs that a translator returns inside its result. */
  expressionPolicy: ExpressionPolicy;
  /**
   * The names of the form config key `metaScopeRoots`, for the params of the translation configs
   * that a translator returns. Defaults to no name.
   */
  metaScopeRoots?: readonly string[];
  /**
   * True gives `undefined` for a read through a missing value in these params. Defaults to false.
   */
  missingReadsGiveUndefined?: boolean;
  /**
   * The largest number of places of one computed value, see `countPlaces`. A widget with a larger
   * value gets an error. `undefined` for no limit.
   */
  maxValuePlaces?: number;
  /** Changes the value of a prop before the widget gets it. `undefined` keeps each value. */
  changeProp?: ChangeProp;
  /**
   * The language of the translator in this computation. The result of a value that is exactly
   * one `{{ }}` is used again only in the language of its evaluation.
   */
  lang: string;
  /**
   * The number of `SET_LANGUAGE` actions that the form got. The result of a value that is exactly
   * one `{{ }}` is used again only while this number is the same, because a function of the host
   * can give another result after a language notification.
   */
  setLanguageCount: number;
  /**
   * The number of `SET_DATA` actions that the form got. The result of a value that is exactly
   * one `{{ }}` and reads `$item` is used again only while this number is the same.
   */
  setDataCount: number;
  /**
   * True for a language change. Then only the widgets that are computed already are computed
   * again, and a widget that was not computed stays so. Every value that is exactly one `{{ }}`
   * is evaluated again, because a host function can read the language. A widget with an error
   * counts as computed, so a language change computes its values again.
   */
  onlyComputedWidgets: boolean;
  /**
   * The message of what the validator of an input threw in the last validation, by the path of
   * the input. Each visible input with such a path gets an error in the errors of the tree,
   * unless it has an error of its conditions or of its values. Defaults to none.
   */
  validatorErrors?: Readonly<Record<DotPath, string>>;
};

/**
 * The errors that one computation of all widgets collects. It is an object of its own, so the
 * computation of each widget gets the context object of the caller, and no copy of it.
 */
type ErrorCollector = {
  /** The errors of the tree before. An error with the same values keeps its object. */
  errorsBefore: WidgetErrors;
  /** The errors that the computation found so far, in the order of the document. */
  errors: Record<Uid, WidgetError> | undefined;
  /** `validatorErrors` when it has an entry. Most forms have none, and then no input reads it. */
  validatorCauses: Readonly<Record<DotPath, string>> | undefined;
};

/**
 * Computes every visible widget: the values of its fields and of its props for the active
 * states, with each text with `{{ }}` evaluated and each translation config translated.
 *
 * A hidden widget is not computed, and it loses its previous computed widget.
 *
 * A value that throws is an error of its widget alone. The widget keeps its previous computed
 * widget, or has none when it was never computed without an error, and its `error` says what
 * failed. A widget whose conditions failed gets that error, and it is not computed while it has
 * no result of its conditions. Every other widget is computed.
 *
 * The result of a value that is exactly one `{{ }}` is kept for the next computation. The
 * expression is evaluated again only when a value that it reads is another one (`Object.is`),
 * when the language or the number of `SET_LANGUAGE` actions is another one, in a language
 * change, after a `SET_DATA` when it reads `$item`, and for a widget that was not computed
 * before, such as a widget that was hidden.
 *
 * @param tree - The widget instances, with their flags and with their previous computed widgets.
 * @param compiledRoot - The compiled root layout that the tree was built from.
 * @param scope - The values that an expression reads outside a repeater row, for example `$form`.
 * @param context - The data, the active states, the translator and the prop overrides.
 * @returns The tree with the computed widgets and with the errors of the widgets. An instance
 *   whose computed widget and error did not change, and that has no changed instance below it,
 *   is the previous object.
 *
 * @example
 * ```ts
 * const computed = computeWidgets(tree, compiled.root, scope, context);
 * // computed.root.children[0].calculated.current.label is the label for the active states
 * ```
 */
export function computeWidgets(
  tree: WidgetInstanceTree,
  compiledRoot: CompiledWidget | undefined,
  scope: ExpressionScope,
  context: ComputeWidgetsContext,
): WidgetInstanceTree {
  if (tree.root === undefined || compiledRoot === undefined) {
    return tree;
  }
  const { validatorErrors } = context;
  const collector: ErrorCollector = {
    errorsBefore: tree.errors,
    errors: undefined,
    validatorCauses:
      validatorErrors !== undefined && Object.keys(validatorErrors).length > 0
        ? validatorErrors
        : undefined,
  };
  const root = withComputedWidget(tree.root, compiledRoot, scope, context, collector, false);
  const errors = widgetErrorsOf(collector.errors, tree.errors);
  return root === tree.root && errors === tree.errors ? tree : { root, errors };
}

/**
 * Deletes the kept results of each widget instance that has no computed widget. A computation
 * that throws can show a widget and keep its results before the error, and the state that the
 * form keeps after the error has that widget without a computed widget.
 *
 * @param tree - The widget instances of the state that the form keeps after the error.
 */
export function forgetResultsOfWidgetsNotComputed(tree: WidgetInstanceTree): void {
  forEachInstance(tree.root, (instance) => {
    if (instance.calculated === undefined) {
      forgetKeptResults(instance.source);
    }
  });
}

function withComputedWidget(
  instance: WidgetInstance,
  widget: CompiledWidget,
  scope: ExpressionScope,
  context: ComputeWidgetsContext,
  collector: ErrorCollector,
  isBelowHidden: boolean,
): WidgetInstance {
  if (
    context.onlyComputedWidgets &&
    instance.calculated === undefined &&
    instance.error === undefined
  ) {
    // The instance is hidden, or no derive computed it. Nothing below it is computed.
    return instance;
  }
  const isHidden = isBelowHidden || instance.flags?.hidden === true;
  let failure = instance.flagsError;
  let calculated: DerivedWidget<FormWidget<string>> | undefined;
  // A widget whose conditions failed and that has no result of them has no known flags, so it
  // gets no values.
  if (!isHidden && (failure === undefined || instance.ownFlags !== undefined)) {
    try {
      calculated = computeWidget(instance, widget, scope, context);
    } catch (thrown) {
      calculated = lastValuesWithCurrentChildren(instance);
      failure ??= failureOfValues(thrown);
      if (calculated === undefined) {
        // The computation kept results before it threw. A widget without a computed widget
        // never has kept results.
        forgetKeptResults(instance.source);
      }
    }
  }
  // Most widgets have no failure, and most forms have no validator that threw. The code of the
  // other case is in a function of its own. Inside this function it made a key press in a form
  // of 300 widgets 2 to 6 percent slower in a measurement.
  const error =
    failure === undefined && collector.validatorCauses === undefined
      ? undefined
      : collectedErrorOf(instance, failure, isHidden, calculated !== undefined, collector);

  // Most widgets have no children, and this check is faster than a `map` of an empty list.
  const children =
    instance.children.length === 0
      ? instance.children
      : previousIfSameInstances(
          instance.children,
          instance.children.map((child, position) =>
            withComputedWidget(
              child,
              widget.children[position],
              scope,
              context,
              collector,
              isHidden,
            ),
          ),
        );
  const rows = previousIfSameInstances(
    instance.rows,
    rowsWithComputedWidgets(instance, widget, scope, context, collector, isHidden),
  );

  if (
    calculated === instance.calculated &&
    error === instance.error &&
    children === instance.children &&
    rows === instance.rows
  ) {
    return instance;
  }
  if (calculated === undefined && instance.calculated !== undefined) {
    // The widget is hidden now. Its results must not use memory while it is hidden.
    forgetKeptResults(instance.source);
  }
  return { ...instance, calculated, error, children, rows };
}

/**
 * Writes the error of one widget into the collector. The call is before the visit of the widgets
 * below it, so that the errors are in the order of the document.
 *
 * @param failure - What failed in the conditions or in the values of the widget, if anything.
 * @param hasComputedWidget - True when the widget has a computed widget after this visit.
 * @returns The error of the conditions or of the values. `undefined` for a widget without one,
 *   also when its validator threw: that error is only in the collector.
 */
function collectedErrorOf(
  instance: WidgetInstance,
  failure: WidgetFailure | undefined,
  isHidden: boolean,
  hasComputedWidget: boolean,
  collector: ErrorCollector,
): WidgetError | undefined {
  if (failure !== undefined) {
    // A widget that the result of its own conditions hides still has that result.
    const error = widgetErrorOf(
      failure,
      isHidden || hasComputedWidget,
      collector.errorsBefore[instance.uid],
    );
    collectError(collector, instance.uid, error);
    return error;
  }
  if (collector.validatorCauses !== undefined && !isHidden) {
    const validatorError = validatorErrorOf(
      instance.path,
      collector.validatorCauses,
      collector.errorsBefore[instance.uid],
    );
    if (validatorError !== undefined) {
      collectError(collector, instance.uid, validatorError);
    }
  }
  return undefined;
}

function collectError(collector: ErrorCollector, uid: Uid, error: WidgetError): void {
  collector.errors ??= {};
  collector.errors[uid] = error;
}

function rowsWithComputedWidgets(
  repeater: WidgetInstance,
  widget: CompiledWidget,
  scope: ExpressionScope,
  context: ComputeWidgetsContext,
  collector: ErrorCollector,
  isHidden: boolean,
): readonly WidgetInstance[] {
  const rowLayout = widget.repeater?.rowLayout;
  if (rowLayout === undefined || repeater.rows.length === 0) {
    return repeater.rows;
  }
  return repeater.rows.map((row) => {
    // Nothing is evaluated in the rows of a hidden repeater, so they need no scope of their own.
    const scopeOfWidgets = isHidden ? scope : scopeOfRow(scope, row, context.data);
    return withComputedWidget(row, rowLayout, scopeOfWidgets, context, collector, isHidden);
  });
}

// -----------------------------------------------------------------------------
// One widget
// -----------------------------------------------------------------------------

type Values = Record<string, unknown>;

/** The computation of one widget: its inputs, and the widget that is written value by value. */
type Computation = {
  instance: WidgetInstance;
  scope: ExpressionScope;
  context: ComputeWidgetsContext;
  /** The previous computed widget. Empty for a widget that was not computed. */
  previous: Values;
  current: Values;
  hasChanged: boolean;
  /** See `validators` of {@link DerivedWidget}. */
  validators: readonly unknown[] | undefined;
};

/**
 * @returns The previous computed widget when no value changed, so that a widget that did not
 *   change keeps its object. Else a new one.
 * @throws A `FailedField` with the name of the field or of the prop whose value threw, and with
 *   what it threw.
 */
function computeWidget(
  instance: WidgetInstance,
  widget: CompiledWidget,
  scope: ExpressionScope,
  context: ComputeWidgetsContext,
): DerivedWidget<FormWidget<string>> {
  const computation: Computation = {
    instance,
    scope,
    context,
    previous: (instance.calculated?.current ?? {}) as Values,
    current: {},
    hasChanged: false,
    validators: undefined,
  };
  const { source } = instance;
  const { current, previous } = computation;

  writeValue(computation, current, previous, 'uid', source.uid);
  writeValue(computation, current, previous, 'type', source.type);
  writeValue(computation, current, previous, 'kind', source.kind);
  // The field in computation, for the error of a value that throws.
  let fieldName = '';
  try {
    for (const field of widget.coreFields) {
      fieldName = field.key;
      // Two states can have a value only when there are three candidates. Few fields have them,
      // so the comparison of the name runs for few fields.
      if (field.candidates.length > 2 && field.key === 'validator') {
        writeValidatorOfStates(field, computation);
        continue;
      }
      const value = resolve(pickCandidate(field, context.activeStates).value, computation);
      writeValue(computation, current, previous, field.key, value);
    }
  } catch (thrown) {
    throw new FailedField(fieldName, thrown);
  }
  computeProps(computation, widget.propFields);
  computeEvents(computation, widget.onFields);
  if (isLayoutWidget(source)) {
    computeChildren(computation);
  }

  const { validators } = computation;
  const before = computation.hasChanged ? undefined : instance.calculated;
  if (before !== undefined && before.validators === validators) {
    return before;
  }
  // When only the list of the validators changed, the widget that is rendered keeps its object.
  const widgetNow = before?.current ?? (current as FormWidget<string>);
  return validators === undefined
    ? { source, current: widgetNow }
    : { source, current: widgetNow, validators };
}

/**
 * Writes one value of the computed widget. A value that is equal to the previous value keeps
 * the previous reference, and it does not count as a change.
 */
function writeValue(
  computation: Computation,
  target: Values,
  previousTarget: Values | undefined,
  key: string,
  value: unknown,
): void {
  const previousValue =
    previousTarget !== undefined && Object.prototype.hasOwnProperty.call(previousTarget, key)
      ? previousTarget[key]
      : undefined;
  // Most values are the value of before. The first check needs no call.
  if (previousValue === value || isSameComputedValue(previousValue, value)) {
    target[key] = previousValue;
    return;
  }
  target[key] = value;
  computation.hasChanged = true;
}

// -----------------------------------------------------------------------------
// The validators of two or more active states
// -----------------------------------------------------------------------------

/** Writes the field `validator` of an input that has a validator for two or more states. */
function writeValidatorOfStates(field: CompiledField, computation: Computation): void {
  const { instance, current, previous } = computation;
  const validator = resolveValidatorsOfStates(field, computation);
  const wasOnlyShown = instance.calculated?.validators !== undefined;
  if (wasOnlyShown && computation.validators === undefined) {
    // From now on this validator checks the value. The previous object was joined for the widget
    // alone, and it can miss a part of the validator, so it is not kept, also when it is equal.
    current[field.key] = validator;
    computation.hasChanged = true;
    return;
  }
  writeValue(computation, current, previous, field.key, validator);
}

/**
 * Resolves the field `validator` of an input that has a validator for two or more states. All the
 * validators that apply check the value, so two or more of them go into the list of the
 * computation.
 *
 * @returns The validator that the widget shows.
 */
function resolveValidatorsOfStates(field: CompiledField, computation: Computation): unknown {
  const applying = validatorsThatApply(field, computation.context.activeStates);
  if (applying.length === 1) {
    return resolve(applying[0].value, computation);
  }
  // A state with `null` turns the validation off, and it adds nothing to another state.
  const validators = applying.map(({ value }) => resolve(value, computation)).filter(Boolean);
  if (validators.length < 2) {
    return validators[0] ?? null;
  }
  const validatorsBefore = computation.instance.calculated?.validators;
  if (validatorsBefore !== undefined && isSameComputedValue(validatorsBefore, validators)) {
    computation.validators = validatorsBefore;
    // The same validators give the same object, and to make it again costs time.
    return computation.previous['validator'];
  }
  computation.validators = validators;
  return shownValidatorOf(validators);
}

/**
 * The validator of a state replaces the ones of its parent states and the one without a state
 * suffix. The validators of the other active states apply too.
 */
function validatorsThatApply(
  { candidates }: CompiledField,
  activeStates: ReadonlySet<string>,
): CompiledCandidate[] {
  const applying: CompiledCandidate[] = [];
  // The parent states of `applying`. A form can have thousands of active states.
  const replacedStates = new Set<string>();
  for (const candidate of candidates) {
    const { state } = candidate;
    // A child state has more parts than its parent, so it comes first in the candidates.
    if (state === undefined || !activeStates.has(state) || replacedStates.has(state)) {
      continue;
    }
    applying.push(candidate);
    for (let end = state.indexOf(':'); end !== -1; end = state.indexOf(':', end + 1)) {
      replacedStates.add(state.slice(0, end));
    }
  }
  return applying.length > 0 ? applying : [candidates[candidates.length - 1]];
}

/**
 * A widget shows one validator object, for example with the mark of a required input and with the
 * limit of a counter. It gets the rules of all the validators. For a rule that two of them have,
 * see {@link shownRule}.
 *
 * @param validators - The validators that apply, the one of the state that wins first.
 * @returns The joined rules. A validator whose rules are not known adds nothing, and the first
 *   validator is the result when no rules are known.
 */
function shownValidatorOf(validators: readonly unknown[]): unknown {
  const knownRules = validators.filter(isObjectOfRules);
  if (knownRules.length === 0) {
    return validators[0];
  }
  const shown: Values = {};
  for (const rules of knownRules) {
    for (const name of Object.keys(rules)) {
      const value = rules[name];
      // A rule with no value is no rule, so it must not hide the value of another validator.
      if (value === undefined || value === null) {
        continue;
      }
      const hasRule = Object.prototype.hasOwnProperty.call(shown, name);
      setOwnKey(shown, name, hasRule ? shownRule(name, shown[name], value) : value);
    }
  }
  return shown;
}

/**
 * The value must pass both validators, so the widget shows the stricter rule: `required` when one
 * of them has it, the smaller number of a rule such as `maxLength`, and the larger number of a rule
 * such as `minimum`. Every other rule has no order, and it gets the value of the state that wins.
 */
function shownRule(name: string, winning: unknown, other: unknown): unknown {
  if (name === 'required') {
    return winning || other;
  }
  if (typeof winning === 'number' && typeof other === 'number') {
    if (name.startsWith('max')) {
      return Math.min(winning, other);
    }
    if (name.startsWith('min')) {
      return Math.max(winning, other);
    }
  }
  return winning;
}

/**
 * A schema of a validation library can be a plain object too. Then it has the key `~standard`, a
 * symbol key or a function, and its keys are no rules.
 */
function isObjectOfRules(validator: unknown): validator is Values {
  return (
    isPlainObject(validator) &&
    !Object.prototype.hasOwnProperty.call(validator, '~standard') &&
    Object.getOwnPropertySymbols(validator).length === 0 &&
    !Object.values(validator).some((value) => typeof value === 'function')
  );
}

// -----------------------------------------------------------------------------
// Props, events and children
// -----------------------------------------------------------------------------

function computeProps(computation: Computation, fields: CompiledPropField[]): void {
  const { instance, context, current, previous } = computation;
  const overrides: Values | undefined = context.overrides[instance.uid];

  // The prop in computation, for the error of a value that throws.
  let propName = '';
  try {
    if (overrides === undefined) {
      for (const field of fields) {
        propName = field.key;
        writeProp(computation, field.key, resolveProp(field, computation), field.nameError);
      }
    } else {
      for (const name of propNamesWithOverrides(instance.source, overrides)) {
        propName = name;
        const field = fields.find((candidate) => candidate.key === name);
        // The value of the definition is resolved also when an override replaces it, so an error
        // of that value is still reported.
        let value =
          field === undefined
            ? definitionValueOutsideFields(instance.source, name)
            : resolveProp(field, computation);
        const override = overrides[name];
        if (override !== undefined) {
          value = override;
        }
        writeProp(computation, name, value, errorOfPropName(name));
      }
    }
  } catch (thrown) {
    throw new FailedField(`props.${propName}`, thrown);
  }

  // No write sees a prop that only a removed override had set, so the previous widget would stay.
  if (!computation.hasChanged && hasRemovedKey(previous['props'], current['props'])) {
    computation.hasChanged = true;
  }
}

/**
 * The names of the props of a widget that has overrides: the keys of the definition and of the
 * overrides up to their first dot, each one time.
 */
function propNamesWithOverrides(source: FormWidget<string>, overrides: Values): string[] {
  const keys = Object.keys({ ...source.props, ...overrides });
  return Array.from(new Set(keys.map((key) => key.split('.')[0])));
}

/**
 * The value that the definition gives to a prop name that only an override has. The props have
 * no own key with that name. This read also finds a member that every object has, such as
 * `toString`, and the computed widget keeps that value.
 */
function definitionValueOutsideFields(source: FormWidget<string>, name: string): unknown {
  const props: unknown = source.props;
  return props ? (props as Values)[name] : undefined;
}

function errorOfPropName(name: string): Error | undefined {
  const issue = forbiddenPathSegmentIssue(`props.${name}`);
  return issue === undefined ? undefined : new Error(issue);
}

function resolveProp(field: CompiledPropField, computation: Computation): unknown {
  const compiled = pickCandidate(field, computation.context.activeStates).value;
  const value = resolve(compiled, computation);
  if (compiled.kind !== 'translation' || !field.translatesNestedConfigs) {
    return value;
  }
  // A translator can return an array or an object that holds translation configs. Its places are
  // counted already, so a very long list stops before this copy. The copy is counted too.
  const { expressionPolicy, metaScopeRoots, missingReadsGiveUndefined, maxValuePlaces } =
    computation.context;
  const nested = compileNestedTranslationsOf(
    value,
    expressionPolicy,
    metaScopeRoots,
    missingReadsGiveUndefined,
  );
  return nested === undefined
    ? value
    : withinPlaces(translateNested(nested, computation), maxValuePlaces);
}

/**
 * Writes one prop of the computed widget.
 *
 * A prop is the value at the path `props.<name>`, and most names are a plain key of `props`.
 * The path helpers write the other names, because they give them a special result: an index as
 * the first name makes `props` an array, and an empty name reads all the previous props.
 *
 * @param nameError - The error of a name that cannot be written, such as `__proto__`.
 */
function writeProp(
  computation: Computation,
  name: string,
  computedValue: unknown,
  nameError: Error | undefined,
): void {
  if (nameError !== undefined) {
    throw nameError;
  }
  const { current, previous, context, instance } = computation;
  const { changeProp } = context;
  const value =
    changeProp === undefined
      ? computedValue
      : changeProp(instance.source.type, name, computedValue);
  const previousProps = previous['props'];
  // The path helpers read an array by index, also for a name that is no index.
  if (Array.isArray(previousProps) || name === '' || startsWithDigit(name)) {
    writeThroughPath(computation, `props.${name}`, value);
    return;
  }
  let props = current['props'] as Values | undefined;
  if (props === undefined) {
    props = {};
    current['props'] = props;
  }
  writeValue(computation, props, previousProps as Values | undefined, name, value);
}

function startsWithDigit(name: string): boolean {
  const firstCharacterCode = name.charCodeAt(0);
  return firstCharacterCode >= 48 && firstCharacterCode <= 57;
}

function writeThroughPath(computation: Computation, path: string, value: unknown): void {
  const previousValue: unknown = get(computation.previous, path);
  if (previousValue === value || isSameComputedValue(previousValue, value)) {
    set(computation.current, path, previousValue);
    return;
  }
  set(computation.current, path, value);
  computation.hasChanged = true;
}

// This runs for every widget on every derive, so it allocates nothing.
function hasRemovedKey(previous: unknown, current: unknown): boolean {
  for (const key in previous as object | undefined) {
    if (current === undefined || !Object.prototype.hasOwnProperty.call(current, key)) {
      return true;
    }
  }
  return false;
}

function computeEvents(computation: Computation, fields: CompiledField[]): void {
  if (fields.length === 0) {
    return;
  }
  // The decoder keeps only the event names that a widget can have, so a name is a plain key.
  const events: Values = {};
  computation.current['on'] = events;
  const previousEvents = computation.previous['on'] as Values | undefined;
  // The decoder has read each event name, so no value of this loop throws.
  for (const field of fields) {
    const value = resolve(
      pickCandidate(field, computation.context.activeStates).value,
      computation,
    );
    writeValue(computation, events, previousEvents, field.key, value);
  }
}

/**
 * The children of a layout are the sources of its child instances that are not hidden, in the
 * order of the definition. Outside a repeater these are the widgets of the definition, and in a
 * row they are the widgets of that row. While the previous list holds exactly these objects, the
 * layout keeps it, and the children are no change.
 */
function computeChildren(computation: Computation): void {
  const { instance, current, previous } = computation;
  const previousChildren = previous['children'] as FormWidget<string>[] | undefined;
  const children = visibleChildSources(instance.children, previousChildren);
  current['children'] = children;
  if (children !== previousChildren) {
    computation.hasChanged = true;
  }
}

/** A layout keeps its last successful props while its child visibility continues to update. */
function lastValuesWithCurrentChildren(instance: WidgetInstance): WidgetInstance['calculated'] {
  const calculated = instance.calculated;
  if (calculated === undefined || !isLayoutWidget(calculated.current)) {
    return calculated;
  }
  const children = visibleChildSources(instance.children, calculated.current.children);
  return children === calculated.current.children
    ? calculated
    : { source: calculated.source, current: { ...calculated.current, children } };
}

function visibleChildSources(
  instances: readonly WidgetInstance[],
  previous: FormWidget<string>[] | undefined,
): FormWidget<string>[] {
  return previous !== undefined && holdsVisibleChildSources(previous, instances)
    ? previous
    : instances.filter((child) => child.flags?.hidden !== true).map((child) => child.source);
}

/** Compares by identity and builds no list, because it runs for every layout on every derive. */
function holdsVisibleChildSources(
  list: FormWidget<string>[],
  children: readonly WidgetInstance[],
): boolean {
  let position = 0;
  for (const child of children) {
    if (child.flags?.hidden === true) {
      continue;
    }
    if (list[position] !== child.source) {
      return false;
    }
    position += 1;
  }
  return position === list.length;
}

// -----------------------------------------------------------------------------
// Values
// -----------------------------------------------------------------------------

class StringInterpolationError extends Error {
  readonly code = errorCodes.resolveStringInterpolationError;
  override name = 'StringInterpolationError';
}

function resolve(value: CompiledValue, computation: Computation): unknown {
  const { maxValuePlaces } = computation.context;
  switch (value.kind) {
    case 'constant':
      return value.value;
    case 'expression':
      return resultOfWholeValue(value.expression, computation);
    case 'interpolation':
      return withinPlaces(interpolate(value.parts, computation.scope), maxValuePlaces);
    case 'translation':
      return withinPlaces(translate(value, computation), maxValuePlaces);
    case 'validatorObject':
      return resultOfValidatorObject(value, computation);
    case 'nested':
      return withinPlaces(translateNested(value, computation), maxValuePlaces);
    case 'flag':
      return computation.instance.flags?.[value.flag];
    case 'path':
      return computation.instance.path;
    case 'failure':
      throw value.error;
  }
}

/**
 * The result of a value that is exactly one `{{ }}`. The expression is evaluated only when the
 * widget has no kept result for the values that the expression reads now.
 */
function resultOfWholeValue(expression: CompiledExpression, computation: Computation): unknown {
  const { instance, scope, context } = computation;
  const { reads } = expression;
  if (reads === undefined) {
    // The expression cannot run, and its evaluation throws the failure.
    return evaluateTemplate(expression, scope);
  }
  // The app can change a row in place and give the data again. `$item` is then the same object
  // with other content, so a result that reads `$item` is of one `SET_DATA` only.
  const setDataCount = expression.readsItem === true ? context.setDataCount : 0;
  // A widget that was hidden has no computed widget, and it gets no result of before. In a
  // language change a host function can return another result for the same values.
  if (instance.calculated !== undefined && !context.onlyComputedWidgets) {
    const kept = keptResultOf(
      instance.source,
      expression,
      reads,
      scope,
      context.lang,
      context.setLanguageCount,
      setDataCount,
    );
    if (kept !== NO_KEPT_RESULT) {
      return kept;
    }
  }
  // Before the form keeps the result, so that a kept result is not counted again.
  const result = withinPlaces(evaluateTemplate(expression, scope), context.maxValuePlaces);
  return keepResult(
    instance.source,
    expression,
    reads,
    scope,
    context.lang,
    context.setLanguageCount,
    setDataCount,
    result,
  );
}

/**
 * Builds the validator object of this computation: the values of the definition, and the result
 * of each value that is exactly one `{{ }}`. A result that is `null` or `undefined` leaves its
 * key out, so the validators see no rule. The write of the value keeps the object of before when
 * the new one is equal to it.
 */
function resultOfValidatorObject(
  value: CompiledValidatorObject,
  computation: Computation,
): Record<string, unknown> {
  const validator: Record<string, unknown> = {};
  for (const rule of value.rules) {
    if (!('expression' in rule)) {
      setOwnKey(validator, rule.key, rule.value);
      continue;
    }
    const result = resultOfWholeValue(rule.expression, computation);
    if (result !== null && result !== undefined) {
      setOwnKey(validator, rule.key, result);
    }
  }
  return validator;
}

function interpolate(
  parts: (string | CompiledExpression<string>)[],
  scope: ExpressionScope,
): string {
  let text = '';
  // The evaluations count only the text of their results.
  let charactersOfDefinition = 0;
  for (const part of parts) {
    if (typeof part === 'string') {
      text += part;
      charactersOfDefinition += part.length;
    } else {
      text += evaluateTemplate(part, scope);
    }
  }
  chargeBuiltSize(charactersOfDefinition);
  return text;
}

/**
 * Evaluates the expression of one `{{ }}`. The expression of a text gives the text of its
 * result, so an error of that conversion gets the same message as an error of the evaluation.
 */
function evaluateTemplate<Result>(
  expression: CompiledExpression<Result>,
  scope: ExpressionScope,
): Result {
  return evaluateOrExplain(
    () => expression.evaluate(scope),
    (cause) => `Failed to evaluate '{{${expression.source}}}': ${cause}`,
  );
}

/**
 * Runs the evaluation of an expression of a text or of a translation param. A rejected
 * expression keeps its own error and code, and so does a computation that passed a limit. Any
 * other error becomes a `StringInterpolationError` with the message that `explain` writes.
 */
function evaluateOrExplain<Result>(
  evaluate: () => Result,
  explain: (cause: string) => string,
): Result {
  try {
    return evaluate();
  } catch (error) {
    if (error instanceof ExpressionRejectedError || error instanceof ComputationTooLargeError) {
      throw error;
    }
    throw new StringInterpolationError(explain(errorMessage(error)));
  }
}

function translate(value: CompiledTranslation, computation: Computation): unknown {
  const { config } = value;
  const { translator, maxValuePlaces } = computation.context;
  let params: I18nParams | undefined = config.params;
  if (value.params !== undefined) {
    // No prototype, so a translator that reads a name that is not a param gets `undefined`.
    const resolved: Record<string, unknown> = Object.create(null);
    for (const param of value.params) {
      setOwnKey(
        resolved,
        param.name,
        'expression' in param
          ? withinPlaces(
              evaluateOrExplain(
                () => param.expression.evaluate(computation.scope),
                (cause) => `Failed to evaluate i18n param '${param.expression.source}': ${cause}`,
              ),
              maxValuePlaces,
            )
          : param.value,
      );
    }
    params = resolved as I18nParams;
  }
  const translated: unknown = translator.translate(config.key, params, config.default);
  if (params !== undefined && typeof translated === 'string') {
    // The translator joins the params with a text of the definition, which can be long.
    chargeBuiltSize(translated.length);
  }
  return translated;
}

/** Copies the array or the object, with each translation config replaced by its translation. */
function translateNested(value: CompiledNestedTranslations, computation: Computation): unknown {
  assertBuiltSizeIsLeft();
  const copy = (Array.isArray(value.source) ? [...value.source] : { ...value.source }) as Record<
    string | number,
    unknown
  >;
  for (const entry of value.entries) {
    if (entry.value.kind === 'failure') {
      throw entry.value.error;
    }
    copy[entry.key] =
      entry.value.kind === 'translation'
        ? translate(entry.value, computation)
        : translateNested(entry.value, computation);
  }
  return copy;
}
