// @vitest-environment jsdom
import { identityTranslator, preloadFormWidgets } from '@golemui/core';
import { html, render } from 'lit';
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { afterLitRenderSchedule } from '../../ssr.fixture';
import {
  appWidgetLoaders,
  errored,
  pageBody,
  type RecordedRuntime,
  recordedRuntime,
  type TestAppElement,
} from './app.fixture';
import type { AppErrorView, WidgetErrorView } from './createAppComponent';

const lateWidget = { kind: 'display', type: 'acme-late', uid: 'late' };

let host: HTMLElement;
let consoleError: ReturnType<typeof vi.spyOn>;

const app = () => host.querySelector('test-app') as TestAppElement;
const surface = () => host.querySelector<HTMLElement>('.gui-app-surface');
const nameInput = () => host.querySelector<HTMLInputElement>('#signup-name, input');
const form = () => host.querySelector('form');
const pageError = () => host.querySelector('.gui-app-error');
const textOf = (element: Element | null) => element?.textContent?.replace(/\s+/g, ' ').trim();

type Props = Partial<
  Pick<
    TestAppElement,
    'customWidgetLoaders' | 'itemRenderers' | 'dependencies' | 'errorView' | 'widgetErrorView'
  >
>;

/** Renders the element as a host does it, with new values for the same element. */
async function show(runtime: RecordedRuntime | undefined, props: Props = {}) {
  render(
    html`<test-app
      .runtime=${runtime}
      .customWidgetLoaders=${props.customWidgetLoaders}
      .itemRenderers=${props.itemRenderers}
      .dependencies=${props.dependencies}
      .errorView=${props.errorView}
      .widgetErrorView=${props.widgetErrorView}
    ></test-app>`,
    host,
  );
  await afterLitRenderSchedule();
}

/** Types into the store, because the stub input has no listener. */
const typeName = async (runtime: RecordedRuntime, name: string) => {
  runtime.view
    .surfaces()[0]
    .store.dispatch({ type: 'SET_WIDGET_DATA', payload: { path: 'name', data: name } });
  await afterLitRenderSchedule();
};

beforeAll(async () => {
  await preloadFormWidgets({ widgetLoaders: appWidgetLoaders });
});

beforeEach(() => {
  host = document.createElement('div');
  document.body.append(host);
  consoleError = vi.spyOn(console, 'error').mockImplementation(() => undefined);
});

afterEach(() => {
  vi.useRealTimers();
  render(html``, host);
  host.remove();
  vi.restoreAllMocks();
});

describe('the element', () => {
  it('is empty with no runtime, and has the class gui-app and no shadow root', async () => {
    await show(undefined);

    expect(app().children).toHaveLength(0);
    expect(app().classList.contains('gui-app')).toBe(true);
    expect(app().shadowRoot).toBeNull();
  });

  it('draws the page in its own form element', async () => {
    await show(recordedRuntime());

    expect(surface()?.dataset['kind']).toBe('page');
    expect(surface()?.firstElementChild?.localName).toBe('gui-app-form');
    expect(host.querySelector('gui-core-form')).toBeNull();
    expect(form()?.id).toBe('signup');
  });

  it('keeps its class when the host writes another value for the class attribute', async () => {
    const showWithClass = async (value: string) => {
      render(html`<test-app class=${value}></test-app>`, host);
      await afterLitRenderSchedule();
    };

    await showWithClass('first');
    const element = app();
    expect([...element.classList].sort()).toEqual(['first', 'gui-app']);

    await showWithClass('second');
    expect(app()).toBe(element);
    expect([...element.classList].sort()).toEqual(['gui-app', 'second']);

    element.removeAttribute('class');
    expect([...element.classList]).toEqual(['gui-app']);
  });

  it('writes no style attribute of its own', async () => {
    const runtime = recordedRuntime();
    runtime.changePage({ health: errored('Offline') });
    await show(runtime);

    const own = [app(), surface(), pageError(), surface()?.firstElementChild];
    expect(own.map((element) => element?.hasAttribute('style'))).toEqual([
      false,
      false,
      false,
      false,
    ]);
  });
});

