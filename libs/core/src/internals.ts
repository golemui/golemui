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

// The test for a value that is exactly one `{{ }}`, so that tools such as @golemui/gui-mcp accept
// such a value where the form gives its result with its type.
export { isOneTemplate } from './lib/utils/one-template';

// The syntax tree and the evaluator of an expression are in expression-internals.ts, so that a
// bundle that imports this entry loads no evaluator.

// The uid rules of the form, so that tools such as @golemui/gui-mcp compute the same uids and
// reject the same written uids.
export {
  collectWidgetUids,
  createUidCollisionChecker,
  writtenUidIssue,
} from './lib/utils/widget-uid';

// The bindings resolve an input's `itemRenderer` the same way, falling back to the default one.
export { resolveItemRenderer } from './lib/utils/resolve-item-renderer';

// Widget sets warn about a definition they can only partly render, in dev mode only.
export { isDevMode } from './lib/utils/dev-mode';

// The form component of each binding can render a `div` in the place of its `<form>` for a
// definition without a submit button, and ignores the submit of a `<form>` inside its own.
export { warnOfInnerFormSubmit } from './lib/utils/inner-form-submit';
export { hasSubmitAction } from './lib/utils/submit-action';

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

// The bindings show a fallback for a widget with an error, and write its error to the console.
export { errorOfWidgetError } from './lib/store/widget-error-as-error';
export { createWidgetErrorLogger } from './lib/store/widget-error-logger';
export { createWidgetErrorSource, noWidgetErrorSource } from './lib/store/widget-error-source';
export type { WidgetErrorSource } from './lib/store/widget-error-source';

// Helpers of the bindings, of @golemui/gui-angular and of @golemui/gui-validators.
export { filterTap } from './lib/utils/array';
export { assertNoPropCollisions } from './lib/utils/assert-no-prop-collisions';
export { cloneObject } from './lib/utils/object';
export { shortUUID } from './lib/utils/random';
