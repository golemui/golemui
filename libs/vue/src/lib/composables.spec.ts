// @vitest-environment jsdom
import {
  type Action,
  type ActionWidget,
  type DisplayWidget,
  type FormEvent,
  type FormHealth,
  type FormInitConfig,
  type FormSubmitEvent,
  type FormWidget,
  identityTranslator,
  type InputWidget,
  type LayoutWidget,
  type Middleware,
  preloadFormWidgets,
  type State,
  type ValidatorFn,
  type WithWidget,
} from '@golemui/core';
import {
  type App,
  type Component,
  createApp,
  defineComponent,
  h,
  nextTick,
  type PropType,
  ref,
  shallowReactive,
  shallowRef,
  toRaw,
} from 'vue';
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import FormComponent from './FormComponent.vue';
import type { FormComponentHandle } from './FormComponent.types';
import { useActionWidget } from './composables/useActionWidget';
import { type UseDisplayWidgetReturn, useDisplayWidget } from './composables/useDisplayWidget';
import { useInputWidget } from './composables/useInputWidget';
import { useLayoutWidget } from './composables/useLayoutWidget';
import { VueFormContext } from './VueFormContext';
import WidgetRenderer from './WidgetRenderer.vue';
import { provideFormContext } from './provideFormContext';
import {
  type ActionComposableOutput,
  type DisplayComposableOutput,
  type InputComposableOutput,
  type LayoutComposableOutput,
  composableOutputs,
  lastComposableOutput,
  noopValidators,
  stubWidgetLoaders,
} from './ssr.fixture';

/**
 * Checks what the widget composables return, with a real store and the stub widgets of the
 * fixture.
 *
 * Run: npx vitest run --config libs/vue/vite.config.ts src/lib/composables.spec.ts
 */

type StubComponent = Component<WithWidget>;

/** Fails an empty value when the validator descriptor has `required: true`. */
const requiredValidators: ValidatorFn<{ required?: boolean }> = (validator) => ({
  '~standard': {
    version: 1,
    vendor: 'composables-spec',
    validate: (value: unknown) => {
      const isEmpty = value === undefined || value === null || value === '';
      if (validator?.required && isEmpty) {
        return { issues: [{ message: 'required' }] };
      }
      return { value };
    },
  },
});

const rootLayout = (children: unknown[], extra: Record<string, unknown> = {}) => ({
  ...extra,
  form: { uid: 'root', kind: 'layout', type: 'flex', children },
});

const firstNameInput = { uid: 'firstName', kind: 'input', type: 'textinput', path: 'firstName' };

const usersRepeater = (extra: Record<string, unknown> = {}) => ({
  uid: 'users',
  kind: 'input',
  type: 'repeater',
  path: 'users',
  ...extra,
  props: {
    template: {
      uid: 'userRow',
      kind: 'layout',
      type: 'flex',
      children: [{ uid: 'name', kind: 'input', type: 'textinput', path: 'users.items.name' }],
    },
  },
});

let app: App | null = null;
let container: HTMLDivElement | null = null;

const mount = async (rootComponent: Component) => {
  container = document.createElement('div');
  document.body.appendChild(container);
  app = createApp(rootComponent);
  app.mount(container);
  await nextTick();
  return container;
};

const mountForm = async (
  config: FormInitConfig<StubComponent>,
  options: {
    validators?: ValidatorFn<any>;
    onFormSubmit?: (event: FormSubmitEvent) => void;
    onFormEvent?: (event: FormEvent) => void;
  } = {},
) => {
  const formHandle = ref<FormComponentHandle | null>(null);
  const mounted = await mount({
    setup: () => () =>
      h(FormComponent, {
        ref: formHandle,
        config,
        validators: options.validators ?? noopValidators,
        onFormSubmit: options.onFormSubmit,
        onFormEvent: options.onFormEvent,
      }),
  });
  const setData = async (data: Record<string, unknown>) => {
    formHandle.value?.setData(data);
    await nextTick();
  };
  const submit = async () => {
    mounted.querySelector('form')?.dispatchEvent(new Event('submit', { cancelable: true }));
    await nextTick();
  };
  const getData = () => formHandle.value?.getData();
  return { container: mounted, getData, setData, submit };
};

