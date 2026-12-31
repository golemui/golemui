/* eslint-disable vue/one-component-per-file -- this fixture file defines the two dialogs of the test component. */
import type { AppCatalog } from '@golemui/apps';
import type { AppTexts, GuiAppRuntime } from '@golemui/apps/internals';
import {
  type AppMessage,
  type AppRuntime,
  type AppRuntimeOptions,
  createAppRuntime,
  createPageRuntime,
  type PageRuntime,
  type PageRuntimeOptions,
} from '@golemui/apps/runtime';
import type { I18nTranslator } from '@golemui/core';
import { defineComponent, h, type PropType } from 'vue';
import { createAppComponent } from './createAppComponent.js';
import { noopValidators, stubWidgetLoaders } from './ssr.fixture.js';

/** The code of each widget of the test pages. It loads with no wait after `preloadFormWidgets`. */
export const appWidgetLoaders = { ...stubWidgetLoaders, grid: stubWidgetLoaders.flex };

/** The messages that the component of the specs showed, the oldest first. Clear it between specs. */
export const shownMessages: AppMessage[] = [];

/** The component of the specs, with the stub widgets of this package. */
export const TestApp = createAppComponent({
  widgetLoaders: appWidgetLoaders,
  validators: () => noopValidators,
  dialog: defineComponent({
    name: 'StubDialog',
    props: { titleId: { type: String, required: true }, title: { type: String, required: true } },
    emits: ['close'],
    setup: (props, { emit, slots }) => {
      return () =>
        h('dialog', { open: true, 'aria-labelledby': props.titleId }, [
          h('h2', { id: props.titleId }, props.title),
          slots['default']?.(),
          h('button', { class: 'close', onClick: () => emit('close') }),
        ]);
    },
  }),
  leaveDialog: defineComponent({
    name: 'StubLeaveDialog',
    props: {
      titleId: { type: String, required: true },
      texts: { type: Object as PropType<AppTexts>, required: true },
    },
    emits: ['answer'],
    setup: (props, { emit }) => {
      const button = (answer: 'leave' | 'stay') =>
        h('button', { class: answer, onClick: () => emit('answer', answer) }, props.texts[answer]);
      return () =>
        h('dialog', { open: true, class: 'question', 'aria-labelledby': props.titleId }, [
          h('h2', { id: props.titleId }, props.texts.leaveTitle),
          button('stay'),
          button('leave'),
        ]);
    },
  }),
  showMessage: (_root, message, take) => {
    if (take()) {
      shownMessages.push(message);
    }
  },
});

const catalog: AppCatalog = {
  textinput: { kind: 'input', events: ['load', 'change', 'blur'] },
  button: { kind: 'action', events: ['click'] },
  text: { kind: 'display', events: [] },
  'acme-widget': { kind: 'display', events: [] },
};

/**
 * Makes a translator with a language that a spec changes.
 *
 * @param texts - The texts by language and key. A key with no text gives the default text.
 * @returns The translator, and the function that changes its language.
 */
export function switchingTranslator(texts: { [lang: string]: { [key: string]: string } } = {}): {
  localization: I18nTranslator;
  change(lang: string): void;
} {
  let lang = 'en';
  const listeners = new Set<(lang: string) => void>();
  return {
    localization: {
      get lang() {
        return lang;
      },
      translate: (key, _params, defaultValue) => texts[lang]?.[key] ?? defaultValue ?? key,
      subscribe(listener) {
        listeners.add(listener);
        return () => listeners.delete(listener);
      },
    },
    change(next) {
      lang = next;
      listeners.forEach((listener) => listener(lang));
    },
  };
}

/** A page with an input for a name, a text that reads it, and a submit button. */
export const pageBody = [
  { kind: 'input', type: 'textinput', uid: 'name', path: 'name', label: 'Name' },
  { kind: 'display', type: 'text', uid: 'greeting', props: { text: 'Hello {{ $form.name }}' } },
  { kind: 'action', type: 'button', uid: 'save', label: 'Save', actionType: 'submit' },
];

