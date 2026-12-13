// @vitest-environment jsdom
import {
  enableDevMode,
  type FormInitConfig,
  type FormWidget,
  preloadFormWidgets,
  type WidgetErrors,
  type WithWidget,
} from '@golemui/core';
import { act, createRef, type ReactNode, type RefObject, useId, useState } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { createFormComponent } from './createFormComponent';
import { FormComponent, type FormComponentHandle } from './FormComponent';
import type { FormHealthBoundary } from './FormHealthBoundary';
import {
  type InputHookOutput,
  lastHookOutput,
  noopValidators,
  stubWidgetLoaders,
} from './ssr.fixture';
import type { WidgetErrorFallback } from './WidgetErrorBoundary';

type StubComponent = React.ComponentType<WithWidget>;

function ThrowingWidget(): ReactNode {
  throw new Error('render failed');
}

const widgetLoaders = {
  ...stubWidgetLoaders,
  throwing: async (): Promise<StubComponent> => ThrowingWidget,
};

const rootLayout = (children: unknown[]) => ({
  form: { uid: 'root', kind: 'layout', type: 'flex', children },
});

const firstNameInput = { uid: 'firstName', kind: 'input', type: 'textinput', path: 'firstName' };
const throwingWidget = { uid: 'broken', kind: 'input', type: 'throwing', path: 'broken' };

const formDefWithThrowingWidget = rootLayout([throwingWidget, firstNameInput]);

const configWithThrowingWidget = (): FormInitConfig<StubComponent> => ({
  formDef: formDefWithThrowingWidget,
  widgetLoaders,
  data: { firstName: 'Ada' },
});

const fallbackFor =
  (name: string): WidgetErrorFallback =>
  (error, widget) => (
    <p className="custom-fallback" data-fallback={name}>
      {widget.type}[{widget.uid}]: {error.message}
    </p>
  );

/** Calls hooks, as a fallback with its own state does. */
const FallbackWithHooks: WidgetErrorFallback = (error, widget) => {
  const id = useId();
  const [typeAndUid] = useState(`${widget.type}[${widget.uid}]`);
  return (
    <p className="hook-fallback" id={id}>
      {typeAndUid}: {error.message}
    </p>
  );
};

/** The console errors that React writes for a hook that a component calls in the wrong place. */
const hookErrorLines = () =>
  vi
    .mocked(console.error)
    .mock.calls.map((args) => args.map(String).join(' '))
    .filter((line) => /Invalid hook call|Rendered (fewer|more) hooks|order of Hooks/.test(line));

const widgetSetForm = (options?: Parameters<typeof createFormComponent>[1]) =>
  createFormComponent({ widgetLoaders, validators: () => noopValidators }, options);

let root: Root;
let container: HTMLDivElement;

const render = (element: ReactNode) => act(async () => root.render(element));

const firstNameValue = () =>
  container.querySelector<HTMLInputElement>('input[name="firstName"]')?.value;

const setFirstNameValue = (value: string) =>
  act(async () => lastHookOutput<InputHookOutput<string>>('firstName').onValueChanged(value));

