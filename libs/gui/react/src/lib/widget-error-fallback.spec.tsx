// @vitest-environment jsdom
import {
  defineForm,
  type FormWidget,
  preloadFormWidgets,
  type WidgetError,
  type WidgetErrors,
} from '@golemui/core';
import type { FormComponentProps, WidgetErrorFallback } from '@golemui/react';
import { act, type ReactNode } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeAll, beforeEach, describe, expect, expectTypeOf, it, vi } from 'vitest';
import { GuiForm, type ReactFormComponentProps } from './components/Form';
import { widgetLoaders } from './widget.loaders';

/** One object, so a spec can check that the fallback gets the thrown error itself. */
const renderError = new Error('render failed');

function ThrowingWidget(): ReactNode {
  throw renderError;
}

const config = {
  formDef: defineForm({
    form: [{ uid: 'broken', kind: 'input', type: 'throwing', path: 'broken' }],
  }),
  customWidgetLoaders: { throwing: async () => ThrowingWidget },
};

const customFallback: WidgetErrorFallback = (error, widget) => (
  <p className="custom-fallback">
    {widget.type}[{widget.uid}]: {error.message}
  </p>
);

/** The text of `total` fails, because the form has no data and so no `price`. */
const totalConfig = {
  formDef: defineForm({
    form: [
      {
        uid: 'total',
        kind: 'display',
        type: 'alert',
        props: { text: 'Total: {{ $form.price.toFixed(2) }}' },
      },
    ],
  }),
};

type FallbackCall = { error: Error; widget: FormWidget<string> };

/**
 * @param calls - Gets the arguments of each call of the fallback.
 * @param name - The text that the fallback renders.
 * @returns A fallback that records its arguments.
 */
const recordingFallback =
  (calls: FallbackCall[], name = 'recorded'): WidgetErrorFallback =>
  (error, widget) => {
    calls.push({ error, widget });
    return <p className="custom-fallback">{name}</p>;
  };

const causeOf = (error: Error): unknown => (error as { cause?: unknown }).cause;

describe('the widgetErrorFallback prop of GuiForm', () => {
  let root: Root;
  let container: HTMLDivElement;

  beforeAll(async () => {
    (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
    // Preloaded widgets render in the first commit, inside act.
    await preloadFormWidgets({
      widgetLoaders: {
        grid: widgetLoaders.grid,
        alert: widgetLoaders.alert,
        ...config.customWidgetLoaders,
      },
    });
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

  it('renders the fallback for a widget that threw', async () => {
    await act(async () =>
      root.render(<GuiForm config={config} widgetErrorFallback={customFallback} />),
    );

    expect(container.querySelector('.custom-fallback')?.textContent).toBe(
      'throwing[broken]: render failed',
    );
    expect(container.textContent).not.toContain('failed with:');
  });

  it('renders the default fallback without the prop', async () => {
    await act(async () => root.render(<GuiForm config={config} />));

    expect(container.textContent).toContain('Component throwing[broken] failed with:');
    expect(container.querySelector('.custom-fallback')).toBeNull();
  });

  it('gets the thrown error for a widget that threw, without a widget error as its cause', async () => {
    const calls: FallbackCall[] = [];

    await act(async () =>
      root.render(<GuiForm config={config} widgetErrorFallback={recordingFallback(calls)} />),
    );

    expect(calls.at(-1)?.error).toBe(renderError);
    expect(causeOf(renderError)).toBeUndefined();
    expect(calls.at(-1)?.widget).toMatchObject({ uid: 'broken', type: 'throwing' });
  });

  it('gets an Error with the widget error as its cause for a widget with an error and no computed values', async () => {
    const calls: FallbackCall[] = [];

    await act(async () =>
      root.render(<GuiForm config={totalConfig} widgetErrorFallback={recordingFallback(calls)} />),
    );

    expect(container.querySelector('.custom-fallback')?.textContent).toBe('recorded');
    const { error, widget } = calls.at(-1) ?? {};
    expect(error).toBeInstanceOf(Error);
    expect(causeOf(error as Error)).toEqual({
      code: 40,
      message: error?.message,
      field: 'props.text',
      hasGoodUpdate: false,
    });
    expect(error?.message).toMatch(/^\[40\] Failed to evaluate/);
    expect(widget).toMatchObject({ uid: 'total', type: 'alert' });
  });

  it('gets the same Error object while the error of the widget stays the same', async () => {
    const calls: FallbackCall[] = [];

    await act(async () =>
      root.render(
        <GuiForm config={totalConfig} widgetErrorFallback={recordingFallback(calls, 'first')} />,
      ),
    );
    await act(async () =>
      root.render(
        <GuiForm config={totalConfig} widgetErrorFallback={recordingFallback(calls, 'second')} />,
      ),
    );

    expect(container.querySelector('.custom-fallback')?.textContent).toBe('second');
    expect(calls.length).toBeGreaterThan(1);
    expect(new Set(calls.map((call) => call.error)).size).toBe(1);
  });

  it('renders the default fallback with its class and role for a widget with an error and no computed values', async () => {
    await act(async () => root.render(<GuiForm config={totalConfig} />));

    const fallback = container.querySelector('.gui-widget-error');
    expect(fallback?.getAttribute('role')).toBe('alert');
    expect(fallback?.querySelector('code')?.textContent).toBe('alert[total]');
    expect(fallback?.textContent).toContain('[40] Failed to evaluate');
  });
});

describe('the types of the widget error props of GuiForm', () => {
  it('gives widgetErrorFallback an Error and the widget, and widgetErrors the errors of all widgets', () => {
    expectTypeOf<NonNullable<ReactFormComponentProps['widgetErrorFallback']>>().toEqualTypeOf<
      (error: Error, widget: FormWidget<string>) => ReactNode
    >();
    expectTypeOf<NonNullable<ReactFormComponentProps['widgetErrors']>>().toEqualTypeOf<
      (report: WidgetErrors) => void
    >();
    expectTypeOf<NonNullable<FormComponentProps['widgetErrors']>>().toEqualTypeOf<
      (report: WidgetErrors) => void
    >();

    // @ts-expect-error the handler gets the errors of all widgets, not the error of one widget
    const handlerOfOneError: ReactFormComponentProps['widgetErrors'] = (error: WidgetError) =>
      error.code;
    expect(handlerOfOneError).toBeTypeOf('function');
  });
});