/** A page runtime that records the calls of the component. */
export type RecordedRuntime = GuiAppRuntime & {
  readonly page: PageRuntime;
  /** Each `subscribe`, `unsubscribe`, `start` and `stop`, the oldest first. */
  readonly calls: string[];
};

/**
 * Creates a page runtime and records what the component calls.
 *
 * @param body - The widgets of the page.
 * @param options - The options of the runtime that are different from the default.
 * @param onStart - Runs in `start()`, before the real start.
 * @returns The runtime, with a record of the calls.
 */
export function recordedRuntime(
  body: unknown = pageBody,
  options: Partial<PageRuntimeOptions> = {},
  onStart: () => void = () => undefined,
): RecordedRuntime {
  const page = createPageRuntime(body, {
    catalog,
    name: 'signup',
    validator: noopValidators,
    ...options,
  });
  const calls: string[] = [];
  return {
    page,
    calls,
    start() {
      calls.push('start');
      onStart();
      page.start();
    },
    stop() {
      calls.push('stop');
      page.stop();
    },
    view: {
      ...page.view,
      subscribe(listener) {
        calls.push('subscribe');
        const end = page.view.subscribe(listener);
        return () => {
          calls.push('unsubscribe');
          end();
        };
      },
    },
  };
}

/** The starts and the stops of a recorded runtime, without its subscriptions. */
export const startsAndStops = ({ calls }: RecordedRuntime) =>
  calls.filter((call) => call === 'start' || call === 'stop');

/** How many subscriptions of a recorded runtime nobody ended. */
export const openSubscriptions = ({ calls }: RecordedRuntime) =>
  calls.filter((call) => call === 'subscribe').length -
  calls.filter((call) => call === 'unsubscribe').length;

const input = (path: string) => ({ kind: 'input', type: 'textinput', uid: path, path });
const buttonOf = (handler: string) => ({
  kind: 'action',
  type: 'button',
  uid: handler,
  label: handler,
  on: { click: `handlers.${handler}` },
});
const openDialog = (dialog: string) => ({ effect: 'openDialog', dialog: `dialogs.${dialog}` });

/** An app with two pages and three dialogs. The page `customer` asks about unsaved changes. */
const appDocument = {
  formatVersion: 1,
  start: 'pages.customer',
  sources: { customer: { request: 'requests.customer', auto: true } },
  handlers: {
    rename: [{ ...openDialog('rename'), context: { name: '{{ $event.data.name }}' } }],
    about: [openDialog('about')],
    late: [openDialog('late')],
    finish: [{ effect: 'closeDialog' }],
    orders: [{ effect: 'navigate', page: 'pages.orders' }],
    greet: [{ effect: 'toast', level: 'success', text: 'Hello' }],
  },
  pages: {
    customer: {
      path: '/customer',
      title: 'Customer',
      uses: ['sources.customer'],
      draft: { from: 'sources.customer' },
      body: [input('name'), ...['rename', 'about', 'late', 'orders', 'greet'].map(buttonOf)],
    },
    orders: { path: '/orders', title: 'Orders', body: [input('search')] },
  },
  dialogs: {
    rename: {
      title: 'Rename {{ $dialog.name }}',
      body: [input('newName'), ...['about', 'finish'].map(buttonOf)],
    },
    about: { body: [{ kind: 'display', type: 'text', uid: 'version', props: { text: 'V1' } }] },
    late: { title: 'Late', body: [{ kind: 'display', type: 'acme-widget', uid: 'late' }] },
  },
};

/**
 * Creates the runtime of an app with the widgets of the specs.
 *
 * @param options - The options that are different from the default.
 * @returns The runtime.
 */
export const appRuntime = (options: Partial<AppRuntimeOptions> = {}): AppRuntime =>
  createAppRuntime(appDocument, {
    catalog,
    name: 'crm',
    validator: noopValidators,
    requests: { customer: { readOnly: true, run: async () => ({ name: 'Ada' }) } },
    ...options,
  });
