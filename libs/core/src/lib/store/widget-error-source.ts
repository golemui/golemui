import { type Subscription } from 'rxjs';
import { type FormStore } from '../form-store.js';
import { type WidgetError, type WidgetErrors } from '../instances/widget-error.js';
import { type Uid } from '../shared.js';

/**
 * The error of single widgets of one form, for the code of a binding that renders one widget. It
 * decides there between the component of the widget and the fallback, before the component
 * exists.
 */
export type WidgetErrorSource = {
  /**
   * @param uid - The uid of the widget, with its row indexes.
   * @returns The error of the widget in the current state, or `undefined`. The same object
   *   while the values of the error are the same.
   */
  get(uid: Uid): WidgetError | undefined;
  /**
   * @param uid - The uid of the widget, with its row indexes.
   * @param listener - Called each time the error of that widget is another object, or is gone.
   *   It is not called for the error of the current state.
   * @returns The function that ends the subscription.
   */
  subscribe(uid: Uid, listener: () => void): () => void;
};

/**
 * Makes the source of the errors of the widgets of a form store. It listens to the store only
 * while it has a listener.
 *
 * @param store - The store of the form.
 * @returns The source.
 *
 * @example
 * ```ts
 * const source = createWidgetErrorSource(store);
 * const stop = source.subscribe('title', () => {
 *   const error = source.get('title');
 *   // Show the fallback while `error?.hasGoodUpdate === false`.
 * });
 * ```
 */
export function createWidgetErrorSource(
  store: Pick<FormStore, 'state$' | 'getState'>,
): WidgetErrorSource {
  const listenersByUid = new Map<Uid, Map<() => void, () => void>>();
  let lastErrors = store.getState().instances.errors;
  let subscription: Subscription | undefined;

  const notifyChangedWidgets = (errors: WidgetErrors): void => {
    const previous = lastErrors;
    lastErrors = errors;
    if (previous === errors) {
      return;
    }
    // A copy, because a listener can end its subscription or start another one.
    for (const [uid, listeners] of [...listenersByUid]) {
      if (previous[uid] !== errors[uid]) {
        for (const listener of [...listeners.keys()]) {
          listener();
        }
      }
    }
  };

  return {
    get(uid) {
      const { errors } = store.getState().instances;
      return Object.prototype.hasOwnProperty.call(errors, uid) ? errors[uid] : undefined;
    },
    subscribe(uid, listener) {
      let listeners = listenersByUid.get(uid);
      if (listeners === undefined) {
        listeners = new Map();
        listenersByUid.set(uid, listeners);
      }
      const existing = listeners.get(listener);
      if (existing !== undefined) {
        return existing;
      }
      const stop = () => {
        const current = listenersByUid.get(uid);
        if (current?.get(listener) !== stop) {
          return;
        }
        current.delete(listener);
        if (current.size === 0) {
          listenersByUid.delete(uid);
        }
        if (listenersByUid.size === 0) {
          subscription?.unsubscribe();
          subscription = undefined;
        }
      };
      listeners.set(listener, stop);
      if (subscription === undefined) {
        // A change that came while the source had no listener is no change for a new listener.
        lastErrors = store.getState().instances.errors;
        subscription = store.state$.subscribe((state) =>
          notifyChangedWidgets(state.instances.errors),
        );
      }
      return stop;
    },
  };
}

/** The source of a place that has no form store. No widget has an error there. */
export const noWidgetErrorSource: WidgetErrorSource = {
  get: () => undefined,
  subscribe: () => () => undefined,
};