/**
 * The widgets of the decoded definition, by uid: the root layout and every widget below its
 * layouts. The row template of a repeater is not below a layout, so its widgets are not here.
 * Outside a repeater, a widget is the same object as the source of its widget instance.
 */
const decodedWidgetsByUid = (state: State) => {
  const widgets: Record<string, FormWidget<string>> = {};
  const visit = (widget: FormWidget<string>): void => {
    widgets[widget.uid as string] = widget;
    if (widget.kind === 'layout') {
      widget.children.forEach(visit);
    }
  };
  visit(state.formDef.form);
  return widgets;
};

/**
 * Renders the widgets with these uids directly inside a form context, without their layout. A
 * layout removes a hidden child, so this is the only way to see what a composable returns while
 * its widget is hidden.
 */
const mountWidgetsWithoutLayout = async (
  formDef: FormInitConfig<StubComponent>['formDef'],
  data: Record<string, unknown>,
  uids: string[],
) => {
  const context = new VueFormContext();
  context.initialize(stubWidgetLoaders, [], noopValidators, 'eager', {}, undefined, {});
  context.store.dispatch({ type: 'INITIALIZE', payload: { formName: 'composables', formDef } });
  context.store.dispatch({ type: 'SET_DATA', payload: { data } });
  const sources = decodedWidgetsByUid(context.store.getState());
  await mount(
    defineComponent({
      setup() {
        provideFormContext(context);
        return () => uids.map((uid) => h(WidgetRenderer, { key: uid, widget: sources[uid] }));
      },
    }),
  );
  const setData = async (nextData: Record<string, unknown>) => {
    context.store.dispatch({ type: 'SET_DATA', payload: { data: nextData } });
    await nextTick();
  };
  return { setData };
};

const childUids = (output: LayoutComposableOutput) =>
  output.templateData.value.children.map((child) => child.uid);

beforeAll(async () => {
  // Preloaded widgets render in the first render, so no spec waits for a dynamic import.
  await preloadFormWidgets({ widgetLoaders: stubWidgetLoaders });
});

afterEach(() => {
  app?.unmount();
  app = null;
  container?.remove();
  container = null;
  composableOutputs.length = 0;
});

