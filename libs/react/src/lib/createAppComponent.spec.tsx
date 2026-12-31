// @vitest-environment jsdom
import {
  type I18nTranslator,
  identityTranslator,
  preloadFormWidgets,
  type WithWidget,
} from '@golemui/core';
import { act, Component, type ComponentProps, type ReactNode, StrictMode } from 'react';
import { createRoot, hydrateRoot, type Root } from 'react-dom/client';
import { renderToString } from 'react-dom/server';
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  appWidgetLoaders,
  openSubscriptions,
  pageBody,
  recordedRuntime,
  startsAndStops,
  TestApp,
} from './app.fixture';
import type { AppErrorViewProps } from './AppErrorBoundary';
import { FormComponent } from './FormComponent';
import { buildConfig, type InputHookOutput, lastHookOutput, noopValidators } from './ssr.fixture';

/**
 * The component that shows a running page body. The browser tests of `@golemui/ui-testing` check it
 * with real widgets. These specs check what only React has, and the calls to the runtime.
 *
 * Run: npx vitest run --config libs/react/vite.config.ts src/lib/createAppComponent.spec.tsx
 */

let root: Root | undefined;
let container: HTMLDivElement;
let consoleError: ReturnType<typeof vi.spyOn>;

const render = (element: ReactNode) =>
  act(async () => {
    root ??= createRoot(container);
    root.render(element);
  });
const show = (props: ComponentProps<typeof TestApp>) => render(<TestApp {...props} />);

const query = <E extends Element = HTMLElement>(selector: string) =>
  container.querySelector<E>(selector);
const appRoot = () => query('.gui-app') as HTMLElement;
const surface = () => query('.gui-app-surface');
const nameInput = () => query<HTMLInputElement>('input[name="name"]');
const errorBox = () => query('.gui-app-error');
const typeName = (name: string) =>
  act(async () => lastHookOutput<InputHookOutput<string>>('name').onValueChanged(name));
const lines = () => consoleError.mock.calls.map((call: unknown[]) => String(call[0]));

/** The boundary of a host around the component. */
class HostBoundary extends Component<{ children: ReactNode }, { message?: string }> {
  override state: { message?: string } = {};
  static getDerivedStateFromError = ({ message }: Error) => ({ message });
  override render() {
    return this.state.message ?? this.props.children;
  }
}

