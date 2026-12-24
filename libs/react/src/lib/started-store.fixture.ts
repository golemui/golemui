import {
  type Action,
  FormContext,
  identityTranslator,
  type Middleware,
  type State,
} from '@golemui/core';
import type { FormStore } from '@golemui/core/internals';
import { formData, formDef, noopValidators } from './ssr.fixture.js';

/** What {@link startStore} starts a store with. */
export type StartedStoreOptions = {
  formName?: string;
  formDef?: string | Record<string, any>;
  data?: Record<string, any>;
  lang?: string;
};

/**
 * Creates and starts a form store with no form component, and records what reaches it.
 *
 * @param options - What the store starts with. Without them, it has the name `orders`, and the
 *   definition and the data of the shared fixture.
 * @returns The store, the types of the actions that it got since its start, and the number of the
 *   subscriptions to its states that are open now.
 */
export function startStore(options: StartedStoreOptions = {}) {
  const actionTypes: Action['type'][] = [];
  const recordActions: Middleware<State, Action> = () => (next) => (action) => {
    actionTypes.push(action.type);
    next(action);
  };
  const context = new FormContext<unknown>();
  context.initialize(
    {},
    [recordActions],
    noopValidators,
    'eager',
    {},
    identityTranslator(options.lang ?? 'en'),
    {},
  );
  const store: FormStore = context.store;
  store.dispatch({
    type: 'INITIALIZE',
    payload: { formName: options.formName ?? 'orders', formDef: options.formDef ?? formDef },
  });
  store.dispatch({ type: 'SET_DATA', payload: { data: options.data ?? formData } });
  actionTypes.length = 0;

  const subscriptions: { closed: boolean }[] = [];
  const subscribe = store.state$.subscribe;
  store.state$.subscribe = ((...args: unknown[]) => {
    const subscription = Reflect.apply(subscribe, store.state$, args) as { closed: boolean };
    subscriptions.push(subscription);
    return subscription;
  }) as typeof store.state$.subscribe;

  return {
    store,
    actionTypes,
    /** How many subscriptions a form made on the store, the closed ones too. */
    subscriptionCount: () => subscriptions.length,
    openSubscriptionCount: () => subscriptions.filter(({ closed }) => !closed).length,
  };
}

/** The events that an input gets when it loses the focus. */
export type LeaveEventName = 'change' | 'blur';

/**
 * Sends a `change` or a `blur` to an input, as Chrome does while a script removes the input with
 * the focus. jsdom sends none then.
 *
 * @param input - The input.
 * @param name - The name of the event.
 * @param listener - What the template of a real widget runs for this event.
 */
export function sendLeaveEvent(input: Element | null, name: LeaveEventName, listener: () => void) {
  input?.addEventListener(name, listener, { once: true });
  input?.dispatchEvent(new Event(name, { bubbles: name === 'change' }));
}

/** An input that has a `load` event, and a text with an error while `price` is no number. */
export const formDefWithWidgetError = {
  form: {
    uid: 'root',
    kind: 'layout',
    type: 'flex',
    children: [
      {
        kind: 'input',
        type: 'textinput',
        uid: 'firstName',
        path: 'firstName',
        on: { load: 'nameLoaded' },
      },
      {
        kind: 'display',
        type: 'text',
        uid: 'total',
        props: { text: 'Total: {{ $form.price.toFixed(2) }}' },
      },
    ],
  },
};

/** An input that sends the event `nameLeft` for its blur. */
export const formDefWithBlurEvent = {
  form: {
    uid: 'root',
    kind: 'layout',
    type: 'flex',
    children: [{ kind: 'input', type: 'textinput', path: 'firstName', on: { blur: 'nameLeft' } }],
  },
};
