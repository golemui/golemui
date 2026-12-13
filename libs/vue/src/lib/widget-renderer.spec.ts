// @vitest-environment jsdom
/* eslint-disable vue/one-component-per-file -- each describe mounts its own form host. */
import {
  type Action,
  type FormHealth,
  type FormInitConfig,
  type Middleware,
  type State,
  type WithWidget,
} from '@golemui/core';
import { type Component, createApp, h, nextTick, ref, shallowReactive, shallowRef } from 'vue';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import FormComponent from './FormComponent.vue';
import type { FormComponentHandle } from './FormComponent.types';
import { formData, formDef, noopValidators, stubWidgetLoaders } from './ssr.fixture';

type StubComponent = Component<WithWidget>;

describe('a widget whose load fails', () => {
  let container: HTMLDivElement;
  let consoleError: ReturnType<typeof vi.spyOn>;
  let rejectLoad: (error: Error) => void;
  let unmount: () => void = () => undefined;

  const configWithFailingWidget = (): FormInitConfig<StubComponent> => ({
    formDef: {
      form: {
        uid: 'root',
        kind: 'layout',
        type: 'flex',
        children: [{ kind: 'input', type: 'failing', path: 'lastName', label: 'Last name' }],
      },
    },
    widgetLoaders: {
      ...stubWidgetLoaders,
      failing: () =>
        new Promise<StubComponent>((_resolve, reject) => {
          rejectLoad = reject;
        }),
    },
    data: formData,
  });

  const mountForm = async (initialConfig: FormInitConfig<StubComponent>) => {
    const config = shallowRef(initialConfig);
    const receivedHealths: FormHealth[] = [];
    const app = createApp({
      render: () =>
        h(FormComponent, {
          config: config.value,
          validators: noopValidators,
          onFormHealth: (health: FormHealth) => receivedHealths.push(health),
        }),
    });
    app.mount(container);
    unmount = () => app.unmount();
    // Lets the flex layout load, so the failing widget starts its load.
    await vi.waitFor(() => expect(container.querySelector('.stub-flex')).not.toBeNull());
    return { config, receivedHealths };
  };

  beforeEach(() => {
    // The errored health is logged, which is expected here.
    consoleError = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    unmount = () => undefined;
    container = document.createElement('div');
    document.body.appendChild(container);
  });

  afterEach(() => {
    unmount();
    container.remove();
    consoleError.mockRestore();
  });

  it('marks the form as errored', async () => {
    const { receivedHealths } = await mountForm(configWithFailingWidget());

    rejectLoad(new Error('network error'));

    await vi.waitFor(() =>
      expect(receivedHealths.at(-1)).toMatchObject({ status: 'errored', code: 30 }),
    );
  });

  it('does not mark the form as errored after a new config replaced the widget', async () => {
    const { config, receivedHealths } = await mountForm(configWithFailingWidget());

    config.value = { formDef, widgetLoaders: stubWidgetLoaders, data: formData };
    await nextTick();
    rejectLoad(new Error('network error'));
    // Gives the rejected load time to dispatch its error.
    await new Promise((resolve) => setTimeout(resolve, 0));
    await nextTick();

    expect(receivedHealths.filter((health) => health.status === 'errored')).toEqual([]);
    expect(container.querySelectorAll('input')).toHaveLength(2);
  });

  it('does not mark the form as errored after a new formDef on the same config replaced the widget', async () => {
    // Only a reactive config lets the form see a new formDef on the same object.
    const config = shallowReactive(configWithFailingWidget());
    const { receivedHealths } = await mountForm(config);

    config.formDef = formDef;
    await nextTick();
    rejectLoad(new Error('network error'));
    // Gives the rejected load time to dispatch its error.
    await new Promise((resolve) => setTimeout(resolve, 0));
    await nextTick();

    expect(receivedHealths.filter((health) => health.status === 'errored')).toEqual([]);
    expect(container.querySelectorAll('input')).toHaveLength(2);
  });
});