beforeAll(async () => {
  (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
  await preloadFormWidgets({ widgetLoaders });
});

beforeEach(() => {
  // React and the error boundary log the caught error, which is expected here.
  vi.spyOn(console, 'error').mockImplementation(() => undefined);
  container = document.createElement('div');
  document.body.appendChild(container);
  root = createRoot(container);
});

afterEach(async () => {
  await act(async () => root.unmount());
  container.remove();
  vi.restoreAllMocks();
});

describe('a widget that throws while rendering', () => {
  it('renders the default fallback with the widget type, the uid and the message', async () => {
    await render(<FormComponent config={configWithThrowingWidget()} validators={noopValidators} />);

    const formText = container.querySelector('form')?.textContent;
    expect(formText).toContain('Component throwing[broken] failed with:');
    expect(formText).toContain('render failed');
  });

  it('keeps its sibling rendered, and the sibling takes a new value', async () => {
    await render(<FormComponent config={configWithThrowingWidget()} validators={noopValidators} />);
    expect(firstNameValue()).toBe('Ada');

    await setFirstNameValue('Grace');

    expect(firstNameValue()).toBe('Grace');
  });

  it('renders the widgetErrorFallback prop instead of the default fallback', async () => {
    await render(
      <FormComponent
        config={configWithThrowingWidget()}
        validators={noopValidators}
        widgetErrorFallback={fallbackFor('prop')}
      />,
    );

    const fallback = container.querySelector('.custom-fallback');
    expect(fallback?.textContent).toBe('throwing[broken]: render failed');
    expect(container.textContent).not.toContain('failed with:');
  });

  it('renders a widgetErrorFallback that calls hooks, and keeps its sibling', async () => {
    await render(
      <FormComponent
        config={configWithThrowingWidget()}
        validators={noopValidators}
        widgetErrorFallback={FallbackWithHooks}
      />,
    );

    expect(container.querySelector('.hook-fallback')?.textContent).toBe(
      'throwing[broken]: render failed',
    );
    expect(firstNameValue()).toBe('Ada');
    expect(hookErrorLines()).toEqual([]);
  });

  it('renders a widgetErrorFallback that calls hooks when the host sets it while the default fallback is shown, and the default fallback when the host removes it', async () => {
    const config = configWithThrowingWidget();
    await render(<FormComponent config={config} validators={noopValidators} />);
    expect(container.querySelector('form')?.textContent).toContain(
      'Component throwing[broken] failed with:',
    );

    await render(
      <FormComponent
        config={config}
        validators={noopValidators}
        widgetErrorFallback={FallbackWithHooks}
      />,
    );
    expect(container.querySelector('.hook-fallback')?.textContent).toBe(
      'throwing[broken]: render failed',
    );
    expect(firstNameValue()).toBe('Ada');

    await render(<FormComponent config={config} validators={noopValidators} />);
    expect(container.querySelector('.hook-fallback')).toBeNull();
    expect(container.querySelector('form')?.textContent).toContain(
      'Component throwing[broken] failed with:',
    );
    expect(firstNameValue()).toBe('Ada');
    expect(hookErrorLines()).toEqual([]);
  });
});

describe('the options of createFormComponent', () => {
  it('uses the widgetErrorFallback option when the form has no prop', async () => {
    const OptionForm = widgetSetForm({ widgetErrorFallback: fallbackFor('option') });

    await render(<OptionForm config={{ formDef: formDefWithThrowingWidget }} />);

    expect(container.querySelector('.custom-fallback')?.getAttribute('data-fallback')).toBe(
      'option',
    );
  });

  it('uses the widgetErrorFallback prop over the option', async () => {
    const OptionForm = widgetSetForm({ widgetErrorFallback: fallbackFor('option') });

    await render(
      <OptionForm
        config={{ formDef: formDefWithThrowingWidget }}
        widgetErrorFallback={fallbackFor('prop')}
      />,
    );

    expect(container.querySelector('.custom-fallback')?.getAttribute('data-fallback')).toBe('prop');
  });

  it('uses the formHealthBoundary prop over the option', async () => {
    const boundaryFor =
      (name: string): FormHealthBoundary =>
      ({ health, children }) => (
        <section className="custom-boundary" data-boundary={name} data-status={health.status}>
          {children}
        </section>
      );
    const OptionForm = widgetSetForm({ formHealthBoundary: boundaryFor('option') });

    await render(<OptionForm config={{ formDef: rootLayout([firstNameInput]) }} />);
    expect(container.querySelector('.custom-boundary')?.getAttribute('data-boundary')).toBe(
      'option',
    );

    await render(
      <OptionForm
        config={{ formDef: rootLayout([firstNameInput]) }}
        formHealthBoundary={boundaryFor('prop')}
      />,
    );
    expect(container.querySelector('.custom-boundary')?.getAttribute('data-boundary')).toBe('prop');
  });

  it('renders the widgets without the div.gui-form and form wrapper with the headless option', async () => {
    const HeadlessForm = widgetSetForm({ headless: true });
    const DomForm = widgetSetForm();

    await render(<HeadlessForm config={{ formDef: rootLayout([firstNameInput]) }} />);
    expect(container.querySelector('input[name="firstName"]')).not.toBeNull();
    expect(container.querySelector('.gui-form')).toBeNull();
    expect(container.querySelector('form')).toBeNull();

    await render(<DomForm config={{ formDef: rootLayout([firstNameInput]) }} />);
    expect(container.querySelector('.gui-form > form input[name="firstName"]')).not.toBeNull();
  });
});

describe('a widget with an error and no computed values', () => {
  /** Its text fails while `price` is not a number. */
  const totalText = {
    uid: 'total',
    kind: 'display',
    type: 'text',
    props: { text: 'Total: {{ $form.price.toFixed(2) }}' },
  };

  /** Without a `price` in the data, `total` is never computed. */
  const configWithTotal = (data: Record<string, unknown> = {}): FormInitConfig<StubComponent> => ({
    formDef: rootLayout([totalText, firstNameInput]),
    widgetLoaders,
    data,
  });

  type FallbackCall = { error: Error; widget: FormWidget<string> };

  const recordingFallback =
    (calls: FallbackCall[]): WidgetErrorFallback =>
    (error, widget) => {
      calls.push({ error, widget });
      return <p className="custom-fallback">recorded</p>;
    };

  /** The console lines that the form writes for the errors of the widgets. */
  const widgetErrorLines = () =>
    vi
      .mocked(console.error)
      .mock.calls.map(([first]) => first)
      .filter((first) => typeof first === 'string' && first.startsWith('[GolemUI] The widget'));

  const requireHandle = (formRef: RefObject<FormComponentHandle | null>): FormComponentHandle => {
    if (!formRef.current) {
      throw new Error('The form handle is not set');
    }
    return formRef.current;
  };

  it('renders the default fallback with its class, its role and its inline styles', async () => {
    await render(<FormComponent config={configWithTotal()} validators={noopValidators} />);

    const fallback = container.querySelector<HTMLElement>('.gui-widget-error');
    expect(fallback?.getAttribute('role')).toBe('alert');
    expect(fallback?.style.border).toBe('1px solid red');
    expect(fallback?.style.padding).toBe('4px');
    const typeAndUid = fallback?.querySelector<HTMLElement>('code');
    expect(typeAndUid?.textContent).toBe('text[total]');
    expect(typeAndUid?.style.fontWeight).toBe('bold');
    const message = fallback?.querySelector<HTMLElement>('p');
    expect(message?.textContent).toMatch(/^\[40\] Failed to evaluate/);
    expect(message?.style.color).toBe('red');
    expect(message?.style.marginTop).toBe('4px');
    expect(container.querySelector('#total')).toBeNull();
  });

  it('gives the widgetErrorFallback prop an Error with the message of the widget error and the widget error as its cause', async () => {
    const calls: FallbackCall[] = [];

    await render(
      <FormComponent
        config={configWithTotal()}
        validators={noopValidators}
        widgetErrorFallback={recordingFallback(calls)}
      />,
    );

    expect(container.querySelector('.custom-fallback')?.textContent).toBe('recorded');
    expect(container.querySelector('.gui-widget-error')).toBeNull();
    const { error, widget } = calls.at(-1) ?? {};
    expect(error).toBeInstanceOf(Error);
    expect(error?.message).toMatch(/^\[40\] Failed to evaluate/);
    expect((error as { cause?: unknown } | undefined)?.cause).toEqual({
      code: 40,
      message: error?.message,
      field: 'props.text',
      hasGoodUpdate: false,
    });
    expect(widget).toMatchObject({ uid: 'total', type: 'text' });
  });

  it('renders the new widgetErrorFallback prop when the host renders the same config again with another fallback', async () => {
    const config = configWithTotal();
    await render(
      <FormComponent
        config={config}
        validators={noopValidators}
        widgetErrorFallback={fallbackFor('first')}
      />,
    );
    expect(container.querySelector('.custom-fallback')?.getAttribute('data-fallback')).toBe(
      'first',
    );

    await render(
      <FormComponent
        config={config}
        validators={noopValidators}
        widgetErrorFallback={fallbackFor('second')}
      />,
    );

    expect(container.querySelector('.custom-fallback')?.getAttribute('data-fallback')).toBe(
      'second',
    );
  });

  it('renders a widgetErrorFallback that calls hooks, and renders the component when the error is gone', async () => {
    const formRef = createRef<FormComponentHandle>();
    await render(
      <FormComponent
        ref={formRef}
        config={configWithTotal()}
        validators={noopValidators}
        widgetErrorFallback={FallbackWithHooks}
      />,
    );
    expect(container.querySelector('.hook-fallback')?.textContent).toMatch(
      /^text\[total\]: \[40\] Failed to evaluate/,
    );

    await act(async () => requireHandle(formRef).setData({ price: 2 }));

    expect(container.querySelector('#total')?.textContent).toBe('Total: 2.00');
    expect(container.querySelector('.hook-fallback')).toBeNull();
    expect(hookErrorLines()).toEqual([]);
  });

  it('renders a widgetErrorFallback that calls hooks when the host sets it while the default fallback is shown, and the default fallback when the host removes it', async () => {
    const config = configWithTotal();
    await render(<FormComponent config={config} validators={noopValidators} />);
    expect(container.querySelector('.gui-widget-error code')?.textContent).toBe('text[total]');

    await render(
      <FormComponent
        config={config}
        validators={noopValidators}
        widgetErrorFallback={FallbackWithHooks}
      />,
    );
    expect(container.querySelector('.hook-fallback')?.textContent).toMatch(
      /^text\[total\]: \[40\] Failed to evaluate/,
    );
    expect(container.querySelector('input[name="firstName"]')).not.toBeNull();

    await render(<FormComponent config={config} validators={noopValidators} />);
    expect(container.querySelector('.hook-fallback')).toBeNull();
    expect(container.querySelector('.gui-widget-error code')?.textContent).toBe('text[total]');
    expect(container.querySelector('input[name="firstName"]')).not.toBeNull();
    expect(hookErrorLines()).toEqual([]);
  });

  it('renders a widgetErrorFallback that calls hooks in the place of a rendered widget, when a new definition leaves that widget without computed values', async () => {
    const formRef = createRef<FormComponentHandle>();
    const computedTotal = { ...totalText, props: { text: 'Total: none' } };
    await render(
      <FormComponent
        ref={formRef}
        config={{ ...configWithTotal(), formDef: rootLayout([computedTotal, firstNameInput]) }}
        validators={noopValidators}
        widgetErrorFallback={FallbackWithHooks}
      />,
    );
    expect(container.querySelector('#total')?.textContent).toBe('Total: none');

    await act(async () =>
      requireHandle(formRef).replaceDefinition(rootLayout([totalText, firstNameInput])),
    );

    expect(container.querySelector('.hook-fallback')?.textContent).toMatch(
      /^text\[total\]: \[40\] Failed to evaluate/,
    );
    expect(container.querySelector('#total')).toBeNull();
    expect(hookErrorLines()).toEqual([]);
  });

  it('renders nothing in the place of the widget in headless mode without a widgetErrorFallback', async () => {
    await render(
      <FormComponent
        config={configWithTotal({ firstName: 'Ada' })}
        validators={noopValidators}
        headless
      />,
    );

    expect(container.querySelector('.gui-widget-error')).toBeNull();
    expect(container.querySelector('#total')).toBeNull();
    expect(firstNameValue()).toBe('Ada');
  });

  it('keeps the component with its last values for an error that comes after the widget was computed', async () => {
    const formRef = createRef<FormComponentHandle>();
    const widgetErrors = vi.fn<(report: WidgetErrors) => void>();
    await render(
      <FormComponent
        ref={formRef}
        config={configWithTotal({ price: 2 })}
        validators={noopValidators}
        widgetErrors={widgetErrors}
      />,
    );
    expect(container.querySelector('#total')?.textContent).toBe('Total: 2.00');

    await act(async () => requireHandle(formRef).setData({ price: 'abc' }));

    expect(widgetErrors).toHaveBeenLastCalledWith({
      total: expect.objectContaining({ hasGoodUpdate: true }),
    });
    expect(container.querySelector('#total')?.textContent).toBe('Total: 2.00');
    expect(container.querySelector('.gui-widget-error')).toBeNull();
  });

  it('calls widgetErrors with the errors of the started form and with each change, and writes one console line for the error', async () => {
    const formRef = createRef<FormComponentHandle>();
    const widgetErrors = vi.fn<(report: WidgetErrors) => void>();
    await render(
      <FormComponent
        ref={formRef}
        config={configWithTotal()}
        validators={noopValidators}
        widgetErrors={widgetErrors}
      />,
    );

    expect(widgetErrors.mock.calls).toEqual([
      [{ total: expect.objectContaining({ code: 40, hasGoodUpdate: false }) }],
    ]);
    const report = widgetErrors.mock.calls[0][0];
    expect(widgetErrorLines()).toEqual([
      `[GolemUI] The widget "total" failed: ${report['total'].message}`,
    ]);

    await act(async () => requireHandle(formRef).setData({ price: 2 }));

    expect(widgetErrors).toHaveBeenCalledTimes(2);
    expect(widgetErrors).toHaveBeenLastCalledWith({});
    expect(widgetErrorLines()).toHaveLength(1);
  });

  it('calls widgetErrors no more and writes no console line after the form unmounts', async () => {
    const formRef = createRef<FormComponentHandle>();
    const widgetErrors = vi.fn<(report: WidgetErrors) => void>();
    await render(
      <FormComponent
        ref={formRef}
        config={configWithTotal()}
        validators={noopValidators}
        widgetErrors={widgetErrors}
      />,
    );
    const handle = requireHandle(formRef);
    expect(widgetErrors).toHaveBeenCalledTimes(1);
    expect(widgetErrorLines()).toHaveLength(1);

    await act(async () => root.unmount());
    // Another error of the same widget, in the store of the unmounted form.
    handle.setData({ price: 'abc' });

    expect(widgetErrors).toHaveBeenCalledTimes(1);
    expect(widgetErrorLines()).toHaveLength(1);
  });

  it('calls the widgetErrors prop of a form of createFormComponent', async () => {
    const WidgetSetForm = widgetSetForm();
    const widgetErrors = vi.fn<(report: WidgetErrors) => void>();

    await render(
      <WidgetSetForm config={{ formDef: rootLayout([totalText]) }} widgetErrors={widgetErrors} />,
    );

    expect(widgetErrors.mock.calls).toEqual([
      [{ total: expect.objectContaining({ code: 40, hasGoodUpdate: false }) }],
    ]);
  });
});

// Dev mode cannot be turned off again, so these tests run last in this file.
describe('a widget prop named like a widget field, in dev mode', () => {
  beforeAll(() => {
    enableDevMode();
  });

  it('renders the fallback of that widget and keeps its sibling', async () => {
    const config: FormInitConfig<StubComponent> = {
      formDef: rootLayout([
        {
          uid: 'lastName',
          kind: 'input',
          type: 'textinput',
          path: 'lastName',
          props: { path: 'x' },
        },
        firstNameInput,
      ]),
      widgetLoaders,
      data: { firstName: 'Ada' },
    };

    await render(<FormComponent config={config} validators={noopValidators} />);

    const formText = container.querySelector('form')?.textContent;
    expect(formText).toContain('Component textinput[lastName] failed with:');
    expect(formText).toContain(
      '[GolemUI] Widget "lastName": prop keys [path] collide with widget fields',
    );
    expect(firstNameValue()).toBe('Ada');
  });
});