beforeAll(async () => {
  (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
  await preloadFormWidgets({ widgetLoaders: appWidgetLoaders });
});

beforeEach(() => {
  consoleError = vi.spyOn(console, 'error').mockImplementation(() => undefined);
  container = document.createElement('div');
  document.body.append(container);
  root = undefined;
});

afterEach(async () => {
  await act(async () => root?.unmount());
  container.remove();
  vi.useRealTimers();
  vi.restoreAllMocks();
});

describe('the root of the component', () => {
  it('is an empty div with no runtime', async () => {
    await show({ runtime: undefined });

    expect(container.innerHTML).toBe('<div class="gui-app"></div>');
  });

  it('has the attributes of the host beside its own class', async () => {
    await show({
      runtime: recordedRuntime(),
      className: 'large',
      style: { maxWidth: 600 },
      id: 'crm',
      'data-owner': 'sales',
    } as ComponentProps<typeof TestApp>);

    expect(appRoot().className).toBe('gui-app large');
    expect(appRoot().style.maxWidth).toBe('600px');
    expect(appRoot().id).toBe('crm');
    expect(appRoot().dataset['owner']).toBe('sales');
  });
});

describe('the life of the runtime', () => {
  it('starts after the first draw and after the subscription, and stops with the component', async () => {
    let drawnAtStart = '';
    const runtime = recordedRuntime(pageBody, { data: { name: 'Ada' } }, () => {
      drawnAtStart = container.textContent ?? '';
    });

    await show({ runtime });

    expect(drawnAtStart).toContain('Hello Ada');
    expect(runtime.calls.indexOf('subscribe')).toBeLessThan(runtime.calls.indexOf('start'));
    expect(startsAndStops(runtime)).toEqual(['start']);

    await render(null);
    expect(startsAndStops(runtime)).toEqual(['start', 'stop']);
    expect(openSubscriptions(runtime)).toBe(0);
  });

  it('starts, stops and starts in strict mode, and keeps the typed text', async () => {
    const runtime = recordedRuntime();
    const element = (
      <StrictMode>
        <TestApp runtime={runtime} />
      </StrictMode>
    );

    await render(element);
    expect(startsAndStops(runtime)).toEqual(['start', 'stop', 'start']);

    await typeName('Ada');
    await render(element);
    expect(nameInput()?.value).toBe('Ada');
    expect(startsAndStops(runtime)).toEqual(['start', 'stop', 'start']);
  });

  it('stops when a callback of the start removes the component', async () => {
    const runtime = recordedRuntime(pageBody, {}, () => root?.render(null));

    await show({ runtime });

    expect(startsAndStops(runtime)).toEqual(['start', 'stop']);
    expect(openSubscriptions(runtime)).toBe(0);
  });

  it('gives an error of the start to the boundary of the host, and keeps no subscription', async () => {
    const runtime = recordedRuntime(pageBody, {}, () => {
      throw new Error('No start');
    });

    await render(
      <HostBoundary>
        <TestApp runtime={runtime} />
      </HostBoundary>,
    );

    expect(container.textContent).toBe('No start');
    expect(startsAndStops(runtime)).toEqual(['start']);
    expect(openSubscriptions(runtime)).toBe(0);
  });

  it('stops the runtime before it starts another one, and keeps no element of it', async () => {
    const first = recordedRuntime(pageBody, { data: { name: 'Ada' } });
    const second = recordedRuntime(pageBody, { data: { name: 'Grace' } }, () => {
      expect(startsAndStops(first)).toEqual(['start', 'stop']);
    });
    await show({ runtime: first });
    const input = nameInput();

    await show({ runtime: second });
    expect(nameInput()?.value).toBe('Grace');
    expect(nameInput()).not.toBe(input);
    expect(startsAndStops(second)).toEqual(['start']);

    await show({ runtime: undefined });
    expect(appRoot().childNodes).toHaveLength(0);
    expect(startsAndStops(second)).toEqual(['start', 'stop']);
  });

  it('goes from one component to the one beside it in one render, and is started after it', async () => {
    const [first, second] = [
      recordedRuntime(),
      recordedRuntime(pageBody, { name: 'other', data: { name: 'Grace' } }),
    ];
    const apps = (...runtimes: (typeof first | undefined)[]) =>
      runtimes.map((runtime, index) => <TestApp key={index} runtime={runtime} />);
    await render(apps(first, second));

    await render(apps(second, undefined));

    expect(nameInput()?.value).toBe('Grace');
    expect(startsAndStops(first)).toEqual(['start', 'stop']);
    expect(startsAndStops(second)).toEqual(['start', 'stop', 'start']);
  });
});

describe('the form of the page', () => {
  it('gives its submit and its events to the runtime', async () => {
    const onSubmit = vi.fn();
    const onEvent = vi.fn();
    const [name, ...others] = pageBody;
    const runtime = recordedRuntime([{ ...name, on: { change: 'nameChanged' } }, ...others], {
      onSubmit,
      onEvent,
    });
    await show({ runtime });

    await typeName('Ada');
    await act(async () => {
      query('form')?.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }));
    });

    expect(onEvent.mock.calls.map(([event]) => event.name)).toEqual(['nameChanged']);
    expect(onSubmit.mock.calls).toEqual([[{ name: 'Ada' }]]);
  });

  it('does not take the submit of a form component inside an own widget for its own', async () => {
    const onSubmit = vi.fn();
    const innerSubmit = vi.fn();
    const InnerForm = () => (
      <FormComponent
        config={{ ...buildConfig(), formName: 'inner' }}
        validators={noopValidators}
        formSubmit={innerSubmit}
      />
    );
    const runtime = recordedRuntime([{ kind: 'display', type: 'acme-widget', uid: 'inner' }], {
      onSubmit,
    });
    await show({ runtime, customWidgetLoaders: { 'acme-widget': async () => InnerForm } });

    await act(async () => {
      query('#inner')?.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }));
    });

    expect(innerSubmit).toHaveBeenCalledTimes(1);
    expect(onSubmit).not.toHaveBeenCalled();
  });

  it('builds no widget again for new maps with the same values, and takes null for no map', async () => {
    const markdown = () => '';
    const loadWidget = async () => () => <hr />;
    const runtime = recordedRuntime();
    const showMaps = () =>
      show({
        runtime,
        dependencies: { markdown },
        customWidgetLoaders: { 'acme-widget': loadWidget },
        itemRenderers: {},
      });
    await showMaps();
    const input = nameInput();

    await showMaps();
    expect(nameInput()).toBe(input);

    const noMaps = { dependencies: null, customWidgetLoaders: null, itemRenderers: null };
    await show({ runtime, ...(noMaps as object) });
    expect(nameInput()).not.toBeNull();
  });

  it('draws nothing of the page before the code of the widgets is there, for two seconds at most', async () => {
    vi.useFakeTimers();
    let sendCode!: (widget: () => ReactNode) => void;
    const code = new Promise<() => ReactNode>((resolve) => (sendCode = resolve));
    const runtime = recordedRuntime([
      ...pageBody,
      { kind: 'display', type: 'acme-widget', uid: 'late' },
    ]);
    // A page before it, with the same name. The wait is for each runtime.
    await show({ runtime: recordedRuntime() });
    expect(surface()).not.toBeNull();

    await show({ runtime, customWidgetLoaders: { 'acme-widget': () => code } });
    expect(startsAndStops(runtime)).toEqual(['start']);

    await act(() => vi.advanceTimersByTimeAsync(1999));
    expect(surface()).toBeNull();

    await act(() => vi.advanceTimersByTimeAsync(1));
    expect(nameInput()).not.toBeNull();
    expect(query('hr')).toBeNull();

    await act(async () => sendCode(() => <hr />));
    expect(query('hr')).not.toBeNull();
  });
});