describe('the runtime', () => {
  it('starts after the first draw and after the subscription', async () => {
    let drawnAtStart: Element | null = null;
    const runtime = recordedRuntime(pageBody, {}, () => {
      drawnAtStart = surface();
    });
    await show(runtime);

    expect(drawnAtStart).toBe(surface());
    expect(runtime.calls.at(-1)).toBe('start');
    expect(runtime.calls.filter((call) => call === 'start')).toHaveLength(1);
    expect(runtime.calls).toContain('subscribe');
  });

  it('shows a change that the start makes', async () => {
    const runtime = recordedRuntime(pageBody, {}, () =>
      runtime.changePage({ health: errored('Offline') }),
    );
    await show(runtime);

    expect(textOf(pageError())).toBe('Offline');
  });

  it('shows a change that comes between the first draw and the subscription', async () => {
    const runtime = recordedRuntime();
    const { subscribe } = runtime.view;
    let isFirst = true;
    runtime.view.subscribe = (listener) => {
      if (isFirst) {
        isFirst = false;
        runtime.changePage({ health: errored('Offline') });
      }
      return subscribe(listener);
    };
    await show(runtime);

    expect(textOf(pageError())).toBe('Offline');
  });

  it('stops and ends each subscription when the element leaves, and starts again when it returns', async () => {
    const runtime = recordedRuntime();
    await show(runtime);
    const element = app();
    const input = nameInput();
    const started = runtime.calls.length;

    element.remove();
    const left = runtime.calls.slice(started);
    expect(left.filter((call) => call === 'stop')).toHaveLength(1);
    expect(left.filter((call) => call === 'unsubscribe')).toHaveLength(
      runtime.calls.filter((call) => call === 'subscribe').length,
    );

    host.append(element);
    await afterLitRenderSchedule();
    expect(runtime.calls.slice(started + left.length).at(-1)).toBe('start');
    expect(nameInput()).toBe(input);
  });

  it('stops and ends each subscription when a callback of the start removes the element', async () => {
    const calls = (runtime: RecordedRuntime, name: string) =>
      runtime.calls.filter((call) => call === name).length;
    const runtime = recordedRuntime(pageBody, { onHealth: () => element.remove() });
    const element = document.createElement('test-app') as TestAppElement;
    element.runtime = runtime;
    host.append(element);
    await afterLitRenderSchedule();

    expect(element.isConnected).toBe(false);
    expect(calls(runtime, 'stop')).toBe(1);
    expect(calls(runtime, 'unsubscribe')).toBe(calls(runtime, 'subscribe'));

    // The runtime tells its health one time, so the element stays now.
    host.append(element);
    await afterLitRenderSchedule();
    expect(runtime.calls.at(-1)).toBe('start');

    element.remove();
    expect(calls(runtime, 'stop')).toBe(2);
    expect(calls(runtime, 'unsubscribe')).toBe(calls(runtime, 'subscribe'));
  });

  it('stops and starts one time, and keeps the elements and the text, when the element moves', async () => {
    const runtime = recordedRuntime();
    await show(runtime);
    await typeName(runtime, 'Ada');
    const input = nameInput();
    const place = document.createElement('section');
    host.append(place);
    const started = runtime.calls.length;

    place.append(app());
    await afterLitRenderSchedule();

    const calls = runtime.calls
      .slice(started)
      .filter((call) => call === 'start' || call === 'stop');
    expect(calls).toEqual(['stop', 'start']);
    expect(nameInput()).toBe(input);
    expect(nameInput()?.value).toBe('Ada');
  });

  it('shows what changed while the element was away', async () => {
    const runtime = recordedRuntime();
    await show(runtime);
    const element = app();
    element.remove();
    runtime.changePage({ health: errored('Offline') });

    host.append(element);
    await afterLitRenderSchedule();

    expect(textOf(pageError())).toBe('Offline');
  });

  it('keeps no element of the runtime before, also with the same page', async () => {
    const first = recordedRuntime();
    const second = recordedRuntime();
    const order: string[] = [];
    const stopFirst = first.stop;
    const startSecond = second.start;
    first.stop = () => {
      order.push('stop first');
      stopFirst();
    };
    second.start = () => {
      order.push('start second');
      startSecond();
    };
    await show(first);
    await typeName(first, 'Ada');
    const input = nameInput();

    await show(second);

    expect(order).toEqual(['stop first', 'start second']);
    expect(nameInput()).not.toBe(input);
    expect(nameInput()?.value).toBe('');
    first.changePage({ health: errored('Offline') });
    await afterLitRenderSchedule();
    expect(pageError()).toBeNull();
  });

  // A host that draws a list without keys gives each element the runtime of its neighbor.
  it('keeps a runtime started that moves from one element to another in one render', async () => {
    const [first, second, third] = ['first', 'second', 'third'].map((name) =>
      recordedRuntime(pageBody, { name }),
    );
    const showList = async (...runtimes: RecordedRuntime[]) => {
      render(
        runtimes.map((runtime) => html`<test-app .runtime=${runtime}></test-app>`),
        host,
      );
      await afterLitRenderSchedule();
    };
    const lastCall = (runtime: RecordedRuntime) =>
      runtime.calls.filter((call) => call === 'start' || call === 'stop').at(-1);
    await showList(first, second, third);

    await showList(second, first, third);
    expect([first, second, third].map(lastCall)).toEqual(['start', 'start', 'start']);

    await showList(first, third);
    expect([first, second, third].map(lastCall)).toEqual(['start', 'stop', 'start']);
  });

  it('still follows a runtime that the host removes and gives again before one update', async () => {
    let text = 'Uno';
    const localization = { ...identityTranslator('es'), translate: () => text };
    const runtime = recordedRuntime(pageBody, { localization });
    await show(runtime);

    app().runtime = undefined;
    app().runtime = runtime;
    runtime.changePage({ health: errored('', 30) });
    await afterLitRenderSchedule();
    expect(textOf(pageError())).toBe('Uno');

    text = 'Dos';
    runtime.changePage({ health: errored('', 30) });
    await afterLitRenderSchedule();
    expect(textOf(pageError())).toBe('Dos');
  });

  it('stops when the runtime becomes undefined, and the element is empty', async () => {
    const runtime = recordedRuntime();
    await show(runtime);

    await show(undefined);

    expect(runtime.calls.at(-1)).toBe('stop');
    expect(app().children).toHaveLength(0);
  });

  it('gives an error of the start to the host, keeps no subscription', async () => {
    const error = new Error('disposed');
    const runtime = recordedRuntime(pageBody, {}, () => {
      throw error;
    });
    const element = document.createElement('test-app') as TestAppElement;
    element.runtime = runtime;
    host.append(element);

    await expect(element.updateComplete).rejects.toBe(error);
    const count = (name: string) => runtime.calls.filter((call) => call === name).length;
    expect(count('unsubscribe')).toBe(count('subscribe'));
    expect(surface()).not.toBeNull();
  });

  it('draws a page with a new key again from the start, with the same data', async () => {
    const runtime = recordedRuntime();
    await show(runtime);
    await typeName(runtime, 'Ada');
    const input = nameInput();

    runtime.changePage({ key: 'signup:again' });
    await afterLitRenderSchedule();

    expect(nameInput()).not.toBe(input);
    expect(nameInput()?.value).toBe('Ada');
  });

  it('shows no page when the runtime has none any more', async () => {
    const runtime = recordedRuntime();
    await show(runtime);

    runtime.changePage(null);
    await afterLitRenderSchedule();

    expect(surface()).toBeNull();
    expect(form()).toBeNull();
    expect(textOf(app())).toBe('');
  });
});

