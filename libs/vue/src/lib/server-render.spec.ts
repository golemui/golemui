import { type FormInitConfig, preloadFormWidgets, type WithWidget } from '@golemui/core';
import { type Component, createSSRApp, h } from 'vue';
import { renderToString } from 'vue/server-renderer';
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import FormComponent from './FormComponent.vue';
import { buildConfig, noopValidators, stubWidgetLoaders } from './ssr.fixture';

const renderForm = () =>
  renderToString(
    createSSRApp({
      render: () => h(FormComponent, { config: buildConfig(), validators: noopValidators }),
    }),
  );

describe('server rendering a form in a plain node environment', () => {
  beforeAll(async () => {
    await preloadFormWidgets({ widgetLoaders: stubWidgetLoaders });
  });

  it('emits every widget of the definition', async () => {
    const html = await renderForm();

    expect(html).toContain('<form');
    expect(html).toContain('class="stub-flex"');
    expect(html.match(/<input/g)).toHaveLength(2);
  });

  // Native constraint validation stays off: the engine owns validation, and the form-associated
  // gui-* elements planned for v2 would otherwise trigger the browser's own validation UI.
  it('turns off native form validation', async () => {
    expect(await renderForm()).toMatch(/<form[^>]*\snovalidate/);
  });

  it('emits the values the form was initialized with', async () => {
    const html = await renderForm();

    expect(html).toContain('value="Ada"');
    expect(html).toContain('value="Lovelace"');
  });

  it('reads a key of meta under the name that metaScopeRoots gives it', async () => {
    const config: FormInitConfig<Component<WithWidget>> = {
      ...buildConfig(),
      formDef: {
        form: {
          uid: 'root',
          kind: 'layout',
          type: 'flex',
          children: [
            { kind: 'input', type: 'textinput', path: 'firstName', label: 'Hi {{ $user.name }}' },
          ],
        },
      },
      meta: { user: { name: 'Ada' } },
      metaScopeRoots: ['user'],
    };

    const html = await renderToString(
      createSSRApp({ render: () => h(FormComponent, { config, validators: noopValidators }) }),
    );

    expect(html).toContain('Hi Ada');
  });

  it('renders no loading placeholder, because the widgets were preloaded', async () => {
    const html = await renderForm();

    expect(html.toLowerCase()).not.toContain('loading');
  });

  it('renders no error text, because an untouched form has no errors', async () => {
    const html = await renderForm();

    expect(html.toLowerCase()).not.toContain('failed with');
    expect(html.toLowerCase()).not.toContain('gui-form-health');
  });

  it('does not run load handlers, because load is a client lifecycle event', async () => {
    const onFormEvent = vi.fn();

    const html = await renderToString(
      createSSRApp({
        render: () =>
          h(FormComponent, { config: buildConfig(), validators: noopValidators, onFormEvent }),
      }),
    );

    expect(onFormEvent).not.toHaveBeenCalled();
    expect(html).toBe(await renderForm());
  });
});

describe('server rendering determinism', () => {
  beforeAll(async () => {
    await preloadFormWidgets({ widgetLoaders: stubWidgetLoaders });
  });

  it('produces identical markup across two separately created apps', async () => {
    const [first, second] = [await renderForm(), await renderForm()];

    expect(first).toBe(second);
  });

  it('gives every widget the same uid in both renders', async () => {
    const uids = (html: string) => [...html.matchAll(/ id="([^"]+)"/g)].map((m) => m[1]);

    expect(uids(await renderForm())).toEqual(uids(await renderForm()));
  });

  it('gives the form the same id in both renders, without an explicit formName', async () => {
    const formId = (html: string) => html.match(/<form id="([^"]+)"/)?.[1];

    const first = formId(await renderForm());
    const second = formId(await renderForm());

    expect(first).toBeDefined();
    expect(first).toBe(second);
  });
});

