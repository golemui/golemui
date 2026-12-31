// @vitest-environment jsdom
import {
  type ActionWidget,
  type DisplayWidget,
  type FormEvent,
  type FormHealth,
  type I18nTranslator,
  identityTranslator,
  preloadFormWidgets,
  type WithWidget,
} from '@golemui/core';
import type { FormStore } from '@golemui/core/internals';
import { act, createRef, type ReactNode, StrictMode, useEffect } from 'react';
import { createRoot, hydrateRoot, type Root } from 'react-dom/client';
import { renderToString } from 'react-dom/server';
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { FormComponent, type FormComponentHandle, type FormComponentProps } from './FormComponent';
import { useActionWidget } from './hooks/useActionWidget';
import { useDisplayWidget } from './hooks/useDisplayWidget';
import { useItemRenderer } from './hooks/useItemRenderer';
import {
  buildConfig,
  type InputHookOutput,
  lastHookOutput,
  noopValidators,
  stubWidgetLoaders,
} from './ssr.fixture';
import {
  formDefWithBlurEvent,
  formDefWithWidgetError,
  type LeaveEventName,
  sendLeaveEvent,
  startStore,
} from './started-store.fixture';

/**
 * A form component that shows a store that the host created and started. Each form renders in
 * strict mode.
 *
 * Run: npx vitest run --config libs/react/vite.config.ts src/lib/started-store.spec.tsx
 */

/** A submit button, as the button of a widget set. */
function StubSubmitButton({ widget }: WithWidget) {
  const { onClick } = useActionWidget(widget as ActionWidget<string>);
  return <button type="submit" data-testid="submit" onClick={onClick} />;
}

/** A text that reads an item renderer and a dependency of the config. */
function StubInitials({ widget }: WithWidget) {
  const Initials = useItemRenderer('initials');
  const { templateData } = useDisplayWidget<{ deps: { separator: string } }>(
    widget as DisplayWidget<string>,
  );
  return (
    <p data-testid="initials">
      <Initials />
      {templateData.deps.separator}
    </p>
  );
}

const widgetLoaders = {
  ...stubWidgetLoaders,
  submitButton: async () => StubSubmitButton,
  initials: async () => StubInitials,
};

// One config object for each spec file run, as a host that keeps its config. Its definition, its
// data and its name are not the ones of a started store.
const config: FormComponentProps['config'] = {
  ...buildConfig(),
  formDef: { form: { uid: 'root', kind: 'layout', type: 'flex', children: [] } },
  data: { firstName: 'Data of the config' },
  meta: { fromConfig: true },
  formName: 'formOfTheConfig',
  widgetLoaders,
};

let root: Root | undefined;
let container: HTMLDivElement;
let consoleError: ReturnType<typeof vi.spyOn>;

const formOf = (store: FormStore | undefined, props: Partial<FormComponentProps> = {}) => (
  <FormComponent config={config} validators={noopValidators} startedStore={store} {...props} />
);

const render = (element: ReactNode) =>
  act(async () => {
    root ??= createRoot(container);
    root.render(<StrictMode>{element}</StrictMode>);
  });

const firstNameInput = () => container.querySelector<HTMLInputElement>('input[name="firstName"]');
const formElement = () => container.querySelector('form');
/** An input can write a value in both events: a part of a date, or a tag that is not complete. */
const leaveFirstName = (eventName: LeaveEventName = 'blur') => {
  const { onValueChanged, onBlur } = lastHookOutput<InputHookOutput<string>>('firstName-textinput');
  sendLeaveEvent(firstNameInput(), eventName, () => {
    onValueChanged('Half');
    if (eventName === 'blur') {
      onBlur();
    }
  });
};
/** Leaves the first name while React removes the child of an element. */
const leaveFirstNameDuringRemoval = (parent: HTMLElement, eventName?: LeaveEventName) => {
  const removeChild = parent.removeChild.bind(parent);
  const removal = { isDone: false };
  parent.removeChild = (child) => {
    removal.isDone = true;
    leaveFirstName(eventName);
    return removeChild(child);
  };
  return removal;
};
const lines = () => consoleError.mock.calls.map((call: unknown[]) => String(call[0]));