describe('the events', () => {
  it('gives an event and a submit to the runtime, and none of the form events to the host', async () => {
    const onEvent = vi.fn();
    const onSubmit = vi.fn();
    const seen: string[] = [];
    for (const name of ['formEvent', 'formSubmit', 'formHealth', 'widgetErrors', 'submit']) {
      host.addEventListener(name, () => seen.push(name));
    }
    const runtime = recordedRuntime([{ ...pageBody[0], on: { load: 'nameLoaded' } }, pageBody[2]], {
      onEvent,
      onSubmit,
      hostEvents: { nameLoaded: { events: ['load'] } },
    });
    await show(runtime);

    form()?.requestSubmit();
    await runtime.page.idle();

    expect(onEvent.mock.calls.map(([event]) => event.name)).toEqual(['nameLoaded']);
    expect(onSubmit).toHaveBeenCalledTimes(1);
    expect(seen).toEqual([]);
  });

  it('lets the events of a form component inside an own widget go on, and submits no page', async () => {
    const names = ['formEvent', 'formSubmit', 'formHealth', 'widgetErrors'];
    const seen: string[] = [];
    names.forEach((name) => host.addEventListener(name, () => seen.push(name)));
    const onSubmit = vi.fn();
    const runtime = recordedRuntime(pageBody, { onSubmit });
    await show(runtime);

    names.forEach((name) =>
      nameInput()?.dispatchEvent(new CustomEvent(name, { bubbles: true, detail: {} })),
    );
    await runtime.page.idle();

    expect(seen).toEqual(names);
    expect(onSubmit).not.toHaveBeenCalled();
  });

  it('lets an event of a widget element go on', async () => {
    const seen = vi.fn();
    host.addEventListener('gui-input-error', seen);
    await show(recordedRuntime());

    nameInput()?.dispatchEvent(new CustomEvent('gui-input-error', { bubbles: true }));

    expect(seen).toHaveBeenCalledTimes(1);
  });
});

