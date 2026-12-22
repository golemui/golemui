// @vitest-environment jsdom
import {
  enableDevMode,
  type FormEvent,
  type FormHealth,
  type FormInitConfig,
  type FormSubmitEvent,
  type FormWidget,
  preloadFormWidgets,
  type WithWidget,
} from '@golemui/core';
import { html, LitElement } from 'lit';
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import type { FormElement } from './components/form/form.element';
import type { WidgetErrorFallback } from './components/widget/widget-error-fallback';
import {
  type InputAdapter,
  afterLitRenderSchedule,
  lastAdapter,
  noopValidators,
  stubWidgetLoaders,
} from './ssr.fixture';
import { safeDefine } from '@golemui/lit-utils';
import './components/widget/widget-element';

type StubConfig = FormInitConfig<WithWidget>;

class ThrowsInConstructorElement extends LitElement {
  widget!: WithWidget['widget'];

  constructor() {
    super();
    throw new Error('constructor failed');
  }
}

/** Every update of this element rejects its update promise, which the test reads. */
const renderErrors: unknown[] = [];

class ThrowsInRenderElement extends LitElement {
  widget!: WithWidget['widget'];

  override createRenderRoot() {
    return this;
  }

  override connectedCallback() {
    super.connectedCallback();
    this.updateComplete.catch((error: unknown) => renderErrors.push(error));
  }

  override render() {
    throw new Error('render failed');
  }
}

safeDefine('gui-throws-in-constructor', ThrowsInConstructorElement);
safeDefine('gui-throws-in-render', ThrowsInRenderElement);

// The fixture loaders resolve to element classes, the form config expects widget instances.
const widgetLoaders = {
  ...stubWidgetLoaders,
  throwsInConstructor: async () => ThrowsInConstructorElement,
  throwsInRender: async () => ThrowsInRenderElement,
} as unknown as StubConfig['widgetLoaders'];

const rootLayout = (children: unknown[]) => ({
  form: { uid: 'root', kind: 'layout', type: 'flex', children },
});

const firstNameInput = { uid: 'firstName', kind: 'input', type: 'textinput', path: 'firstName' };

const configWith = (widget: Record<string, unknown>): StubConfig => ({
  formName: 'errors',
  formDef: rootLayout([widget, firstNameInput]),
  widgetLoaders,
  data: { firstName: 'Ada', lastName: 'Lovelace' },
});

let form: FormElement;

const mountForm = async (config: StubConfig) => {
  form = document.createElement('gui-core-form') as FormElement;
  form.validators = noopValidators;
  form.config = config;
  document.body.append(form);
  await afterLitRenderSchedule();
};

const inputValue = (uid: string) => form.querySelector<HTMLInputElement>(`input#${uid}`)?.value;

const setFirstNameValue = async (value: string) => {
  lastAdapter<InputAdapter<string>>('firstName').onValueChanged(value);
  await afterLitRenderSchedule();
};

/** Waits until no Lit element in the form has an update pending, also the ones a render adds. */
const updatesOfEveryLevel = async () => {
  const pendingElements = () =>
    ([form, ...form.querySelectorAll('*')] as Partial<LitElement>[]).filter(
      (element) => element.isUpdatePending,
    );
  for (let pending = pendingElements(); pending.length > 0; pending = pendingElements()) {
    await Promise.all(pending.map((element) => element.updateComplete));
  }
};

beforeAll(async () => {
  // The constructor case is not preloaded, like a widget that the browser imports on demand.
  const { throwsInConstructor: _notPreloaded, ...preloadedLoaders } = widgetLoaders;
  await preloadFormWidgets({ widgetLoaders: preloadedLoaders });
});

beforeEach(() => {
  // The failed load is logged, which is expected here.
  vi.spyOn(console, 'error').mockImplementation(() => undefined);
  renderErrors.length = 0;
});

afterEach(() => {
  document.body.innerHTML = '';
  vi.restoreAllMocks();
});

