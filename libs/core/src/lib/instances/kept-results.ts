import { type CompiledExpression, type ExpressionScope } from '../compile/compiled-form.js';
import { type FormWidget } from '../form-widget.js';
import { isSameComputedValue } from '../store/reducers/utils.js';

/** The last result of one expression for one widget instance, with the values that gave it. */
type KeptResult = {
  expression: CompiledExpression;
  /** The language of the translator in the evaluation. */
  lang: string;
  /** The number of `SET_LANGUAGE` actions of the form at the evaluation. */
  setLanguageCount: number;
  /**
   * The number of `SET_DATA` actions of the form at the evaluation, for an expression that reads
   * `$item`. 0 for every other expression.
   */
  setDataCount: number;
  /** The value of each name that the expression reads, in the order of `reads`. */
  inputs: unknown[];
  result: unknown;
};

// The key is the `source` of a widget instance: every copy of an instance has the same object,
// and no other instance has it, also not in another form. So the results of a row or of a
// widget are free for the garbage collector when the form removes the instance.
const keptResultsBySource = new WeakMap<FormWidget<string>, KeptResult[]>();

/** What {@link keptResultOf} returns when the form has no result that it can use again. */
export const NO_KEPT_RESULT: unique symbol = Symbol('no kept result');

/**
 * Gives the result that the last evaluation of an expression gave for a widget instance, when
 * that evaluation read the same values in the same language, and the form got no `SET_LANGUAGE`
 * action since.
 *
 * @param source - The `source` of the widget instance.
 * @param expression - The compiled expression of a value that is exactly one `{{ }}`.
 * @param reads - The names that the expression reads from its scope.
 * @param scope - The scope of this computation.
 * @param lang - The language of the translator in this computation.
 * @param setLanguageCount - The number of `SET_LANGUAGE` actions of the form.
 * @param setDataCount - The number of `SET_DATA` actions of the form, for an expression that
 *   reads `$item`. 0 for every other expression.
 * @returns The kept result, the same object. {@link NO_KEPT_RESULT} when the expression has no
 *   kept result for the instance, when a value of a name of `reads` is another one (compared
 *   with `Object.is`), or when the language, `setLanguageCount` or `setDataCount` is another
 *   one.
 *
 * @example
 * ```ts
 * const kept = keptResultOf(
 *   instance.source,
 *   expression,
 *   ['$meta'],
 *   scope,
 *   'en-US',
 *   state.setLanguageCount,
 *   0,
 * );
 * const rows = kept === NO_KEPT_RESULT ? expression.evaluate(scope) : kept;
 * ```
 */
export function keptResultOf(
  source: FormWidget<string>,
  expression: CompiledExpression,
  reads: readonly string[],
  scope: ExpressionScope,
  lang: string,
  setLanguageCount: number,
  setDataCount: number,
): unknown {
  const kept = findKeptResult(source, expression);
  if (
    kept === undefined ||
    kept.lang !== lang ||
    kept.setLanguageCount !== setLanguageCount ||
    kept.setDataCount !== setDataCount
  ) {
    return NO_KEPT_RESULT;
  }
  const { inputs } = kept;
  for (let index = 0; index < reads.length; index += 1) {
    if (!Object.is(inputs[index], scope[reads[index]])) {
      return NO_KEPT_RESULT;
    }
  }
  return kept.result;
}

/**
 * Keeps the result of an evaluation for the next computations of a widget instance.
 *
 * @param source - The `source` of the widget instance.
 * @param expression - The compiled expression that was evaluated.
 * @param reads - The names that the expression reads from its scope.
 * @param scope - The scope of the evaluation.
 * @param lang - The language of the translator in the evaluation.
 * @param setLanguageCount - The number of `SET_LANGUAGE` actions of the form at the evaluation.
 * @param setDataCount - The number of `SET_DATA` actions of the form at the evaluation, for an
 *   expression that reads `$item`. 0 for every other expression.
 * @param result - The result of the evaluation.
 * @returns The result to give to the widget. It is the result that was kept before when the
 *   two are equal, so that a widget whose value did not change gets the same object.
 *
 * @example
 * ```ts
 * const rows = keepResult(
 *   instance.source,
 *   expression,
 *   ['$meta'],
 *   scope,
 *   'en-US',
 *   state.setLanguageCount,
 *   0,
 *   expression.evaluate(scope),
 * );
 * ```
 */
export function keepResult(
  source: FormWidget<string>,
  expression: CompiledExpression,
  reads: readonly string[],
  scope: ExpressionScope,
  lang: string,
  setLanguageCount: number,
  setDataCount: number,
  result: unknown,
): unknown {
  const inputs = reads.map((name) => scope[name]);
  const kept = findKeptResult(source, expression);
  if (kept === undefined) {
    const first: KeptResult = { expression, lang, setLanguageCount, setDataCount, inputs, result };
    const resultsOfInstance = keptResultsBySource.get(source);
    if (resultsOfInstance === undefined) {
      keptResultsBySource.set(source, [first]);
    } else {
      resultsOfInstance.push(first);
    }
    return result;
  }
  kept.lang = lang;
  kept.setLanguageCount = setLanguageCount;
  kept.setDataCount = setDataCount;
  kept.inputs = inputs;
  // Most new results are equal to the result of before. The first check needs no call.
  if (kept.result !== result && !isSameComputedValue(kept.result, result)) {
    kept.result = result;
  }
  return kept.result;
}

/**
 * Deletes every kept result of a widget instance.
 *
 * @param source - The `source` of the widget instance.
 *
 * @example
 * ```ts
 * forgetKeptResults(hiddenInstance.source);
 * ```
 */
export function forgetKeptResults(source: FormWidget<string>): void {
  keptResultsBySource.delete(source);
}

/** Rebase a surviving row's cache without sharing mutable entries with the previous state. */
export function copyKeptResults(before: FormWidget<string>, after: FormWidget<string>): void {
  const kept = keptResultsBySource.get(before);
  if (kept !== undefined) {
    keptResultsBySource.set(
      after,
      kept.map((entry) => ({ ...entry })),
    );
  }
}

/** A widget has few values that are exactly one `{{ }}`, so a loop finds the result fastest. */
function findKeptResult(
  source: FormWidget<string>,
  expression: CompiledExpression,
): KeptResult | undefined {
  const resultsOfInstance = keptResultsBySource.get(source);
  if (resultsOfInstance === undefined) {
    return undefined;
  }
  for (const kept of resultsOfInstance) {
    if (kept.expression === expression) {
      return kept;
    }
  }
  return undefined;
}
