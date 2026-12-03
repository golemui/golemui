// Cross-package entry point for symbols shared with other @golemui packages that
// are not part of the stable public API (see "Export conventions" in CONTRIBUTING.md).
// The widget contract types (WithWidget, WidgetLoaders) live in index.ts because
// custom-widget authors need them and apps cannot import internals.

// The runtime expression check, so that tools such as @golemui/gui-mcp reject the same expressions.
export {
  ALLOWED_EXPRESSION_METHODS,
  checkExpression,
  EXPRESSION_LIMITS,
  isI18nParamExpression,
} from './lib/utils/check-expression';
export type {
  ExpressionIssue,
  ExpressionIssueCode,
  ExpressionPolicy,
  ExpressionSize,
} from './lib/utils/check-expression';

// The syntax tree and the evaluator of an expression, so that a runtime that evaluates its own
// expressions, such as the app runtime, parses, checks and runs them with the code of core.
// `compileExpression` and a `strict` evaluation throw the error class, so a caller needs it.
export { ExpressionRejectedError, parseAndCheckExpression } from './lib/utils/check-expression';
export type { CheckedExpression, ExpressionNode } from './lib/utils/check-expression';
export { compileExpression } from './lib/utils/justin';
export type { ExpressionEvaluator } from './lib/utils/justin';

// The uid rules of the form, so that tools such as @golemui/gui-mcp compute the same uids and
// reject the same written uids.
export { collectWidgetUids, writtenUidIssue } from './lib/utils/widget-uid';

// The bindings resolve an input's `itemRenderer` the same way, falling back to the default one.
export { resolveItemRenderer } from './lib/utils/resolve-item-renderer';

// The bindings prefix every DOM id a widget renders with its form's name.
export { toDomId } from './lib/utils/dom-id';

// The form component factory of each binding builds its core config with the same merge rules.
export { buildWidgetSetForm } from './lib/widget-set-form';
export type {
  WidgetSetDefinition,
  WidgetSetDependencies,
  WidgetSetFormBundle,
  WidgetSetFormInitConfig,
} from './lib/widget-set-form';

// Helpers of the bindings, of @golemui/gui-angular and of @golemui/gui-validators.
export { filterTap } from './lib/utils/array';
export { assertNoPropCollisions } from './lib/utils/assert-no-prop-collisions';
export { cloneObject } from './lib/utils/object';
export { shortUUID } from './lib/utils/random';
