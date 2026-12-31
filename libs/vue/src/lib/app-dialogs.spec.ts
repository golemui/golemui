// @vitest-environment jsdom
import type { AppRuntime, AppRuntimeOptions } from '@golemui/apps/runtime';
import {
  type FormHealth,
  identityTranslator,
  preloadFormWidgets,
  type WithWidget,
} from '@golemui/core';
import {
  type App,
  type Component,
  createApp,
  createSSRApp,
  h,
  KeepAlive,
  nextTick,
  ref,
  shallowRef,
  type VNodeChild,
} from 'vue';
import { renderToString } from 'vue/server-renderer';
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  appRuntime,
  appWidgetLoaders,
  shownMessages,
  switchingTranslator,
  TestApp,
} from './app.fixture';
import type { WidgetSetAppProps } from './AppComponent.types';
import {
  type ActionComposableOutput,
  composableOutputs,
  lastComposableOutput,
} from './ssr.fixture';

/**
 * The dialogs of the component that shows a running app, and the elements beside the page. The browser
 * tests of `@golemui/ui-testing` check them with real dialogs.
 *
 * Run: npx vitest run --config libs/vue/vite.config.ts src/lib/app-dialogs.spec.ts
 */

let container: HTMLDivElement;
let app: App | undefined;
let runtime: AppRuntime;
let consoleError: ReturnType<typeof vi.spyOn>;
let consoleWarn: ReturnType<typeof vi.spyOn>;

const query = <E extends Element = HTMLElement>(selector: string) =>
  container.querySelector<E>(selector);
const dialogs = () => [...container.querySelectorAll('dialog')];
const question = () => query('dialog.question');
const surfaceOf = (kind: 'page' | 'dialog') => query(`.gui-app-surface[data-kind="${kind}"]`);
const messagesElement = () => query('.gui-app-messages');
const titlesOfDialogs = () => dialogs().map((dialog) => dialog.querySelector('h2')?.textContent);

/** Waits for the work of the runtime and for the draws. */
const settle = async () => {
  await nextTick();
  await runtime.idle();
  await nextTick();
  await nextTick();
};

const mountHost = async (render: () => VNodeChild) => {
  app = createApp({ render });
  app.mount(container);
  await settle();
};

const unmount = () => {
  app?.unmount();
  app = undefined;
};

const show = (options: Partial<AppRuntimeOptions> = {}, props: Partial<WidgetSetAppProps> = {}) => {
  runtime = appRuntime(options);
  return mountHost(() => h(TestApp, { runtime, ...props }));
};

const click = async (selector: string) => {
  const button = query(selector);
  expect(button, selector).not.toBeNull();
  button?.click();
  await settle();
};

/** Clicks the button of a handler. The stub button has no listener, so its composable sends it. */
const run = async (handler: string) => {
  lastComposableOutput<ActionComposableOutput>(handler).onClick();
  await settle();
};

const typeName = async (name: string) => {
  runtime.view
    .surfaces()[0]
    .store.dispatch({ type: 'SET_WIDGET_DATA', payload: { path: 'name', data: name } });
  await settle();
};

const setHealth = async (index: number, formHealth: FormHealth) => {
  runtime.view
    .surfaces()
    [index].store.dispatch({ type: 'SET_FORM_HEALTH', payload: { formHealth } });
  await settle();
};

const Rule: Component<WithWidget> = () => h('hr');

beforeAll(async () => {
  await preloadFormWidgets({ widgetLoaders: appWidgetLoaders });
});

beforeEach(() => {
  consoleError = vi.spyOn(console, 'error').mockImplementation(() => undefined);
  consoleWarn = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
  container = document.createElement('div');
  document.body.append(container);
  shownMessages.length = 0;
  composableOutputs.length = 0;
  // jsdom has no methods for a native dialog.
  HTMLDialogElement.prototype.close = function () {
    this.open = false;
  };
});

