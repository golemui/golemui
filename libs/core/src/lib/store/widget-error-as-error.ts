import { type WidgetError } from '../instances/widget-error.js';

const errorsOfWidgetErrors = new WeakMap<WidgetError, Error>();

/**
 * Gives the `Error` that the `widgetErrorFallback` of a binding gets for an error of a widget, so
 * all bindings give the same value. A fallback gets an `Error` also for a component that throws
 * while it renders, and `cause` shows which of the two it is.
 *
 * @param widgetError - The error of a widget, from the report of the form.
 * @returns An `Error` with the message of the widget error and the widget error as its `cause`.
 *   The same `Error` object for the same `WidgetError` object, so a fallback that compares its
 *   arguments renders no more times while the error stays.
 *
 * @example
 * ```ts
 * const error = errorOfWidgetError(report.total);
 * (error.cause as WidgetError).code; // 40
 * ```
 */
export function errorOfWidgetError(widgetError: WidgetError): Error {
  let error = errorsOfWidgetErrors.get(widgetError);
  if (error === undefined) {
    error = new Error(widgetError.message);
    // The same property as `new Error(message, { cause })` makes. Not that constructor, because
    // a runtime without the option drops `cause`, and the `lib` of the build has no type for it.
    Object.defineProperty(error, 'cause', {
      value: widgetError,
      writable: true,
      configurable: true,
    });
    errorsOfWidgetErrors.set(widgetError, error);
  }
  return error;
}
