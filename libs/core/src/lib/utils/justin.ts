import { type Evaluator } from 'subscript/justin';
import {
  checkParsedExpression,
  expressionLengthIssue,
  type ExpressionPolicy,
  ExpressionRejectedError,
  expressionWarning,
} from './check-expression.js';
import { isDevMode } from './dev-mode.js';
import { compileAcceptedExpression } from './expression-run-limits.js';
import { withOptionalReads } from './optional-reads.js';
import { parseExpression } from './parse-expression.js';

export { ExpressionRejectedError, expressionWarning };

export const COMPILED_EXPRESSION_CACHE_LIMIT = 2000;
// One cache per policy, because the same expression can fail with `strict` and run with `warn`.
const compiledExpressionCaches: Record<ExpressionPolicy, Map<string, Evaluator>> = {
  warn: new Map(),
  strict: new Map(),
};
// The same expression can throw without the option `missingReadsGiveUndefined` and run with it.
const cachesWithOptionalReads: Record<ExpressionPolicy, Map<string, Evaluator>> = {
  warn: new Map(),
  strict: new Map(),
};

/**
 * The evaluator of one compiled expression. Core bundles subscript, so this type is written here
 * and imports no type of subscript.
 *
 * @param scope - The values that the expression reads, by name: `$form`, `$fn` and so on.
 * @returns The result of the expression.
 */
export type ExpressionEvaluator = (scope?: Record<string, unknown>) => unknown;

/**
 * Returns the compiled evaluator for an expression, checking and compiling it on the first call.
 *
 * Row-rewritten `when` expressions are distinct per row, so the cache grows with the row
 * count and is cleared when it reaches the limit. The next call recompiles. A failed parse
 * is never cached, so an invalid expression throws the same error on every call. A rejected
 * expression is not cached either.
 *
 * @param expression - The expression as written, without `{{ }}`.
 * @param policy - Which issues of the expression check make the expression fail.
 * @param missingReadsGiveUndefined - True gives `undefined` for a read through a missing value,
 *   such as `$form.user.name` without `user`. False throws, as JavaScript does.
 * @returns The evaluator. With the `strict` policy it throws {@link ExpressionRejectedError}
 *   when an evaluation passes a run limit (`EXPRESSION_RUN_LIMITS`).
 * @throws {@link ExpressionRejectedError} when the check rejects the expression under the policy.
 *
 * @example
 * ```ts
 * const evaluate = compileExpression('$form.items.map(item => item.price)', 'strict');
 * const prices = evaluate({ $form: { items: [{ price: 2 }, { price: 3 }] } });
 * // prices is [2, 3]
 * ```
 */
export function compileExpression(
  expression: string,
  policy: ExpressionPolicy = 'warn',
  missingReadsGiveUndefined = false,
): ExpressionEvaluator {
  const caches = missingReadsGiveUndefined ? cachesWithOptionalReads : compiledExpressionCaches;
  const cache = caches[policy];
  const cached = cache.get(expression);
  if (cached !== undefined) {
    return cached;
  }
  if (policy === 'strict') {
    // Before the parse, so that a very long text is never parsed.
    const lengthIssue = expressionLengthIssue(expression);
    if (lengthIssue !== undefined) {
      throw new ExpressionRejectedError(lengthIssue);
    }
  }
  const ast = parseExpression(expression);
  const issues = checkParsedExpression(expression, ast);
  // An issue of every policy, such as a forbidden name, is the more serious one to name.
  const failure =
    issues.find((issue) => issue.failsIn === 'every-policy') ??
    (policy === 'strict' ? issues[0] : undefined);
  if (failure !== undefined) {
    throw new ExpressionRejectedError(failure);
  }
  if (issues.length > 0 && isDevMode()) {
    // The cache keeps the evaluator, so this prints once per expression until the cache is cleared.
    console.warn(expressionWarning(expression, issues));
  }
  const evaluate = compileAcceptedExpression(
    missingReadsGiveUndefined ? withOptionalReads(ast) : ast,
    expression,
    policy,
  );
  if (cache.size >= COMPILED_EXPRESSION_CACHE_LIMIT) {
    cache.clear();
  }
  cache.set(expression, evaluate);
  return evaluate;
}
