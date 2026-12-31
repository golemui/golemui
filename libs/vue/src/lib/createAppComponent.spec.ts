// @vitest-environment jsdom
import { identityTranslator, preloadFormWidgets, type WithWidget } from '@golemui/core';
import {
  type App,
  type Component,
  createApp,
  createSSRApp,
  type FunctionalComponent,
  h,
  KeepAlive,
  nextTick,
  ref,
  shallowReactive,
  shallowRef,
  Suspense,
  type VNodeChild,
} from 'vue';
import { renderToString } from 'vue/server-renderer';
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  appWidgetLoaders,
  openSubscriptions,
  pageBody,
  recordedRuntime,
  startsAndStops,
  switchingTranslator,
  TestApp,
} from './app.fixture';
import type { AppErrorViewProps, WidgetSetAppProps } from './AppComponent.types';
import FormComponent from './FormComponent.vue';
import type { WidgetErrorFallbackProps } from './FormComponent.types';
import {
  buildConfig,
  type InputComposableOutput,
  lastComposableOutput,
  noopValidators,
} from './ssr.fixture';

/**
 * The component that shows a running page body. The browser tests of `@golemui/ui-testing` check it
 * with real widgets. These specs check what only Vue has, and the calls to the runtime.
 *
 * Run: npx vitest run --config libs/vue/vite.config.ts src/lib/createAppComponent.spec.ts
 */

let app: App | undefined;
let container: HTMLDivElement;
let consoleError: ReturnType<typeof vi.spyOn>;
let consoleWarn: ReturnType<typeof vi.spyOn>;