afterEach(() => {
  unmount();
  container.remove();
  runtime.dispose();
  // Vue writes a warning for a wrong prop, a wrong hydration, or an attribute with no element.
  const warnings = consoleWarn.mock.calls;
  vi.restoreAllMocks();
  expect(warnings).toEqual([]);
});

describe('a dialog of an app', () => {
  it('stands beside the page, with a title, an id and a form of its own', async () => {
    await show();
    await run('rename');

    const [dialog] = dialogs();
    expect(dialogs()).toHaveLength(1);
    expect(dialog.closest('.gui-app-surface')).toBeNull();
    expect(dialog.getAttribute('aria-labelledby')).toBe('gui-app-title-crm-rename');
    expect(dialog.querySelector('#gui-app-title-crm-rename')?.textContent).toBe('Rename Ada');
    expect(dialog.contains(surfaceOf('dialog'))).toBe(true);
    expect(dialog.querySelector('#newName')).not.toBeNull();
    expect(surfaceOf('page')?.querySelector('#name')).not.toBeNull();
  });

  it('has its id as the title when it has no title', async () => {
    await show();
    await run('about');

    expect(titlesOfDialogs()).toEqual(['about']);
  });

  it('leaves when the runtime closes it, and when the user closes it', async () => {
    await show();
    const page = surfaceOf('page');
    await run('rename');
    await run('finish');
    expect(dialogs()).toHaveLength(0);
    expect(runtime.view.surfaces()).toHaveLength(1);

    await run('rename');
    await click('.close');
    expect(dialogs()).toHaveLength(0);
    expect(runtime.view.surfaces()).toHaveLength(1);
    expect(surfaceOf('page')).toBe(page);
  });

  it('gets new elements for each opening, also when another dialog takes its place', async () => {
    await show();
    await run('rename');
    const [first] = dialogs();

    await run('finish');
    await run('rename');
    const [second] = dialogs();
    expect(second).not.toBe(first);

    await run('about');
    expect(titlesOfDialogs()).toEqual(['about']);
    expect(dialogs()[0]).not.toBe(second);
  });

  it('does not close the next dialog with its late close event', async () => {
    await show();
    await run('rename');
    const close = query('.close');
    const endClicks = runtime.view.subscribe(() => {
      // The runtime has the next dialog, and Vue has not drawn it.
      if (runtime.view.surfaces()[1]?.id === 'about') {
        close?.click();
      }
    });

    await run('about');
    endClicks();

    expect(titlesOfDialogs()).toEqual(['about']);
    expect(runtime.view.surfaces()).toHaveLength(2);
  });

  it('waits for the code of its own widgets, and the page stays', async () => {
    let load!: (component: Component<WithWidget>) => void;
    const code = new Promise<Component<WithWidget>>((resolve) => (load = resolve));
    await show({}, { customWidgetLoaders: { 'acme-widget': () => code } });
    const page = surfaceOf('page');

    await run('late');
    expect(titlesOfDialogs()).toEqual(['Late']);
    expect(surfaceOf('dialog')).toBeNull();

    load(Rule);
    await vi.waitFor(() => expect(surfaceOf('dialog')?.querySelector('hr')).not.toBeNull());
    expect(surfaceOf('page')).toBe(page);
  });

  it('has an error view of its own, and the page works', async () => {
    await show({}, { errorView: () => h('p', { class: 'own' }, 'Broken') });
    await run('about');

    await setHealth(1, { status: 'errored', message: 'Token 42', code: 20 });

    expect(container.querySelectorAll('.own')).toHaveLength(1);
    expect(query('.own ~ .gui-app-surface')).toBe(surfaceOf('dialog'));
    expect(surfaceOf('dialog')?.hidden).toBe(true);
    expect(surfaceOf('page')?.hidden).toBe(false);
  });

  it('has a button that closes it only while it has an error', async () => {
    await show();
    await run('about');
    await setHealth(0, { status: 'errored', message: 'Token 42', code: 20 });
    expect(query('.gui-app-close')).toBeNull();

    await setHealth(1, { status: 'errored', message: 'Token 42', code: 20 });
    expect(container.querySelectorAll('.gui-app-close')).toHaveLength(1);
    expect(dialogs()[0].querySelector('.gui-app-close')?.textContent).toBe('Close');

    await click('.gui-app-close');
    expect(dialogs()).toHaveLength(0);
    expect(runtime.view.surfaces()).toHaveLength(1);
  });

  it('has new elements after KeepAlive, because a dialog that left the document is not modal any more', async () => {
    runtime = appRuntime();
    const isShown = ref(true);
    await mountHost(() =>
      h(KeepAlive, null, () => (isShown.value ? h(TestApp, { runtime }) : h('p'))),
    );
    const page = surfaceOf('page');
    await run('rename');
    const [first] = dialogs();

    isShown.value = false;
    await settle();
    expect(runtime.view.surfaces()).toHaveLength(2);
    isShown.value = true;
    await settle();

    expect(titlesOfDialogs()).toEqual(['Rename Ada']);
    expect(dialogs()[0]).not.toBe(first);
    expect(surfaceOf('page')).toBe(page);
  });
});

