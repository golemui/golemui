import { errorCodes } from '../errors.js';

/**
 * The limits for all the evaluations of one computation together. A step and the built size are
 * counted as for the limits of one evaluation, see `EXPRESSION_RUN_LIMITS`.
 */
export type ComputationLimits = {
  readonly steps: number;
  readonly builtSize: number;
};

/** What the evaluations of one computation can still use. */
export type ComputationBudget = {
  readonly limits: ComputationLimits;
  stepsLeft: number;
  builtSizeLeft: number;
  /** The steps of the form itself. See {@link chargeStepsOfForm}. */
  stepsOfFormLeft: number;
  /** The built size that the values without an evaluation can use after the limit. */
  builtSizeLeftAfterLimit: number;
  /** The error of the limit that the computation passed. Every later evaluation throws it. */
  failure: ComputationTooLargeError | undefined;
};

/**
 * Thrown by an evaluation when all the evaluations of the computation together passed a limit. It
 * is not the error of a rejected expression, because the expression alone can be small.
 */
export class ComputationTooLargeError extends Error {
  readonly code = errorCodes.computationTooLargeError;
  override name = 'ComputationTooLargeError';
}

// The computation that runs now. It has no budget for a form without the limits, and `budget` is
// undefined between computations.
const CURRENT_COMPUTATION: { budget: ComputationBudget | undefined } = { budget: undefined };

/** @returns The budget of the computation that runs now, if it has one. */
export function currentBudget(): ComputationBudget | undefined {
  return CURRENT_COMPUTATION.budget;
}

/**
 * Runs one computation of a form with a new budget. The computation can run another one, for
 * example when a translator reads another form. That one does not use the budget of the outer
 * computation, also when it has no limits itself.
 *
 * Only the evaluations with the policy `strict` use the budget, and each counted value, see
 * {@link chargeBuiltSize}.
 *
 * @param limits - The limits of the computation. `undefined` for no limit.
 * @param compute - The computation.
 * @returns The result of `compute`.
 *
 * @example
 * ```ts
 * const limits = { steps: 1_000_000, builtSize: 10_000_000 };
 * const next = runComputation(limits, () => derive(state));
 * ```
 */
export function runComputation<Result>(
  limits: ComputationLimits | undefined,
  compute: () => Result,
): Result {
  const outerBudget = CURRENT_COMPUTATION.budget;
  CURRENT_COMPUTATION.budget = limits === undefined ? undefined : budgetOf(limits);
  try {
    return compute();
  } finally {
    CURRENT_COMPUTATION.budget = outerBudget;
  }
}

/**
 * Runs a part of the computation that runs now with a new budget, which has the same limits. When
 * the part passes a limit, the whole computation is stopped.
 *
 * @param compute - The part. Outside a computation with a budget it has no budget.
 * @returns The result of `compute`.
 */
export function runWithOwnBudget<Result>(compute: () => Result): Result {
  const outerBudget = CURRENT_COMPUTATION.budget;
  if (outerBudget === undefined) {
    return compute();
  }
  const budget = budgetOf(outerBudget.limits);
  CURRENT_COMPUTATION.budget = budget;
  try {
    return compute();
  } finally {
    CURRENT_COMPUTATION.budget = outerBudget;
    outerBudget.failure ??= budget.failure;
  }
}

function budgetOf(limits: ComputationLimits): ComputationBudget {
  return {
    limits,
    // `NaN` is a limit of 0. Without this, the first step would pass the limit of its evaluation.
    stepsLeft: limits.steps || 0,
    builtSizeLeft: limits.builtSize || 0,
    stepsOfFormLeft: limits.steps || 0,
    builtSizeLeftAfterLimit: limits.builtSize || 0,
    failure: undefined,
  };
}

/**
 * Counts work of the form around the evaluations: 1 step for the start of each evaluation, and the
 * steps of a compile. An evaluation without a call uses no step, and a form can have millions of
 * them. This count has the same limit as the steps of the evaluations and is separate from it. So
 * the start of an evaluation takes nothing from the steps that its expression can use.
 *
 * @param steps - The steps of the work, counted before the work starts.
 * @throws {@link ComputationTooLargeError} when the form has fewer steps left, and always after a
 *   limit.
 */
export function chargeStepsOfForm(steps: number): void {
  const { budget } = CURRENT_COMPUTATION;
  if (budget === undefined) {
    return;
  }
  if (budget.failure !== undefined) {
    throw budget.failure;
  }
  budget.stepsOfFormLeft -= steps;
  if (budget.stepsOfFormLeft < 0) {
    throw stopComputation(budget, 'steps');
  }
}

/**
 * Takes work of the form itself from the built size of the computation that runs now: the places
 * of a counted value, or the characters of a text that the form joins. An expression that only
 * reads a large list uses no step and builds nothing. Without this charge, a thousand widgets that
 * show the list would make the form count it a thousand times.
 *
 * After the limit, a widget that needs no evaluation still gets its values. All these values
 * together can use the built size one more time, because the form can have many of them.
 *
 * @param size - The places or the characters.
 * @throws {@link ComputationTooLargeError} when `size` is more than what is left.
 */
export function chargeBuiltSize(size: number): void {
  const { budget } = CURRENT_COMPUTATION;
  if (budget === undefined) {
    return;
  }
  if (budget.failure !== undefined) {
    budget.builtSizeLeftAfterLimit -= size;
    assertBuiltSizeIsLeft();
    return;
  }
  budget.builtSizeLeft -= size;
  if (budget.builtSizeLeft < 0) {
    throw stopComputation(budget, 'builtSize');
  }
}

/**
 * Stops work whose size is known only after it. Without this check, each widget after the limit
 * would do the work before its charge throws.
 *
 * @throws {@link ComputationTooLargeError} when nothing is left for the values after the limit.
 */
export function assertBuiltSizeIsLeft(): void {
  const { budget } = CURRENT_COMPUTATION;
  if (budget?.failure !== undefined && budget.builtSizeLeftAfterLimit < 0) {
    throw budget.failure;
  }
}

/** @returns True when the computation that runs now passed a limit of its budget. */
export function isComputationStopped(): boolean {
  return CURRENT_COMPUTATION.budget?.failure !== undefined;
}

/**
 * Stops the evaluations of a computation. Every evaluation that comes after it in the same
 * computation throws the same error.
 *
 * @param budget - The budget of the computation.
 * @param limit - The limit that the computation passed.
 * @returns The error for the evaluation that passed the limit.
 */
export function stopComputation(
  budget: ComputationBudget,
  limit: keyof ComputationLimits,
): ComputationTooLargeError {
  const { steps, builtSize } = budget.limits;
  const used =
    limit === 'steps'
      ? `used more than ${steps} steps`
      : `built or returned more than ${builtSize} characters, list items and object keys`;
  budget.failure = new ComputationTooLargeError(
    `All the expressions of the form together ${used} in one computation. This is the limit of the whole form, and not the limit of one expression. The form evaluates no expression after it, and each widget that needs one keeps its last values. Show less data, do less work in the expressions, or move the work into a host function called with $fn.<name>(...).`,
  );
  return budget.failure;
}