describe('the props with a map', () => {
  it('builds no widget again for new maps with the same values', async () => {
    const runtime = recordedRuntime();
    const badge = async () => HTMLElement as never;
    const row = () => html``;
    const markdown = {};
    const props = (): Props => ({
      customWidgetLoaders: { 'acme-badge': badge },
      itemRenderers: { row },
      dependencies: { markdown },
    });
    await show(runtime, props());
    const input = nameInput();

    await show(runtime, props());

    expect(nameInput()).toBe(input);
  });

  // A Lit template does not check the types.
  it('takes null for no map', async () => {
    const runtime = recordedRuntime();
    const none = null as unknown as undefined;
    await show(runtime, { customWidgetLoaders: none, itemRenderers: none, dependencies: none });
    const input = nameInput();

    runtime.changePage({ health: errored('Offline') });
    await afterLitRenderSchedule();

    expect(textOf(pageError())).toBe('Offline');
    expect(nameInput()).toBe(input);
  });

  it.each<[string, Props, Props]>([
    [
      'customWidgetLoaders',
      { customWidgetLoaders: { 'acme-badge': async () => HTMLElement as never } },
      { customWidgetLoaders: { 'acme-badge': async () => HTMLElement as never } },
    ],
    [
      'itemRenderers',
      { itemRenderers: { row: () => html`1` } },
      { itemRenderers: { row: () => html`2` } },
    ],
    ['dependencies', { dependencies: { markdown: {} } }, { dependencies: { markdown: {} } }],
  ])(
    'builds the widgets again for another value in %s, with the same text',
    async (_, before, after) => {
      const runtime = recordedRuntime();
      await show(runtime, before);
      await typeName(runtime, 'Ada');
      const input = nameInput();

      await show(runtime, after);

      expect(nameInput()).not.toBe(input);
      expect(nameInput()?.value).toBe('Ada');
    },
  );
});