describe('useInputWidget', () => {
  const requiredFirstName = rootLayout([
    { ...firstNameInput, label: 'First name', validator: { required: true } },
    { uid: 'save', kind: 'action', type: 'button', actionType: 'submit', label: 'Save' },
  ]);

  it('returns no errors and an untouched state before the form is touched', async () => {
    await mountForm(
      { formDef: requiredFirstName, widgetLoaders: stubWidgetLoaders, data: {} },
      { validators: requiredValidators },
    );

    const output = lastComposableOutput<InputComposableOutput<string>>('firstName');
    expect(output.templateData.value.errors).toEqual([]);
    expect(output.templateData.value.touched).toBe(false);
  });

  it('returns the errors of a required empty input after a submit', async () => {
    const { submit } = await mountForm(
      { formDef: requiredFirstName, widgetLoaders: stubWidgetLoaders, data: {} },
      { validators: requiredValidators },
    );

    await submit();

    const output = lastComposableOutput<InputComposableOutput<string>>('firstName');
    expect(output.templateData.value.errors).toEqual(['required']);
    expect(output.templateData.value.touched).toBe(true);
  });

  it('returns value, errors and touched inside templateData, not next to it', async () => {
    await mountForm({
      formDef: rootLayout([{ ...firstNameInput, label: 'First name' }]),
      widgetLoaders: stubWidgetLoaders,
      data: { firstName: 'Ada' },
    });

    const output = lastComposableOutput<InputComposableOutput<string>>('firstName');
    expect(Object.keys(output).sort()).toEqual([
      'domId',
      'formName',
      'injectValidationIssues',
      'onBlur',
      'onFilter',
      'onRowRemoved',
      'onValueChanged',
      'templateData',
      'uid',
    ]);
    expect(output.uid.value).toBe('firstName');
    expect(output.templateData.value.value).toBe('Ada');
    expect(output.templateData.value.errors).toEqual([]);
    expect(output.templateData.value.touched).toBe(false);
    expect(output.templateData.value).not.toHaveProperty('isTouched');
  });

  it('flattens the calculated widget and its props into templateData, with lang and deps', async () => {
    const dependencies = { markdownParser: () => '' };
    await mountForm({
      formDef: rootLayout([
        { ...firstNameInput, label: 'First name', props: { hint: 'Hello {{$form.firstName}}' } },
      ]),
      widgetLoaders: stubWidgetLoaders,
      data: { firstName: 'Ada' },
      dependencies,
      localization: identityTranslator('en-GB'),
    });

    const { templateData } = lastComposableOutput<InputComposableOutput<string>>('firstName');
    expect(templateData.value).toMatchObject({
      uid: 'firstName',
      kind: 'input',
      type: 'textinput',
      path: 'firstName',
      label: 'First name',
      hint: 'Hello Ada',
      lang: 'en-GB',
    });
    expect(toRaw(templateData.value.deps)).toBe(dependencies);
  });

  it('uses the value of a suffixed prop while its state is active', async () => {
    const { setData } = await mountForm({
      formDef: rootLayout(
        [{ ...firstNameInput, label: 'First name', 'label.adult': 'Legal name' }],
        { states: { adult: '$form.age >= 18' } },
      ),
      widgetLoaders: stubWidgetLoaders,
      data: { age: 20 },
    });
    const output = lastComposableOutput<InputComposableOutput>('firstName');

    expect(output.templateData.value.label).toBe('Legal name');

    await setData({ age: 10 });

    expect(output.templateData.value.label).toBe('First name');
  });

  it('keeps the last visible templateData while hidden, and still updates the value', async () => {
    const formDef = rootLayout([
      {
        ...firstNameInput,
        label: 'Name: {{$form.firstName}}',
        exclude: { when: '$form.hideFirstName === true' },
      },
    ]);
    const { setData } = await mountWidgetsWithoutLayout(formDef, { firstName: 'Ada' }, [
      'firstName',
    ]);
    const output = lastComposableOutput<InputComposableOutput<string>>('firstName');
    expect(output.templateData.value.label).toBe('Name: Ada');

    await setData({ firstName: 'Grace', hideFirstName: true });

    expect(output.templateData.value.value).toBe('Grace');
    expect(output.templateData.value.label).toBe('Name: Ada');
  });

  it('updates templateData.lang when the language changes', async () => {
    const translator = identityTranslator('en-US');
    await mountForm({
      formDef: rootLayout([firstNameInput]),
      widgetLoaders: stubWidgetLoaders,
      data: {},
      localization: translator,
    });
    const output = lastComposableOutput<InputComposableOutput>('firstName');
    expect(output.templateData.value.lang).toBe('en-US');

    translator.setLang('es');
    await nextTick();

    expect(output.templateData.value.lang).toBe('es');
  });

  it.each(['its setup', 'a child that is mounted'])(
    'keeps an error that the widget reports in %s',
    async (time) => {
      let errors: () => string[] = () => [];
      const InputWithEarlyError = defineComponent({
        props: { widget: { type: Object as PropType<FormWidget<string>>, required: true } },
        setup({ widget }) {
          const { injectValidationIssues, templateData } = useInputWidget(
            widget as InputWidget<string, string>,
          );
          const report = () => injectValidationIssues(['The date is not complete']);
          errors = () => templateData.value.errors;
          if (time === 'its setup') {
            report();
            return () => null;
          }
          const Child = defineComponent({ mounted: report, render: () => null });
          return () => h(Child);
        },
      });

      await mountForm({
        formDef: rootLayout([firstNameInput]),
        widgetLoaders: { ...stubWidgetLoaders, textinput: async () => InputWithEarlyError },
        data: {},
      });

      // The code of the widget is not loaded before.
      await vi.waitFor(() => expect(errors()).toEqual(['The date is not complete']));
    },
  );
});

