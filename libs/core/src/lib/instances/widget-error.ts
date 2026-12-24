import { errorCodes, messageOfThrownValue } from '../errors.js';
import { type DotPath, type Uid } from '../shared.js';
// From the module that defines the class. `justin` also exports it, and it brings the evaluator
// of the expressions into every bundle that reads an error of a widget.
import { ExpressionRejectedError } from '../utils/check-expression.js';
import { ComputationTooLargeError } from '../utils/computation-budget.js';
import { ValueTooLargeError } from '../utils/value-places.js';

/**
 * The error of one widget. A condition, a value or the validator of the widget threw. The form
 * health stays ok, and the form computes every other widget.
 *
 * @example
 * ```ts
 * // A heading with the text 'Hello {{ $form.user.name }}', and data without `user`:
 * const error: WidgetError = {
 *   code: 40,
 *   message: "[40] Failed to evaluate '{{$form.user.name}}': Cannot read properties of undefined (reading 'name')",
 *   field: 'props.text',
 *   hasGoodUpdate: false,
 * };
 * ```
 */
export type WidgetError = {
  /**
   * The code of the failure. The codes have the meaning of the codes of the form health: 11 for
   * a condition that throws, 40 for a `{{ }}` or a param of a translation that throws, 50 for an
   * expression that the form rejects, and 60 for a validator that throws. Another failure of a
   * value, for example a translator that throws, gives 12, or the `code` of the thrown value when
   * that is a number. With the store option `writesNoValues`, only an error of core gives its own
   * code. Only a form with the store option `limits` has 51, for a computation of the whole form
   * that needs too much work, and 52, for a value that is too large.
   */
  code: number;
  /** The code in brackets, then the cause. */
  message: string;
  /**
   * The name of what failed, as the form definition writes it: `label`, `props.text`,
   * `validator`, or a condition such as `include.when`. `undefined` when the form cannot name it.
   */
  field?: string;
  /**
   * False when the widget is visible and the form has no computed widget for it. A binding then
   * shows a fallback in its place. True in every other case: the widget has a computed widget,
   * of this computation or of an older one, or a condition of its own hides it.
   */
  hasGoodUpdate: boolean;
};

/** The error of each widget that has one, by the uid of the widget. */
export type WidgetErrors = Readonly<Record<Uid, WidgetError>>;

/** What failed in one widget. It does not say if the widget has a result of before. */
export type WidgetFailure = Pick<WidgetError, 'code' | 'message' | 'field'>;

/** The errors of a form without an error. One object, so that it is the same in every state. */
export const NO_WIDGET_ERRORS: WidgetErrors = Object.freeze({});

/** The end of a message in a form with the store option `writesNoValues`. */
export const CAUSE_LEFT_OUT =
  'The text of the error is left out, because it can have a value of the form.';

/** The error of a `{{ }}` or of a param of a translation that threw. */
export class StringInterpolationError extends Error {
  readonly code = errorCodes.resolveStringInterpolationError;
  override name = 'StringInterpolationError';

  /**
   * @param place - The words with the expression, as the form definition writes it.
   * @param cause - The text of the error. It can have a value of the form.
   */
  constructor(
    readonly place: string,
    cause: string,
  ) {
    super(`${place}: ${cause}`);
  }
}

/**
 * A thrown value with the name of the condition or of the value whose computation threw it. The
 * computation of one widget throws it, and the catch of that widget reads it.
 */
export class FailedField {
  constructor(
    readonly field: string,
    readonly cause: unknown,
  ) {}
}

/**
 * @param thrown - What the evaluation of the conditions of a widget threw.
 * @param previous - The failure of the conditions of that widget in the computation before.
 * @param writesNoValues - True leaves the values of the form out of the message.
 * @returns The failure, with code 50 for a rejected expression, code 51 for a computation that
 *   passed a limit and code 11 for every other thrown value. `previous` when it has the same
 *   values, so that the widget keeps its object.
 */
export function failureOfConditions(
  thrown: unknown,
  previous: WidgetFailure | undefined,
  writesNoValues = false,
): WidgetFailure {
  const { field, cause } = fieldAndCauseOf(thrown);
  const code = expressionErrorCodeOf(cause) ?? errorCodes.calculateWidgetFlagsError;
  const message = `[${code}] ${messageOfCause(cause, field, writesNoValues)}`;
  if (
    previous !== undefined &&
    previous.code === code &&
    previous.message === message &&
    previous.field === field
  ) {
    return previous;
  }
  return { code, message, field };
}

/**
 * @param thrown - What the computation of the values of a widget threw.
 * @param writesNoValues - True leaves the values of the form out of the message.
 * @returns The failure, with the `code` of the thrown value when that is a number, and with code
 *   12 for every other thrown value. With `writesNoValues`, an error that is not one of core has
 *   the code 12 too.
 */
export function failureOfValues(thrown: unknown, writesNoValues = false): WidgetFailure {
  const { field, cause } = fieldAndCauseOf(thrown);
  // The `code` of another error can come from a value of the form too.
  const hasCode = !writesNoValues || isErrorOfCore(cause);
  const code = (hasCode ? numberCodeOf(cause) : undefined) ?? errorCodes.calculateWidgetPropsError;
  return { code, message: `[${code}] ${messageOfCause(cause, field, writesNoValues)}`, field };
}

