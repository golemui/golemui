// @vitest-environment jsdom
/* eslint-disable vue/one-component-per-file -- the spec defines the fallbacks and a widget that throws next to the form host. */
import {
  type FormHealth,
  type FormInitConfig,
  type FormWidget,
  preloadFormWidgets,
  type WidgetError,
  type WidgetErrors,
  type WithWidget,
} from '@golemui/core';
import {
  type App,
  type Component,
  createApp,
  defineComponent,
  type FunctionalComponent,
  h,
  nextTick,
  onMounted,
  onUnmounted,
  type PropType,
  ref,
} from 'vue';
import {
  afterEach,
  beforeAll,
  beforeEach,
  describe,
  expect,
  it,
  type MockInstance,
  vi,
} from 'vitest';
import FormComponent from './FormComponent.vue';
import type {
  FormComponentEmits,
  FormComponentHandle,
  FormComponentProps,
  WidgetErrorFallbackProps,
} from './FormComponent.types';
import { createFormComponent, type WidgetSetFormComponent } from './createFormComponent';
import WidgetErrorBoundary from './WidgetErrorBoundary.vue';
import { noopValidators, stubWidgetLoaders } from './ssr.fixture';
import { errorOfWidgetError } from '@golemui/core/internals';

type StubComponent = Component<WithWidget>;

let thrownError: Error | undefined;

const ThrowsInRender = defineComponent({
  name: 'ThrowsInRender',
  props: { widget: { type: Object, required: true } },
  setup() {
    return () => {
      thrownError = new Error('render failed');
      throw thrownError;
    };
  },
});

const ChildThatThrows = defineComponent({
  name: 'ChildThatThrows',
  props: { index: { type: Number, required: true } },
  setup(props) {
    return () => {
      throw new Error(`child ${props.index} failed`);
    };
  },
});

/** Renders three child components that throw, so Vue sends three errors in one patch. */
const RendersChildrenThatThrow = defineComponent({
  name: 'RendersChildrenThatThrow',
  props: { widget: { type: Object, required: true } },
  setup() {
    return () =>
      h(
        'div',
        [1, 2, 3].map((index) => h(ChildThatThrows, { index })),
      );
  },
});

/** Throws while it renders, and again in its mounted hook, which Vue runs after a failed render. */
const ThrowsInRenderAndOnMounted = defineComponent({
  name: 'ThrowsInRenderAndOnMounted',
  props: { widget: { type: Object, required: true } },
  setup() {
    onMounted(() => {
      throw new Error('mounted hook failed');
    });
    return () => {
      throw new Error('render failed');
    };
  },
});

/** Throws while it renders, and again in its unmounted hook, when the fallback replaces it. */
const ThrowsInRenderAndOnUnmounted = defineComponent({
  name: 'ThrowsInRenderAndOnUnmounted',
  props: { widget: { type: Object, required: true } },
  setup() {
    onUnmounted(() => {
      throw new Error('unmounted hook failed');
    });
    return () => {
      throw new Error('render failed');
    };
  },
});

const widgetLoaders = {
  ...stubWidgetLoaders,
  alert: stubWidgetLoaders.text,
  throwsInRender: async (): Promise<StubComponent> => ThrowsInRender as StubComponent,
  throwsInChildren: async (): Promise<StubComponent> => RendersChildrenThatThrow as StubComponent,
  throwsAgainOnMounted: async (): Promise<StubComponent> =>
    ThrowsInRenderAndOnMounted as StubComponent,
  throwsAgainOnUnmounted: async (): Promise<StubComponent> =>
    ThrowsInRenderAndOnUnmounted as StubComponent,
};

/** The props that the custom fallback got, one entry for each render. */
let fallbackProps: WidgetErrorFallbackProps[] = [];

const lastFallbackProps = (): WidgetErrorFallbackProps => {
  const props = fallbackProps.at(-1);
  if (props === undefined) {
    throw new Error('The custom fallback did not render');
  }
  return props;
};

