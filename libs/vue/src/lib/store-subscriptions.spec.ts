// @vitest-environment jsdom
/* eslint-disable vue/one-component-per-file -- the spec defines a layout and the form hosts. */
import {
  type FormHealth,
  type FormInitConfig,
  type FormWidget,
  type LayoutWidget,
  preloadFormWidgets,
  type WithWidget,
} from '@golemui/core';
import { type Component, createApp, defineComponent, h, nextTick, ref, shallowReactive } from 'vue';
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import FormComponent from './FormComponent.vue';
import type { FormComponentHandle } from './FormComponent.types';
import WidgetRenderer from './WidgetRenderer.vue';
import { VueFormContext } from './VueFormContext';
import { useLayoutWidget } from './composables';
import { buildConfig, formData, noopValidators, stubWidgetLoaders } from './ssr.fixture';

type StubComponent = Component<WithWidget>;
type StoreSubscription = ReturnType<VueFormContext['store']['state$']['subscribe']>;

/** The subscriptions to the states of each store that a form made, one list for each store. */
let subscriptionsOfStores: StoreSubscription[][] = [];

const isOpen = (subscription: StoreSubscription): boolean => !subscription.closed;

/** The type that the switching layout gives its child, `undefined` for the type of the definition. */
const childType = ref<string | undefined>(undefined);

/** A layout of a widget set that can give its child another type than the definition. */
const SwitchingLayout = defineComponent({
  name: 'SwitchingLayout',
  props: { widget: { type: Object, required: true } },
  setup(props) {
    const { templateData } = useLayoutWidget(props.widget as LayoutWidget);
    return () =>
      h(
        'div',
        { class: 'switching-layout' },
        templateData.value.children.map((child) =>
          h(WidgetRenderer, {
            key: child.uid,
            widget:
              childType.value === undefined
                ? child
                : ({ ...child, type: childType.value } as FormWidget<string>),
          }),
        ),
      );
  },
});

const switchingLayoutLoader = async (): Promise<StubComponent> => SwitchingLayout as StubComponent;

/** A loader whose first load fails when the test calls `failFirstLoad`, and whose next loads work. */
const loaderThatFailsOnDemand = () => {
  let calls = 0;
  let rejectFirstLoad: (error: Error) => void = () => undefined;
  const load = vi.fn((): Promise<StubComponent> => {
    calls += 1;
    if (calls === 1) {
      return new Promise<StubComponent>((_resolve, reject) => {
        rejectFirstLoad = reject;
      });
    }
    return stubWidgetLoaders.textinput();
  });
  return { load, failFirstLoad: () => rejectFirstLoad(new Error('network error')) };
};

const configWithFlakyWidget = (
  load: () => Promise<StubComponent>,
  rootType = 'flex',
): FormInitConfig<StubComponent> => ({
  formDef: {
    form: {
      uid: 'root',
      kind: 'layout',
      type: rootType,
      children: [{ uid: 'lastName', kind: 'input', type: 'flaky', path: 'lastName' }],
    },
  },
  widgetLoaders: { ...stubWidgetLoaders, switching: switchingLayoutLoader, flaky: load },
  data: formData,
});

let container: HTMLDivElement;
let unmount: () => void = () => undefined;

/** @param props - Shallow reactive props give the mounted form a new config. */
const mountForm = (props: { config: FormInitConfig<StubComponent> }) => {
  const formHandle = ref<FormComponentHandle | null>(null);
  const receivedHealths: FormHealth[] = [];
  const app = createApp({
    render: () =>
      h(FormComponent, {
        config: props.config,
        ref: formHandle,
        validators: noopValidators,
        onFormHealth: (health: FormHealth) => receivedHealths.push(health),
      }),
  });
  app.mount(container);
  let isUnmounted = false;
  unmount = () => {
    if (!isUnmounted) {
      isUnmounted = true;
      app.unmount();
    }
  };
  return { formHandle, receivedHealths };
};

/**
 * Mounts a form whose widget `lastName` fails to load, and makes that load fail.
 *
 * @returns The subscriptions to the store that the form made after the failure, and the form.
 */
const mountFormAndFailTheLoad = async (rootType = 'flex') => {
  const loader = loaderThatFailsOnDemand();
  const form = mountForm({ config: configWithFlakyWidget(loader.load, rootType) });
  await vi.waitFor(() => expect(loader.load).toHaveBeenCalledTimes(1));
  const subscriptionCountBeforeFailure = subscriptionsOfStores[0].length;

  loader.failFirstLoad();

  await vi.waitFor(() =>
    expect(form.receivedHealths.at(-1)).toMatchObject({ status: 'errored', code: 30 }),
  );
  return {
    ...form,
    subscriptionsOfFailure: subscriptionsOfStores[0].slice(subscriptionCountBeforeFailure),
  };
};

const lastNameInput = () => container.querySelector<HTMLInputElement>('input[name="lastName"]');

beforeAll(async () => {
  await preloadFormWidgets({
    widgetLoaders: { ...stubWidgetLoaders, switching: switchingLayoutLoader },
  });
});

beforeEach(() => {
  subscriptionsOfStores = [];
  childType.value = undefined;
  // The errored health is logged, which is expected here.
  vi.spyOn(console, 'error').mockImplementation(() => undefined);
  // Records each subscription to the states of each store that a form makes.
  const initialize = VueFormContext.prototype.initialize;
  vi.spyOn(VueFormContext.prototype, 'initialize').mockImplementation(function (
    this: VueFormContext,
    ...args: Parameters<VueFormContext['initialize']>
  ) {
    initialize.apply(this, args);
    const subscriptions: StoreSubscription[] = [];
    subscriptionsOfStores.push(subscriptions);
    const state$ = this.store.state$;
    const subscribe = state$.subscribe;
    state$.subscribe = ((...subscribeArgs: unknown[]) => {
      const subscription = Reflect.apply(subscribe, state$, subscribeArgs) as StoreSubscription;
      subscriptions.push(subscription);
      return subscription;
    }) as typeof state$.subscribe;
  });
  container = document.createElement('div');
  document.body.appendChild(container);
});

afterEach(() => {
  unmount();
  unmount = () => undefined;
  container.remove();
  vi.restoreAllMocks();
});

describe('the subscriptions of a form to its store', () => {
  it('all end at the unmount, also while a failed load waits for the health', async () => {
    await mountFormAndFailTheLoad();

    unmount();

    expect(subscriptionsOfStores.flat().filter(isOpen).length).toBe(0);
  });

  it('all end on the store of the old config after a new config', async () => {
    const props = shallowReactive({ config: buildConfig() });
    mountForm(props);
    await nextTick();

    props.config = buildConfig();
    await nextTick();

    expect(subscriptionsOfStores).toHaveLength(2);
    expect(subscriptionsOfStores[0].filter(isOpen).length).toBe(0);
  });
});

describe('the wait of a failed load for the form health', () => {
  it('ends when the load again works', async () => {
    const { formHandle, subscriptionsOfFailure } = await mountFormAndFailTheLoad();

    formHandle.value?.setHealth({ status: 'ok' });

    await vi.waitFor(() => expect(lastNameInput()?.value).toBe('Lovelace'));
    expect(subscriptionsOfFailure.filter(isOpen).length).toBe(0);
  });

  it('ends when a layout gives the widget another type', async () => {
    const { subscriptionsOfFailure } = await mountFormAndFailTheLoad('switching');

    childType.value = 'textinput';

    await vi.waitFor(() => expect(lastNameInput()?.value).toBe('Lovelace'));
    expect(subscriptionsOfFailure.filter(isOpen).length).toBe(0);
  });
});