/** The message of these errors has only text of core and of the form definition, or a `place`. */
function isErrorOfCore(cause: unknown): boolean {
  try {
    return (
      cause instanceof StringInterpolationError ||
      cause instanceof ExpressionRejectedError ||
      cause instanceof ComputationTooLargeError ||
      cause instanceof ValueTooLargeError
    );
  } catch {
    // Checking the type can throw for a value from the host, such as a revoked proxy.
    return false;
  }
}

function messageOfCause(
  cause: unknown,
  field: string | undefined,
  writesNoValues: boolean,
): string {
  if (!writesNoValues) {
    return messageOfThrownValue(cause);
  }
  if (!isErrorOfCore(cause)) {
    const place = field === undefined ? 'The computation' : `The computation of "${field}"`;
    return `${place} failed. ${CAUSE_LEFT_OUT}`;
  }
  return cause instanceof StringInterpolationError
    ? `${cause.place}. ${CAUSE_LEFT_OUT}`
    : messageOfThrownValue(cause);
}

/**
 * @param failure - What failed in the widget.
 * @param hasGoodUpdate - False when the widget is visible and has no computed widget.
 * @param previous - The error of the widget in the computation before.
 * @returns The error of the widget. `previous` when it has the same values, so that a reader can
 *   compare two errors with `===`.
 */
export function widgetErrorOf(
  failure: WidgetFailure,
  hasGoodUpdate: boolean,
  previous: WidgetError | undefined,
): WidgetError {
  if (
    previous !== undefined &&
    Object.is(previous.code, failure.code) &&
    previous.message === failure.message &&
    previous.field === failure.field &&
    previous.hasGoodUpdate === hasGoodUpdate
  ) {
    return previous;
  }
  return { code: failure.code, message: failure.message, field: failure.field, hasGoodUpdate };
}

/**
 * Gives the error of an input whose validator threw in the last validation.
 *
 * @param path - The path of the input. `undefined` for a widget that is no input.
 * @param causes - The message of what each validator threw, by the path of its input.
 * @param previous - The error of the widget in the errors before.
 * @returns The error with code 60, or `undefined` when no validator threw for the path.
 *   `previous` when it has the same values.
 */
export function validatorErrorOf(
  path: DotPath | undefined,
  causes: Readonly<Record<DotPath, string>>,
  previous: WidgetError | undefined,
): WidgetError | undefined {
  if (path === undefined) {
    return undefined;
  }
  const cause: unknown = causes[path];
  // A path such as `toString` reads a function that every object has.
  if (typeof cause !== 'string') {
    return undefined;
  }
  const code = errorCodes.validationError;
  const failure: WidgetFailure = {
    code,
    message: `[${code}] The validator of input "${path}" failed: ${cause}`,
    field: 'validator',
  };
  // The input was validated, so it has a computed widget.
  return widgetErrorOf(failure, true, previous);
}

/**
 * @param collected - The errors that a visit of every widget found, in the order of the visits.
 *   `undefined` when it found none.
 * @param previous - The errors before.
 * @returns `previous` when it holds the same error objects with the same uids in the same order.
 *   Otherwise `collected`, or the one object of a form without an error.
 */
export function widgetErrorsOf(
  collected: Record<Uid, WidgetError> | undefined,
  previous: WidgetErrors,
): WidgetErrors {
  if (collected === undefined) {
    return NO_WIDGET_ERRORS;
  }
  const uids = Object.keys(collected);
  const previousUids = Object.keys(previous);
  const isSame =
    uids.length === previousUids.length &&
    uids.every(
      (uid, position) => uid === previousUids[position] && collected[uid] === previous[uid],
    );
  return isSame ? previous : collected;
}

function fieldAndCauseOf(thrown: unknown): { field: string | undefined; cause: unknown } {
  try {
    if (thrown instanceof FailedField) {
      return { field: thrown.field, cause: thrown.cause };
    }
  } catch {
    // Code outside core can throw a value whose prototype cannot be read.
  }
  return { field: undefined, cause: thrown };
}

/**
 * @param cause - What the evaluation threw. It can be any value, also one of the host.
 * @returns 50 or another code of a rejected expression, 51 for a computation that passed a limit,
 *   and `undefined` for every other value.
 */
function expressionErrorCodeOf(cause: unknown): number | undefined {
  try {
    return cause instanceof ExpressionRejectedError || cause instanceof ComputationTooLargeError
      ? cause.code
      : undefined;
  } catch {
    // Checking the type can throw for a value from the host, such as a revoked proxy.
    return undefined;
  }
}

function numberCodeOf(cause: unknown): number | undefined {
  if ((typeof cause !== 'object' && typeof cause !== 'function') || cause === null) {
    return undefined;
  }
  try {
    const { code } = cause as { code?: unknown };
    return typeof code === 'number' ? code : undefined;
  } catch {
    // A code that cannot be read leaves the error with its default code.
    return undefined;
  }
}