const CustomFallback = defineComponent({
  name: 'CustomFallback',
  props: {
    error: { type: Object as PropType<Error>, required: true },
    widget: { type: Object as PropType<FormWidget<string>>, required: true },
  },
  setup(props) {
    return () => {
      fallbackProps.push({ error: props.error, widget: props.widget });
      return h('div', { class: 'custom-fallback' }, `${props.widget.uid}: ${props.error.message}`);
    };
  },
});

/** Fails while `price` is not a number. */
const TOTAL_TEXT = 'Total: {{ $form.price.toFixed(2) }}';

const rootLayout = (children: unknown[]) => ({
  form: { uid: 'root', kind: 'layout', type: 'flex', children },
});

const totalAlert = { uid: 'total', kind: 'display', type: 'alert', props: { text: TOTAL_TEXT } };
const firstNameInput = { uid: 'firstName', kind: 'input', type: 'textinput', path: 'firstName' };

let app: App | null = null;
let container: HTMLDivElement;
let consoleError: MockInstance<typeof console.error>;

const mountForm = async (
  config: FormInitConfig<StubComponent>,
  extraProps: Record<string, unknown> = {},
  appErrorHandler?: (error: unknown) => void,
) => {
  container = document.createElement('div');
  document.body.appendChild(container);
  const formHandle = ref<FormComponentHandle | null>(null);
  const hostRenders = ref(0);
  app = createApp({
    setup: () => () => {
      // Read so that `rerender` renders this host again.
      void hostRenders.value;
      return h(FormComponent, {
        ref: formHandle,
        config,
        validators: noopValidators,
        ...extraProps,
      });
    },
  });
  if (appErrorHandler !== undefined) {
    app.config.errorHandler = appErrorHandler;
  }
  app.mount(container);
  await nextTick();
  return {
    setData: async (data: Record<string, unknown>) => {
      formHandle.value?.setData(data);
      await nextTick();
    },
    rerender: async () => {
      hostRenders.value += 1;
      await nextTick();
    },
    replaceDefinition: async (formDef: FormInitConfig<StubComponent>['formDef']) => {
      formHandle.value?.replaceDefinition(formDef);
      await nextTick();
    },
  };
};

/** The `cause` of an error. The `lib` of this package has no type for it. */
const causeOf = (error: Error): unknown => (error as { cause?: unknown }).cause;

/** The lines that the form wrote to the console for the errors of the widgets. */
const widgetErrorLines = () =>
  consoleError.mock.calls
    .map(([first]) => first as unknown)
    .filter(
      (first): first is string =>
        typeof first === 'string' && first.startsWith('[GolemUI] The widget '),
    );

beforeAll(async () => {
  await preloadFormWidgets({ widgetLoaders });
});

beforeEach(() => {
  fallbackProps = [];
  thrownError = undefined;
  // The console lines of the errors are expected here.
  consoleError = vi.spyOn(console, 'error').mockImplementation(() => undefined);
});

afterEach(() => {
  app?.unmount();
  app = null;
  container.remove();
  vi.restoreAllMocks();
});