describe('the error view of a page', () => {
  it('stands before the page, is the only one, and ends with the error', async () => {
    const runtime = recordedRuntime();
    await show(runtime);
    await typeName(runtime, 'Ada');
    const input = nameInput();

    runtime.page.setError({ message: 'Offline' });
    await afterLitRenderSchedule();

    expect(host.querySelectorAll('[role="alert"]')).toHaveLength(1);
    expect(textOf(pageError())).toBe('Offline');
    expect(pageError()?.nextElementSibling).toBe(surface());
    expect(surface()?.hasAttribute('inert')).toBe(true);
    expect(surface()?.hidden).toBe(false);

    runtime.page.setError(null);
    await afterLitRenderSchedule();

    expect(pageError()).toBeNull();
    expect(surface()?.hasAttribute('inert')).toBe(false);
    expect(nameInput()).toBe(input);
    expect(nameInput()?.value).toBe('Ada');
  });

  it('hides the page for a fault of the library and says nothing technical', async () => {
    const runtime = recordedRuntime();
    runtime.changePage({ health: errored('[30] Widget "late" could not be loaded', 30) });
    await show(runtime);

    expect(textOf(pageError())).toBe('This page cannot be shown.');
    expect(app().outerHTML).not.toContain('late');
    expect(surface()?.hidden).toBe(true);
    expect(surface()?.hasAttribute('inert')).toBe(false);
  });

  it('has the direction of the language of the runtime', async () => {
    const runtime = recordedRuntime(pageBody, { localization: identityTranslator('ar') });
    await show(runtime);

    runtime.page.setError({ message: 'Offline' });
    await afterLitRenderSchedule();

    expect(pageError()?.getAttribute('dir')).toBe('rtl');
    expect(form()?.getAttribute('dir')).toBe('rtl');
  });

  it('writes nothing to the console for an error of the host', async () => {
    const runtime = recordedRuntime();
    await show(runtime);

    runtime.page.setError({ message: 'Offline' });
    await afterLitRenderSchedule();

    expect(textOf(pageError())).toBe('Offline');
    expect(consoleError).not.toHaveBeenCalled();
  });

  it('gives the health to an own view, which can change its elements and keeps the page', async () => {
    const errorView: AppErrorView = ({ message, code }) =>
      code === undefined
        ? html`<p class="own">${message}</p>`
        : html`<section class="own">${code}</section>`;
    const runtime = recordedRuntime();
    await show(runtime, { errorView });
    const input = nameInput();

    runtime.page.setError({ message: 'Offline' });
    await afterLitRenderSchedule();
    expect(host.querySelector('.own')?.outerHTML).toContain('Offline');
    expect(pageError()).toBeNull();

    runtime.page.setError({ message: 'Offline', code: 1200 });
    await afterLitRenderSchedule();
    expect(host.querySelector('.own')?.localName).toBe('section');
    expect(textOf(host.querySelector('.own'))).toBe('1200');
    expect(nameInput()).toBe(input);
  });

  it('shows nothing for an own view that draws nothing, and the page stays inert', async () => {
    const runtime = recordedRuntime();
    runtime.changePage({ health: errored('Offline') });
    await show(runtime, { errorView: () => undefined });

    expect(pageError()).toBeNull();
    expect(textOf(app())).not.toContain('Offline');
    expect(surface()?.hasAttribute('inert')).toBe(true);
  });
});