describe('the error of the page', () => {
  it('stands before the page, which is inert, and writes nothing to the console', async () => {
    const runtime = recordedRuntime();
    await show({ runtime });
    await typeName('Ada');
    const input = nameInput();

    await act(async () => runtime.page.setError({ message: 'Offline' }));
    expect(errorBox()?.outerHTML).toBe(
      '<div class="gui-app-error" role="alert"><p>Offline</p></div>',
    );
    expect(errorBox()?.nextElementSibling).toBe(surface());
    // React 18 does not know `inert`, and jsdom has no property for it.
    expect(surface()?.hasAttribute('inert')).toBe(true);
    expect(surface()?.hidden).toBe(false);

    await act(async () => runtime.page.setError(null));
    expect(errorBox()).toBeNull();
    expect(surface()?.hasAttribute('inert')).toBe(false);
    expect(nameInput()).toBe(input);
    expect(input?.value).toBe('Ada');
    expect(consoleError).not.toHaveBeenCalled();
  });

  it('hides the page for a fault of the library, and the console has the technical text', async () => {
    vi.useFakeTimers();
    const runtime = recordedRuntime([{ kind: 'display', type: 'acme-widget', uid: 'map' }]);
    const customWidgetLoaders = {
      'acme-widget': () => Promise.reject(new Error('No server')),
    };
    await show({ runtime, customWidgetLoaders });
    await act(() => vi.advanceTimersByTimeAsync(1000));

    expect(errorBox()?.textContent).toBe('This page cannot be shown.');
    expect(surface()?.hidden).toBe(true);
    expect(lines()).toContain('GolemUI form failed to initialize:');
  });

  it.each([
    { lang: 'ar', dir: 'rtl' },
    { lang: 'es', dir: 'ltr' },
    { lang: undefined, dir: null },
  ])('has the direction $dir for the language $lang', async ({ lang, dir }) => {
    const localization = lang === undefined ? undefined : identityTranslator(lang);
    const runtime = recordedRuntime(pageBody, { localization });
    runtime.page.setError({ message: 'Offline' });

    await show({ runtime });

    expect(errorBox()?.getAttribute('dir')).toBe(dir);
  });

  it('has the own view of the host with the health, in the place of the box', async () => {
    const runtime = recordedRuntime();
    runtime.page.setError({ message: 'Offline', code: 1200 });
    const errorView = ({ health }: AppErrorViewProps) => (
      <h1>
        {health.code}: {health.message}
      </h1>
    );

    await show({ runtime, errorView });

    expect(query('h1')?.textContent).toBe('1200: Offline');
    expect(errorBox()).toBeNull();
    expect(surface()?.hasAttribute('inert')).toBe(true);
  });

  it('has the box when the own view throws, keeps the page, and tries the view again', async () => {
    const runtime = recordedRuntime();
    const errorView = ({ health }: AppErrorViewProps) => {
      if (health.message === 'Offline') {
        throw new Error('No view');
      }
      return <h1>{health.message}</h1>;
    };
    await show({ runtime, errorView });
    await typeName('Ada');
    const input = nameInput();

    await act(async () => runtime.page.setError({ message: 'Offline' }));
    expect(errorBox()?.textContent).toBe('Offline');
    expect(nameInput()).toBe(input);
    expect(consoleError).toHaveBeenCalled();

    await act(async () => runtime.page.setError({ message: 'Busy' }));
    expect(query('h1')?.textContent).toBe('Busy');
    expect(errorBox()).toBeNull();
    expect(nameInput()).toBe(input);
    expect(startsAndStops(runtime)).toEqual(['start']);
  });
});