describe('a widget with an error and no computed values', () => {
  it('shows the default fallback in its place, and the widget when the data gives it values', async () => {
    const form = await mountForm({
      formDef: rootLayout([totalAlert, firstNameInput]),
      widgetLoaders,
      data: { firstName: 'Ada' },
    });

    const fallback = container.querySelector('.gui-widget-error');
    expect(fallback?.getAttribute('role')).toBe('alert');
    expect(fallback?.textContent).toContain('Component alert[total] failed with:');
    expect(fallback?.textContent).toContain('[40] Failed to evaluate');
    expect(container.querySelectorAll('.gui-widget-error')).toHaveLength(1);
    expect(container.querySelector('#total')).toBeNull();
    expect(container.querySelector<HTMLInputElement>('input[name="firstName"]')?.value).toBe('Ada');

    await form.setData({ firstName: 'Ada', price: 2 });

    expect(container.querySelector('.gui-widget-error')).toBeNull();
    expect(container.querySelector('#total')?.textContent).toBe('Total: 2.00');
  });

  it('shows one fallback for a layout and none of its children', async () => {
    await mountForm({
      formDef: rootLayout([
        {
          uid: 'box',
          kind: 'layout',
          type: 'flex',
          props: { title: 'Billing for {{ $form.title.toUpperCase() }}' },
          children: [firstNameInput],
        },
      ]),
      widgetLoaders,
      data: { firstName: 'Ada' },
    });

    expect(container.querySelectorAll('.gui-widget-error')).toHaveLength(1);
    expect(container.querySelector('.gui-widget-error')?.textContent).toContain('flex[box]');
    expect(container.querySelector('input[name="firstName"]')).toBeNull();
  });

  it('gives a custom fallback an Error with the widget error as its cause, and the widget', async () => {
    await mountForm(
      { formDef: rootLayout([totalAlert]), widgetLoaders, data: {} },
      { widgetErrorFallback: CustomFallback },
    );

    expect(container.querySelector('.gui-widget-error')).toBeNull();
    expect(container.querySelector('.custom-fallback')?.textContent).toContain('total: [40] ');
    const { error, widget } = lastFallbackProps();
    const cause = causeOf(error) as WidgetError;
    expect(error).toBeInstanceOf(Error);
    expect(cause).toMatchObject({ code: 40, field: 'props.text', hasGoodUpdate: false });
    expect(error.message).toBe(cause.message);
    expect(widget.uid).toBe('total');
    expect(widget.type).toBe('alert');
    // One Error object for each error of a widget.
    expect(errorOfWidgetError(cause)).toBe(error);
  });

  it('sends the report of the started form first, then each new report, and writes one console line for each new error', async () => {
    const onWidgetErrors = vi.fn();
    const form = await mountForm(
      { formDef: rootLayout([totalAlert]), widgetLoaders, data: {} },
      { onWidgetErrors },
    );

    expect(onWidgetErrors).toHaveBeenCalledTimes(1);
    expect(onWidgetErrors.mock.calls[0][0]).toEqual({
      total: expect.objectContaining({ code: 40, hasGoodUpdate: false }),
    });
    expect(widgetErrorLines()).toHaveLength(1);
    expect(widgetErrorLines()[0]).toMatch(/^\[GolemUI\] The widget "total" failed: \[40\] /);

    // A render of the host with the same config sends no report and writes no line again.
    await form.rerender();
    expect(onWidgetErrors).toHaveBeenCalledTimes(1);
    expect(widgetErrorLines()).toHaveLength(1);

    await form.setData({ price: 2 });
    expect(onWidgetErrors).toHaveBeenCalledTimes(2);
    expect(onWidgetErrors.mock.calls[1][0]).toEqual({});
    expect(widgetErrorLines()).toHaveLength(1);
  });

  it('sends an empty report first for a form without an error', async () => {
    const onWidgetErrors = vi.fn();
    await mountForm(
      { formDef: rootLayout([firstNameInput]), widgetLoaders, data: {} },
      { onWidgetErrors },
    );

    expect(onWidgetErrors).toHaveBeenCalledTimes(1);
    expect(onWidgetErrors).toHaveBeenCalledWith({});
  });

  it('keeps the widget and its values for an error that comes after a good update', async () => {
    const onWidgetErrors = vi.fn();
    const form = await mountForm(
      { formDef: rootLayout([totalAlert]), widgetLoaders, data: { price: 2 } },
      { onWidgetErrors },
    );
    expect(container.querySelector('#total')?.textContent).toBe('Total: 2.00');

    await form.setData({ price: 'abc' });

    expect(onWidgetErrors).toHaveBeenLastCalledWith({
      total: expect.objectContaining({ code: 40, hasGoodUpdate: true }),
    });
    expect(container.querySelector('.gui-widget-error')).toBeNull();
    expect(container.querySelector('#total')?.textContent).toBe('Total: 2.00');
  });

  it('shows the message of a new error of the widget while it shows the fallback', async () => {
    const form = await mountForm({
      formDef: rootLayout([totalAlert]),
      widgetLoaders,
      data: { price: 'abc' },
    });
    const firstMessage = container.querySelector('.gui-widget-error p')?.textContent;
    expect(firstMessage).toContain('[40] Failed to evaluate');

    await form.setData({ price: null });

    const fallback = container.querySelector('.gui-widget-error');
    expect(fallback?.textContent).toContain('Component alert[total] failed with:');
    expect(fallback?.querySelector('p')?.textContent).not.toBe(firstMessage);
    expect(fallback?.querySelector('p')?.textContent).toContain('[40] Failed to evaluate');
  });

  it('shows the fallback for a root layout with another uid and an error, from replaceDefinition', async () => {
    const form = await mountForm({
      formDef: rootLayout([firstNameInput]),
      widgetLoaders,
      data: { firstName: 'Ada' },
    });
    expect(container.querySelector('input[name="firstName"]')).not.toBeNull();

    await form.replaceDefinition({
      form: {
        uid: 'billing',
        kind: 'layout',
        type: 'flex',
        props: { title: 'Billing for {{ $form.title.toUpperCase() }}' },
        children: [firstNameInput],
      },
    });

    expect(container.querySelectorAll('.gui-widget-error')).toHaveLength(1);
    expect(container.querySelector('.gui-widget-error')?.textContent).toContain('flex[billing]');
    expect(container.querySelector('input[name="firstName"]')).toBeNull();
  });
});