describe('a widget that throws in its constructor', () => {
  // The constructor runs after the dynamic import, inside the try of the widget element.
  it('is reported as a widget that could not be loaded, and its sibling takes a new value', async () => {
    await mountForm(
      configWith({ uid: 'broken', kind: 'input', type: 'throwsInConstructor', path: 'b' }),
    );
    await vi.waitFor(() =>
      expect(form.querySelector('.gui-form-health-error')?.textContent).toContain(
        '[30] Widget "throwsInConstructor" could not be loaded',
      ),
    );
    expect(form.querySelector('form')?.textContent).not.toContain('failed with:');

    await setFirstNameValue('Grace');

    expect(inputValue('firstName')).toBe('Grace');
  });

  it('sets the load error again when the health changes to ok and the constructor throws again', async () => {
    await mountForm(
      configWith({ uid: 'broken', kind: 'input', type: 'throwsInConstructor', path: 'b' }),
    );
    await vi.waitFor(() => expect(form.health).toMatchObject({ status: 'errored', code: 30 }));

    form.setHealth({ status: 'ok' });
    await afterLitRenderSchedule();

    expect(form.health).toEqual({
      status: 'errored',
      message: '[30] Widget "throwsInConstructor" could not be loaded',
      code: 30,
    });
  });

  // A widget set can render a widget object of before, for example in a render of its own while
  // the form waits for the health.
  it('loads its type again only when the health changes to ok, also after it showed the widget of before in the meantime', async () => {
    type WidgetHost = HTMLElement & { widget: FormWidget<string> };
    const hostOf = (uid: string) =>
      [...form.querySelectorAll<WidgetHost>('gui-widget')].find(
        (element) => element.widget?.uid === uid,
      ) as WidgetHost;
    const loadErrorLines = () =>
      vi
        .mocked(console.error)
        .mock.calls.filter((call) => String(call[0]).includes('could not be loaded')).length;
    await mountForm({
      ...configWith({ uid: 'broken', kind: 'input', type: 'loadedOnDemand', path: 'b' }),
      widgetLoaders: {
        ...widgetLoaders,
        loadedOnDemand: () => stubWidgetLoaders.textinput(),
      } as unknown as StubConfig['widgetLoaders'],
    });
    await vi.waitFor(() => expect(form.querySelector('input#broken')).not.toBeNull());
    const widgetBefore = hostOf('broken').widget;
    form.replaceDefinition(
      rootLayout([
        { uid: 'broken', kind: 'input', type: 'throwsInConstructor', path: 'b' },
        firstNameInput,
      ]) as StubConfig['formDef'],
    );
    await vi.waitFor(() => expect(form.health).toMatchObject({ status: 'errored', code: 30 }));
    const host = hostOf('broken');
    const failedWidget = host.widget;

    host.widget = widgetBefore;
    await afterLitRenderSchedule();
    host.widget = { ...failedWidget };
    await afterLitRenderSchedule();

    expect(failedWidget.type).toBe('throwsInConstructor');
    expect(loadErrorLines()).toBe(1);

    form.setHealth({ status: 'ok' });
    await vi.waitFor(() => expect(loadErrorLines()).toBe(2));
  });

  it('loads nothing while its form is out of the document after a failed load of another type before it', async () => {
    type WidgetHost = HTMLElement & { widget: FormWidget<string> };
    const loadErrorLines = () =>
      vi
        .mocked(console.error)
        .mock.calls.filter((call) => String(call[0]).includes('could not be loaded')).length;
    await mountForm({
      ...configWith({ uid: 'broken', kind: 'input', type: 'failsToImport', path: 'b' }),
      widgetLoaders: {
        ...widgetLoaders,
        failsToImport: () => Promise.reject(new Error('The import failed')),
      } as StubConfig['widgetLoaders'],
    });
    await vi.waitFor(() => expect(loadErrorLines()).toBe(1));
    const host = [...form.querySelectorAll<WidgetHost>('gui-widget')].find(
      (element) => element.widget?.uid === 'broken',
    ) as WidgetHost;
    host.widget = { ...host.widget, type: 'throwsInConstructor' };
    await vi.waitFor(() => expect(loadErrorLines()).toBe(2));

    form.remove();
    form.setHealth({ status: 'ok' });
    await afterLitRenderSchedule();

    expect(loadErrorLines()).toBe(2);

    document.body.append(form);
    await vi.waitFor(() => expect(loadErrorLines()).toBe(3));
  });

  it('gives a new object of the widget that shows to its element while the type of that widget loads again', async () => {
    type WidgetHost = HTMLElement & { widget: FormWidget<string> };
    const hostOf = (uid: string) =>
      [...form.querySelectorAll<WidgetHost>('gui-widget')].find(
        (element) => element.widget?.uid === uid,
      ) as WidgetHost;
    await mountForm({
      ...configWith({ uid: 'broken', kind: 'input', type: 'loadedOnDemand', path: 'b' }),
      widgetLoaders: {
        ...widgetLoaders,
        loadedOnDemand: () => stubWidgetLoaders.textinput(),
      } as unknown as StubConfig['widgetLoaders'],
    });
    await vi.waitFor(() => expect(form.querySelector('input#broken')).not.toBeNull());
    const widgetBefore = hostOf('broken').widget;
    form.replaceDefinition(
      rootLayout([
        { uid: 'broken', kind: 'input', type: 'throwsInConstructor', path: 'b' },
        firstNameInput,
      ]) as StubConfig['formDef'],
    );
    await vi.waitFor(() => expect(form.health).toMatchObject({ status: 'errored', code: 30 }));
    const host = hostOf('broken');
    host.widget = widgetBefore;
    await afterLitRenderSchedule();

    // The change to ok loads the type of the widget again, because the constructor failure
    // removed the loaded component.
    form.setHealth({ status: 'ok' });
    host.widget = {
      ...widgetBefore,
      label: 'New label',
      on: { change: 'brokenRenamed' },
    } as FormWidget<string>;
    await afterLitRenderSchedule();
    const names: string[] = [];
    form.addEventListener('formEvent', (event) =>
      names.push((event as CustomEvent<FormEvent>).detail.name),
    );
    lastAdapter<InputAdapter<string>>('broken').onValueChanged('Ada');

    expect(form.health).toEqual({ status: 'ok' });
    // The label in the DOM comes from the store, so the test reads the widget of the element.
    const shown = host.firstElementChild as HTMLElement & { widget: { label?: string } };
    expect(shown.widget.label).toBe('New label');
    expect(names).toEqual(['brokenRenamed']);
  });
});