describe('a dialog of an app that nobody sees', () => {
  let isVisible: boolean;
  const observers = new Set<() => void>();
  const changeSize = async (visible: boolean) => {
    isVisible = visible;
    observers.forEach((onResize) => onResize());
    await settle();
  };

  beforeEach(() => {
    isVisible = true;
    // jsdom has no layout, so it has neither of these.
    Element.prototype.checkVisibility = () => isVisible;
    vi.stubGlobal(
      'ResizeObserver',
      class {
        constructor(private readonly onResize: () => void) {}
        observe = () => observers.add(this.onResize);
        disconnect = () => observers.delete(this.onResize);
      },
    );
  });
  afterEach(() => {
    vi.unstubAllGlobals();
    delete (Element.prototype as Partial<Element>).checkVisibility;
  });

  it('waits until the app is visible, because a modal dialog blocks the web page', async () => {
    await show();
    expect(observers.size).toBe(0);
    isVisible = false;
    const drawnDialogs: Node[] = [];
    const observer = new MutationObserver((records) =>
      drawnDialogs.push(
        ...records
          .flatMap(({ addedNodes }) => [...addedNodes])
          .filter((node) => node instanceof Element && node.matches('.gui-app-dialogs')),
      ),
    );
    observer.observe(container, { childList: true, subtree: true });

    await run('rename');
    expect(drawnDialogs).toHaveLength(0);
    expect(runtime.view.surfaces()).toHaveLength(2);
    await changeSize(true);
    expect(titlesOfDialogs()).toEqual(['Rename Ada']);
    observer.disconnect();

    await changeSize(false);
    expect(dialogs()).toHaveLength(0);
    await changeSize(true);
    await run('finish');
    expect(dialogs()).toHaveLength(0);
    expect(observers.size).toBe(0);
  });

  it('waits with the question about unsaved changes too, and observes nothing after the end', async () => {
    await show();
    await typeName('Grace');
    isVisible = false;

    await run('orders');
    expect(question()).toBeNull();
    expect(runtime.view.leaveQuestion()).not.toBeNull();
    expect(observers.size).toBe(1);

    unmount();
    expect(observers.size).toBe(0);
  });
});