describe('a widget whose load failed, when the form health changes to ok', () => {
  let container: HTMLDivElement;
  let unmount: () => void = () => undefined;

  /** A loader that fails for the first `failures` calls, and gives the stub text input after. */
  const loaderThatFails = (failures: number) => {
    let calls = 0;
    return vi.fn(async (): Promise<StubComponent> => {
      calls += 1;
      if (calls <= failures) {
        throw new Error('network error');
      }
      return stubWidgetLoaders.textinput();
    });
  };

  const mountFormWithoutWait = (
    loader: () => Promise<StubComponent>,
    middlewares: Middleware<State, Action>[] = [],
  ) => {
    const formHandle = ref<FormComponentHandle | null>(null);
    const receivedHealths: FormHealth[] = [];
    const app = createApp({
      render: () =>
        h(FormComponent, {
          ref: formHandle,
          config: {
            formDef: {
              form: {
                uid: 'root',
                kind: 'layout',
                type: 'flex',
                children: [{ uid: 'lastName', kind: 'input', type: 'flaky', path: 'lastName' }],
              },
            },
            widgetLoaders: { ...stubWidgetLoaders, flaky: loader },
            data: formData,
            middlewares,
          },
          validators: noopValidators,
          onFormHealth: (health: FormHealth) => receivedHealths.push(health),
        }),
    });
    app.mount(container);
    unmount = () => app.unmount();
    return { formHandle, receivedHealths };
  };

  const mountForm = async (loader: () => Promise<StubComponent>) => {
    const { formHandle, receivedHealths } = mountFormWithoutWait(loader);
    await vi.waitFor(() =>
      expect(receivedHealths.at(-1)).toMatchObject({ status: 'errored', code: 30 }),
    );
    const setHealthOk = async () => {
      formHandle.value?.setHealth({ status: 'ok' });
      await nextTick();
    };
    /** Sets the health and does not wait for the render. */
    const setHealth = (health: FormHealth) => formHandle.value?.setHealth(health);
    return { receivedHealths, setHealthOk, setHealth };
  };

  /** Lets the loads and the renders that a change started end. */
  const settle = async () => {
    await new Promise((resolve) => setTimeout(resolve, 0));
    await nextTick();
  };

  const lastNameInput = () => container.querySelector<HTMLInputElement>('input[name="lastName"]');

  beforeEach(() => {
    // The errored health is logged, which is expected here.
    vi.spyOn(console, 'error').mockImplementation(() => undefined);
    unmount = () => undefined;
    container = document.createElement('div');
    document.body.appendChild(container);
  });

  afterEach(() => {
    unmount();
    container.remove();
    vi.restoreAllMocks();
  });

  it('loads the type again, and shows the widget when that load works', async () => {
    const loader = loaderThatFails(1);
    const { receivedHealths, setHealthOk } = await mountForm(loader);
    expect(lastNameInput()).toBeNull();

    await setHealthOk();

    await vi.waitFor(() => expect(lastNameInput()?.value).toBe('Lovelace'));
    expect(loader).toHaveBeenCalledTimes(2);
    expect(receivedHealths.at(-1)).toEqual({ status: 'ok' });
  });

  it('sets code 30 again when that load fails too, and loads only one time', async () => {
    const loader = loaderThatFails(2);
    const { receivedHealths, setHealthOk } = await mountForm(loader);

    await setHealthOk();

    await vi.waitFor(() =>
      expect(receivedHealths.at(-1)).toMatchObject({ status: 'errored', code: 30 }),
    );
    expect(receivedHealths.map((health) => health.status)).toEqual([
      'ok',
      'errored',
      'ok',
      'errored',
    ]);
    expect(loader).toHaveBeenCalledTimes(2);
    expect(lastNameInput()).toBeNull();
  });

  it('does not load the type again for another errored health, and loads it at the next health ok', async () => {
    const loader = loaderThatFails(1);
    const { setHealth } = await mountForm(loader);

    setHealth({ status: 'errored', code: 1001, message: 'The server of the host is offline' });
    await settle();

    expect(loader).toHaveBeenCalledTimes(1);

    setHealth({ status: 'ok' });

    await vi.waitFor(() => expect(lastNameInput()?.value).toBe('Lovelace'));
    expect(loader).toHaveBeenCalledTimes(2);
  });

  it('does not load the type again when the form unmounts right after the health ok', async () => {
    const loader = loaderThatFails(1);
    const { setHealth } = await mountForm(loader);

    setHealth({ status: 'ok' });
    unmount();
    unmount = () => undefined;
    await settle();

    expect(loader).toHaveBeenCalledTimes(1);
  });

  it('does not load the type again for the health of the moment of the failure', async () => {
    // A host middleware that drops the errored health keeps the health ok after the failure.
    const droppedHealths: FormHealth[] = [];
    const dropErroredHealth: Middleware<State, Action> = () => (next) => (action) => {
      if (action.type === 'SET_FORM_HEALTH' && action.payload.formHealth.status === 'errored') {
        droppedHealths.push(action.payload.formHealth);
        return;
      }
      next(action);
    };
    const loader = loaderThatFails(1);
    mountFormWithoutWait(loader, [dropErroredHealth]);

    await vi.waitFor(() => expect(droppedHealths).toEqual([expect.objectContaining({ code: 30 })]));
    await settle();

    expect(loader).toHaveBeenCalledTimes(1);
    expect(lastNameInput()).toBeNull();
  });
});
