// @vitest-environment jsdom
import type { AppRuntime, AppRuntimeOptions } from '@golemui/apps/runtime';
import {
  type FormHealth,
  identityTranslator,
  preloadFormWidgets,
  type WithWidget,
} from '@golemui/core';
import {
  act,
  type ComponentProps,
  type ComponentType,
  type ReactNode,
  StrictMode,
  Suspense,
} from 'react';
import { createRoot, hydrateRoot, type Root } from 'react-dom/client';
import { renderToString } from 'react-dom/server';
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  appRuntime,
  appWidgetLoaders,
  shownMessages,
  switchingTranslator,
  TestApp,
} from './app.fixture';
import { type ActionHookOutput, hookOutputs, lastHookOutput } from './ssr.fixture';

/**
 * The dialogs of the component that shows a running app, and the elements beside the page. The browser
 * tests of `@golemui/ui-testing` check them with real dialogs.
 *
 * Run: npx vitest run --config libs/react/vite.config.ts src/lib/app-dialogs.spec.tsx
 */

let container: HTMLDivElement;
let root: Root | undefined;
let runtime: AppRuntime;
let consoleError: ReturnType<typeof vi.spyOn>;

const query = <E extends Element = HTMLElement>(selector: string) =>
  container.querySelector<E>(selector);
const appRoot = () => query('.gui-app') as HTMLElement;
const dialogs = () => [...container.querySelectorAll('dialog')];
const question = () => query('dialog.question');
const surfaceOf = (kind: 'page' | 'dialog') => query(`.gui-app-surface[data-kind="${kind}"]`);
const messagesElement = () => query('.gui-app-messages');
const titlesOfDialogs = () => dialogs().map((dialog) => dialog.querySelector('h2')?.textContent);

/** Waits for the work of the runtime and for the draw. */
const settle = () => act(async () => runtime.idle());

const render = async (element: ReactNode) => {
  await act(async () => {
    root ??= createRoot(container);
    root.render(element);
  });
  await settle();
};

const show = (
  options: Partial<AppRuntimeOptions> = {},
  props: Partial<ComponentProps<typeof TestApp>> = {},
) => {
  runtime = appRuntime(options);
  return render(<TestApp runtime={runtime} {...props} />);
};

const click = async (selector: string) => {
  const button = query(selector);
  expect(button, selector).not.toBeNull();
  await act(async () => button?.click());
  await settle();
};

/** Clicks the button of a handler. The stub button has no listener, so its hook sends it. */
const run = async (handler: string) => {
  await act(async () => lastHookOutput<ActionHookOutput>(handler).onClick());
  await settle();
};

const typeName = (name: string) =>
  act(async () =>
    runtime.view
      .surfaces()[0]
      .store.dispatch({ type: 'SET_WIDGET_DATA', payload: { path: 'name', data: name } }),
  );

const setHealth = (index: number, formHealth: FormHealth) => {
  const { store } = runtime.view.surfaces()[index];
  return act(async () => store.dispatch({ type: 'SET_FORM_HEALTH', payload: { formHealth } }));
};

