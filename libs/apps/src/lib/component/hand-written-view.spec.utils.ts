import { FormContext, type FormEvent, type I18nTranslator, type State } from '@golemui/core';
import type { FormStore } from '@golemui/core/internals';
import type { AppMessage, AppRuntimeView, AppSurfaceView } from '../runtime/app-runtime-view.js';
import type { GuiAppRuntime } from './app-view-source.js';

/** What a spec can change in the view. */
export type HandWrittenViewValues = {
  surfaces: readonly AppSurfaceView[];
  localization: I18nTranslator | undefined;
  leaveQuestion: { readonly page: string } | null;
  documentTitle: string | undefined;
  /** `messagesTaken` removes messages from this list and calls each listener. */
  messages: readonly AppMessage[];
  /** The addresses that `openAddress` accepts. */
  addresses: readonly string[];
};

/** A runtime with a view that a spec fills by hand. It computes nothing. */
export type HandWrittenRuntime = GuiAppRuntime & {
  /** Each call of the component, the oldest first, such as `start` or `submit page:1`. */
  readonly calls: string[];
  /** The events that arrived, with the key that the component gave. */
  readonly events: { surfaceKey: string; event: FormEvent }[];
  /** The number of listeners now. */
  listenerCount(): number;
  /** Changes the view and calls each listener. */
  change(values: Partial<HandWrittenViewValues>): void;
};

/**
 * Makes a runtime whose view a spec fills by hand.
 *
 * @param first - The first state. With no `surfaces` nothing is on the screen.
 * @param onStart - Runs in `start()`, for example to change the view or to throw.
 * @returns The runtime, with a record of the calls.
 */
export function handWrittenRuntime(
  first: Partial<HandWrittenViewValues> = {},
  onStart: () => void = () => undefined,
): HandWrittenRuntime {
  let values: HandWrittenViewValues = {
    surfaces: [],
    localization: undefined,
    leaveQuestion: null,
    documentTitle: undefined,
    messages: [],
    addresses: [],
    ...first,
  };
  const listeners = new Set<() => void>();
  const calls: string[] = [];
  const events: HandWrittenRuntime['events'] = [];
  const change: HandWrittenRuntime['change'] = (changed) => {
    values = { ...values, ...changed };
    [...listeners].forEach((listener) => listener());
  };
  const view: AppRuntimeView = {
    subscribe(listener) {
      // An object of its own, so that one function can subscribe two times.
      const entry = () => listener();
      calls.push('subscribe');
      listeners.add(entry);
      return () => {
        if (listeners.delete(entry)) {
          calls.push('unsubscribe');
        }
      };
    },
    surfaces: () => values.surfaces,
    get localization() {
      return values.localization;
    },
    documentTitle: () => values.documentTitle,
    messages: () => values.messages,
    messagesTaken(ids) {
      calls.push(`taken ${ids.join(' ')}`);
      change({ messages: values.messages.filter(({ id }) => !ids.includes(id)) });
    },
    leaveQuestion: () => values.leaveQuestion,
    answerLeave: (answer) => calls.push(`answer ${answer}`),
    closeDialog: () => calls.push('closeDialog'),
    handleFormEvent(surfaceKey, event) {
      events.push({ surfaceKey, event });
    },
    handleFormSubmit: (surfaceKey) => calls.push(`submit ${surfaceKey}`),
    openAddress(address) {
      calls.push(`open ${address}`);
      return values.addresses.includes(address);
    },
  };
  return {
    view,
    start() {
      calls.push('start');
      onStart();
    },
    stop: () => calls.push('stop'),
    calls,
    events,
    listenerCount: () => listeners.size,
    change,
  };
}

/**
 * Makes a page or dialog for {@link handWrittenRuntime}, with a started store.
 *
 * @param form - The widgets of the page.
 * @param values - What is different from a page with the id and the key `page` and no error.
 * @param data - The data of the form.
 * @returns The page or dialog.
 */
export function handWrittenSurface(
  form: readonly object[] = [],
  values: Partial<AppSurfaceView> = {},
  data: State['data'] = {},
): AppSurfaceView {
  return {
    id: 'page',
    kind: 'page',
    key: 'page',
    store: startedStore(form, values.id ?? 'page', data),
    health: { status: 'ok' },
    focusHeading: false,
    ...values,
  };
}

const acceptsEachValue = {
  '~standard': { version: 1, vendor: 'spec', validate: (value: unknown) => ({ value }) },
} as const;

function startedStore(form: readonly object[], formName: string, data: State['data']): FormStore {
  const context = new FormContext<never>();
  context.initialize({}, [], () => acceptsEachValue, 'eager', {}, undefined, {});
  context.store.dispatch({ type: 'SET_DATA', payload: { data } });
  context.store.dispatch({ type: 'INITIALIZE', payload: { formDef: { form }, formName } });
  return context.store;
}