beforeAll(async () => {
  (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
  await preloadFormWidgets({ widgetLoaders });
});

beforeEach(() => {
  consoleError = vi.spyOn(console, 'error').mockImplementation(() => undefined);
  container = document.createElement('div');
  document.body.appendChild(container);
  root = undefined;
});

afterEach(async () => {
  await act(async () => root?.unmount());
  container.remove();
  vi.restoreAllMocks();
});

describe('a form component with a started store', () => {
  it('shows the values and the name of the store, and sends no action at its start and at its end', async () => {
    const { store, actionTypes } = startStore();

    await render(formOf(store));

    expect(firstNameInput()?.value).toBe('Ada');
    expect(formElement()?.id).toBe('orders');
    expect(lastHookOutput<InputHookOutput>('firstName-textinput').domId).toBe(
      'orders-firstName-textinput',
    );

    await render(null);
    expect(actionTypes).toEqual([]);
  });

  it('leaves no subscription on the store when it goes away', async () => {
    const { store, subscriptionCount, openSubscriptionCount } = startStore();
    await render(formOf(store));
    expect(subscriptionCount()).toBeGreaterThan(0);

    await render(null);

    expect(openSubscriptionCount()).toBe(0);
  });

  it('shows what the user typed in an earlier component of the same store', async () => {
    const { store } = startStore();
    await render(formOf(store));
    act(() =>
      lastHookOutput<InputHookOutput<string>>('firstName-textinput').onValueChanged('Grace'),
    );
    await render(null);

    await render(formOf(store));

    expect(firstNameInput()?.value).toBe('Grace');
  });

  it('sends the health, the report and the load events for each component, and writes the console line of a widget error one time', async () => {
    const { store } = startStore({ formDef: formDefWithWidgetError });
    const formHealth = vi.fn();
    const widgetErrors = vi.fn();
    const formEvent = vi.fn<(event: FormEvent) => void>();
    const callbacks = { formHealth, widgetErrors, formEvent };
    await render(formOf(store, callbacks));
    // Strict mode runs the effects of a new component two times.
    const callsOfOneComponent = [formHealth.mock.calls.length, widgetErrors.mock.calls.length];
    expect(formEvent.mock.calls.map(([event]) => event.name)).toEqual(['nameLoaded']);

    await render(null);
    await render(formOf(store, callbacks));

    expect(formHealth.mock.calls.length).toBe(callsOfOneComponent[0] * 2);
    expect(widgetErrors.mock.calls.length).toBe(callsOfOneComponent[1] * 2);
    expect(formEvent.mock.calls.map(([event]) => event.name)).toEqual(['nameLoaded', 'nameLoaded']);
    expect(lines().filter((line: string) => line.startsWith('[GolemUI] The widget'))).toEqual([
      expect.stringContaining('The widget "total" failed: [40]'),
    ]);
  });

  it('writes a console line for a fault of the library, and none for an error that the host set', async () => {
    const line = 'GolemUI form failed to initialize:';
    const setCode = (store: FormStore, code: number) =>
      act(async () => {
        const formHealth: FormHealth = { status: 'errored', code, message: `Code ${code}` };
        store.dispatch({ type: 'SET_FORM_HEALTH', payload: { formHealth } });
      });
    const { store } = startStore();
    await render(formOf(store));

    await setCode(store, 1000);
    expect(lines()).not.toContain(line);
    await setCode(store, 999);
    expect(lines()).toContain(line);

    // A form with its own store writes the line for each error.
    consoleError.mockClear();
    const formRef = createRef<FormComponentHandle>();
    await render(<FormComponent ref={formRef} config={config} validators={noopValidators} />);
    await act(async () => {
      formRef.current?.setHealth({ status: 'errored', code: 1000, message: 'Offline' });
    });
    expect(lines()).toContain(line);
  });

  it('reads the language from the store, and does not listen to the translator', async () => {
    const { store, actionTypes } = startStore({ lang: 'ar' });
    const localization: I18nTranslator = {
      lang: 'en',
      translate: (key) => key,
      subscribe: vi.fn(() => () => undefined),
    };
    const configWithTranslator = { ...config, localization };
    await render(formOf(store, { config: configWithTranslator }));

    expect(formElement()?.dir).toBe('rtl');
    expect(localization.subscribe).not.toHaveBeenCalled();
    expect(actionTypes).toEqual([]);

    act(() => store.dispatch({ type: 'SET_LANGUAGE', payload: { lang: 'en' } }));
    expect(formElement()?.dir).toBe('ltr');
  });

  it('gives the widgets the item renderers and the dependencies of its config', async () => {
    const { store } = startStore({
      formDef: {
        form: {
          uid: 'root',
          kind: 'layout',
          type: 'flex',
          children: [{ uid: 'initials', kind: 'display', type: 'initials' }],
        },
      },
    });
    const configWithRenderer = {
      ...config,
      itemRenderers: { initials: () => 'AL' },
      dependencies: { separator: '.' },
    };

    await render(formOf(store, { config: configWithRenderer }));

    expect(container.querySelector('[data-testid="initials"]')?.textContent).toBe('AL.');
  });

  it('draws the widgets again for another store, and leaves the first store as it is', async () => {
    const first = startStore();
    const second = startStore({ formName: 'invoices', data: { firstName: 'Grace' } });
    await render(formOf(first.store));
    const inputOfFirstStore = firstNameInput();

    await render(formOf(second.store));

    expect(firstNameInput()?.value).toBe('Grace');
    expect(firstNameInput()).not.toBe(inputOfFirstStore);
    expect(formElement()?.id).toBe('invoices');
    expect(first.openSubscriptionCount()).toBe(0);
    expect(first.actionTypes).toEqual([]);
    expect(second.actionTypes).toEqual([]);
  });

  it('starts its own store from the config when the started store is taken away', async () => {
    const { store, actionTypes, openSubscriptionCount } = startStore();
    const localization = identityTranslator('en');
    const ownConfig = { ...buildConfig(), formName: 'own', localization };
    await render(formOf(store, { config: ownConfig }));

    await render(formOf(undefined, { config: ownConfig }));

    expect(formElement()?.id).toBe('own');
    expect(firstNameInput()?.value).toBe('Ada');
    expect(openSubscriptionCount()).toBe(0);
    expect(actionTypes).toEqual([]);

    // The form listens to its translator again.
    act(() => localization.setLang('ar'));
    expect(formElement()?.dir).toBe('rtl');
  });

  it('acts on the store with each method of its handle', async () => {
    const { store, actionTypes } = startStore();
    const ref = createRef<FormComponentHandle>();
    await render(<FormComponent {...formOf(store).props} ref={ref} />);
    const handle = ref.current as FormComponentHandle;

    act(() => {
      handle.setData({ firstName: 'Grace', lastName: 'Hopper' });
      handle.setMeta({ tier: 'paid' });
      handle.setHealth({ status: 'ok' });
      handle.replaceDefinition(formDefWithWidgetError);
    });

    expect(actionTypes).toEqual(['SET_DATA', 'SET_META', 'SET_FORM_HEALTH', 'REPLACE_DEFINITION']);
    expect(store.getState().meta).toEqual({ tier: 'paid' });
    expect(handle.getData()).toEqual({ firstName: 'Grace' });
    expect(firstNameInput()?.value).toBe('Grace');
  });

  it('sends a call at once that the host makes in the effect for another store', async () => {
    const first = startStore();
    const second = startStore({ formName: 'invoices' });
    const ref = createRef<FormComponentHandle>();
    const dataAfterCall: unknown[] = [];
    const Host = ({ store }: { store: FormStore }) => {
      useEffect(() => {
        if (store === second.store) {
          ref.current?.setHealth({ status: 'ok' });
          ref.current?.setData({ firstName: 'Grace' });
          dataAfterCall.push(store.getState().data);
        }
      }, [store]);
      return <FormComponent {...formOf(store).props} ref={ref} />;
    };
    await render(<Host store={first.store} />);

    await render(<Host store={second.store} />);

    expect(second.actionTypes).toEqual(['SET_FORM_HEALTH', 'SET_DATA']);
    expect(dataAfterCall).toEqual([{ firstName: 'Grace' }]);
    expect(first.actionTypes).toEqual([]);
    expect(firstNameInput()?.value).toBe('Grace');
  });

  it.each(['change', 'blur'] as const)(
    'takes no value and no blur of an input that goes away with the form, in its %s',
    async (eventName) => {
      const { store, actionTypes } = startStore();
      await render(formOf(store));
      const removal = leaveFirstNameDuringRemoval(container, eventName);

      await render(null);

      expect(removal.isDone).toBe(true);
      expect(actionTypes).toEqual([]);
      expect(store.getState().data).toEqual({ firstName: 'Ada', lastName: 'Lovelace' });
    },
  );

  it('takes no value and no blur of an input that a new config replaces', async () => {
    const { store, actionTypes } = startStore();
    await render(formOf(store));
    const inputBefore = firstNameInput();
    const removal = leaveFirstNameDuringRemoval(formElement() as HTMLElement);

    // The form draws the widgets again for the same store.
    await render(formOf(store, { config: { ...config } }));

    expect(removal.isDone).toBe(true);
    expect(firstNameInput()).not.toBe(inputBefore);
    expect(actionTypes).toEqual([]);
    expect(firstNameInput()?.value).toBe('Ada');
  });

  it('marks an input as touched at once when the user leaves it', async () => {
    const { store, actionTypes } = startStore({ formDef: formDefWithBlurEvent });
    const events: string[] = [];
    await render(formOf(store, { formEvent: (event) => events.push(event.name) }));

    act(() => {
      lastHookOutput<InputHookOutput>('firstName-textinput').onBlur();
      expect(actionTypes).toEqual(['ATTEMPT_VALIDATION']);
      expect(events).toEqual(['nameLeft']);
    });
  });

  it('shows a second store with the same data on server markup with no hydration message', async () => {
    const messages: string[] = [];
    vi.spyOn(console, 'warn').mockImplementation((...args) => {
      messages.push(args.join(' '));
    });
    // React 18 writes this line in jsdom, because a document exists during its server render.
    const isServerEffectLine = (line: string) =>
      line.includes('useLayoutEffect does nothing on the server');
    container.innerHTML = renderToString(<StrictMode>{formOf(startStore().store)}</StrictMode>);
    const serverInput = firstNameInput();
    const { store, actionTypes } = startStore();

    await act(async () => {
      root = hydrateRoot(container, <StrictMode>{formOf(store)}</StrictMode>, {
        onRecoverableError: (error) => messages.push(String(error)),
      });
    });

    expect(firstNameInput()).toBe(serverInput);
    expect(serverInput?.value).toBe('Ada');
    expect(messages).toEqual([]);
    expect(lines().filter((line: string) => !isServerEffectLine(line))).toEqual([]);
    expect(actionTypes).toEqual([]);
  });
});

describe('a submit button with a click event', () => {
  const formDef = {
    form: {
      uid: 'root',
      kind: 'layout',
      type: 'flex',
      children: [
        {
          uid: 'save',
          kind: 'action',
          type: 'submitButton',
          actionType: 'submit',
          on: { click: 'saveClicked' },
        },
      ],
    },
  };

  it.each([
    { title: 'a started store', store: () => startStore({ formDef }).store },
    { title: 'its own store', store: () => undefined },
  ])('sends the event before the submit, in one task, in a form with $title', async ({ store }) => {
    const calls: string[] = [];
    const formConfig = { ...config, formDef };
    await render(
      formOf(store(), {
        config: formConfig,
        formEvent: (event) => calls.push(event.name),
        formSubmit: () => calls.push('submit'),
      }),
    );

    act(() => {
      container.querySelector<HTMLButtonElement>('[data-testid="submit"]')?.click();
      // No other task can run between the click and this line.
      expect(calls).toEqual(['saveClicked', 'submit']);
    });
  });
});