/** Waits for the draw, the start of the runtime and the draws after it. */
const settle = async () => {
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

/** Mounts the component. The result gives it new props. */
const show = async (first: WidgetSetAppProps & { [attribute: string]: unknown }) => {
  const props = shallowReactive({ ...first });
  await mountHost(() => h(TestApp, { ...props }));
  return async (next: Partial<WidgetSetAppProps>) => {
    Object.assign(props, next);
    await settle();
  };
};

const query = <E extends Element = HTMLElement>(selector: string) =>
  container.querySelector<E>(selector);
const appRoot = () => query('.gui-app') as HTMLElement;
const surface = () => query('.gui-app-surface');
const nameInput = () => query<HTMLInputElement>('input[name="name"]');
const errorBox = () => query('.gui-app-error');
const typeName = async (name: string) => {
  lastComposableOutput<InputComposableOutput<string>>('name').onValueChanged(name);
  await settle();
};
const lines = () => consoleError.mock.calls.map((call: unknown[]) => String(call[0]));
/** An own widget: a line. */
const Rule: Component<WithWidget> = () => h('hr');

beforeAll(async () => {
  await preloadFormWidgets({ widgetLoaders: appWidgetLoaders });
});

beforeEach(() => {
  consoleError = vi.spyOn(console, 'error').mockImplementation(() => undefined);
  consoleWarn = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
  container = document.createElement('div');
  document.body.append(container);
});

afterEach(() => {
  unmount();
  container.remove();
  vi.useRealTimers();
  // Vue writes a warning for a wrong prop, a wrong hydration, or an attribute with no element.
  const warnings = consoleWarn.mock.calls;
  vi.restoreAllMocks();
  expect(warnings).toEqual([]);
});

describe('the root of the component', () => {
  it('is an empty div with no runtime', async () => {
    await show({ runtime: undefined });

    expect(container.innerHTML).toBe('<div class="gui-app"></div>');
  });

  it('has the attributes and the listeners of the host beside its own class', async () => {
    const onClick = vi.fn();
    await show({
      runtime: recordedRuntime(),
      class: ['large', { wide: true }],
      style: { maxWidth: '600px' },
      id: 'crm',
      'data-owner': 'sales',
      onClick,
    });

    expect(appRoot().className).toBe('gui-app large wide');
    expect(appRoot().style.maxWidth).toBe('600px');
    expect(appRoot().id).toBe('crm');
    expect(appRoot().dataset['owner']).toBe('sales');
    appRoot().click();
    expect(onClick).toHaveBeenCalledTimes(1);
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

    unmount();
    expect(startsAndStops(runtime)).toEqual(['start', 'stop']);
    expect(openSubscriptions(runtime)).toBe(0);
  });

  it.each([
    { how: 'with its state', remove: (isShown: { value: boolean }) => (isShown.value = false) },
    { how: 'at once', remove: unmount },
  ])('stops when a callback of the start removes the component $how', async ({ remove }) => {
    const isShown = ref(true);
    const runtime = recordedRuntime(pageBody, {}, () => remove(isShown));

    await mountHost(() => isShown.value && h(TestApp, { runtime }));

    expect(startsAndStops(runtime)).toEqual(['start', 'stop']);
    expect(openSubscriptions(runtime)).toBe(0);
  });

  it('gives an error of the start to the host, and keeps no subscription', async () => {
    const runtime = recordedRuntime(pageBody, {}, () => {
      throw new Error('No start');
    });
    const onError = vi.fn();
    app = createApp({ render: () => h(TestApp, { runtime }) });
    app.config.errorHandler = onError;

    app.mount(container);
    await settle();

    expect(onError.mock.calls.map(([error]) => (error as Error).message)).toEqual(['No start']);
    expect(startsAndStops(runtime)).toEqual(['start']);
    expect(openSubscriptions(runtime)).toBe(0);
  });

  it('stops the runtime before it starts another one, and keeps no element of it', async () => {
    const first = recordedRuntime(pageBody, { data: { name: 'Ada' } });
    const second = recordedRuntime(pageBody, { data: { name: 'Grace' } }, () => {
      expect(startsAndStops(first)).toEqual(['start', 'stop']);
    });
    const update = await show({ runtime: first });
    const input = nameInput();

    await update({ runtime: second });
    expect(nameInput()?.value).toBe('Grace');
    expect(nameInput()).not.toBe(input);
    expect(startsAndStops(second)).toEqual(['start']);

    await update({ runtime: undefined });
    expect(appRoot().childNodes).toHaveLength(0);
    expect(startsAndStops(second)).toEqual(['start', 'stop']);
  });

  it('goes from one component to the one beside it in one render, and is started after it', async () => {
    const first = recordedRuntime();
    const second = recordedRuntime(pageBody, { name: 'other', data: { name: 'Grace' } });
    const runtimes = shallowRef([first, second, undefined]);
    await mountHost(() => runtimes.value.map((runtime, key) => h(TestApp, { key, runtime })));

    runtimes.value = [second, undefined, first];
    await settle();

    expect(nameInput()?.value).toBe('Grace');
    for (const { page } of [first, second]) {
      page.setError({ message: 'Offline' });
    }
    await settle();
    expect(container.querySelectorAll('.gui-app-error')).toHaveLength(2);
    expect(startsAndStops(first).at(-1)).toBe('start');
    expect(startsAndStops(second).at(-1)).toBe('start');
  });

  it('is the same one when the host keeps it in a ref, which gives a proxy of it', async () => {
    const runtime = recordedRuntime();
    const inRef = ref(runtime);
    expect(inRef.value).not.toBe(runtime);
    const update = await show({ runtime: inRef.value });
    await typeName('Ada');
    const input = nameInput();

    await update({ runtime });

    expect(nameInput()).toBe(input);
    expect(startsAndStops(runtime)).toEqual(['start']);
  });

  it('does not start again after a change of a ref that a callback of the start read', async () => {
    const user = ref('Ada');
    const read: string[] = [];
    const runtime = recordedRuntime(pageBody, {}, () => read.push(user.value));
    await show({ runtime });

    user.value = 'Grace';
    await settle();

    expect(read).toEqual(['Ada']);
    expect(startsAndStops(runtime)).toEqual(['start']);
  });

  it('stops while KeepAlive has the component out of the document, and shows the page of now after it', async () => {
    const runtime = recordedRuntime();
    const isShown = ref(true);
    await mountHost(() =>
      h(KeepAlive, null, () => (isShown.value ? h(TestApp, { runtime }) : h('p'))),
    );
    await typeName('Ada');
    const input = nameInput();

    isShown.value = false;
    await settle();
    expect(startsAndStops(runtime)).toEqual(['start', 'stop']);
    expect(openSubscriptions(runtime)).toBe(0);
    runtime.page.setError({ message: 'Offline' });

    isShown.value = true;
    await settle();
    expect(startsAndStops(runtime)).toEqual(['start', 'stop', 'start']);
    expect(errorBox()?.textContent).toBe('Offline');
    expect(nameInput()).toBe(input);
    expect(input?.value).toBe('Ada');
  });

  it('never starts when a Suspense drops the component while it loads', async () => {
    const runtime = recordedRuntime();
    const isShown = ref(true);
    const NeverLoaded = { setup: () => new Promise<never>(() => undefined) };
    await mountHost(() =>
      h(Suspense, null, () =>
        isShown.value ? h('div', [h(TestApp, { runtime }), h(NeverLoaded)]) : h('p'),
      ),
    );

    isShown.value = false;
    await settle();

    expect(query('p')).not.toBeNull();
    expect(startsAndStops(runtime)).toEqual([]);
    expect(openSubscriptions(runtime)).toBe(0);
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
    query('form')?.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }));
    await settle();

    expect(onEvent.mock.calls.map(([event]) => event.name)).toEqual(['nameChanged']);
    expect(onSubmit.mock.calls).toEqual([[{ name: 'Ada' }]]);
  });

  it('does not take the submit of a form component inside an own widget for its own', async () => {
    const onSubmit = vi.fn();
    const innerSubmit = vi.fn();
    const InnerForm: Component<WithWidget> = () =>
      h(FormComponent, {
        config: { ...buildConfig(), formName: 'inner' },
        validators: noopValidators,
        onFormSubmit: innerSubmit,
      });
    const runtime = recordedRuntime([{ kind: 'display', type: 'acme-widget', uid: 'inner' }], {
      onSubmit,
    });
    await show({ runtime, customWidgetLoaders: { 'acme-widget': async () => InnerForm } });
    await vi.waitFor(() => expect(query('#inner')).not.toBeNull());

    query('#inner')?.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }));
    await settle();

    expect(innerSubmit).toHaveBeenCalledTimes(1);
    expect(onSubmit).not.toHaveBeenCalled();
  });

  it('builds no widget again for new maps with the same values, and takes null for no map', async () => {
    const markdown = () => '';
    const loadWidget = async () => Rule;
    const runtime = recordedRuntime();
    const maps = () => ({
      dependencies: { markdown },
      customWidgetLoaders: { 'acme-widget': loadWidget },
      itemRenderers: {},
    });
    const update = await show({ runtime, ...maps() });
    const input = nameInput();

    await update(maps());
    expect(nameInput()).toBe(input);

    const noMaps = { dependencies: null, customWidgetLoaders: null, itemRenderers: null };
    await update(noMaps as object);
    expect(nameInput()).not.toBeNull();
  });

  it('draws nothing of the page before the code of the widgets is there, for two seconds at most', async () => {
    vi.useFakeTimers();
    let sendCode!: (widget: Component<WithWidget>) => void;
    const code = new Promise<Component<WithWidget>>((resolve) => (sendCode = resolve));
    const runtime = recordedRuntime([
      ...pageBody,
      { kind: 'display', type: 'acme-widget', uid: 'late' },
    ]);
    // A page before it, with the same name. The wait is for each runtime.
    const update = await show({ runtime: recordedRuntime() });
    expect(surface()).not.toBeNull();

    await update({ runtime, customWidgetLoaders: { 'acme-widget': () => code } });
    expect(startsAndStops(runtime)).toEqual(['start']);

    await vi.advanceTimersByTimeAsync(1999);
    expect(surface()).toBeNull();

    await vi.advanceTimersByTimeAsync(1);
    expect(nameInput()).not.toBeNull();
    expect(query('hr')).toBeNull();

    sendCode(Rule);
    await vi.advanceTimersByTimeAsync(0);
    expect(query('hr')).not.toBeNull();
  });

  it('ends the wait for the code of the widgets when the page goes away', async () => {
    vi.useFakeTimers();
    const update = await show({
      runtime: recordedRuntime([{ kind: 'display', type: 'acme-widget', uid: 'late' }]),
      customWidgetLoaders: { 'acme-widget': () => new Promise(() => undefined) },
    });
    expect(vi.getTimerCount()).toBe(1);

    await update({ runtime: undefined });
    expect(vi.getTimerCount()).toBe(0);
  });
});