describe('server rendering the form health', () => {
  const buildDuplicateUidConfig = () => ({
    ...buildConfig(),
    formDef: {
      form: {
        uid: 'root',
        kind: 'layout' as const,
        type: 'flex',
        children: [
          { kind: 'input', type: 'textinput', path: 'firstName', uid: 'same-uid' },
          { kind: 'input', type: 'textinput', path: 'lastName', uid: 'same-uid' },
        ],
      },
    },
  });

  const renderWithHealth = (config: ReturnType<typeof buildConfig>, onFormHealth: () => void) =>
    renderToString(
      createSSRApp({
        render: () => h(FormComponent, { config, validators: noopValidators, onFormHealth }),
      }),
    );

  beforeAll(async () => {
    await preloadFormWidgets({ widgetLoaders: stubWidgetLoaders });
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('calls formHealth with the ok status for a valid config', async () => {
    const onFormHealth = vi.fn();

    const html = await renderWithHealth(buildConfig(), onFormHealth);

    expect(html).toContain('class="stub-flex"');
    expect(onFormHealth).toHaveBeenCalledTimes(1);
    expect(onFormHealth).toHaveBeenCalledWith({ status: 'ok' });
  });

  it('writes the error message of a duplicate uid into the markup, logs it and reports it', async () => {
    const consoleError = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    const onFormHealth = vi.fn();

    const html = await renderWithHealth(buildDuplicateUidConfig(), onFormHealth);

    expect(html).toContain('gui-form-health-error');
    expect(html).toContain('[21] Duplicate UID');
    expect(html).not.toContain('<input');
    expect(consoleError).toHaveBeenCalledTimes(1);
    expect(consoleError.mock.calls[0][0]).toBe('GolemUI form failed to initialize:');
    expect(onFormHealth).toHaveBeenCalledTimes(1);
    expect(onFormHealth.mock.calls[0][0]).toMatchObject({ status: 'errored' });
  });
});

describe('server rendering a widget with an error and no computed values', () => {
  /** Fails while `price` is not a number. */
  const TOTAL_TEXT = 'Total: {{ $form.price.toFixed(2) }}';
  const widgetLoaders = { ...stubWidgetLoaders, alert: stubWidgetLoaders.text };

  beforeAll(async () => {
    await preloadFormWidgets({ widgetLoaders });
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('writes the fallback into the markup, and sends no report and writes no console line', async () => {
    const consoleError = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    const onWidgetErrors = vi.fn();
    const config: FormInitConfig<Component<WithWidget>> = {
      formDef: {
        form: {
          uid: 'root',
          kind: 'layout',
          type: 'flex',
          children: [{ uid: 'total', kind: 'display', type: 'alert', props: { text: TOTAL_TEXT } }],
        },
      },
      widgetLoaders,
    };

    const html = await renderToString(
      createSSRApp({
        render: () => h(FormComponent, { config, validators: noopValidators, onWidgetErrors }),
      }),
    );

    expect(html).toContain('gui-widget-error');
    expect(html).toContain('alert[total]');
    expect(onWidgetErrors).not.toHaveBeenCalled();
    const widgetErrorLines = consoleError.mock.calls.filter(
      ([first]) => typeof first === 'string' && first.startsWith('[GolemUI] The widget'),
    );
    expect(widgetErrorLines).toEqual([]);
  });
});

describe('server rendering a widget that was not preloaded', () => {
  // Another function than the preloaded one, so the registry has no component for it.
  const widgetLoaders = { ...stubWidgetLoaders, lateText: () => stubWidgetLoaders.text() };

  beforeAll(async () => {
    await preloadFormWidgets({ widgetLoaders: stubWidgetLoaders });
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('warns for that widget only', async () => {
    const consoleWarn = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    const config: FormInitConfig<Component<WithWidget>> = {
      formDef: {
        form: {
          uid: 'root',
          kind: 'layout',
          type: 'flex',
          children: [
            { uid: 'note', kind: 'display', type: 'lateText', props: { text: 'Note' } },
            { uid: 'firstName', kind: 'input', type: 'textinput', path: 'firstName' },
          ],
        },
      },
      widgetLoaders,
      data: { firstName: 'Ada' },
    };

    const html = await renderToString(
      createSSRApp({ render: () => h(FormComponent, { config, validators: noopValidators }) }),
    );

    expect(html).toContain('value="Ada"');
    const notPreloadedLines = consoleWarn.mock.calls
      .map(([first]) => String(first))
      .filter((line) => line.includes('was not preloaded'));
    expect(notPreloadedLines).toEqual([
      expect.stringContaining('[GolemUI] Widget "lateText" was not preloaded'),
    ]);
  });
});