describe('the error of one widget', () => {
  const brokenBody = [
    ...pageBody,
    { kind: 'display', type: 'text', uid: 'price', props: { text: '{{ $fn.price() }}' } },
  ];
  const functions = {
    price: () => {
      throw new Error('No price');
    },
  };

  it('has the text of the language now, and an own view builds no widget again', async () => {
    let lang = 'en';
    let tell: ((lang: string) => void) | undefined;
    const localization: I18nTranslator = {
      get lang() {
        return lang;
      },
      translate: (key) => (key === 'golemui.app.widgetError' && lang === 'es' ? 'Sin parte' : key),
      subscribe(listener) {
        tell = listener;
        return () => undefined;
      },
    };
    const runtime = recordedRuntime(brokenBody, { functions, localization });
    await show({ runtime });
    const input = nameInput();
    expect(query('.gui-app-widget-error')?.outerHTML).toBe(
      '<div class="gui-app-widget-error"><p>This part cannot be shown.</p></div>',
    );

    await act(async () => {
      lang = 'es';
      tell?.(lang);
    });
    expect(query('.gui-app-widget-error')?.textContent).toBe('Sin parte');

    await show({ runtime, widgetErrorView: (_error, { uid }) => <i>{uid} is missing</i> });
    expect(query('i')?.textContent).toBe('price is missing');
    expect(query('.gui-app-widget-error')).toBeNull();
    expect(nameInput()).toBe(input);
  });
});

describe('the server render of the component', () => {
  it('has the page with its data, starts nothing, and the browser takes its markup', async () => {
    const runtime = recordedRuntime(pageBody, { data: { name: 'Ada' } });
    runtime.page.setError({ message: 'Offline' });
    const element = <TestApp runtime={runtime} className="large" />;

    container.innerHTML = renderToString(element);
    // React 18 warns about each layout effect in a server render that has a DOM, as this file has.
    consoleError.mockClear();
    expect(runtime.calls).toEqual([]);
    expect(nameInput()?.value).toBe('Ada');
    expect(errorBox()?.textContent).toBe('Offline');
    const input = nameInput();

    await act(async () => {
      root = hydrateRoot(container, element);
    });
    expect(nameInput()).toBe(input);
    expect(startsAndStops(runtime)).toEqual(['start']);
    expect(consoleError).not.toHaveBeenCalled();
  });

  it('has no page before the code of an own widget is loaded', () => {
    const runtime = recordedRuntime([{ kind: 'display', type: 'acme-widget', uid: 'map' }]);
    const loadMap = vi.fn(async (): Promise<(props: WithWidget) => ReactNode> => () => <hr />);

    const markup = renderToString(
      <TestApp runtime={runtime} customWidgetLoaders={{ 'acme-widget': loadMap }} />,
    );

    expect(markup).toBe('<div class="gui-app"><div class="gui-app-messages"></div></div>');
    expect(loadMap).not.toHaveBeenCalled();
    expect(runtime.calls).toEqual([]);
  });
});
