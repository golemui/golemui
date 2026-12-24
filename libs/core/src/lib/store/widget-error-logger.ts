import { type FormStore } from '../form-store.js';
import { NO_WIDGET_ERRORS, type WidgetErrors } from '../instances/widget-error.js';

type WidgetErrorLogger = (errors: WidgetErrors) => void;

// The function of each store. An entry goes away with its store.
const loggersByStore = new WeakMap<FormStore, WidgetErrorLogger>();

/**
 * Makes the function with which a binding writes the errors of the widgets to the console. A
 * widget with an error keeps the values of before, so the console line can be the only sign of
 * the error for a developer. All bindings write the same line.
 *
 * @param store - The store of the form. Each call with the same store gives the same function, so
 *   two form components that show one store, one after the other, write one line for an error.
 *   Without a store, each call makes a new function.
 * @returns A function that takes the errors of a form. It writes one `console.error` line for
 *   each entry that is new, or that is another object than in the call before. It writes nothing
 *   for an entry that is gone.
 *
 * @example
 * ```ts
 * const logWidgetErrors = createWidgetErrorLogger(store);
 * widgetErrors(store.state$).subscribe(logWidgetErrors);
 * // [GolemUI] The widget "title" failed: [40] Failed to evaluate '{{$form.user.name}}': ...
 * ```
 */
export function createWidgetErrorLogger(store?: FormStore): (errors: WidgetErrors) => void {
  if (!store) {
    return createLogger();
  }
  let logger = loggersByStore.get(store);
  if (!logger) {
    logger = createLogger();
    loggersByStore.set(store, logger);
  }
  return logger;
}

function createLogger(): WidgetErrorLogger {
  let previous: WidgetErrors = NO_WIDGET_ERRORS;
  return (errors) => {
    if (errors === previous) {
      return;
    }
    for (const uid of Object.keys(errors)) {
      const error = errors[uid];
      if (error !== previous[uid]) {
        console.error(`[GolemUI] The widget "${uid}" failed: ${error.message}`);
      }
    }
    previous = errors;
  };
}
