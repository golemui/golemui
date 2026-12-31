// @vitest-environment jsdom
/* eslint-disable vue/one-component-per-file -- the spec defines a widget and the form hosts. */
import {
  type ActionWidget,
  type DisplayWidget,
  type FormEvent,
  type FormHealth,
  type FormSubmitEvent,
  type I18nTranslator,
  identityTranslator,
  preloadFormWidgets,
  type WithWidget,
} from '@golemui/core';
import type { FormStore } from '@golemui/core/internals';
import {
  type App,
  type Component,
  createApp,
  createSSRApp,
  defineComponent,
  h,
  KeepAlive,
  nextTick,
  reactive,
  ref,
  shallowReactive,
  Suspense,
} from 'vue';
import { renderToString } from 'vue/server-renderer';
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { useActionWidget, useDisplayWidget, useItemRenderer } from './composables';
import FormComponent from './FormComponent.vue';
import type { FormComponentHandle } from './FormComponent.types';
import {
  buildConfig,
  type InputComposableOutput,
  lastComposableOutput,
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
 * A form component that shows a store that the host created and started.
 *
 * Run: npx vitest run --config libs/vue/vite.config.ts src/lib/started-store.spec.ts
 */

/** A submit button, as the button of a widget set. */
const StubSubmitButton = defineComponent({
  name: 'StubSubmitButton',
  props: { widget: { type: Object, required: true } },
  setup(props) {
    const { onClick } = useActionWidget(props.widget as ActionWidget<string>);
    return () => h('button', { type: 'submit', 'data-testid': 'submit', onClick });
  },
});

/** A text that reads an item renderer and a dependency of the config. */
const StubInitials = defineComponent({
  name: 'StubInitials',
  props: { widget: { type: Object, required: true } },
  setup(props) {
    const initials = useItemRenderer('initials');
    const { templateData } = useDisplayWidget<{ deps: { separator: string } }>(
      props.widget as DisplayWidget<string>,
    );
    return () =>
      h('p', { 'data-testid': 'initials' }, [
        h(initials.value as Component),
        templateData.value.deps.separator,
      ]);
  },
});

const widgetLoaders = {
  ...stubWidgetLoaders,
  submitButton: async () => StubSubmitButton as Component<WithWidget>,
  initials: async () => StubInitials as Component<WithWidget>,
};

// The definition, the data and the name of this config are not the ones of a started store.
const buildOtherConfig = () => ({
  ...buildConfig(),
  formDef: { form: { uid: 'root', kind: 'layout', type: 'flex', children: [] } } as Record<
    string,
    any
  >,
  data: { firstName: 'Data of the config' } as Record<string, any>,
  meta: { fromConfig: true } as Record<string, any>,
  formName: 'formOfTheConfig',
  widgetLoaders,
});

let app: App | undefined;
let container: HTMLDivElement;
let consoleError: ReturnType<typeof vi.spyOn>;
let consoleWarn: ReturnType<typeof vi.spyOn>;

const unmount = () => {
  app?.unmount();
  app = undefined;
};

/** @param props - Reactive props give the mounted form new values. */
const mountForm = (props: object) => {
  unmount();
  const handle = ref<FormComponentHandle | null>(null);
  app = createApp({
    render: () =>
      h(FormComponent as Component, { validators: noopValidators, ...props, ref: handle }),
  });
  app.mount(container);
  return handle;
};

const firstNameInput = () => container.querySelector<HTMLInputElement>('input[name="firstName"]');
const formElement = () => container.querySelector('form');
const firstNameWidget = () =>
  lastComposableOutput<InputComposableOutput<string>>('firstName-textinput');
/** An input can write a value in both events: a part of a date, or a tag that is not complete. */
const leaveFirstName = (eventName: LeaveEventName = 'blur') => {
  const { onValueChanged, onBlur } = firstNameWidget();
  sendLeaveEvent(firstNameInput(), eventName, () => {
    onValueChanged('Half');
    if (eventName === 'blur') {
      onBlur();
    }
  });
};
const widgetErrorLines = () =>
  consoleError.mock.calls
    .map((call: unknown[]) => String(call[0]))
    .filter((line: string) => line.startsWith('[GolemUI] The widget'));

beforeAll(async () => {
  await preloadFormWidgets({ widgetLoaders });
});

beforeEach(() => {
  consoleError = vi.spyOn(console, 'error').mockImplementation(() => undefined);
  consoleWarn = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
  container = document.createElement('div');
  document.body.appendChild(container);
});

afterEach(() => {
  unmount();
  container.remove();
  vi.restoreAllMocks();
});

describe('a form component with a started store', () => {
  it('shows the values and the name of the store, and sends no action at its start and at its end', async () => {
    const { store, actionTypes } = startStore();

    mountForm({ config: buildOtherConfig(), startedStore: store });
    await nextTick();

    expect(firstNameInput()?.value).toBe('Ada');
    expect(formElement()?.id).toBe('orders');
    expect(firstNameWidget().domId).toBe('orders-firstName-textinput');

    unmount();
    expect(actionTypes).toEqual([]);
  });

  it('sends no action when the host changes the definition, the data or the meta of its config', async () => {
    const { store, actionTypes } = startStore();
    const config = reactive(buildOtherConfig());
    mountForm({ config, startedStore: store });
    const inputBefore = firstNameInput();

    config.formDef = { form: { uid: 'root', kind: 'layout', type: 'flex', children: [] } };
    config.data = { firstName: 'Grace' };
    config.meta = { fromConfig: false };
    await nextTick();

    expect(actionTypes).toEqual([]);
    expect(firstNameInput()?.value).toBe('Ada');
    expect(firstNameInput()).toBe(inputBefore);
  });

  it('leaves no subscription on the store when it goes away', () => {
    const { store, subscriptionCount, openSubscriptionCount } = startStore();
    mountForm({ config: buildOtherConfig(), startedStore: store });
    expect(subscriptionCount()).toBeGreaterThan(0);

    unmount();

    expect(openSubscriptionCount()).toBe(0);
  });

  it('shows what the user typed in an earlier component of the same store', () => {
    const { store } = startStore();
    mountForm({ config: buildOtherConfig(), startedStore: store });
    firstNameWidget().onValueChanged('Grace');

    mountForm({ config: buildOtherConfig(), startedStore: store });

    expect(firstNameInput()?.value).toBe('Grace');
  });

  it('sends the health, the report and the load events for each component, and writes the console line of a widget error one time', () => {
    const { store } = startStore({ formDef: formDefWithWidgetError });
    const listeners = {
      onFormHealth: vi.fn(),
      onWidgetErrors: vi.fn(),
      onFormEvent: vi.fn<(event: FormEvent) => void>(),
    };

    mountForm({ config: buildOtherConfig(), startedStore: store, ...listeners });
    // The host passes a proxy of the same store the second time.
    const state = reactive({ store });
    mountForm({ config: buildOtherConfig(), startedStore: state.store, ...listeners });

    expect(listeners.onFormHealth).toHaveBeenCalledTimes(2);
    expect(listeners.onWidgetErrors).toHaveBeenCalledTimes(2);
    expect(listeners.onFormEvent.mock.calls.map(([event]) => event.name)).toEqual([
      'nameLoaded',
      'nameLoaded',
    ]);
    expect(widgetErrorLines()).toEqual([
      expect.stringContaining('The widget "total" failed: [40]'),
    ]);
  });

  it('writes a console line for a fault of the library, and none for an error that the host set', () => {
    const line = 'GolemUI form failed to initialize:';
    const hasLine = () => consoleError.mock.calls.some(([text]: unknown[]) => text === line);
    const setCode = (store: FormStore, code: number) => {
      const formHealth: FormHealth = { status: 'errored', code, message: `Code ${code}` };
      store.dispatch({ type: 'SET_FORM_HEALTH', payload: { formHealth } });
    };
    const { store } = startStore();
    mountForm({ config: buildOtherConfig(), startedStore: store });

    setCode(store, 1000);
    expect(hasLine()).toBe(false);
    setCode(store, 999);
    expect(hasLine()).toBe(true);

    // A form with its own store writes the line for each error.
    consoleError.mockClear();
    const handle = mountForm({ config: buildOtherConfig() });
    handle.value?.setHealth({ status: 'errored', code: 1000, message: 'Offline' });
    expect(hasLine()).toBe(true);
  });

  it('reads the language from the store, and does not listen to the translator', async () => {
    const { store, actionTypes } = startStore({ lang: 'ar' });
    const localization: I18nTranslator = {
      lang: 'en',
      translate: (key) => key,
      subscribe: vi.fn(() => () => undefined),
    };
    mountForm({ config: { ...buildOtherConfig(), localization }, startedStore: store });
    await nextTick();

    expect(formElement()?.dir).toBe('rtl');
    expect(localization.subscribe).not.toHaveBeenCalled();
    expect(actionTypes).toEqual([]);

    store.dispatch({ type: 'SET_LANGUAGE', payload: { lang: 'en' } });
    await nextTick();
    expect(formElement()?.dir).toBe('ltr');
  });

  it('gives the widgets the item renderers and the dependencies of its config', () => {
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
    const config = {
      ...buildOtherConfig(),
      itemRenderers: { initials: () => 'AL' },
      dependencies: { separator: '.' },
    };

    mountForm({ config, startedStore: store });

    expect(container.querySelector('[data-testid="initials"]')?.textContent).toBe('AL.');
  });

  it('draws the widgets again for another store, and leaves the first store as it is', async () => {
    const first = startStore();
    const second = startStore({ formName: 'invoices', data: { firstName: 'Grace' } });
    const props = shallowReactive({ config: buildOtherConfig(), startedStore: first.store });
    mountForm(props);
    const inputOfFirstStore = firstNameInput();

    props.startedStore = second.store;
    await nextTick();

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
    const props = shallowReactive<{ config: unknown; startedStore: FormStore | undefined }>({
      config: { ...buildConfig(), localization },
      startedStore: store,
    });
    mountForm(props);
    firstNameWidget().onValueChanged('Grace');
    actionTypes.length = 0;

    props.startedStore = undefined;
    await nextTick();

    expect(firstNameInput()?.value).toBe('Ada');
    expect(formElement()?.id).not.toBe('orders');
    expect(formElement()?.id).toBeTruthy();
    expect(openSubscriptionCount()).toBe(0);
    expect(actionTypes).toEqual([]);

    // The form listens to its translator again.
    localization.setLang('ar');
    await nextTick();
    expect(formElement()?.dir).toBe('rtl');
  });

  it('shows a store that the host keeps in reactive state, and does not draw the widgets again for the store behind that proxy', async () => {
    const { store, actionTypes, openSubscriptionCount } = startStore();
    const state = reactive({ store });
    expect(state.store).not.toBe(store);
    const props = shallowReactive({ config: buildOtherConfig(), startedStore: state.store });
    const handle = mountForm(props);
    const inputBefore = firstNameInput();

    handle.value?.setData({ firstName: 'Grace' });
    props.startedStore = store;
    await nextTick();

    expect(firstNameInput()?.value).toBe('Grace');
    expect(firstNameInput()).toBe(inputBefore);
    expect(actionTypes).toEqual(['SET_DATA']);
    unmount();
    expect(openSubscriptionCount()).toBe(0);
  });

  it('acts on the store with each method of its handle', async () => {
    const { store, actionTypes } = startStore();
    const handle = mountForm({ config: buildOtherConfig(), startedStore: store });

    handle.value?.setData({ firstName: 'Grace', lastName: 'Hopper' });
    handle.value?.setMeta({ tier: 'paid' });
    handle.value?.setHealth({ status: 'ok' });
    handle.value?.replaceDefinition(formDefWithWidgetError);
    await nextTick();

    expect(actionTypes).toEqual(['SET_DATA', 'SET_META', 'SET_FORM_HEALTH', 'REPLACE_DEFINITION']);
    expect(store.getState().meta).toEqual({ tier: 'paid' });
    expect(handle.value?.getData()).toEqual({ firstName: 'Grace' });
    expect(firstNameInput()?.value).toBe('Grace');
  });

  it.each(['change', 'blur'] as const)(
    'takes no value and no blur of an input that goes away with the form, in its %s',
    async (eventName) => {
      const { store, actionTypes } = startStore();
      mountForm({ config: buildOtherConfig(), startedStore: store });
      const parent = formElement()?.parentElement?.parentElement as HTMLElement;
      const removeChild = parent.removeChild.bind(parent);
      let isRemoved = false;
      parent.removeChild = (child) => {
        isRemoved = true;
        leaveFirstName(eventName);
        return removeChild(child);
      };

      unmount();
      await nextTick();

      expect(isRemoved).toBe(true);
      expect(actionTypes).toEqual([]);
      expect(store.getState().data).toEqual({ firstName: 'Ada', lastName: 'Lovelace' });
    },
  );

  it.each(['change', 'blur'] as const)(
    'takes no value and no blur of an input that `<KeepAlive>` takes out of the document, in its %s',
    async (eventName) => {
      const { store, actionTypes } = startStore();
      const isShown = ref(true);
      const Page = defineComponent({
        name: 'FormPage',
        render: () =>
          h(FormComponent as Component, {
            config: buildOtherConfig(),
            validators: noopValidators,
            startedStore: store,
          }),
      });
      unmount();
      app = createApp({ render: () => h(KeepAlive, () => (isShown.value ? h(Page) : null)) });
      app.mount(container);
      await nextTick();
      const input = firstNameInput();
      const insertBefore = Node.prototype.insertBefore;
      let isMoved = false;
      vi.spyOn(Node.prototype, 'insertBefore').mockImplementation(function <Moved extends Node>(
        this: Node,
        node: Moved,
        child: Node | null,
      ): Moved {
        if (!isMoved && node.contains(input)) {
          isMoved = true;
          leaveFirstName(eventName);
        }
        return insertBefore.call(this, node, child) as Moved;
      });

      isShown.value = false;
      await nextTick();
      expect(isMoved).toBe(true);
      expect(input?.isConnected).toBe(false);
      expect(actionTypes).toEqual([]);

      isShown.value = true;
      await nextTick();
      expect(firstNameInput()).toBe(input);
      firstNameWidget().onBlur();
      expect(actionTypes).toEqual(['ATTEMPT_VALIDATION']);
    },
  );

  it('marks an input as touched at once when the user leaves it', () => {
    const { store, actionTypes } = startStore({ formDef: formDefWithBlurEvent });
    const events: string[] = [];
    mountForm({
      config: buildOtherConfig(),
      startedStore: store,
      onFormEvent: (event: FormEvent) => events.push(event.name),
    });

    // The browser runs its microtasks before the widget gets the `blur` of a user, so the form does
    // not wait in this call.
    firstNameWidget().onBlur();

    expect(actionTypes).toEqual(['ATTEMPT_VALIDATION']);
    expect(events).toEqual(['nameLeft']);
  });

  it('takes the value and the blur of an input before a submit of the same script', async () => {
    const { store, actionTypes } = startStore();
    const submits: FormSubmitEvent['data'][] = [];
    mountForm({
      config: buildOtherConfig(),
      startedStore: store,
      onFormSubmit: (event: FormSubmitEvent) => submits.push(event.data),
    });

    await nextTick();
    leaveFirstName();
    formElement()?.dispatchEvent(new Event('submit', { cancelable: true }));

    expect(submits).toEqual([{ firstName: 'Half', lastName: 'Lovelace' }]);
    expect(actionTypes.at(-1)).toBe('VALIDATE_ALL');
  });

  it('takes the value of an input before a call of the same script to a method of the handle', async () => {
    const { store } = startStore();
    const handle = mountForm({ config: buildOtherConfig(), startedStore: store });
    await nextTick();

    leaveFirstName();
    expect(handle.value?.getData()).toEqual({ firstName: 'Half', lastName: 'Lovelace' });
    leaveFirstName();
    handle.value?.setData({ firstName: 'Grace' });
    await nextTick();

    expect(store.getState().data).toEqual({ firstName: 'Grace' });
  });

  it('leaves no subscription on the store when a `<Suspense>` drops the page of the form while it loads', async () => {
    const { store, subscriptionCount, openSubscriptionCount } = startStore();
    const isShown = ref(true);
    const NeverLoaded = defineComponent({
      name: 'NeverLoaded',
      setup: () => new Promise<never>(() => undefined),
    });
    const Page = defineComponent({
      name: 'LoadingPage',
      render: () => [
        h(FormComponent as Component, {
          config: buildOtherConfig(),
          validators: noopValidators,
          startedStore: store,
        }),
        h(NeverLoaded),
      ],
    });
    app = createApp({
      render: () => h(Suspense, null, { default: () => (isShown.value ? h(Page) : h('p')) }),
    });
    app.mount(container);
    expect(subscriptionCount()).toBeGreaterThan(0);

    isShown.value = false;
    await nextTick();

    expect(openSubscriptionCount()).toBe(0);
  });

  it('shows a second store with the same data on server markup with no hydration message', async () => {
    const hostOf = (startedStore: FormStore) =>
      createSSRApp({
        render: () =>
          h(FormComponent, {
            config: buildOtherConfig(),
            validators: noopValidators,
            startedStore,
          }),
      });
    container.innerHTML = await renderToString(hostOf(startStore().store));
    const serverInput = firstNameInput();
    const { store, actionTypes } = startStore();

    app = hostOf(store);
    app.mount(container);
    await nextTick();

    expect(firstNameInput()).toBe(serverInput);
    expect(serverInput?.value).toBe('Ada');
    expect(consoleWarn.mock.calls).toEqual([]);
    expect(consoleError.mock.calls).toEqual([]);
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
  ])('sends the event before the submit, in one task, in a form with $title', ({ store }) => {
    const calls: string[] = [];
    mountForm({
      config: { ...buildOtherConfig(), formDef },
      startedStore: store(),
      onFormEvent: (event: FormEvent) => calls.push(event.name),
      onFormSubmit: () => calls.push('submit'),
    });

    container.querySelector<HTMLButtonElement>('[data-testid="submit"]')?.click();

    // No other task can run between the click and this line.
    expect(calls).toEqual(['saveClicked', 'submit']);
  });
});
