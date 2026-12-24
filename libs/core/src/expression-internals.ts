// Cross-package entry point for the syntax tree and the evaluator of an expression, so that a
// runtime that evaluates its own expressions, such as the app runtime, parses, checks and runs
// them with the code of core. Not part of the stable public API (see "Export conventions" in
// CONTRIBUTING.md).
// It is not a part of internals.ts, because a bundler keeps the evaluator in every bundle that
// imports its entry. A bundle that only checks, such as the form validator of @golemui/gui-mcp,
// imports internals.ts and loads no evaluator.

// `compileExpression` and a `strict` evaluation throw the error class, so a caller needs it.
// `isI18nParamExpression` says which param of a translation the form evaluates, so that a caller
// checks the same params.
export {
  ExpressionRejectedError,
  isI18nParamExpression,
  parseAndCheckExpression,
} from './lib/utils/check-expression.js';
// The names that the engine looks for in the scope, so that a caller can compare its own walk
// of a tree with the one of core.
export { readsOfExpression } from './lib/utils/expression-reads.js';
// The types of the issues and of the policy too, so that a caller needs one import.
export type {
  CheckedExpression,
  ExpressionIssue,
  ExpressionNode,
  ExpressionPolicy,
} from './lib/utils/check-expression.js';
export { compileExpression } from './lib/utils/justin.js';
// The limits that a form store has for all the evaluations of one computation.
export { ComputationTooLargeError, runComputation } from './lib/utils/computation-budget.js';
export { DEFAULT_FORM_LIMITS } from './lib/form-store-options.js';
export type { ExpressionEvaluator } from './lib/utils/justin.js';
// A form compiles the condition of a widget in a repeater row as the text of one row, so that a
// caller that checks a condition checks that text too.
export { transformRepeaterItemWhenExpression } from './lib/utils/row-text.js';
export type { RepeaterRow } from './lib/utils/row-text.js';
