import type { AppCatalogEntry } from '@golemui/apps';
import type { GuiAppRuntime } from '@golemui/apps/internals';
import {
  type AppRuntime,
  createAppRuntime,
  createMemoryRouter,
  createPageRuntime,
  type PageRuntime,
} from '@golemui/apps/runtime';
import type { FormStore } from '@golemui/core/internals';
import {
  type AppMountOptions,
  type AppTestHost,
  BADGE_TYPE,
  type MountedApp,
} from './app-test-host';
import { APP_NAME, type AppJson } from './customers-app';

/** A widget as a page body has it in JSON. */
export type WidgetJson = Record<string, unknown>;

type PageOptions = Partial<Parameters<typeof createPageRuntime>[1]>;
type AppOptions = Partial<Parameters<typeof createAppRuntime>[1]> & {
  /** The first address in the memory of the app. With another `router`, it has no effect. */
  address?: string;
};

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

/**
 * Makes a load of the badge that fails two times. The page or dialog of the badge shows after the
 * first failure, and the second one draws it again.
 *
 * @returns `loadBadge` is the option of the mount. `failAgain` is the second failure, which the
 * runtime waits for.
 */
export const badgeLoadThatFailsTwice = () => {
  const error = new Error('The code did not arrive');
  let calls = 0;
  let failAgain!: () => void;
  return {
    async loadBadge() {
      calls += 1;
      if (calls === 1) {
        throw error;
      }
      if (calls === 2) {
        await new Promise<void>((_resolve, reject) => (failAgain = () => reject(error)));
      }
    },
    failAgain: () => failAgain(),
  };
};

/** What the tests of one suite use. */
export type PageTools = {
  /** Creates the runtime of a page body with the widget set of the host and {@link BADGE_TYPE}. */
  runtime(body: readonly WidgetJson[], options?: PageOptions): PageRuntime;
  /** Creates the runtime of an app, with the same widgets. */
  app(document: AppJson, options?: AppOptions): AppRuntime;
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
  let appRuntimes: AppRuntime[] = [];
  const catalog = { ...host.catalog, [BADGE_TYPE]: badgeEntry };

  afterEach(() => {
    mountedApps.forEach((app) => app.unmount());
    addedElements.forEach((element) => element.remove());
    // A load that is still open must not reach the next test.
    appRuntimes.forEach((runtime) => runtime.dispose());
    mountedApps = [];
    addedElements = [];
    appRuntimes = [];
  });

  return {
    runtime: (body, options = {}) =>
      createPageRuntime(body, {
        name: PAGE_NAME,
        catalog,
        validator: host.validator,
        ...options,
      }),
    app(document, { address = '/customers', ...options } = {}) {
      const runtime = createAppRuntime(document, {
        name: APP_NAME,
        catalog,
        validator: host.validator,
        router: createMemoryRouter(address),
        ...options,
      });
      appRuntimes.push(runtime);
      return runtime;
    },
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
 * Gives the store of the page, or of the open dialog.
 *
 * @param runtime - The runtime of the page.
 * @param kind - The kind of the surface.
 * @returns The store.
 */
export const storeOf = (
  runtime: Pick<GuiAppRuntime, 'view'>,
  kind: 'page' | 'dialog' = 'page',
): FormStore => {
  const surface = runtime.view.surfaces().find((shown) => shown.kind === kind);
  if (surface === undefined) {
    throw new Error(`The runtime shows no ${kind}.`);
  }
  return surface.store;
};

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
 * Finds a button.
 *
 * @param uid - The uid of the button.
 * @param app - The component to search in. With none, the complete page.
 * @returns The element, as Cypress finds it.
 */
export const button = (uid: string, app?: MountedApp) => part(`[data-cy="${uid}_button"]`, app);

/**
 * Finds the button that submits the page.
 *
 * @param app - The component to search in. With none, the complete page.
 * @returns The element, as Cypress finds it.
 */
export const save = (app?: MountedApp) => button('save', app);

/**
 * Presses Escape as the user does. A browser closes a dialog only after a real key, and Chrome
 * needs the Windows key code for it, which `cy.press` does not send.
 */
export const pressEscape = () => {
  if (!Cypress.isBrowser({ family: 'chromium' })) {
    cy.press(Cypress.Keyboard.Keys.ESC);
    return;
  }
  const key = { key: 'Escape', code: 'Escape', windowsVirtualKeyCode: 27 };
  const send = (type: string) =>
    Cypress.automation('remote:debugger:protocol', {
      command: 'Input.dispatchKeyEvent',
      params: { type, ...key },
    });
  cy.then(async () => {
    await send('rawKeyDown');
    await send('keyUp');
  });
};

/**
 * Checks that an element has the focus. It waits, because a component can move the focus later.
 *
 * @param selector - The CSS selector of the element.
 * @param text - A text that the element must have.
 */
export const expectFocus = (selector: string, text = '') => {
  cy.document().should((document) => {
    const focused = document.activeElement;
    const found = `${focused?.localName}#${focused?.id} "${focused?.textContent?.trim()}"`;
    expect(focused?.matches(selector), `${selector} has the focus, not ${found}`).to.equal(true);
    expect(focused?.textContent).to.include(text);
  });
};

/**
 * Looks at the page after each task that changed it. So a state that stands only between two draws
 * of one task is not in the list.
 *
 * @param look - Reads what the test compares.
 * @returns `end` looks one last time and gives what it read, the first look first.
 */
export const recordPage = <Look>(look: () => Look): { end(): Look[] } => {
  const looks: Look[] = [];
  const { port1, port2 } = new MessageChannel();
  port1.onmessage = () => looks.push(look());
  const observer = new MutationObserver(() => port2.postMessage(null));
  observer.observe(document.body, {
    subtree: true,
    childList: true,
    characterData: true,
    attributes: true,
  });
  const stop = () => {
    observer.disconnect();
    port1.close();
  };
  // A test that fails does not call `end`.
  Cypress.once('test:after:run', stop);
  return {
    end() {
      stop();
      // The look at the last change is possibly still a task that waits.
      looks.push(look());
      return looks;
    },
  };
};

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