describe('a component that throws while it renders', () => {
  const brokenWidget = { uid: 'broken', kind: 'input', type: 'throwsInRender', path: 'broken' };

  it('shows the custom fallback with the thrown error', async () => {
    await mountForm(
      { formDef: rootLayout([brokenWidget, firstNameInput]), widgetLoaders, data: {} },
      { widgetErrorFallback: CustomFallback },
    );

    expect(container.querySelector('.custom-fallback')?.textContent).toBe('broken: render failed');
    expect(container.querySelector('.gui-widget-error')).toBeNull();
    const { error, widget } = lastFallbackProps();
    expect(error).toBe(thrownError);
    expect(causeOf(error)).toBeUndefined();
    expect(widget.uid).toBe('broken');
    expect(container.querySelector('input[name="firstName"]')).not.toBeNull();
  });

  it('shows the default box without a custom fallback', async () => {
    await mountForm({ formDef: rootLayout([brokenWidget]), widgetLoaders, data: {} });

    const fallback = container.querySelector('.gui-widget-error');
    expect(fallback?.getAttribute('role')).toBe('alert');
    expect(fallback?.textContent).toContain('Component throwsInRender[broken] failed with:');
    expect(fallback?.textContent).toContain('render failed');
  });

  it.each([
    ['throwsInChildren', 'renders three child components that throw'],
    ['throwsAgainOnMounted', 'throws again in its mounted hook'],
    ['throwsAgainOnUnmounted', 'throws again in its unmounted hook'],
  ])(
    'shows one fallback in the place of a widget of type %s that %s, and keeps the layout',
    async (type) => {
      await mountForm({
        formDef: rootLayout([
          { uid: 'broken', kind: 'input', type, path: 'broken' },
          firstNameInput,
        ]),
        widgetLoaders,
        data: { firstName: 'Ada' },
      });

      const fallbacks = container.querySelectorAll('.gui-widget-error');
      expect(fallbacks).toHaveLength(1);
      expect(fallbacks[0].textContent).toContain(`Component ${type}[broken] failed with:`);
      expect(container.textContent).not.toContain('flex[root]');
      expect(container.querySelector('.stub-flex')).not.toBeNull();
      expect(container.querySelector<HTMLInputElement>('input[name="firstName"]')?.value).toBe(
        'Ada',
      );
    },
  );

  /** Throws for the error of the component that throws, and shows any other error. */
  const FallbackThatThrows = defineComponent({
    name: 'FallbackThatThrows',
    props: {
      error: { type: Object as PropType<Error>, required: true },
      widget: { type: Object as PropType<FormWidget<string>>, required: true },
    },
    setup(props) {
      return () => {
        if (props.error === thrownError) {
          throw new Error('fallback failed');
        }
        return h(
          'div',
          { class: 'custom-fallback' },
          `${props.widget.uid}: ${props.error.message}`,
        );
      };
    },
  });

  it('gives the error of a custom fallback that throws to the boundary above it', async () => {
    await mountForm(
      { formDef: rootLayout([brokenWidget, firstNameInput]), widgetLoaders, data: {} },
      { widgetErrorFallback: FallbackThatThrows },
    );

    // The boundary of the root layout shows the fallback in the place of the whole layout.
    expect(container.querySelectorAll('.custom-fallback')).toHaveLength(1);
    expect(container.querySelector('.custom-fallback')?.textContent).toBe('root: fallback failed');
    expect(container.querySelector('input[name="firstName"]')).toBeNull();
  });

  /** The same as FallbackThatThrows, as a functional component, which has no public instance. */
  const FunctionalFallbackThatThrows: FunctionalComponent<WidgetErrorFallbackProps> = (props) => {
    if (props.error === thrownError) {
      throw new Error('fallback failed');
    }
    return h('div', { class: 'custom-fallback' }, `${props.widget.uid}: ${props.error.message}`);
  };
  FunctionalFallbackThatThrows.props = ['error', 'widget'];

  it('gives the error of a functional custom fallback that throws to the boundary above it', async () => {
    await mountForm(
      { formDef: rootLayout([brokenWidget, firstNameInput]), widgetLoaders, data: {} },
      { widgetErrorFallback: FunctionalFallbackThatThrows },
    );

    expect(container.querySelectorAll('.custom-fallback')).toHaveLength(1);
    expect(container.querySelector('.custom-fallback')?.textContent).toBe('root: fallback failed');
    expect(container.querySelector('input[name="firstName"]')).toBeNull();
  });

  /** The number of renders of the two fallbacks below, which throw in every render. */
  let rendersOfFallbackThatAlwaysThrows = 0;

  const StatefulFallbackThatAlwaysThrows = defineComponent({
    name: 'StatefulFallbackThatAlwaysThrows',
    props: {
      error: { type: Object as PropType<Error>, required: true },
      widget: { type: Object as PropType<FormWidget<string>>, required: true },
    },
    setup(props) {
      return () => {
        rendersOfFallbackThatAlwaysThrows += 1;
        throw new Error(`fallback of ${props.widget.uid} failed`);
      };
    },
  });

  const FunctionalFallbackThatAlwaysThrows: FunctionalComponent<WidgetErrorFallbackProps> = (
    props,
  ) => {
    rendersOfFallbackThatAlwaysThrows += 1;
    throw new Error(`fallback of ${props.widget.uid} failed`);
  };
  FunctionalFallbackThatAlwaysThrows.props = ['error', 'widget'];

  it.each([
    ['stateful', StatefulFallbackThatAlwaysThrows],
    ['functional', FunctionalFallbackThatAlwaysThrows],
  ])(
    'renders a %s custom fallback that always throws one time in each boundary, and gives the last error to the app',
    async (_kind, fallback) => {
      rendersOfFallbackThatAlwaysThrows = 0;
      const appErrors: unknown[] = [];
      await mountForm(
        { formDef: rootLayout([brokenWidget, firstNameInput]), widgetLoaders, data: {} },
        { widgetErrorFallback: fallback },
        (error) => appErrors.push(error),
      );

      // The boundary of the widget, the boundary of the root layout and the boundary of the form.
      expect(rendersOfFallbackThatAlwaysThrows).toBe(3);
      expect(appErrors).toHaveLength(1);
      expect((appErrors[0] as Error).message).toBe('fallback of root failed');
    },
  );

  it('shows the default box in a WidgetErrorBoundary outside a form', async () => {
    const widget: FormWidget<string> = {
      uid: 'broken',
      kind: 'input',
      type: 'throwsInRender',
      path: 'broken',
    };
    container = document.createElement('div');
    document.body.appendChild(container);
    app = createApp({
      render: () =>
        h(WidgetErrorBoundary, { widget }, { default: () => h(ThrowsInRender, { widget }) }),
    });
    app.mount(container);
    await nextTick();

    const fallback = container.querySelector('.gui-widget-error');
    expect(fallback?.getAttribute('role')).toBe('alert');
    expect(fallback?.textContent).toContain('Component throwsInRender[broken] failed with:');
    expect(fallback?.textContent).toContain('render failed');
  });
});