describe('a widget that throws while rendering', () => {
  it('rejects its own update, shows no fallback, and its sibling takes a new value', async () => {
    await mountForm(
      configWith({ uid: 'broken', kind: 'input', type: 'throwsInRender', path: 'b' }),
    );

    expect(renderErrors).toEqual([new Error('render failed')]);
    expect(form.querySelector('#host-errors-broken')?.innerHTML).toBe('');
    expect(form.querySelector('form')?.textContent).not.toContain('failed with:');
    expect(form.health).toEqual({ status: 'ok' });
    expect(inputValue('firstName')).toBe('Ada');

    await setFirstNameValue('Grace');

    expect(inputValue('firstName')).toBe('Grace');
  });
});

describe('a widget that fails to load', () => {
  it('lets its sibling take a new value, and the form submits it', async () => {
    const submits: FormSubmitEvent[] = [];
    await mountForm({
      formDef: rootLayout([
        { uid: 'missing', kind: 'input', type: 'missing', path: 'missing' },
        firstNameInput,
      ]),
      widgetLoaders: {
        ...widgetLoaders,
        missing: () => Promise.reject(new Error('The import failed')),
      },
      data: { firstName: 'Ada' },
    });
    form.addEventListener('formSubmit', (event) =>
      submits.push((event as CustomEvent<FormSubmitEvent>).detail),
    );
    await vi.waitFor(() =>
      expect(form.querySelector('.gui-form-health-error')?.textContent).toContain(
        '[30] Widget "missing" could not be loaded',
      ),
    );

    await setFirstNameValue('Grace');
    form.querySelector('form')?.dispatchEvent(new Event('submit', { cancelable: true }));

    expect(inputValue('firstName')).toBe('Grace');
    expect(submits).toHaveLength(1);
    expect(submits[0].data).toEqual({ firstName: 'Grace' });
  });
});

