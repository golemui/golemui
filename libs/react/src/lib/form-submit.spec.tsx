// @vitest-environment jsdom
import { type FormInitConfig, preloadFormWidgets, type WithWidget } from '@golemui/core';
import { act, createRef, StrictMode } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { FormComponent, type FormComponentHandle, type FormComponentProps } from './FormComponent';
import type { FormHealthBoundaryProps } from './FormHealthBoundary';
import { buildConfig, noopValidators, stubWidgetLoaders } from './ssr.fixture';

const configWithSubmit = (): FormInitConfig<React.ComponentType<WithWidget>> => ({
  ...buildConfig(),
  formDef: {
    form: {
      uid: 'root',
      kind: 'layout',
      type: 'flex',
      children: [
        { kind: 'action', type: 'button', uid: 'save', label: 'Save', actionType: 'submit' },
      ],
    },
  },
});

/** Removes the form while it shows the error. */
function RemovingBoundary({ health, children }: FormHealthBoundaryProps) {
  return health.status === 'errored' ? <p className="custom-error">{health.message}</p> : children;
}

describe('the native submit event of a form', () => {
  let root: Root;
  /** Around the root of React. */
  let outside: HTMLElement;
  /** Inside the root of React and around the form. */
  let inside: HTMLElement;
  let formSubmit: ReturnType<typeof vi.fn<NonNullable<FormComponentProps['formSubmit']>>>;
  const outsideSubmit = vi.fn((event: Event) => event.defaultPrevented);
  const insideSubmit = vi.fn();

  const render = (props: Partial<FormComponentProps>, ref?: React.Ref<FormComponentHandle>) =>
    act(async () => {
      root.render(
        <StrictMode>
          <section>
            <FormComponent
              config={configWithSubmit()}
              validators={noopValidators}
              formSubmit={formSubmit}
              {...props}
              ref={ref}
            />
          </section>
        </StrictMode>,
      );
    });

  const mount = async (
    props: Partial<FormComponentProps>,
    ref?: React.Ref<FormComponentHandle>,
  ) => {
    await render(props, ref);
    inside = outside.querySelector('section') as HTMLElement;
    inside.addEventListener('submit', insideSubmit);
  };

  const currentForm = () => outside.querySelector('form') as HTMLFormElement;

  /** Submits the form and returns the native event. */
  const submit = async (): Promise<Event> => {
    let submitEvent: Event | undefined;
    const keepEvent = (event: Event) => {
      submitEvent = event;
    };
    document.addEventListener('submit', keepEvent, { capture: true, once: true });
    await act(async () => currentForm().requestSubmit());
    return submitEvent as Event;
  };

  beforeAll(async () => {
    (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
    await preloadFormWidgets({ widgetLoaders: stubWidgetLoaders });
  });

  beforeEach(() => {
    formSubmit = vi.fn();
    outsideSubmit.mockClear();
    insideSubmit.mockClear();
    outside = document.createElement('div');
    outside.addEventListener('submit', outsideSubmit);
    const container = document.createElement('div');
    outside.append(container);
    document.body.append(outside);
    root = createRoot(container);
  });

  afterEach(async () => {
    await act(async () => root.unmount());
    outside.remove();
    vi.restoreAllMocks();
  });

  it('reaches the elements around the form, with its default action prevented', async () => {
    await mount({});

    await submit();

    expect(insideSubmit).toHaveBeenCalledTimes(1);
    expect(outsideSubmit).toHaveBeenCalledTimes(1);
    expect(outsideSubmit).toHaveReturnedWith(true);
    expect(formSubmit).toHaveBeenCalledTimes(1);
  });

  it('stops at the form of a running app, which still sends its own submit', async () => {
    await mount({ formOnlyWithSubmit: true });

    const event = await submit();

    expect(event.defaultPrevented).toBe(true);
    expect(insideSubmit).not.toHaveBeenCalled();
    expect(outsideSubmit).not.toHaveBeenCalled();
    expect(formSubmit).toHaveBeenCalledTimes(1);
  });

  it('stops at the new form after a health boundary removed the form during an error', async () => {
    // The errored health is logged, which is expected here.
    vi.spyOn(console, 'error').mockImplementation(() => undefined);
    const ref = createRef<FormComponentHandle>();
    // One config, so the recovery does not start the form again.
    await mount({ formOnlyWithSubmit: true, formHealthBoundary: RemovingBoundary }, ref);
    const firstForm = currentForm();

    await act(async () =>
      ref.current?.setHealth({ status: 'errored', code: 1000, message: 'No connection' }),
    );
    expect(outside.querySelector('.custom-error')).not.toBeNull();
    expect(currentForm()).toBeNull();
    await act(async () => ref.current?.setHealth({ status: 'ok' }));
    expect(currentForm()).not.toBeNull();
    expect(currentForm()).not.toBe(firstForm);

    const event = await submit();

    expect(event.defaultPrevented).toBe(true);
    expect(insideSubmit).not.toHaveBeenCalled();
    expect(outsideSubmit).not.toHaveBeenCalled();
    expect(formSubmit).toHaveBeenCalledTimes(1);
  });

  it('stops at the form after another config, which sends one submit of the new form', async () => {
    await mount({ formOnlyWithSubmit: true });

    await render({
      formOnlyWithSubmit: true,
      config: { ...configWithSubmit(), data: { firstName: 'Grace' } },
    });
    const event = await submit();

    expect(event.defaultPrevented).toBe(true);
    expect(insideSubmit).not.toHaveBeenCalled();
    expect(outsideSubmit).not.toHaveBeenCalled();
    expect(formSubmit).toHaveBeenCalledTimes(1);
    expect(formSubmit.mock.calls[0][0].data).toEqual({ firstName: 'Grace' });
  });
});