beforeAll(async () => {
  (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
  await preloadFormWidgets({ widgetLoaders: appWidgetLoaders });
});

beforeEach(() => {
  consoleError = vi.spyOn(console, 'error').mockImplementation(() => undefined);
  container = document.createElement('div');
  document.body.append(container);
  root = undefined;
  shownMessages.length = 0;
  hookOutputs.length = 0;
  // jsdom has no methods for a native dialog.
  HTMLDialogElement.prototype.close = function () {
    this.open = false;
  };
});

afterEach(async () => {
  await act(async () => root?.unmount());
  container.remove();
  runtime.dispose();
  vi.restoreAllMocks();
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

  it('waits for the code of its own widgets, and the page stays', async () => {
    let load!: (component: ComponentType<WithWidget>) => void;
    const code = new Promise<ComponentType<WithWidget>>((resolve) => (load = resolve));
    await show({}, { customWidgetLoaders: { 'acme-widget': () => code } });
    const page = surfaceOf('page');

    await run('late');
    expect(titlesOfDialogs()).toEqual(['Late']);
    expect(surfaceOf('dialog')).toBeNull();

    await act(async () => load(() => <hr />));
    await settle();
    expect(surfaceOf('dialog')?.querySelector('hr')).not.toBeNull();
    expect(surfaceOf('page')).toBe(page);
  });

  it('has an error view of its own, and the page works', async () => {
    await show({}, { errorView: () => <p className="own">Broken</p> });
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

  it('is open one time in strict mode', async () => {
    runtime = appRuntime();
    await render(
      <StrictMode>
        <TestApp runtime={runtime} />
      </StrictMode>,
    );

    await run('rename');
    expect(titlesOfDialogs()).toEqual(['Rename Ada']);

    await click('.close');
    expect(dialogs()).toHaveLength(0);
    expect(runtime.view.surfaces()).toHaveLength(1);
  });
});

describe('a dialog of an app that nobody sees', () => {
  let isVisible: boolean;
  const observers = new Set<() => void>();
  const changeSize = (visible: boolean) =>
    act(async () => {
      isVisible = visible;
      observers.forEach((onResize) => onResize());
    });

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

    await run('rename');
    expect(dialogs()).toHaveLength(0);
    expect(runtime.view.surfaces()).toHaveLength(2);
    await changeSize(true);
    expect(titlesOfDialogs()).toEqual(['Rename Ada']);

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

    await render(null);
    expect(observers.size).toBe(0);
  });

  it('closes while React hides the app, for example in a Suspense that waits, and opens again', async () => {
    let endWait!: () => void;
    let wait: Promise<void> | undefined;
    const Waiting = () => {
      if (wait) {
        throw wait;
      }
      return null;
    };
    runtime = appRuntime();
    const element = () => (
      <Suspense fallback={<i>Loading</i>}>
        <TestApp runtime={runtime} />
        <Waiting />
      </Suspense>
    );
    await render(element());
    await run('rename');
    const [first] = dialogs();

    wait = new Promise((resolve) => (endWait = resolve));
    await render(element());
    expect(query('i')).not.toBeNull();
    expect(first.open).toBe(false);
    // The dialog tells the component that it closed.
    await click('.close');
    expect(runtime.view.surfaces()).toHaveLength(2);

    wait = undefined;
    await act(async () => endWait());
    expect(query('i')).toBeNull();
    expect(titlesOfDialogs()).toEqual(['Rename Ada']);
    expect(dialogs()[0]).not.toBe(first);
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

  it('gets new elements for another question in one render', async () => {
    await ask();
    const first = question();

    await act(async () => {
      runtime.view.answerLeave('stay');
      await runtime.idle();
      lastHookOutput<ActionHookOutput>('orders').onClick();
      await runtime.idle();
    });

    expect(question()).not.toBeNull();
    expect(question()).not.toBe(first);
  });

  it('leaves with the component after dispose(), and throws nothing', async () => {
    await ask();

    runtime.dispose();
    await click('.leave');
    await render(null);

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
    await show();
    const toaster = document.createElement('div');
    messagesElement()?.append(toaster);
    const first = runtime;

    await show();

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
    runtime.dispose();

    await show();
    expect(messagesElement()?.hasAttribute('dir')).toBe(false);
    expect(query('.gui-app-dialogs')).toBeNull();
  });

  it('follow a new language that has no texts for the component', async () => {
    const translator = switchingTranslator();
    await show({ localization: translator.localization });
    expect(messagesElement()?.getAttribute('dir')).toBe('ltr');

    await act(async () => translator.change('ar'));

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
  await render(null);
  expect(document.title).toBe('Shop');
});

it('draws no dialog in a server render, and the browser draws it after it takes the page', async () => {
  await show();
  await run('rename');
  await act(async () => root?.unmount());
  const element = <TestApp runtime={runtime} />;

  container.innerHTML = renderToString(element);
  expect(surfaceOf('page')).not.toBeNull();
  expect(dialogs()).toHaveLength(0);
  // React 18 warns about each layout effect in a server render that has a DOM, as this file has.
  consoleError.mockClear();
  const page = surfaceOf('page');

  await act(async () => {
    root = hydrateRoot(container, element);
  });
  expect(surfaceOf('page')).toBe(page);
  expect(appRoot().querySelectorAll('dialog')).toHaveLength(1);
  expect(titlesOfDialogs()).toEqual(['Rename Ada']);
  expect(consoleError).not.toHaveBeenCalled();
});