describe('a widget whose load failed', () => {
  const loadError: FormHealth = {
    status: 'errored',
    message: '[30] Widget "retried" could not be loaded',
    code: 30,
  };

  /** A loader of the stub textinput that fails at the calls in `failingCalls`, counted from 1. */
  const loaderFailingAt = (failingCalls: number[]) => {
    const loader = vi.fn(() =>
      failingCalls.includes(loader.mock.calls.length)
        ? Promise.reject(new Error('The import failed'))
        : stubWidgetLoaders.textinput(),
    );
    return loader;
  };

  const mountWithLoader = (loader: () => Promise<unknown>) =>
    mountForm({
      formName: 'errors',
      formDef: rootLayout([
        { uid: 'retried', kind: 'input', type: 'retried', path: 'retried' },
        firstNameInput,
      ]),
      widgetLoaders: { ...widgetLoaders, retried: loader } as StubConfig['widgetLoaders'],
      data: { firstName: 'Ada' },
    });

  it('loads its type again when the health changes to ok, and shows the widget', async () => {
    const loader = loaderFailingAt([1]);
    await mountWithLoader(loader);
    await vi.waitFor(() => expect(form.health).toEqual(loadError));

    form.setHealth({ status: 'ok' });
    await vi.waitFor(() => expect(form.querySelector('input#retried')).not.toBeNull());

    expect(form.health).toEqual({ status: 'ok' });
    expect(form.querySelector('.gui-form-health-error')).toBeNull();
    expect(loader).toHaveBeenCalledTimes(2);
  });

  it('sets the load error again when the second load fails, and loads no third time', async () => {
    const loader = loaderFailingAt([1, 2]);
    await mountWithLoader(loader);
    await vi.waitFor(() => expect(form.health).toEqual(loadError));

    form.setHealth({ status: 'ok' });
    await vi.waitFor(() => expect(loader).toHaveBeenCalledTimes(2));
    await vi.waitFor(() => expect(form.health).toEqual(loadError));
    await afterLitRenderSchedule();

    expect(loader).toHaveBeenCalledTimes(2);
    expect(form.querySelector('input#retried')).toBeNull();
  });

  it('loads one time again when the definition that waited gives the widget a new object', async () => {
    const loader = loaderFailingAt([1]);
    await mountWithLoader(loader);
    await vi.waitFor(() => expect(form.health).toEqual(loadError));
    form.setData({ firstName: 'Grace' });
    form.replaceDefinition(
      rootLayout([
        { uid: 'retried', kind: 'input', type: 'retried', path: 'retried', label: 'Again' },
        firstNameInput,
      ]) as StubConfig['formDef'],
    );
    await afterLitRenderSchedule();
    expect(loader).toHaveBeenCalledTimes(1);

    form.setHealth({ status: 'ok' });
    await vi.waitFor(() => expect(form.querySelector('input#retried')).not.toBeNull());
    await afterLitRenderSchedule();

    expect(loader).toHaveBeenCalledTimes(2);
    expect(lastAdapter<InputAdapter<string>>('retried').templateData.label).toBe('Again');
  });

  // A widget set can render a copy of the widget object, for example in a render of its own while
  // the form waits for the health.
  it('loads nothing for a new object of the widget before the health changes to ok', async () => {
    const loader = loaderFailingAt([1]);
    await mountWithLoader(loader);
    await vi.waitFor(() => expect(form.health).toEqual(loadError));
    type WidgetHost = HTMLElement & { widget: FormWidget<string> };
    const host = [...form.querySelectorAll<WidgetHost>('gui-widget')].find(
      (element) => element.widget?.uid === 'retried',
    ) as WidgetHost;

    host.widget = { ...host.widget };
    await afterLitRenderSchedule();

    expect(loader).toHaveBeenCalledTimes(1);
    expect(form.health).toEqual(loadError);

    form.setHealth({ status: 'ok' });
    await vi.waitFor(() => expect(form.querySelector('input#retried')).not.toBeNull());

    expect(loader).toHaveBeenCalledTimes(2);
  });

  it('loads nothing when the health changes to ok while its form is out of the document, and loads its type when the form is back', async () => {
    const loader = loaderFailingAt([1]);
    await mountWithLoader(loader);
    await vi.waitFor(() => expect(form.health).toEqual(loadError));

    form.remove();
    form.setHealth({ status: 'ok' });
    await afterLitRenderSchedule();

    expect(loader).toHaveBeenCalledTimes(1);

    document.body.append(form);
    await vi.waitFor(() => expect(form.querySelector('input#retried')).not.toBeNull());

    expect(loader).toHaveBeenCalledTimes(2);
  });

  it('loads its type when a definition gives the widget its type back after the health changed to ok', async () => {
    const loader = loaderFailingAt([1]);
    await mountWithLoader(loader);
    await vi.waitFor(() => expect(form.health).toEqual(loadError));
    const withRetried = (type: string, label: string) =>
      rootLayout([
        { uid: 'retried', kind: 'input', type, path: 'retried', label },
        firstNameInput,
      ]) as StubConfig['formDef'];

    // The definition waits for the health, so the load of the health change and the preloaded
    // type of the definition come with one change of the store.
    form.replaceDefinition(withRetried('textinput', 'Preloaded'));
    form.setHealth({ status: 'ok' });
    await afterLitRenderSchedule();
    expect(form.querySelector('input#retried')?.getAttribute('data-label')).toBe('Preloaded');

    form.replaceDefinition(withRetried('retried', 'Loaded'));
    await afterLitRenderSchedule();
    await afterLitRenderSchedule();

    expect(form.querySelector('input#retried')?.getAttribute('data-label')).toBe('Loaded');
    expect(form.health).toEqual({ status: 'ok' });
    expect(loader).toHaveBeenCalledTimes(2);
  });
});