describe('useInputWidget for a repeater', () => {
  it('lists one row node per data row, with the row index in the uid', async () => {
    await mountForm({
      formDef: rootLayout([usersRepeater()]),
      widgetLoaders: stubWidgetLoaders,
      data: { users: [{ name: 'Ada' }, { name: 'Linus' }] },
    });

    const { templateData } = lastComposableOutput<InputComposableOutput<unknown[]>>('users');
    expect(templateData.value.rows?.map((row) => row.uid)).toEqual(['userRow[0]', 'userRow[1]']);
  });

  it('keeps the last rows while the repeater is hidden', async () => {
    const formDef = rootLayout([usersRepeater({ exclude: { when: '$form.hideUsers === true' } })]);
    const { setData } = await mountWidgetsWithoutLayout(
      formDef,
      { users: [{ name: 'Ada' }, { name: 'Linus' }] },
      ['users'],
    );

    await setData({ users: [{ name: 'Ada' }], hideUsers: true });

    const output = lastComposableOutput<InputComposableOutput<unknown[]>>('users');
    expect(output.templateData.value.value).toEqual([{ name: 'Ada' }]);
    expect(output.templateData.value.rows?.map((row) => row.uid)).toEqual([
      'userRow[0]',
      'userRow[1]',
    ]);
  });
});

describe('useLayoutWidget', () => {
  it('lists the children of a repeater row with the row index in the uid and the path', async () => {
    await mountForm({
      formDef: rootLayout([usersRepeater()]),
      widgetLoaders: stubWidgetLoaders,
      data: { users: [{ name: 'Ada' }, { name: 'Linus' }] },
    });

    const secondRow = lastComposableOutput<LayoutComposableOutput>('userRow[1]');
    expect(secondRow.templateData.value.children).toEqual([
      expect.objectContaining({ uid: 'name[1]', path: 'users.1.name' }),
    ]);
    expect(
      lastComposableOutput<InputComposableOutput<string>>('name[1]').templateData.value.value,
    ).toBe('Linus');
  });

  it('removes a hidden child from children', async () => {
    const { setData } = await mountForm({
      formDef: rootLayout([
        firstNameInput,
        {
          uid: 'nickname',
          kind: 'input',
          type: 'textinput',
          path: 'nickname',
          exclude: { when: '$form.hideNickname === true' },
        },
      ]),
      widgetLoaders: stubWidgetLoaders,
      data: {},
    });
    expect(childUids(lastComposableOutput('root'))).toEqual(['firstName', 'nickname']);

    await setData({ hideNickname: true });

    expect(childUids(lastComposableOutput('root'))).toEqual(['firstName']);
  });

  it('keeps the last children while the layout is hidden', async () => {
    const formDef = rootLayout([
      {
        uid: 'box',
        kind: 'layout',
        type: 'flex',
        exclude: { when: '$form.hideBox === true' },
        children: [
          firstNameInput,
          {
            uid: 'nickname',
            kind: 'input',
            type: 'textinput',
            path: 'nickname',
            exclude: { when: '$form.hideNickname === true' },
          },
        ],
      },
    ]);
    const { setData } = await mountWidgetsWithoutLayout(formDef, {}, ['box']);
    expect(childUids(lastComposableOutput('box'))).toEqual(['firstName', 'nickname']);

    // A visible layout would drop the hidden nickname.
    await setData({ hideBox: true, hideNickname: true });

    expect(childUids(lastComposableOutput('box'))).toEqual(['firstName', 'nickname']);
  });

  it('gives templateData.children [] to a layout hidden at mount', async () => {
    const formDef = rootLayout([
      {
        uid: 'box',
        kind: 'layout',
        type: 'flex',
        exclude: { when: '$form.hideBox === true' },
        children: [firstNameInput],
      },
    ]);
    const { setData } = await mountWidgetsWithoutLayout(formDef, { hideBox: true }, ['box']);
    expect(lastComposableOutput<LayoutComposableOutput>('box').templateData.value.children).toEqual(
      [],
    );

    await setData({ hideBox: false });

    expect(childUids(lastComposableOutput('box'))).toEqual(['firstName']);
  });

  it('returns children inside templateData, not next to it', async () => {
    await mountForm({ formDef: rootLayout([firstNameInput]), widgetLoaders: stubWidgetLoaders });

    expect(lastComposableOutput<LayoutComposableOutput>('root')).not.toHaveProperty('children');
    expect(childUids(lastComposableOutput('root'))).toEqual(['firstName']);
  });
});