describe('a form built by createFormComponent', () => {
  const HealthBoundary = defineComponent({
    name: 'HealthBoundary',
    props: { health: { type: Object as PropType<FormHealth>, required: true } },
    setup(_props, { slots }) {
      return () => h('section', { class: 'custom-health-boundary' }, slots['default']?.());
    },
  });

  it('passes its props to the form, and sends the four events of the form without a warning', async () => {
    const consoleWarn = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    const WidgetSetForm = createFormComponent({
      widgetLoaders,
      validators: () => noopValidators,
    }) as unknown as Component;
    const onFormEvent = vi.fn();
    const onFormSubmit = vi.fn();
    const onFormHealth = vi.fn();
    const onWidgetErrors = vi.fn();
    container = document.createElement('div');
    document.body.appendChild(container);
    app = createApp({
      render: () =>
        h(WidgetSetForm, {
          config: {
            formDef: rootLayout([
              { ...firstNameInput, on: { load: 'firstNameLoaded' } },
              totalAlert,
            ]),
            data: { firstName: 'Ada' },
          },
          autocomplete: 'off',
          formHealthBoundary: HealthBoundary,
          widgetErrorFallback: CustomFallback,
          'onForm-event': onFormEvent,
          'onForm-submit': onFormSubmit,
          'onForm-health': onFormHealth,
          'onWidget-errors': onWidgetErrors,
        }),
    });
    app.mount(container);
    await nextTick();

    expect(container.querySelector('form')?.getAttribute('autocomplete')).toBe('off');
    expect(container.querySelector('.custom-health-boundary form')).not.toBeNull();
    expect(container.querySelector('.custom-fallback')?.textContent).toContain('total: [40] ');
    expect(onWidgetErrors).toHaveBeenCalledWith({
      total: expect.objectContaining({ code: 40, hasGoodUpdate: false }),
    });
    expect(onFormHealth).toHaveBeenCalledWith({ status: 'ok' });
    expect(onFormEvent).toHaveBeenCalledWith(expect.objectContaining({ name: 'firstNameLoaded' }));

    container.querySelector('form')?.dispatchEvent(new Event('submit', { cancelable: true }));

    expect(onFormSubmit).toHaveBeenCalledWith(
      expect.objectContaining({ data: { firstName: 'Ada' } }),
    );
    expect(consoleWarn).not.toHaveBeenCalled();
  });
});