describe('a widget that a new definition removes while its type loads', () => {
  const retried = { uid: 'retried', kind: 'input', type: 'retried', path: 'retried' };

  // The stub flex renders its children without keys. So a definition without the last child
  // removes the gui-widget of that child.
  const mountWithRetriedLast = (loader: () => Promise<unknown>) =>
    mountForm({
      formName: 'errors',
      formDef: rootLayout([firstNameInput, retried]),
      widgetLoaders: { ...widgetLoaders, retried: loader } as StubConfig['widgetLoaders'],
      data: { firstName: 'Ada' },
    });

  /** A loader whose load ends only when the test rejects it. */
  const loaderRejectedByTheTest = () => {
    let rejectLoad: (error: Error) => void = () => undefined;
    const loader = vi.fn(
      () =>
        new Promise((_resolve, reject) => {
          rejectLoad = reject;
        }),
    );
    return { loader, rejectLoad: (error: Error) => rejectLoad(error) };
  };

  it('sets no load error when its first load fails after the removal', async () => {
    const { loader, rejectLoad } = loaderRejectedByTheTest();
    await mountWithRetriedLast(loader);
    expect(loader).toHaveBeenCalledTimes(1);

    form.replaceDefinition(rootLayout([firstNameInput]) as StubConfig['formDef']);
    await afterLitRenderSchedule();
    rejectLoad(new Error('The import failed'));
    await afterLitRenderSchedule();

    expect(form.querySelectorAll('gui-widget')).toHaveLength(2);
    expect(form.health).toEqual({ status: 'ok' });
  });

  it('sets no load error when the change to ok shows a definition without the widget and the load that the change starts fails', async () => {
    const loader = vi.fn(() => Promise.reject(new Error('The import failed')));
    await mountWithRetriedLast(loader);
    await vi.waitFor(() => expect(form.health).toMatchObject({ status: 'errored', code: 30 }));

    // The definition waits for the health, so the change to ok shows it.
    form.replaceDefinition(rootLayout([firstNameInput]) as StubConfig['formDef']);
    form.setHealth({ status: 'ok' });
    await vi.waitFor(() => expect(loader).toHaveBeenCalledTimes(2));
    await afterLitRenderSchedule();

    expect(form.querySelectorAll('gui-widget')).toHaveLength(2);
    expect(form.health).toEqual({ status: 'ok' });
  });

  // A move disconnects the gui-widget and connects it again before the load ends.
  it('sets the load error when the load fails after its form moved in the document', async () => {
    const { loader, rejectLoad } = loaderRejectedByTheTest();
    await mountWithRetriedLast(loader);

    const otherParent = document.createElement('section');
    document.body.append(otherParent);
    otherParent.append(form);
    rejectLoad(new Error('The import failed'));
    await afterLitRenderSchedule();

    expect(loader).toHaveBeenCalledTimes(1);
    expect(form.health).toEqual({
      status: 'errored',
      message: '[30] Widget "retried" could not be loaded',
      code: 30,
    });
  });
});