describe('the props type of a custom widget', () => {
  // Type tests only: the composables are never called, and the assertions are the
  // `@ts-expect-error`.
  const typesOnly = (_check: () => void) => undefined;

  it('refuses a props type with the name of a field of the engine', () => {
    typesOnly(() => {
      // @ts-expect-error `rows` is a field of the engine for an input.
      useInputWidget<string, { rows: number }>({} as InputWidget<string, string>);
      // @ts-expect-error `children` is a field of the engine for a layout.
      useLayoutWidget<{ children: string }>({} as LayoutWidget<string>);
      // @ts-expect-error `invalid` is a field of the engine for an action.
      useActionWidget<{ invalid: boolean }>({} as ActionWidget<string>);
    });
    expect(true).toBe(true);
  });

  it('accepts other names, any and a display with a prop rows', () => {
    typesOnly(() => {
      useInputWidget<string, { maxRating: number }>({} as InputWidget<string, string>);
      useInputWidget<string, any>({} as InputWidget<string, string>);
      useInputWidget<string, Record<string, any>>({} as InputWidget<string, string>);
      useDisplayWidget<{ rows: number; value: number }>({} as DisplayWidget<string>);
    });
    expect(true).toBe(true);
  });
});

describe('useActionWidget', () => {
  const requiredForm = rootLayout([
    { ...firstNameInput, validator: { required: true } },
    { uid: 'save', kind: 'action', type: 'button', actionType: 'submit', label: 'Save' },
  ]);

  it('sets templateData.invalid only after a submit of an invalid form', async () => {
    const { submit } = await mountForm(
      { formDef: requiredForm, widgetLoaders: stubWidgetLoaders, data: {} },
      { validators: requiredValidators },
    );
    const output = lastComposableOutput<ActionComposableOutput>('save');
    expect(output).not.toHaveProperty('invalid');
    expect(output.templateData.value.invalid).toBe(false);

    await submit();

    expect(output.templateData.value.invalid).toBe(true);
  });
});