describe('an own error view that throws', () => {
  const cause = new Error('fault of the view');
  const errorView: AppErrorView = () => {
    throw cause;
  };

  it('gives its place to the default box, and the typed text stays', async () => {
    const runtime = recordedRuntime();
    await show(runtime, { errorView });
    await typeName(runtime, 'Ada');
    const input = nameInput();

    runtime.page.setError({ message: 'Offline' });
    await afterLitRenderSchedule();
    expect(textOf(pageError())).toBe('Offline');
    expect(surface()?.hasAttribute('inert')).toBe(true);
    expect(consoleError).toHaveBeenCalledWith(cause);

    runtime.page.setError(null);
    await afterLitRenderSchedule();
    expect(pageError()).toBeNull();
    expect(nameInput()).toBe(input);
    expect(nameInput()?.value).toBe('Ada');
  });

  it('does not stop the start of a runtime whose page has an error already', async () => {
    const runtime = recordedRuntime();
    runtime.changePage({ health: errored('Offline') });
    await show(runtime, { errorView });

    expect(runtime.calls).toContain('start');
    runtime.changePage({ health: { status: 'ok' } });
    await afterLitRenderSchedule();
    expect(nameInput()).not.toBeNull();
  });
});

describe('the view of a widget that has an error', () => {
  const brokenText = {
    kind: 'display',
    type: 'text',
    uid: 'broken',
    props: { text: '{{ $fn.fail() }}' },
  };
  const functions = {
    fail: () => {
      throw new Error('technical message');
    },
  };
  const widgetError = () => host.querySelector('.gui-app-widget-error');

  it('has the fixed text and says nothing technical', async () => {
    await show(recordedRuntime([pageBody[0], brokenText], { functions }));

    expect(textOf(widgetError())).toBe('This part cannot be shown.');
    expect(app().outerHTML).not.toContain('technical message');
    expect(nameInput()).not.toBeNull();
    expect(consoleError).toHaveBeenCalled();
  });

  it('follows the language and an own view, and builds no widget again', async () => {
    let greeting = 'Hola';
    const localization = {
      ...identityTranslator('es'),
      translate: (key: string, _params: unknown, text?: string) =>
        key === 'golemui.app.widgetError' ? greeting : (text ?? key),
    };
    const runtime = recordedRuntime([pageBody[0], brokenText], { functions, localization });
    await show(runtime);
    const input = nameInput();
    expect(textOf(widgetError())).toBe('Hola');

    greeting = 'Adios';
    runtime.changePage({});
    await afterLitRenderSchedule();
    expect(textOf(widgetError())).toBe('Adios');

    const widgetErrorView: WidgetErrorView = (_error, widget) =>
      html`<i class="own">${widget.uid}</i>`;
    await show(runtime, { widgetErrorView });
    expect(widgetError()).toBeNull();
    expect(textOf(host.querySelector('.own'))).toBe('broken');
    expect(nameInput()).toBe(input);
  });
});

describe('a translator that loads its texts after it told the language', () => {
  it('changes the texts of the page and of its error when it tells the same language again', async () => {
    const listeners = new Set<(lang: string) => void>();
    const texts = new Map<string, string>();
    const localization = {
      ...identityTranslator('en'),
      lang: 'en',
      translate: (key: string, _params: unknown, text?: string) => texts.get(key) ?? text ?? key,
      subscribe(listener: (lang: string) => void) {
        listeners.add(listener);
        return () => listeners.delete(listener);
      },
    };
    const tell = async (lang: string) => {
      localization.lang = lang;
      listeners.forEach((listener) => listener(lang));
      await afterLitRenderSchedule();
    };
    const runtime = recordedRuntime(pageBody, { localization });
    await show(runtime);
    runtime.page.setError({ message: '' });
    await tell('es');
    expect(textOf(pageError())).toBe('This page cannot be shown.');

    texts.set('golemui.app.pageError', 'Esta pagina no se puede mostrar.');
    await tell('es');

    expect(textOf(pageError())).toBe('Esta pagina no se puede mostrar.');
  });
});