describe('a gui-widget with no form above it whose connectedCallback runs after it left the document', () => {
  // Its connectedCallback removes the element after it. When one `append` call inserts both, the
  // removed element runs its connectedCallback after the removal, as in a browser.
  class RemovesNextElement extends HTMLElement {
    connectedCallback() {
      this.nextElementSibling?.remove();
    }
  }
  safeDefine('gui-removes-next-element', RemovesNextElement);

  // Without a form the load fails at once, while the gui-widget is out of the document. jsdom
  // sends no `unhandledrejection` event, so the test listens to the event of the process.
  it('drops the failure of its load without an unhandled rejection and without a console line', async () => {
    const rejections: unknown[] = [];
    const recordRejection = (reason: unknown) => rejections.push(reason);
    const host = document.createElement('gui-widget') as HTMLElement & { widget: unknown };
    host.widget = { uid: 'name', kind: 'input', type: 'textinput', path: 'name' };
    process.on('unhandledRejection', recordRejection);

    try {
      document.body.append(document.createElement('gui-removes-next-element'), host);
      await afterLitRenderSchedule();
    } finally {
      process.off('unhandledRejection', recordRejection);
    }

    // The connectedCallback of the gui-widget ran: it sets the display.
    expect(host.isConnected).toBe(false);
    expect(host.style.display).toBe('contents');
    expect(rejections).toEqual([]);
    const loadErrorLines = vi
      .mocked(console.error)
      .mock.calls.filter((call) => String(call[0]).includes('could not be loaded'));
    expect(loadErrorLines).toEqual([]);
  });
});