describe('useDisplayWidget', () => {
  it('carries the calculated widget and its props in templateData', async () => {
    await mountForm({
      formDef: rootLayout([
        { uid: 'greeting', kind: 'display', type: 'text', props: { text: 'Hi {{$form.name}}' } },
      ]),
      widgetLoaders: stubWidgetLoaders,
      data: { name: 'Ada' },
    });

    expect(
      lastComposableOutput<DisplayComposableOutput>('greeting').templateData.value,
    ).toMatchObject({ uid: 'greeting', kind: 'display', type: 'text', text: 'Hi Ada' });
  });

  it('returns an empty templateData while the widget has never been visible', async () => {
    const formDef = rootLayout([
      {
        uid: 'greeting',
        kind: 'display',
        type: 'text',
        props: { text: 'Hi' },
        exclude: { when: '$form.hideGreeting === true' },
      },
    ]);
    const { setData } = await mountWidgetsWithoutLayout(formDef, { hideGreeting: true }, [
      'greeting',
    ]);
    const output = lastComposableOutput<DisplayComposableOutput>('greeting');
    expect(output.templateData.value).toEqual({});

    await setData({ hideGreeting: false });

    expect(output.templateData.value.text).toBe('Hi');
  });

  const customers = {
    uid: 'customers',
    kind: 'display',
    type: 'text',
    props: { text: 'Customers' },
    on: { click: 'openCustomer' },
  };

  it('sends the click event of a display with the detail of emitClick', async () => {
    const onFormEvent = vi.fn<(event: FormEvent) => void>();
    await mountForm(
      { formDef: rootLayout([customers]), widgetLoaders: stubWidgetLoaders, data: {} },
      { onFormEvent },
    );

    lastComposableOutput<DisplayComposableOutput>('customers').emitClick({ key: '42' });

    expect(onFormEvent).toHaveBeenCalledTimes(1);
    const event = onFormEvent.mock.calls[0][0];
    expect(event.name).toBe('openCustomer');
    expect(event.detail).toEqual({ key: '42' });
    expect(event.widget).toEqual({ uid: 'customers', type: 'text' });
    expect(event.widget).not.toHaveProperty('path');
    expect(event).not.toHaveProperty('row');
  });

  it('sends the click event with no detail from onClick, also when onClick gets an argument', async () => {
    const onFormEvent = vi.fn<(event: FormEvent) => void>();
    await mountForm(
      { formDef: rootLayout([customers]), widgetLoaders: stubWidgetLoaders, data: {} },
      { onFormEvent },
    );

    // A widget can pass `onClick` as a DOM handler, which calls it with the DOM event.
    const onClick = lastComposableOutput<DisplayComposableOutput>('customers').onClick as (
      event: unknown,
    ) => void;
    onClick({ type: 'click' });

    expect(onFormEvent).toHaveBeenCalledTimes(1);
    const event = onFormEvent.mock.calls[0][0];
    expect(event.name).toBe('openCustomer');
    expect('detail' in event).toBe(true);
    expect(event.detail).toBeUndefined();
  });

  it('has no on in templateData, also when the definition has on', async () => {
    await mountForm({
      formDef: rootLayout([customers]),
      widgetLoaders: stubWidgetLoaders,
      data: {},
    });

    const templateData = lastComposableOutput<DisplayComposableOutput>('customers').templateData
      .value as UseDisplayWidgetReturn<{ text: string }>['templateData']['value'];
    // A display sends its click through onClick or emitClick. Its computed widget has no `on`.
    // @ts-expect-error The template data of a display has no `on`.
    expect(templateData.on).toBeUndefined();
    expect('on' in templateData).toBe(false);
  });
});

