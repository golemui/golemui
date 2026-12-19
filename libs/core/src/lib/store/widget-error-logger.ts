import { NO_WIDGET_ERRORS, type WidgetErrors } from '../instances/widget-error.js';

/**
 * Makes the function with which a binding writes the errors of the widgets to the console. A
 * widget with an error keeps the values of before, so the console line can be the only sign of
 * the error for a developer. All bindings write the same line.
 *
 * @returns A function that takes the errors of a form. It writes one `console.error` line for
 *   each entry that is new, or that is another object than in the call before. It writes nothing
 *   for an entry that is gone.
 *
 * @example
 * ```ts
 * const logWidgetErrors = createWidgetErrorLogger();
 * widgetErrors(store.state$).subscribe(logWidgetErrors);
 * // [GolemUI] The widget "title" failed: [40] Failed to evaluate '{{$form.user.name}}': ...
 * ```
 */
export function createWidgetErrorLogger(): (errors: WidgetErrors) => void {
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
