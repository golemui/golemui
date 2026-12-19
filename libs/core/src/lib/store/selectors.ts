import { distinctUntilChanged, map, type Observable, pipe } from 'rxjs';
import { type WidgetErrors } from '../instances/widget-error.js';
import { type State } from './model.js';

// --------------------------------
//
// FORM HEALTH
//
// --------------------------------

const selectFormHealth = pipe(
  map((store: State) => store.formHealth),
  distinctUntilChanged((prev, current) => {
    if (prev.status !== current.status) {
      return false;
    }
    if (prev.status === 'errored' && current.status === 'errored') {
      return prev.message === current.message && prev.code === current.code;
    }
    return true;
  }),
);

export const formHealth = (store: Observable<State>) => store.pipe(selectFormHealth);

// --------------------------------
//
// WIDGET ERRORS
//
// --------------------------------

/**
 * Gives the errors of the widgets of a form: the error of each widget that has one, by the uid of
 * the widget. An expression of a widget that throws is an error of that widget, and the form
 * health stays ok.
 *
 * @param store - The states of a form store (`store.state$`).
 * @returns The errors of each state. The first value is that of the current state, also when no
 *   widget has an error. A next value comes only when an entry changed, because the form keeps
 *   the object while every entry is the same.
 *
 * @example
 * ```ts
 * widgetErrors(store.state$).subscribe((errors) => {
 *   // { title: { code: 40, message: '[40] ...', field: 'props.text', hasGoodUpdate: false } }
 * });
 * ```
 */
export const widgetErrors = (store: Observable<State>): Observable<WidgetErrors> =>
  store.pipe(
    map((state) => state.instances.errors),
    distinctUntilChanged(),
  );