describe('the form id', () => {
  const formNameRecorder = () => {
    const formNames: string[] = [];
    const middleware: Middleware<State, Action> = (api) => (next) => (action) => {
      next(action);
      formNames.push(api.getState().formName);
    };
    return { formNames, middleware };
  };

  it('uses an id from useId when formName is not set', async () => {
    const mounted = await mountForm({
      formDef: rootLayout([firstNameInput]),
      widgetLoaders: stubWidgetLoaders,
      data: {},
    });

    expect(mounted.container.querySelector('form')?.id).toMatch(/^v-[0-9a-z-]+$/);
  });

  it('uses formName as the form element id and as the store formName', async () => {
    const recorder = formNameRecorder();
    const mounted = await mountForm({
      formDef: rootLayout([firstNameInput]),
      widgetLoaders: stubWidgetLoaders,
      data: {},
      formName: 'signup',
      middlewares: [recorder.middleware],
    });

    expect(mounted.container.querySelector('form')?.id).toBe('signup');
    expect(recorder.formNames.at(-1)).toBe('signup');
  });

  it('uses the formName of a new config object', async () => {
    const recorder = formNameRecorder();
    // A shallowRef passes the plain config object, as an app does.
    const config = shallowRef<FormInitConfig<StubComponent>>({
      formDef: rootLayout([firstNameInput]),
      widgetLoaders: stubWidgetLoaders,
      data: {},
      formName: 'signup',
      middlewares: [recorder.middleware],
    });
    const mounted = await mount({
      setup: () => () => h(FormComponent, { config: config.value, validators: noopValidators }),
    });

    config.value = { ...config.value, formName: 'checkout' };
    await nextTick();

    expect(mounted.querySelector('form')?.id).toBe('checkout');
    expect(recorder.formNames.at(-1)).toBe('checkout');
    expect(lastComposableOutput<InputComposableOutput>('firstName').domId).toBe(
      'checkout-firstName',
    );
  });

  it('uses the generated id for a new config object with no formName, and keeps it', async () => {
    const recorder = formNameRecorder();
    const configOf = (formName?: string): FormInitConfig<StubComponent> => ({
      formDef: rootLayout([firstNameInput]),
      widgetLoaders: stubWidgetLoaders,
      data: {},
      formName,
      middlewares: [recorder.middleware],
    });
    const config = shallowRef(configOf('signup'));
    const mounted = await mount({
      setup: () => () => h(FormComponent, { config: config.value, validators: noopValidators }),
    });
    const formId = () => mounted.querySelector('form')?.id;

    config.value = configOf();
    await nextTick();
    const generatedId = formId();

    expect(generatedId).toBeTruthy();
    expect(generatedId).not.toBe('signup');
    expect(recorder.formNames.at(-1)).toBe(generatedId);

    config.value = configOf();
    await nextTick();

    expect(formId()).toBe(generatedId);
    expect(recorder.formNames.at(-1)).toBe(generatedId);
  });

  it('uses the id generated at mount again after a config object with a formName', async () => {
    const recorder = formNameRecorder();
    const configOf = (formName?: string): FormInitConfig<StubComponent> => ({
      formDef: rootLayout([firstNameInput]),
      widgetLoaders: stubWidgetLoaders,
      data: {},
      formName,
      middlewares: [recorder.middleware],
    });
    const config = shallowRef(configOf());
    const mounted = await mount({
      setup: () => () => h(FormComponent, { config: config.value, validators: noopValidators }),
    });
    const formId = () => mounted.querySelector('form')?.id;
    const idGeneratedAtMount = formId();
    expect(idGeneratedAtMount).toBeTruthy();

    config.value = configOf('signup');
    await nextTick();

    expect(formId()).toBe('signup');

    config.value = configOf();
    await nextTick();

    expect(formId()).toBe(idGeneratedAtMount);
    expect(recorder.formNames.at(-1)).toBe(idGeneratedAtMount);
  });

  it('uses the new formName when formName and formDef change on the same reactive config object', async () => {
    const recorder = formNameRecorder();
    // Only a reactive config lets the form see a change on the same object.
    const config = shallowReactive<FormInitConfig<StubComponent>>({
      formDef: rootLayout([firstNameInput]),
      widgetLoaders: stubWidgetLoaders,
      data: {},
      formName: 'signup',
      middlewares: [recorder.middleware],
    });
    const mounted = await mount({
      setup: () => () => h(FormComponent, { config, validators: noopValidators }),
    });

    config.formName = 'checkout';
    config.formDef = rootLayout([
      { uid: 'email', kind: 'input', type: 'textinput', path: 'email' },
    ]);
    await nextTick();

    expect(mounted.querySelector('form')?.id).toBe('checkout');
    expect(recorder.formNames.at(-1)).toBe('checkout');
    expect(lastComposableOutput<InputComposableOutput>('email').domId).toBe('checkout-email');
  });

  it('gives two forms on one page different ids', async () => {
    const config = (): FormInitConfig<StubComponent> => ({
      formDef: rootLayout([firstNameInput]),
      widgetLoaders: stubWidgetLoaders,
      data: {},
    });
    const mounted = await mount({
      setup: () => () => [
        h(FormComponent, { config: config(), validators: noopValidators }),
        h(FormComponent, { config: config(), validators: noopValidators }),
      ],
    });

    const ids = Array.from(mounted.querySelectorAll('form')).map((form) => form.id);
    expect(ids).toHaveLength(2);
    expect(ids[0]).not.toBe(ids[1]);
  });
});