describe('the types of the fallback and of the widget-errors event', () => {
  it('accept a component as the fallback and give the handler the report', () => {
    const acceptsFallback = (fallback: FormComponentProps['widgetErrorFallback']) => fallback;
    const acceptsHandler = (handler: (...args: FormComponentEmits['widget-errors']) => void) =>
      handler;
    type FactoryProps = InstanceType<WidgetSetFormComponent>['$props'];
    const acceptsFactoryFallback = (fallback: FactoryProps['widgetErrorFallback']) => fallback;
    const acceptsFactoryHandler = (handler: FactoryProps['onWidget-errors']) => handler;
    const readReport = (report: WidgetErrors) => Object.keys(report);

    expect(acceptsFallback(CustomFallback)).toBe(CustomFallback);
    expect(acceptsFactoryFallback(CustomFallback)).toBe(CustomFallback);
    expect(acceptsHandler(readReport)).toBe(readReport);
    expect(acceptsFactoryHandler(readReport)).toBe(readReport);

    // @ts-expect-error The fallback is a component.
    acceptsFallback('fallback');
    // @ts-expect-error The fallback is a component.
    acceptsFactoryFallback('fallback');
    // @ts-expect-error The handler gets the report of the widget errors.
    acceptsHandler((report: string) => report);
    // @ts-expect-error The handler gets the report of the widget errors.
    acceptsFactoryHandler((report: string) => report);
  });
});
