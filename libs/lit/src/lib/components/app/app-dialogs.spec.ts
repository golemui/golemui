// @vitest-environment jsdom
import type { AppRuntime, AppRuntimeOptions } from '@golemui/apps/runtime';
import { type FormHealth, identityTranslator, preloadFormWidgets } from '@golemui/core';
import { html, render } from 'lit';
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  type ActionAdapter,
  afterLitRenderSchedule,
  lastAdapter,
  recordedAdapters,
} from '../../ssr.fixture';
import { appRuntime, appWidgetLoaders, shownMessages, type TestAppElement } from './app.fixture';

let host: HTMLElement;
let runtime: AppRuntime;

const app = () => host.querySelector('test-app') as TestAppElement;
const dialogs = () => [...host.querySelectorAll('dialog')];
const question = () => host.querySelector('dialog.question');
const surfaceOf = (kind: 'page' | 'dialog') =>
  host.querySelector<HTMLElement>(`.gui-app-surface[data-kind="${kind}"]`);
const messagesElement = () => host.querySelector('.gui-app-messages');
const titlesOfDialogs = () => dialogs().map((dialog) => dialog.querySelector('h2')?.textContent);

/** Waits for the work of the runtime and for the draw. */
const settle = async () => {
  await afterLitRenderSchedule();
  await runtime.idle();
  await afterLitRenderSchedule();
};

const click = async (selector: string) => {
  const button = host.querySelector<HTMLElement>(selector);
  expect(button, selector).not.toBeNull();
  button?.click();
  await settle();
};

/** Clicks the button of a handler. The stub button has no listener, so its adapter sends it. */
const run = async (handler: string) => {
  lastAdapter<ActionAdapter>(handler).onClick();
  await settle();
};

const typeName = (name: string) =>
  runtime.view
    .surfaces()[0]
    .store.dispatch({ type: 'SET_WIDGET_DATA', payload: { path: 'name', data: name } });

async function show(options: Partial<AppRuntimeOptions> = {}, props: Partial<TestAppElement> = {}) {
  runtime = appRuntime(options);
  render(
    html`<test-app
      .runtime=${runtime}
      .customWidgetLoaders=${props.customWidgetLoaders}
      .errorView=${props.errorView}
    ></test-app>`,
    host,
  );
  await settle();
}

beforeAll(async () => {
  await preloadFormWidgets({ widgetLoaders: appWidgetLoaders });
});

beforeEach(() => {
  host = document.createElement('div');
  document.body.append(host);
  shownMessages.length = 0;
  recordedAdapters.length = 0;
  // jsdom has no methods for a native dialog.
  HTMLDialogElement.prototype.close = function () {
    this.open = false;
  };
  vi.spyOn(console, 'error').mockImplementation(() => undefined);
});

afterEach(() => {
  render(html``, host);
  host.remove();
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

  it('does not close the dialog that took its place', async () => {
    await show();
    await run('rename');
    const [first] = dialogs();
    await run('about');
    expect(titlesOfDialogs()).toEqual(['about']);
    expect(dialogs()[0]).not.toBe(first);

    // The close event of a native dialog can come after the next dialog opened.
    first.querySelector<HTMLElement>('.close')?.click();
    await settle();

    expect(titlesOfDialogs()).toEqual(['about']);
    expect(runtime.view.surfaces()).toHaveLength(2);
  });

  it('gets new elements for each opening', async () => {
    await show();
    await run('rename');
    const [first] = dialogs();

    await run('finish');
    await run('rename');

    expect(dialogs()).toHaveLength(1);
    expect(dialogs()[0]).not.toBe(first);
  });

  it('waits for the code of its own widgets, and the page stays', async () => {
    let load: (element: unknown) => void = () => undefined;
    const late = () => new Promise<never>((resolve) => (load = resolve as typeof load));
    await show({}, { customWidgetLoaders: { 'acme-late': late } });
    const page = surfaceOf('page');

    await run('late');
    expect(titlesOfDialogs()).toEqual(['Late']);
    expect(surfaceOf('dialog')).toBeNull();

    load(await appWidgetLoaders.text());
    await settle();
    expect(surfaceOf('dialog')?.querySelector('#late')).not.toBeNull();
    expect(surfaceOf('page')).toBe(page);
  });

  it('has an error view of its own, and the page works', async () => {
    await show({}, { errorView: () => html`<p class="own">Broken</p>` });
    await run('about');

    runtime.view.surfaces()[1].store.dispatch({
      type: 'SET_FORM_HEALTH',
      payload: { formHealth: { status: 'errored', message: 'Token 42', code: 20 } },
    });
    await settle();

    expect(host.querySelectorAll('.own')).toHaveLength(1);
    expect(host.querySelector('.own ~ .gui-app-surface')).toBe(surfaceOf('dialog'));
    expect(surfaceOf('dialog')?.hidden).toBe(true);
    expect(surfaceOf('page')?.hidden).toBe(false);
  });

  it('has a button that closes it only while it has an error', async () => {
    const closeButtons = () => [...host.querySelectorAll<HTMLElement>('.gui-app-close')];
    const setHealth = async (surface: number, formHealth: FormHealth) => {
      runtime.view
        .surfaces()
        [surface].store.dispatch({ type: 'SET_FORM_HEALTH', payload: { formHealth } });
      await settle();
    };
    await show();
    await run('about');
    await setHealth(0, { status: 'errored', message: 'Token 42', code: 20 });
    expect(closeButtons()).toHaveLength(0);

    await setHealth(1, { status: 'errored', message: 'Token 42', code: 20 });
    const [button] = closeButtons();
    expect(closeButtons()).toHaveLength(1);
    expect(dialogs()[0].contains(button)).toBe(true);
    expect(button.textContent?.trim()).toBe('Close');
    button.click();
    await settle();

    expect(dialogs()).toHaveLength(0);
    expect(runtime.view.surfaces()).toHaveLength(1);
  });

  describe('of an app that nobody sees', () => {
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
      typeName('Grace');
      isVisible = false;

      await run('orders');
      expect(question()).toBeNull();
      expect(runtime.view.leaveQuestion()).not.toBeNull();
      expect(observers.size).toBe(1);

      app().remove();
      expect(observers.size).toBe(0);
    });

    it('is visible with `display: contents`, which gives an element no box of its own', async () => {
      await show();
      app().style.display = 'contents';
      Element.prototype.checkVisibility = function () {
        return this !== app();
      };

      await run('rename');

      expect(dialogs()).toHaveLength(1);
    });
  });

  it('is drawn again after the element comes back, because it is not modal any more', async () => {
    await show();
    await run('rename');
    const [first] = dialogs();
    const page = surfaceOf('page');
    const element = app();

    element.remove();
    host.append(element);
    await settle();

    expect(titlesOfDialogs()).toEqual(['Rename Ada']);
    expect(dialogs()[0]).not.toBe(first);
    expect(surfaceOf('page')).toBe(page);
  });
});