describe('a new validators object', () => {
  it('reinitializes the form with the config data, and the same validators object does not', async () => {
    const initializeActions: Action[] = [];
    const recordInitialize: Middleware<State, Action> = () => (next) => (action) => {
      if (action.type === 'INITIALIZE') {
        initializeActions.push(action);
      }
      next(action);
    };
    const config: FormInitConfig<StubComponent> = {
      formDef: rootLayout([firstNameInput]),
      widgetLoaders: stubWidgetLoaders,
      data: { firstName: 'Ada' },
      middlewares: [recordInitialize],
    };
    const otherValidators: ValidatorFn<any> = (validator) => noopValidators(validator);
    const formHandle = ref<FormComponentHandle | null>(null);
    const validators = ref<ValidatorFn<any>>(noopValidators);
    const hostRenders = ref(0);
    await mount({
      setup: () => () => {
        // Read so that a change renders the host again.
        void hostRenders.value;
        return h(FormComponent, { ref: formHandle, config, validators: validators.value });
      },
    });
    formHandle.value?.setData({ firstName: 'Grace' });
    await nextTick();

    hostRenders.value += 1;
    validators.value = noopValidators;
    await nextTick();

    expect(
      lastComposableOutput<InputComposableOutput<string>>('firstName').templateData.value.value,
    ).toBe('Grace');
    expect(initializeActions).toHaveLength(1);

    validators.value = otherValidators;
    await nextTick();

    expect(
      lastComposableOutput<InputComposableOutput<string>>('firstName').templateData.value.value,
    ).toBe('Ada');
    expect(initializeActions).toHaveLength(2);
  });
});

describe('a new config object', () => {
  it('emits an ok health once more, and a render with the same config emits none', async () => {
    const healths: FormHealth[] = [];
    // A shallowRef passes the plain config object, as an app does.
    const config = shallowRef<FormInitConfig<StubComponent>>({
      formDef: rootLayout([firstNameInput]),
      widgetLoaders: stubWidgetLoaders,
      data: {},
    });
    const hostRenders = ref(0);
    await mount({
      setup: () => () => {
        // Read so that a change renders the host again.
        void hostRenders.value;
        return h(FormComponent, {
          config: config.value,
          validators: noopValidators,
          onFormHealth: (health: FormHealth) => healths.push(health),
        });
      },
    });
    expect(healths).toEqual([{ status: 'ok' }]);

    hostRenders.value += 1;
    await nextTick();

    expect(healths).toEqual([{ status: 'ok' }]);

    config.value = { ...config.value };
    await nextTick();

    expect(healths).toEqual([{ status: 'ok' }, { status: 'ok' }]);
  });
});

describe('getData', () => {
  const formDefWithHiddenInput = rootLayout(
    [
      firstNameInput,
      { uid: 'secret', kind: 'input', type: 'textinput', path: 'secret', include: { in: ['vip'] } },
    ],
    { states: { vip: '$form.vip === true' } },
  );

  it('returns the form data without the values of hidden inputs', async () => {
    const { getData } = await mountForm({
      formDef: formDefWithHiddenInput,
      widgetLoaders: stubWidgetLoaders,
      data: { vip: false, firstName: 'Ada', secret: 'x' },
    });

    expect(getData()).toEqual({ vip: false, firstName: 'Ada' });
  });

  it('returns the data of a setData call', async () => {
    const { getData, setData } = await mountForm({
      formDef: formDefWithHiddenInput,
      widgetLoaders: stubWidgetLoaders,
      data: {},
    });

    await setData({ vip: true, firstName: 'Linus', secret: 'y' });

    expect(getData()).toEqual({ vip: true, firstName: 'Linus', secret: 'y' });
  });
});
