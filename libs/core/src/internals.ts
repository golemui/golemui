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
} from './lib/utils/check-expression.js';
export type {
  ExpressionIssue,
  ExpressionIssueCode,
  ExpressionPolicy,
  ExpressionSize,
} from './lib/utils/check-expression.js';

// The test for a value that is exactly one `{{ }}`, so that tools such as @golemui/gui-mcp accept
// such a value where the form gives its result with its type.
export { isOneTemplate } from './lib/utils/one-template.js';

// The syntax tree and the evaluator of an expression are in expression-internals.ts, so that a
// bundle that imports this entry loads no evaluator.

// The uid rules of the form, so that tools such as @golemui/gui-mcp compute the same uids and
// reject the same written uids.
export {
  collectWidgetUids,
  createUidCollisionChecker,
  writtenUidIssue,
} from './lib/utils/widget-uid.js';

// The bindings resolve an input's `itemRenderer` the same way, falling back to the default one.
export { resolveItemRenderer } from './lib/utils/resolve-item-renderer.js';

// Widget sets warn about a definition they can only partly render, in dev mode only.
export { isDevMode } from './lib/utils/dev-mode.js';

// The form component of each binding can render a `div` in the place of its `<form>` for a
// definition without a submit button, and ignores the submit of a `<form>` inside its own.
export { warnOfInnerFormSubmit } from './lib/utils/inner-form-submit.js';
export { hasSubmitAction } from './lib/utils/submit-action.js';

// The bindings prefix every DOM id a widget renders with its form's name.
export { toDomId } from './lib/utils/dom-id.js';

// The form component factory of each binding builds its core config with the same merge rules.
export { buildWidgetSetForm } from './lib/widget-set-form.js';
export type {
  WidgetSetDefinition,
  WidgetSetDependencies,
  WidgetSetFormBundle,
  WidgetSetFormInitConfig,
} from './lib/widget-set-form.js';

// The form component of each binding can show a store that other code created and started.
export type { FormStore } from './lib/form-store.js';

// The bindings call it when a new component shows an input.
export { endErrorOfLostText } from './lib/store/end-error-of-lost-text.js';

// The bindings show a fallback for a widget with an error, and write its error to the console.
export { errorOfWidgetError } from './lib/store/widget-error-as-error.js';
export { createWidgetErrorLogger } from './lib/store/widget-error-logger.js';
export { createWidgetErrorSource, noWidgetErrorSource } from './lib/store/widget-error-source.js';
export type { WidgetErrorSource } from './lib/store/widget-error-source.js';

// The component that shows a running app asks if the code of a widget is loaded already.
export { WidgetRegistry } from './lib/context/widget-registry.js';

// A layout widget that can hide its children, such as tabs, lets the form open the part of an input.
// A runtime asks which widgets are in an open part.
export { addLayoutParts, forEachInstanceOnScreen } from './lib/context/layout-parts.js';
export type { LayoutParts } from './lib/context/layout-parts.js';

// The options of `FormContext.initialize` for a runtime that renders a form as one part of a larger
// document. No config of a form component has them.
export type { FormLimits, FormStoreOptions } from './lib/form-store-options.js';

// A runtime that shows a form as one part of a larger document reads the widgets of the store and
// writes several values in one action.
export { instancesByUid } from './lib/instances/instances-by-uid.js';
export { forEachInstance } from './lib/instances/widget-instance.js';
export type { WidgetInstance } from './lib/instances/widget-instance.js';
export { getFormEventRow } from './lib/utils/repeater.js';
export { copyOnWriteSet, get, set } from './lib/utils/object.js';
// The check of the size of one computed value. It is not in expression-internals.ts, because that
// entry imports no file that needs the DOM types.
export { ValueTooLargeError, withinPlaces } from './lib/utils/value-places.js';
// The function behind `$log`, so that a runtime with its own expressions gives the same one.
export { Debug } from './lib/utils/debug.js';

// Helpers of the bindings, of @golemui/gui-angular and of @golemui/gui-validators.
export { filterTap } from './lib/utils/array.js';
export { assertNoPropCollisions } from './lib/utils/assert-no-prop-collisions.js';
export { cloneObject } from './lib/utils/object.js';
export { shortUUID } from './lib/utils/random.js';
