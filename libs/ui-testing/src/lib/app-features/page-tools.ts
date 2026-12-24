import type { AppCatalogEntry } from '@golemui/apps';
import type { GuiAppRuntime } from '@golemui/apps/internals';
import { createPageRuntime, type PageRuntime } from '@golemui/apps/runtime';
import type { FormStore } from '@golemui/core/internals';
import {
  type AppMountOptions,
  type AppTestHost,
  BADGE_TYPE,
  type MountedApp,
} from './app-test-host';

/** A widget as a page body has it in JSON. */
export type WidgetJson = Record<string, unknown>;

type PageOptions = Partial<Parameters<typeof createPageRuntime>[1]>;

/** The name of the page of {@link PageTools.runtime}, which is the start of each DOM id. */
export const PAGE_NAME = 'page';

const badgeEntry: AppCatalogEntry = {
  kind: 'display',
  events: [],
  props: { text: { type: 'string' } },
  required: ['text'],
};

export const nameInput: WidgetJson = {
  uid: 'name',
  kind: 'input',
  type: 'textinput',
  path: 'name',
  label: 'Name',
  validator: { type: 'string', required: true },
};

export const saveButton: WidgetJson = {
  uid: 'save',
  kind: 'action',
  type: 'button',
  label: 'Save',
  actionType: 'submit',
};

/**
 * Makes a widget that shows a text.
 *
 * @param uid - The uid of the widget.
 * @param text - The text. It can have expressions.
 * @returns The widget for a page body.
 */
export const textOf = (uid: string, text: string): WidgetJson => ({
  uid,
  kind: 'display',
  type: 'typography',
  props: { text },
});

/**
 * Makes a widget of the type {@link BADGE_TYPE}, with the uid `badge`.
 *
 * @param text - The text of the badge.
 * @returns The widget for a page body.
 */
export const badgeOf = (text: string): WidgetJson => ({
  uid: 'badge',
  kind: 'display',
  type: BADGE_TYPE,
  props: { text },
});

/** What the tests of one suite use. */
export type PageTools = {
  /** Creates the runtime of a page body with the widget set of the host and {@link BADGE_TYPE}. */
  runtime(body: readonly WidgetJson[], options?: PageOptions): PageRuntime;
  /** Mounts the component. Two calls show two components beside each other. */
  mount(options: AppMountOptions): Cypress.Chainable<MountedApp>;
  /** Adds an empty element at the end of the page. */
  addElement(): HTMLElement;
};

/**
 * Creates the tools for the tests of one `describe`. After each test, they unmount each component
 * that is still there and remove each added element.
 *
 * @param host - What the package of the framework gives.
 * @returns The tools.
 */
export const createPageTools = (host: AppTestHost): PageTools => {
  let mountedApps: MountedApp[] = [];
  let addedElements: HTMLElement[] = [];

  afterEach(() => {
    mountedApps.forEach((app) => app.unmount());
    addedElements.forEach((element) => element.remove());
    mountedApps = [];
    addedElements = [];
  });

  return {
    runtime: (body, options = {}) =>
      createPageRuntime(body, {
        name: PAGE_NAME,
        catalog: { ...host.catalog, [BADGE_TYPE]: badgeEntry },
        validator: host.validator,
        ...options,
      }),
    mount: (options) =>
      host.mount(options).then((app) => {
        const trackedApp: MountedApp = {
          root: () => app.root(),
          show: (next) => app.show(next),
          move: (parent) => app.move(parent),
          unmount() {
            mountedApps = mountedApps.filter((mounted) => mounted !== trackedApp);
            app.unmount();
          },
        };
        mountedApps.push(trackedApp);
        return trackedApp;
      }),
    addElement() {
      const element = document.createElement('div');
      document.body.appendChild(element);
      addedElements.push(element);
      return element;
    },
  };
};

/**
 * Gives the store of the page.
 *
 * @param runtime - The runtime of the page.
 * @returns The store.
 */
export const storeOf = (runtime: PageRuntime): FormStore => runtime.view.surfaces()[0].store;

/**
 * Records each `start()` and `stop()` of a runtime.
 *
 * @param runtime - The runtime.
 * @param calls - The list that gets each call.
 * @param name - The name of the runtime in the list.
 * @returns A runtime that records the call and gives it to the first one.
 */
export const recordLife = (
  runtime: PageRuntime,
  calls: string[],
  name = PAGE_NAME,
): GuiAppRuntime => ({
  view: runtime.view,
  start() {
    calls.push(`start ${name}`);
    runtime.start();
  },
  stop() {
    calls.push(`stop ${name}`);
    runtime.stop();
  },
});

/**
 * Finds the text field of an input.
 *
 * @param uid - The uid of the input.
 * @param app - The component to search in. With none, the complete page.
 * @returns The element, as Cypress finds it.
 */
export const field = (uid: string, app?: MountedApp) => part(`[data-cy="${uid}_textinput"]`, app);

/**
 * Finds the errors below an input.
 *
 * @param uid - The uid of the input.
 * @param app - The component to search in. With none, the complete page.
 * @returns The element, as Cypress finds it.
 */
export const errorsOf = (uid: string, app?: MountedApp) =>
  part(`[data-cy="${uid}_validator-errors"]`, app);

/**
 * Finds the button that submits the page.
 *
 * @param app - The component to search in. With none, the complete page.
 * @returns The element, as Cypress finds it.
 */
export const save = (app?: MountedApp) => part('[data-cy="save_button"]', app);

const part = (selector: string, app?: MountedApp) =>
  app === undefined ? cy.get(selector) : cy.wrap(app.root(), { log: false }).find(selector);

/**
 * Finds elements with no wait.
 *
 * @param selector - The CSS selector.
 * @returns The elements that are in the page now.
 */
export const elementsNow = (selector: string): Element[] => [
  ...document.querySelectorAll(selector),
];

/** The class of the element in {@link htmlText}. */
export const INJECTED_CLASS = 'injected-element';

/**
 * A text with HTML. A component that writes it as HTML creates two elements.
 *
 * @param place - A word that says where the text stands.
 * @returns The text.
 */
export const htmlText = (place: string): string =>
  `<b class="${INJECTED_CLASS}">${place}</b><img src="data:," alt="" class="${INJECTED_CLASS}">`;