describe('the question about unsaved changes', () => {
  const ask = async () => {
    await show();
    await typeName('Grace');
    await run('orders');
  };

  it('has the texts of the component, and "Stay" keeps the page', async () => {
    await ask();
    expect(question()?.getAttribute('aria-labelledby')).toBe('gui-app-leave-crm-customer');
    expect(question()?.querySelector('h2')?.textContent).toBe('Leave this page?');

    await click('.stay');

    expect(question()).toBeNull();
    expect(runtime.view.surfaces()[0].id).toBe('customer');
  });

  it('opens the next page with "Leave"', async () => {
    await ask();

    await click('.leave');

    expect(question()).toBeNull();
    expect(runtime.view.surfaces()[0].id).toBe('orders');
    expect(query('#search')).not.toBeNull();
  });

  it('gets new elements for another question, and the late answer of the old one does nothing', async () => {
    runtime = appRuntime();
    let asked = { page: 'customer' };
    const answerLeave = vi.fn();
    const view = { ...runtime.view, leaveQuestion: () => asked, answerLeave };
    await mountHost(() => h(TestApp, { runtime: { ...runtime, view } }));
    const first = question();
    const leaveFirst = first?.querySelector<HTMLElement>('.leave');

    asked = { page: 'customer' };
    leaveFirst?.click();
    // The component reads the question of now after each change of the runtime.
    await setHealth(0, { status: 'errored', message: 'Offline', code: 1000 });

    expect(question()).not.toBeNull();
    expect(question()).not.toBe(first);
    expect(answerLeave).not.toHaveBeenCalled();

    await click('.stay');
    expect(answerLeave.mock.calls).toEqual([['stay']]);
  });

  it('leaves with the component after dispose(), and throws nothing', async () => {
    await ask();

    runtime.dispose();
    await click('.leave');
    unmount();

    expect(container.childElementCount).toBe(0);
    expect(consoleError).not.toHaveBeenCalled();
  });
});

describe('the elements beside the page', () => {
  it('keep what other code added after a navigation', async () => {
    await show();
    const toaster = document.createElement('div');
    messagesElement()?.append(toaster);

    await run('orders');

    expect(query('#search')).not.toBeNull();
    expect(toaster.isConnected).toBe(true);
    expect(surfaceOf('page')?.compareDocumentPosition(toaster)).toBe(
      Node.DOCUMENT_POSITION_FOLLOWING,
    );
  });

  it('are new for another runtime, so the messages of the old one are gone', async () => {
    const first = appRuntime();
    runtime = first;
    const shown = shallowRef(first);
    await mountHost(() => h(TestApp, { runtime: shown.value }));
    const toaster = document.createElement('div');
    messagesElement()?.append(toaster);

    runtime = appRuntime();
    shown.value = runtime;
    await settle();

    expect(toaster.isConnected).toBe(false);
    expect(container.querySelectorAll('.gui-app-messages')).toHaveLength(1);
    expect(container.querySelectorAll('[role="status"]')).toHaveLength(1);
    first.dispose();
  });

  it('have the direction of the language, and none with no translator', async () => {
    await show({ localization: identityTranslator('ar') });
    await run('about');
    expect(messagesElement()?.getAttribute('dir')).toBe('rtl');
    expect(query('.gui-app-dialogs')?.getAttribute('dir')).toBe('rtl');
    unmount();
    runtime.dispose();

    await show();
    expect(messagesElement()?.hasAttribute('dir')).toBe(false);
    expect(query('.gui-app-dialogs')).toBeNull();
  });

  it('follow a new language that has no texts for the component', async () => {
    const { localization, change } = switchingTranslator();
    await show({ localization });
    expect(messagesElement()?.getAttribute('dir')).toBe('ltr');

    change('ar');
    await settle();

    expect(messagesElement()?.getAttribute('dir')).toBe('rtl');
  });
});

it('shows a message with the widget set, and writes the title of the document', async () => {
  document.title = 'Shop';
  await show();
  expect(document.title).toBe('Customer');

  await run('greet');
  expect(shownMessages.map(({ level, text }) => [level, text])).toEqual([['success', 'Hello']]);

  await run('orders');
  expect(document.title).toBe('Orders');
  unmount();
  expect(document.title).toBe('Shop');
});

it('draws no dialog in a server render, and the browser draws it after it takes the page', async () => {
  await show();
  await run('rename');
  unmount();
  const hostApp = () => createSSRApp(TestApp, { runtime });

  container.innerHTML = await renderToString(hostApp());
  expect(surfaceOf('page')).not.toBeNull();
  expect(dialogs()).toHaveLength(0);
  const page = surfaceOf('page');

  app = hostApp();
  app.mount(container);
  await settle();
  expect(surfaceOf('page')).toBe(page);
  expect(titlesOfDialogs()).toEqual(['Rename Ada']);
  expect(consoleError).not.toHaveBeenCalled();
});