describe('a widget with an error and no computed values', () => {
  const totalText = {
    uid: 'total',
    kind: 'display',
    type: 'text',
    props: { text: 'Total: {{ $form.price.toFixed(2) }}' },
  };

  const mountWithFallback = async (fallback?: WidgetErrorFallback) => {
    form = document.createElement('gui-core-form') as FormElement;
    form.validators = noopValidators;
    form.widgetErrorFallback = fallback;
    form.config = {
      formName: 'errors',
      formDef: rootLayout([totalText, firstNameInput]),
      widgetLoaders,
      data: { firstName: 'Ada' },
    };
    document.body.append(form);
    await afterLitRenderSchedule();
  };

  it('renders the default fallback in its place, and the widget once the data gives it values', async () => {
    await mountWithFallback();

    const fallback = form.querySelector('.gui-widget-error');
    expect(fallback?.getAttribute('role')).toBe('alert');
    expect(fallback?.textContent).toContain('text[total]');
    expect(fallback?.textContent).toContain('[40] Failed to evaluate');
    expect(form.querySelector('#total')).toBeNull();
    expect(inputValue('firstName')).toBe('Ada');

    form.setData({ firstName: 'Ada', price: 2 });
    await afterLitRenderSchedule();

    expect(form.querySelector('.gui-widget-error')).toBeNull();
    expect(form.querySelector('#total')?.textContent).toBe('Total: 2.00');
  });

  it('gives the widgetErrorFallback an Error whose cause is the error of the widget, and the same Error for the same error', async () => {
    const calls: [Error, FormWidget<string>][] = [];
    const recordingFallback: WidgetErrorFallback = (error, widget) => {
      calls.push([error, widget]);
      return html`<p class="custom-fallback">${widget.uid}</p>`;
    };
    await mountWithFallback(recordingFallback);
    const widgetError = form.context.store.getState().instances.errors['total'];

    expect(form.querySelector('.custom-fallback')?.textContent).toBe('total');
    expect(form.querySelector('.gui-widget-error')).toBeNull();
    const [error, widget] = calls[calls.length - 1];
    expect(error).toBeInstanceOf(Error);
    expect(error.message).toBe(widgetError.message);
    expect((error as Error & { cause?: unknown }).cause).toBe(widgetError);
    expect(widget.uid).toBe('total');
    expect(widget.type).toBe('text');

    // Another fallback renders the same error again.
    const renderCount = calls.length;
    form.widgetErrorFallback = (...args) => recordingFallback(...args);
    await afterLitRenderSchedule();

    expect(calls.length).toBe(renderCount + 1);
    expect(calls[calls.length - 1][0]).toBe(error);
  });

  it('renders the default fallback with the inline styles of the box of a render crash', async () => {
    await mountWithFallback();

    const box = form.querySelector<HTMLElement>('.gui-widget-error');
    expect(box?.style.border).toBe('1px solid red');
    expect(box?.style.padding).toBe('4px');
    expect(box?.querySelector('code')?.style.fontWeight).toBe('bold');
    const message = box?.querySelector('p');
    expect(message?.style.color).toBe('red');
    expect(message?.style.marginTop).toBe('4px');
    expect(message?.querySelector('code')?.textContent).toContain('[40] Failed to evaluate');
  });

  /** A fallback that records the error of each call. */
  const recordingFallback = () => {
    const errors: Error[] = [];
    const fallback: WidgetErrorFallback = (error, widget) => {
      errors.push(error);
      return html`<p class="custom-fallback">${widget.uid}: ${error.message}</p>`;
    };
    return { errors, fallback };
  };

  const mountTotal = async ({
    children = [totalText, firstNameInput],
    data = {},
    fallback,
  }: {
    children?: Record<string, unknown>[];
    data?: Record<string, unknown>;
    fallback?: WidgetErrorFallback;
  }) => {
    form = document.createElement('gui-core-form') as FormElement;
    form.validators = noopValidators;
    form.widgetErrorFallback = fallback;
    form.config = { formName: 'errors', formDef: rootLayout(children), widgetLoaders, data };
    document.body.append(form);
    await afterLitRenderSchedule();
  };

  const setData = async (data: Record<string, unknown>) => {
    form.setData(data);
    await afterLitRenderSchedule();
  };

  it('keeps the widget with its last values when its expression fails after a computation', async () => {
    await mountTotal({ data: { price: 2 } });
    expect(form.querySelector('#total')?.textContent).toBe('Total: 2.00');

    await setData({ price: 'abc' });

    expect(form.querySelector('.gui-widget-error')).toBeNull();
    expect(form.querySelector('#total')?.textContent).toBe('Total: 2.00');
  });

  it('follows the error of the widget that a new definition gives to the place of another widget', async () => {
    await mountTotal({ children: [firstNameInput, totalText] });
    expect(form.querySelector('.gui-widget-error')?.textContent).toContain('text[total]');

    form.replaceDefinition(rootLayout([totalText]) as StubConfig['formDef']);
    await afterLitRenderSchedule();
    expect(form.querySelector('input#firstName')).toBeNull();
    expect(form.querySelector('.gui-widget-error')?.textContent).toContain('text[total]');

    await setData({ price: 2 });

    expect(form.querySelector('.gui-widget-error')).toBeNull();
    expect(form.querySelector('#total')?.textContent).toBe('Total: 2.00');
  });

  it('calls no fallback while its form is out of the document, and follows the error again when the form is back', async () => {
    const first = recordingFallback();
    await mountTotal({ fallback: first.fallback });
    const firstCalls = first.errors.length;
    expect(form.querySelector('.custom-fallback')?.textContent).toContain('total: [40]');

    form.remove();
    await setData({ price: 'abc' });
    const second = recordingFallback();
    form.widgetErrorFallback = second.fallback;
    await afterLitRenderSchedule();

    expect(first.errors).toHaveLength(firstCalls);
    expect(second.errors).toEqual([]);

    document.body.append(form);
    await afterLitRenderSchedule();

    expect(second.errors.at(-1)?.message).toContain('is not a function');
    expect(form.querySelector('.custom-fallback')?.textContent).toContain('is not a function');

    await setData({ price: 2 });

    expect(form.querySelector('.custom-fallback')).toBeNull();
    expect(form.querySelector('#total')?.textContent).toBe('Total: 2.00');
  });

  it('starts no error subscription while its form is out of the document', async () => {
    await mountTotal({ data: { price: 2 } });
    form.remove();
    const subscribe = vi.spyOn(form.context.widgetErrorSource, 'subscribe');

    // The form renders the root widget of the new definition also out of the document.
    form.replaceDefinition(rootLayout([totalText]) as StubConfig['formDef']);
    await afterLitRenderSchedule();

    expect(subscribe).not.toHaveBeenCalled();

    document.body.append(form);
    await afterLitRenderSchedule();

    expect(subscribe).toHaveBeenCalledWith('root', expect.any(Function));
  });

  it('stops every error subscription when its form leaves the document, also after new definitions moved its widgets', async () => {
    const amount = {
      uid: 'amount',
      kind: 'display',
      type: 'text',
      props: { text: 'Amount: {{ $form.amount }}' },
    };
    await mountTotal({ children: [amount, totalText] });
    const source = form.context.widgetErrorSource;
    const subscribe = source.subscribe;
    let activeSubscriptions = 0;
    vi.spyOn(source, 'subscribe').mockImplementation((uid, listener) => {
      activeSubscriptions += 1;
      const stop = subscribe(uid, listener);
      let stopped = false;
      return () => {
        if (!stopped) {
          stopped = true;
          activeSubscriptions -= 1;
        }
        stop();
      };
    });

    // The two widgets change places two times, so each gui-widget of the layout gets another uid
    // two times.
    form.replaceDefinition(rootLayout([totalText, amount]) as StubConfig['formDef']);
    await afterLitRenderSchedule();
    form.replaceDefinition(rootLayout([amount, totalText]) as StubConfig['formDef']);
    await afterLitRenderSchedule();
    expect(activeSubscriptions).toBeGreaterThan(0);

    form.remove();

    expect(activeSubscriptions).toBe(0);
  });

  it('follows the error of its widget again after the gui-widget had no widget for one update', async () => {
    await mountTotal({});
    type WidgetHost = HTMLElement & { widget: FormWidget<string> | undefined };
    const host = [...form.querySelectorAll<WidgetHost>('gui-widget')].find(
      (element) => element.widget?.uid === 'total',
    ) as WidgetHost;
    const total = host.widget;

    host.widget = undefined;
    await afterLitRenderSchedule();
    expect(host.querySelector('.gui-widget-error')).toBeNull();
    host.widget = total;
    await afterLitRenderSchedule();
    expect(host.querySelector('.gui-widget-error')?.textContent).toContain('text[total]');

    await setData({ price: 2 });

    expect(host.querySelector('.gui-widget-error')).toBeNull();
    expect(host.querySelector('#total')?.textContent).toBe('Total: 2.00');
  });

  // A widget set can render a gui-widget for each widget of its definition, also for a hidden one.
  // That gui-widget gets no new widget object when the widget is shown.
  it('shows the fallback in a gui-widget of a widget set whose widget is shown with an error', async () => {
    const hiddenTotal = { ...totalText, include: { when: '$form.show === true' } };
    await mountTotal({ children: [hiddenTotal, firstNameInput] });
    const host = document.createElement('gui-widget') as HTMLElement & { widget: unknown };
    host.widget = hiddenTotal;
    form.querySelector('form')?.append(host);
    await afterLitRenderSchedule();
    expect(host.querySelector('.gui-widget-error')).toBeNull();

    await setData({ show: true });

    expect(host.querySelector('.gui-widget-error')?.textContent).toContain('text[total]');
  });

  it('follows the error of the store of a new config in a gui-widget of a widget set that gets a new object of its widget', async () => {
    const hiddenTotal = { ...totalText, include: { when: '$form.show === true' } };
    await mountTotal({ children: [hiddenTotal, firstNameInput] });
    const host = document.createElement('gui-widget') as HTMLElement & { widget: unknown };
    host.widget = hiddenTotal;
    form.querySelector('form')?.append(host);
    await afterLitRenderSchedule();
    form.config = { ...form.config } as StubConfig;
    await afterLitRenderSchedule();
    host.widget = { ...hiddenTotal };
    await afterLitRenderSchedule();
    expect(host.isConnected).toBe(true);
    expect(host.querySelector('.gui-widget-error')).toBeNull();

    await setData({ show: true });

    expect(host.querySelector('.gui-widget-error')?.textContent).toContain('text[total]');
  });
});

// Dev mode cannot be turned off again, so these tests run last in this file.
describe('a widget prop named like a widget field, in dev mode', () => {
  beforeAll(() => {
    enableDevMode();
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it('throws the error outside the render, so no fallback shows and the widget renders', async () => {
    // The store subscription of the adapter throws, and rxjs throws the error again in a timer.
    vi.useFakeTimers({ toFake: ['setTimeout'] });
    form = document.createElement('gui-core-form') as FormElement;
    form.validators = noopValidators;
    form.config = configWith({
      uid: 'lastName',
      kind: 'input',
      type: 'textinput',
      path: 'lastName',
      props: { path: 'x' },
    });
    document.body.append(form);
    // vi.waitFor would run the fake timers, so the test waits for the Lit updates instead.
    await updatesOfEveryLevel();
    expect(inputValue('firstName')).toBe('Ada');

    expect(() => vi.runOnlyPendingTimers()).toThrow(
      '[GolemUI] Widget "lastName": prop keys [path] collide with widget fields',
    );
    expect(form.querySelector('form')?.textContent).not.toContain('failed with:');
    expect(form.querySelector('input#lastName')).not.toBeNull();
  });
});