describe('the wait for the code of the widgets', () => {
  it('draws a page in the first render when all code is there', async () => {
    const element = document.createElement('test-app') as TestAppElement;
    element.runtime = recordedRuntime();
    host.append(element);
    await element.updateComplete;

    expect(surface()).not.toBeNull();
  });

  it('draws nothing of the page before the code is there', async () => {
    let load: (element: unknown) => void = () => undefined;
    const late = () => new Promise<never>((resolve) => (load = resolve as typeof load));
    const runtime = recordedRuntime([...pageBody, lateWidget]);
    await show(runtime, { customWidgetLoaders: { 'acme-late': late } });
    expect(surface()).toBeNull();
    expect(runtime.calls).toContain('start');

    load(await appWidgetLoaders.text());
    await afterLitRenderSchedule();
    expect(surface()).not.toBeNull();
    expect(nameInput()).not.toBeNull();
  });

  it('draws the page after two seconds in any case, and ends the wait when the element leaves', async () => {
    vi.useFakeTimers();
    const late = () => new Promise<never>(() => undefined);
    const element = document.createElement('test-app') as TestAppElement;
    element.runtime = recordedRuntime([...pageBody, lateWidget]);
    element.customWidgetLoaders = { 'acme-late': late };
    host.append(element);
    await vi.advanceTimersByTimeAsync(1999);
    expect(surface()).toBeNull();

    element.remove();
    expect(vi.getTimerCount()).toBe(0);

    host.append(element);
    await vi.advanceTimersByTimeAsync(1999);
    expect(surface()).toBeNull();
    await vi.advanceTimersByTimeAsync(1);
    expect(surface()).not.toBeNull();
    expect(nameInput()).not.toBeNull();
  });

  it('draws the page when a loader fails', async () => {
    let calls = 0;
    const late = async () => {
      calls += 1;
      if (calls === 1) {
        throw new Error('no connection');
      }
      return (await appWidgetLoaders.text()) as never;
    };
    await show(recordedRuntime([...pageBody, lateWidget]), {
      customWidgetLoaders: { 'acme-late': late },
    });
    await afterLitRenderSchedule();

    expect(surface()?.hidden).toBe(false);
    expect(host.querySelector('#late')).not.toBeNull();
    expect(calls).toBe(2);
  });

  it('does not hide a page that the user sees when a slow loader fails', async () => {
    vi.useFakeTimers();
    let calls = 0;
    const late = async () => {
      calls += 1;
      const isFirstCall = calls === 1;
      await new Promise((resolve) => setTimeout(resolve, 3000));
      if (isFirstCall) {
        throw new Error('no connection');
      }
      return (await appWidgetLoaders.text()) as never;
    };
    const runtime = recordedRuntime([...pageBody, lateWidget]);
    render(
      html`<test-app .runtime=${runtime} .customWidgetLoaders=${{ 'acme-late': late }}></test-app>`,
      host,
    );
    await vi.advanceTimersByTimeAsync(2000);
    const firstSurface = surface();
    expect(firstSurface).not.toBeNull();

    // The load fails after three seconds, and the runtime starts the next one half a second later.
    await vi.advanceTimersByTimeAsync(1000);
    expect(surface()).toBe(firstSurface);
    expect(pageError()).toBeNull();
    await vi.advanceTimersByTimeAsync(500);
    expect(surface()).not.toBeNull();
    expect(surface()).not.toBe(firstSurface);
    expect(host.querySelector('#late')).toBeNull();

    await vi.advanceTimersByTimeAsync(3000);
    expect(host.querySelector('#late')).not.toBeNull();
  });

  it('shows the error of the page while the code loads', async () => {
    const late = () => new Promise<never>(() => undefined);
    const runtime = recordedRuntime([...pageBody, lateWidget]);
    runtime.changePage({ health: errored('Offline') });
    await show(runtime, { customWidgetLoaders: { 'acme-late': late } });

    expect(textOf(pageError())).toBe('Offline');
    expect(surface()).toBeNull();
  });
});
