import { type InputWidget, preloadFormWidgets } from '@golemui/core';
import { Subject } from 'rxjs';
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { renderForm } from '../ssr';
import { ActionWidgetAdapter } from './adapters/action-widget.adapter';
import { InputWidgetAdapter } from './adapters/input-widget.adapter';
import { FormElement } from './components/form/form.element';
import { type LitFormContext } from './context/form.context';
import {
  buildConfig,
  canonicalServerMarkup,
  formData,
  noopValidators,
  reservedOnlyWidgetLoaders,
  stubWidgetLoaders,
} from './ssr.fixture';

/**
 * Server-markup spec: renders a form to a string in a plain node environment (no DOM
 * globals beyond the lit shim) and asserts on the markup.
 */

async function renderFixtureForm(options?: { keepMarkers?: boolean }): Promise<string> {
  return renderForm({
    config: buildConfig(),
    validators: noopValidators,
    keepMarkers: options?.keepMarkers,
  });
}

describe('server rendering a form in plain node', () => {
  let markup = '';

  beforeAll(async () => {
    await preloadFormWidgets({ widgetLoaders: stubWidgetLoaders as any });
    markup = await renderFixtureForm();
  });

  it('matches the canonical markup the resume spec hydrates from', () => {
    expect(markup).toBe(canonicalServerMarkup);
  });

  it('renders the form tag with the explicit form name', () => {
    expect(markup).toContain('<gui-core-form');
    expect(markup).toMatch(/<form[^>]*id="fixture-form"/);
    expect(markup).not.toContain('Loading form...');
  });

  // Native constraint validation stays off: the engine owns validation, and the form-associated
  // gui-* elements planned for v2 would otherwise trigger the browser's own validation UI.
  it('turns off native form validation', () => {
    expect(markup).toMatch(/<form[^>]*\snovalidate/);
  });

  it('renders every widget of the definition', () => {
    expect(markup.match(/<gui-stub-input/g)).toHaveLength(2);
    expect(markup).toMatch(/<div[^>]*class="stub-flex"[^>]*id="root"/);
  });

  it('renders the data values into the inputs', () => {
    expect(markup).toMatch(/<input[^>]*id="firstName-textinput"[^>]*value="Ada"/);
    expect(markup).toMatch(/<input[^>]*id="lastName-textinput"[^>]*value="Lovelace"/);
    expect(markup).toMatch(/data-label="First name"/);
  });

  it('reads a key of meta under the name that metaScopeRoots gives it', async () => {
    const config: ReturnType<typeof buildConfig> = {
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

    const html = await renderForm({ config, validators: noopValidators });

    expect(html).toContain('Hi Ada');
  });

  it('holds every element inert through defer-hydration', () => {
    expect(markup).toMatch(/<gui-core-form[^>]*defer-hydration/);
    expect(markup).toMatch(/<gui-widget[^>]*defer-hydration/);
    expect(markup).toMatch(/<gui-stub-input[^>]*defer-hydration/);
  });

  it('emits light DOM only: no shadow root wrappers and no marker comments', () => {
    expect(markup).not.toContain('<template');
    expect(markup).not.toContain('lit-part');
    expect(markup).not.toContain('lit-node');
    expect(markup).not.toContain('<?>');
  });

  it('keeps the hydration markers when keepMarkers is set', async () => {
    const withMarkers = await renderFixtureForm({ keepMarkers: true });
    expect(withMarkers).toContain('lit-part');
    expect(withMarkers).not.toContain('<template');
  });

  it('is deterministic: two renders produce identical markup', async () => {
    const second = await renderFixtureForm();
    expect(second).toBe(markup);
  });

  it('throws without an explicit formName', async () => {
    const config = buildConfig();
    delete config.formName;
    await expect(renderForm({ config, validators: noopValidators })).rejects.toThrow(/formName/);
  });

  it('renders an untouched form without validation errors', () => {
    expect(formData.firstName).toBe('Ada'); // the data is set, yet no error markup exists
    expect(markup).not.toMatch(/error/i);
  });

  it('does not run load handlers, because load is a client lifecycle event', () => {
    // Adapter level: the node environment has no document global, so `init` must not emit.
    // The resume spec proves the client-side emission after resume.
    const emitEvent = vi.fn();
    const stubContext = {
      emitEvent,
      store: { state$: new Subject() },
      dependencies: {},
    } as unknown as LitFormContext<any>;
    const widget = {
      kind: 'input',
      type: 'textinput',
      path: 'firstName',
      uid: 'firstName-textinput',
      on: { load: 'stubLoaded' },
    } as unknown as InputWidget<string>;

    const inputAdapter = new InputWidgetAdapter<string, Record<string, never>>();
    inputAdapter.context = stubContext;
    inputAdapter.init(widget);

    const actionAdapter = new ActionWidgetAdapter<Record<string, never>>();
    actionAdapter.context = stubContext;
    actionAdapter.init({
      kind: 'action',
      type: 'button',
      uid: 'submit-button',
      label: 'Send',
      on: { load: 'stubLoaded' },
    } as any);

    expect(emitEvent).not.toHaveBeenCalled();
  });
});

describe('server rendering with only the reserved loaders', () => {
  it('renders an array-shaped form inside the grid root core adds', async () => {
    await preloadFormWidgets({ widgetLoaders: reservedOnlyWidgetLoaders as any });
    const markup = await renderForm({
      config: {
        formName: 'reserved-only-form',
        formDef: {
          form: [{ kind: 'input', type: 'textinput', path: 'name', label: 'Name' }],
        },
        widgetLoaders: reservedOnlyWidgetLoaders as any,
        data: { name: 'Ada' },
      },
      validators: noopValidators,
    });

    expect(markup).toContain('class="stub-flex"');
    expect(markup).toMatch(/<input[^>]*data-label="Name"[^>]*value="Ada"/);
  });
});

describe('server rendering a widget with an error and no computed values', () => {
  // Another loader function than the stub text widget, so it is preloaded on its own.
  const alertLoaders = {
    ...stubWidgetLoaders,
    alert: async () => stubWidgetLoaders.text(),
  };

  beforeAll(async () => {
    await preloadFormWidgets({ widgetLoaders: alertLoaders as any });
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('renders the default fallback, sends no widgetErrors event and writes no console line', async () => {
    const dispatched: Event[] = [];
    vi.spyOn(FormElement.prototype, 'dispatchEvent').mockImplementation((event: Event) => {
      dispatched.push(event);
      return true;
    });
    const consoleError = vi.spyOn(console, 'error').mockImplementation(() => undefined);

    const markup = await renderForm({
      config: {
        formName: 'fallback-form',
        formDef: {
          form: {
            uid: 'root',
            kind: 'layout',
            type: 'flex',
            children: [
              {
                uid: 'total',
                kind: 'display',
                type: 'alert',
                props: { text: 'Total: {{ $form.price.toFixed(2) }}' },
              },
            ],
          },
        },
        widgetLoaders: alertLoaders as any,
      },
      validators: noopValidators,
    });

    expect(markup).toContain('gui-widget-error');
    expect(markup).toContain('alert[total]');
    expect(markup).toContain('[40] Failed to evaluate');
    expect(markup).not.toContain('<gui-stub-text');
    expect(
      dispatched.filter((event) => event.type === FormElement.WIDGET_ERRORS_EVENT),
    ).toEqual([]);
    const widgetErrorLines = consoleError.mock.calls.filter(
      ([first]) => typeof first === 'string' && first.startsWith('[GolemUI] The widget'),
    );
    expect(widgetErrorLines).toEqual([]);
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

  // Event listeners are never attached during a server render, so the spec records the events
  // that the form element dispatches.
  const recordHealthEvents = () => {
    const dispatched: Event[] = [];
    vi.spyOn(FormElement.prototype, 'dispatchEvent').mockImplementation((event: Event) => {
      dispatched.push(event);
      return true;
    });
    return () =>
      dispatched
        .filter((event) => event.type === FormElement.FORM_HEALTH_EVENT)
        .map((event) => (event as CustomEvent).detail);
  };

  beforeAll(async () => {
    await preloadFormWidgets({ widgetLoaders: stubWidgetLoaders as any });
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('dispatches formHealth with the ok status for a valid config', async () => {
    const healthEvents = recordHealthEvents();

    const markup = await renderFixtureForm();

    expect(markup).toMatch(/<div[^>]*class="stub-flex"/);
    expect(healthEvents()).toEqual([{ status: 'ok' }]);
  });

  it('writes the error message of a duplicate uid into the markup, logs it and dispatches it', async () => {
    const healthEvents = recordHealthEvents();
    const consoleError = vi.spyOn(console, 'error').mockImplementation(() => undefined);

    const markup = await renderForm({
      config: buildDuplicateUidConfig(),
      validators: noopValidators,
    });

    expect(markup).toContain('gui-form-health-error');
    expect(markup).toContain('[21] Duplicate UID');
    expect(markup).not.toContain('<input');
    expect(consoleError).toHaveBeenCalledWith(
      'GolemUI form failed to initialize:',
      expect.stringContaining('[21] Duplicate UID'),
    );
    expect(healthEvents()).toEqual([
      {
        status: 'errored',
        code: 21,
        message:
          '[21] Duplicate UID "same-uid": Assigned to widget "textinput" at "firstName" and "textinput" at "lastName".',
      },
    ]);
  });
});