describe('the question about unsaved changes', () => {
  async function askedApp(options: Partial<AppRuntimeOptions> = {}) {
    await show(options);
    typeName('Grace');
    await run('orders');
  }

  it('has the texts of the component, and "Stay" keeps the page', async () => {
    await askedApp();
    expect(question()?.getAttribute('aria-labelledby')).toBe('gui-app-leave-crm-customer');
    expect(question()?.querySelector('h2')?.textContent).toBe('Leave this page?');

    await click('.stay');

    expect(question()).toBeNull();
    expect(runtime.view.surfaces()[0].id).toBe('customer');
  });

  it('opens the next page with "Leave"', async () => {
    await askedApp();

    await click('.leave');

    expect(question()).toBeNull();
    expect(runtime.view.surfaces()[0].id).toBe('orders');
    expect(host.querySelector('#search')).not.toBeNull();
  });

  it('gets new elements for each question, and an old one answers nothing', async () => {
    await askedApp();
    const first = question();
    await click('.stay');
    await run('orders');
    expect(question()).not.toBeNull();
    expect(question()).not.toBe(first);

    first?.querySelector<HTMLElement>('.leave')?.click();
    await settle();

    expect(question()).not.toBeNull();
    expect(runtime.view.surfaces()[0].id).toBe('customer');
  });

  it('leaves with the element after dispose(), and throws nothing', async () => {
    await askedApp();

    runtime.dispose();
    await click('.leave');
    render(html``, host);

    expect(host.childElementCount).toBe(0);
    expect(console.error).not.toHaveBeenCalled();
  });
});

describe('the elements beside the page', () => {
  it('keep what other code added after a navigation', async () => {
    await show();
    const toaster = document.createElement('div');
    messagesElement()?.append(toaster);
    const last = document.createElement('div');
    app().append(last);

    await run('orders');

    expect(host.querySelector('#search')).not.toBeNull();
    expect(toaster.isConnected).toBe(true);
    expect(last.isConnected).toBe(true);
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
    expect(host.querySelectorAll('.gui-app-messages')).toHaveLength(1);
    expect(host.querySelectorAll('[role="status"]')).toHaveLength(1);
    first.dispose();
  });

  it('have the direction of the language', async () => {
    await show({ localization: identityTranslator('ar') });
    await run('about');

    expect(messagesElement()?.getAttribute('dir')).toBe('rtl');
    expect(host.querySelector('.gui-app-dialogs')?.getAttribute('dir')).toBe('rtl');
  });

  it('have no direction and no dialogs element with no translator and no dialog', async () => {
    await show();

    expect(messagesElement()?.hasAttribute('dir')).toBe(false);
    expect(host.querySelector('.gui-app-dialogs')).toBeNull();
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
  render(html``, host);
  expect(document.title).toBe('Shop');
});
