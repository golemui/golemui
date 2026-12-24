import { type ExpressionPolicy } from './utils/check-expression.js';
import { type ComputationLimits } from './utils/computation-budget.js';

/**
 * The limits of a form whose definition can come from someone that the host does not trust, such
 * as a model or a user. A key that is not set has the number of {@link DEFAULT_FORM_LIMITS}.
 */
export type FormLimits = {
  /**
   * The steps of all the evaluations of one computation together. `EXPRESSION_RUN_LIMITS` says
   * what a step is. It holds only with the expression policy `strict`.
   *
   * One computation is what the form computes for one action. After it passes the limit, the form
   * evaluates no other expression in that computation. The widget in work, and each widget after it
   * that needs an evaluation, gets an error with code 51 and keeps its last values. The states
   * of the form keep their last result too: a state that was active stays active. The form health
   * stays `ok`, and the next action has a new budget. `State.stoppedAtLimit` is then `true`, and
   * the form sends no submit event until a later action computes everything within the limits.
   *
   * The work around the evaluations has a count of its own with the same limit: 1 step for each
   * evaluation, and the compile of a condition that has another text in each row. The validation of
   * the inputs has a budget of its own with the same limits.
   */
  readonly steps?: number;
  /**
   * The characters, list items and object keys that all the evaluations of one computation build
   * together. The places of each value that the form counts for `valuePlaces` are added to it, so
   * many widgets that show one large list reach this limit too. So are the characters of the
   * definition in a text with a `{{ }}`, and the characters of a translated text with params. The
   * rules of `steps` hold. After a limit, the widgets that need no evaluation can use the same
   * size one more time.
   */
  readonly builtSize?: number;
  /**
   * The size of one value that the form computes for a widget: a prop, a label, a rule of a
   * validator, a param of a translation. The value itself is one place, and so is each item of a
   * list, each key of an object, and each started 100 characters of a text. A widget with a larger
   * value gets an error with code 52 and keeps its last values. The limit holds with every
   * expression policy.
   *
   * A value is counted when the form computes it. A value of the form definition is not counted,
   * unless it holds a translation: then the form builds the value again and counts all of it. A
   * list that a translator returns is counted one time as it is, and one more time when it holds
   * translations itself. A prop override is not counted. `Infinity` turns this limit off.
   */
  readonly valuePlaces?: number;
};

/**
 * The numbers of a form that has the limits. `steps` and `builtSize` are for one computation, and
 * `valuePlaces` is for one value.
 */
export const DEFAULT_FORM_LIMITS: Required<FormLimits> = {
  steps: 1_000_000,
  builtSize: 10_000_000,
  valuePlaces: 100_000,
};

/**
 * The options for code of GolemUI that creates the `FormContext` itself and shows the form as one
 * part of a larger document. The form component of a binding does not have them in its config,
 * so a form that an app renders with it works as it does without them.
 *
 * @example
 * ```ts
 * context.initialize(
 *   widgetLoaders, middlewares, validators, 'eager', itemRenderers, localization, dependencies,
 *   functions, 'strict', metaScopeRoots,
 *   { missingReadsGiveUndefined: true, limits: {}, injectedIssuesDoNotBlock: true },
 * );
 * ```
 */
export type FormStoreOptions = {
  /**
   * True gives `undefined` for a read through a missing value, in every expression of the form:
   * `$form.user.name` without `user`, or `$form.rows.map(...)` without `rows`. A spread of a
   * missing value adds nothing to a list or an object. A call of a value that is no function still
   * throws, and a forbidden name is still refused. By default such a read throws, and the widget
   * gets an error.
   */
  readonly missingReadsGiveUndefined?: boolean;
  /** Turns the limits on. `{}` gives the default numbers. By default a form has none of them. */
  readonly limits?: FormLimits;
  /**
   * True shows a message of `INJECT_VALIDATION_ISSUES` at its input, and the message does not make
   * the form invalid: it is in `$errors`, and `isFormValid` and `$formIsInvalid` do not count it.
   * An edit of the input (`SET_WIDGET_DATA`) removes its message, and a submit (`VALIDATE_ALL`)
   * removes all of them before the validation. So a message of the server, such as "The start is
   * after the end" at the input `start`, does not stop the submit after the user corrected the
   * input `end`.
   *
   * A message that a widget reported itself (`reportedByWidget`) stays and makes the form invalid,
   * because only the widget knows when its cause is gone. Until then, the form ignores a message
   * of the app, or `issues: null`, for the same input. By default every message makes the form
   * invalid until the app removes it.
   */
  readonly injectedIssuesDoNotBlock?: boolean;
  /**
   * Changes the value of a prop before the widget gets it, such as the address of a link. An
   * expression still reads the value of before. The label, the events and the other keys outside
   * `props` do not go through it.
   *
   * The form calls it for each prop of each visible widget in each computation. So it must be fast,
   * and it must give an equal value for equal arguments. When it throws, the widget gets an error.
   *
   * @example
   * ```ts
   * const changeProp: ChangeProp = (widgetType, propName, value) =>
   *   widgetType === 'link' && propName === 'href' ? `/crm${value}` : value;
   * ```
   */
  readonly changeProp?: ChangeProp;
  /**
   * True keeps the values of the form out of the console, and out of the message and the code of
   * each error. `$log` gives its value back and writes nothing. For an error that is not one of
   * core, such as the error of a host function, a message names the place and leaves the text of
   * the error out, because that text can have a value that the user typed. By default the text is
   * there.
   */
  readonly writesNoValues?: boolean;
};

/**
 * Gives the value that a widget gets for one of its props.
 *
 * @param widgetType - The type of the widget.
 * @param propName - The name of the prop, with no state suffix.
 * @param value - The computed value, or the value of an override of the prop.
 * @param uid - The uid of the widget, with the index of each row, such as `photo[2]`.
 * @returns The value for the widget: the same one, or another one in its place.
 */
export type ChangeProp = (
  widgetType: string,
  propName: string,
  value: unknown,
  uid: string,
) => unknown;

/** The options with a value for each key, as the reducer reads them. */
export type ResolvedStoreOptions = {
  missingReadsGiveUndefined: boolean;
  /** `undefined` for a form without the limits, and for a form with the policy `warn`. */
  computationLimits: ComputationLimits | undefined;
  /** `undefined` for a form without the limits. */
  maxValuePlaces: number | undefined;
  injectedIssuesDoNotBlock: boolean;
  /** `undefined` for a form that keeps each value. */
  changeProp: ChangeProp | undefined;
  writesNoValues: boolean;
};

/**
 * Reads the options one time, so that a later change of the object of the host changes nothing.
 *
 * @param options - The options of the store.
 * @param expressionPolicy - The expression policy of the form.
 * @returns A value for each option.
 */
export function resolveStoreOptions(
  {
    missingReadsGiveUndefined = false,
    limits,
    injectedIssuesDoNotBlock = false,
    changeProp,
    writesNoValues = false,
  }: FormStoreOptions,
  expressionPolicy: ExpressionPolicy,
): ResolvedStoreOptions {
  const { steps, builtSize, valuePlaces } = DEFAULT_FORM_LIMITS;
  return {
    missingReadsGiveUndefined,
    computationLimits:
      limits === undefined || expressionPolicy !== 'strict'
        ? undefined
        : { steps: limits.steps ?? steps, builtSize: limits.builtSize ?? builtSize },
    maxValuePlaces: limits === undefined ? undefined : (limits.valuePlaces ?? valuePlaces),
    injectedIssuesDoNotBlock,
    changeProp,
    writesNoValues,
  };
}