describe('the error of the page', () => {
  it('stands before the page, which is inert, and writes nothing to the console', async () => {
    const runtime = recordedRuntime();
    await show({ runtime });
    await typeName('Ada');
    const input = nameInput();

    runtime.page.setError({ message: 'Offline' });
    await settle();
    expect(errorBox()?.getAttribute('role')).toBe('alert');
    expect(errorBox()?.textContent).toBe('Offline');
    expect(errorBox()?.nextElementSibling).toBe(surface());
    // jsdom has no property `inert`, as an older browser.
    expect(surface()?.hasAttribute('inert')).toBe(true);
    expect(surface()?.hidden).toBe(false);

    runtime.page.setError(null);
    await settle();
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
    await vi.advanceTimersByTimeAsync(1000);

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

  const errorViewOf = (draw: (props: AppErrorViewProps) => VNodeChild) => {
    const view: FunctionalComponent<AppErrorViewProps> = (props) => draw(props) as never;
    view.props = ['health'];
    return view;
  };

  it('has the own view of the host with the health, in the place of the box', async () => {
    const runtime = recordedRuntime();
    runtime.page.setError({ message: 'Offline', code: 1200 });

    await show({
      runtime,
      errorView: errorViewOf(({ health }) => h('h1', `${health.code}: ${health.message}`)),
    });

    expect(query('h1')?.textContent).toBe('1200: Offline');
    expect(errorBox()).toBeNull();
    expect(surface()?.hasAttribute('inert')).toBe(true);
  });

  it('has the box when the own view throws, keeps the page, and tries the view again', async () => {
    const runtime = recordedRuntime();
    const errorView = errorViewOf(({ health }) => {
      if (health.message === 'Offline') {
        throw new Error('No view');
      }
      return h('h1', health.message);
    });
    await show({ runtime, errorView });
    await typeName('Ada');
    const input = nameInput();

    runtime.page.setError({ message: 'Offline' });
    await settle();
    expect(errorBox()?.textContent).toBe('Offline');
    expect(nameInput()).toBe(input);
    expect(lines()).toEqual(['Error: No view']);
    // The development build of Vue also writes a warning for each error.
    consoleWarn.mockClear();

    runtime.page.setError({ message: 'Busy' });
    await settle();
    expect(query('h1')?.textContent).toBe('Busy');
    expect(errorBox()).toBeNull();
    expect(nameInput()).toBe(input);
    expect(startsAndStops(runtime)).toEqual(['start']);
  });

  it('keeps the own view when a handler of it fails, and the host gets this error', async () => {
    const runtime = recordedRuntime();
    runtime.page.setError({ message: 'Offline' });
    const retry = async () => {
      throw new Error('Still offline');
    };
    const errorView = errorViewOf(() => h('button', { class: 'retry', onClick: retry }));
    const onError = vi.fn();
    app = createApp({ render: () => h(TestApp, { runtime, errorView }) });
    app.config.errorHandler = onError;
    app.mount(container);
    await settle();

    query('.retry')?.click();
    await vi.waitFor(() => expect(onError).toHaveBeenCalledTimes(1));

    expect(query('.retry')).not.toBeNull();
    expect(errorBox()).toBeNull();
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
    const { localization, change } = switchingTranslator({
      es: { 'golemui.app.widgetError': 'Sin parte' },
    });
    const runtime = recordedRuntime(brokenBody, { functions, localization });
    const update = await show({ runtime });
    const input = nameInput();
    expect(query('.gui-app-widget-error')?.textContent).toBe('This part cannot be shown.');
    expect(query('.gui-app-widget-error')?.hasAttribute('role')).toBe(false);

    change('es');
    await settle();
    expect(query('.gui-app-widget-error')?.textContent).toBe('Sin parte');

    const widgetErrorView: FunctionalComponent<WidgetErrorFallbackProps> = ({ widget }) =>
      h('i', `${widget.uid} is missing`);
    widgetErrorView.props = ['error', 'widget'];
    await update({ widgetErrorView });
    expect(query('i')?.textContent).toBe('price is missing');
    expect(query('.gui-app-widget-error')).toBeNull();
    expect(nameInput()).toBe(input);
  });
});

describe('the server render of the component', () => {
  it('has the page with its data, starts nothing, and the browser takes its markup', async () => {
    const runtime = recordedRuntime(pageBody, { data: { name: 'Ada' } });
    runtime.page.setError({ message: 'Offline' });
    const hostApp = () => createSSRApp({ render: () => h(TestApp, { runtime, class: 'large' }) });

    container.innerHTML = await renderToString(hostApp());
    expect(runtime.calls).toEqual([]);
    expect(nameInput()?.value).toBe('Ada');
    expect(errorBox()?.textContent).toBe('Offline');
    expect(surface()?.hasAttribute('inert')).toBe(true);
    const input = nameInput();

    app = hostApp();
    app.mount(container);
    await settle();
    expect(nameInput()).toBe(input);
    expect(startsAndStops(runtime)).toEqual(['start']);
    expect(consoleError).not.toHaveBeenCalled();
  });

  it('has no page before the code of an own widget is loaded', async () => {
    const runtime = recordedRuntime([{ kind: 'display', type: 'acme-widget', uid: 'map' }]);
    const loadMap = vi.fn(async () => Rule);

    container.innerHTML = await renderToString(
      createSSRApp(TestApp, { runtime, customWidgetLoaders: { 'acme-widget': loadMap } }),
    );

    expect(surface()).toBeNull();
    expect(appRoot().children).toHaveLength(1);
    expect(query('.gui-app-messages')).not.toBeNull();
    expect(loadMap).not.toHaveBeenCalled();
    expect(runtime.calls).toEqual([]);
  });
});
