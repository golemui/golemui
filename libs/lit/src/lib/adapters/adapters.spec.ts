// @vitest-environment jsdom
import {
  type Action,
  type FormEvent,
  type FormHealth,
  type FormInitConfig,
  type FormWidget,
  identityTranslator,
  type InputWidget,
  type Middleware,
  preloadFormWidgets,
  type State,
  type ValidatorFn,
  type WithWidget,
} from '@golemui/core';
import { safeDefine } from '@golemui/lit-utils';
import { provide } from '@lit/context';
import { html, LitElement } from 'lit';
import { afterEach, beforeAll, describe, expect, it } from 'vitest';
import type { FormElement } from '../components/form/form.element';
import { formContext, LitFormContext } from '../context/form.context';
import { ActionWidgetAdapter } from './action-widget.adapter';
import { DisplayWidgetAdapter } from './display.widget-adapter';
import { InputWidgetAdapter } from './input-widget.adapter';
import { LayoutWidgetAdapter } from './layout-widget.adapter';
import {
  type ActionAdapter,
  type DisplayAdapter,
  type InputAdapter,
  type LayoutAdapter,
  afterLitRenderSchedule,
  lastAdapter,
  noopValidators,
  recordedAdapters,
  stubWidgetLoaders,
} from '../ssr.fixture';
import '../components/widget/widget-element';

/**
 * Checks what the widget adapters hold in templateData, with a real store and the stub widgets
 * of the fixture.
 *
 * Run: npx vitest run --config libs/lit/vite.config.ts src/lib/adapters/adapters.spec.ts
 */

type StubConfig = FormInitConfig<WithWidget>;

// The fixture loaders resolve to element classes, the form config expects widget instances.
const loaders = stubWidgetLoaders as unknown as StubConfig['widgetLoaders'];

/** Fails an empty value when the validator descriptor has `required: true`. */
const requiredValidators: ValidatorFn<{ required?: boolean }> = (validator) => ({
  '~standard': {
    version: 1,
    vendor: 'adapters-spec',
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

/** Renders widgets inside a form context, without a layout above them. */
class WidgetsWithoutLayoutElement extends LitElement {
  @provide({ context: formContext })
  context = new LitFormContext<WithWidget>();

  widgets: FormWidget<string>[] = [];

  override createRenderRoot() {
    return this;
  }

  override render() {
    return this.widgets.map((widget) => html`<gui-widget .widget=${widget}></gui-widget>`);
  }
}

safeDefine('adapters-spec-widgets', WidgetsWithoutLayoutElement);

const mountForm = async (
  config: StubConfig,
  validators: ValidatorFn<any> = noopValidators,
  onFormHealth?: (health: FormHealth) => void,
) => {
  const form = document.createElement('gui-core-form') as FormElement;
  // Added before the append, so the first health is recorded too.
  if (onFormHealth) {
    form.addEventListener('formHealth', (event) => {
      onFormHealth((event as CustomEvent<FormHealth>).detail);
    });
  }
  form.validators = validators;
  form.config = config;
  document.body.append(form);
  await afterLitRenderSchedule();
  const formElement = () => form.querySelector('form') as HTMLFormElement;
  const setData = async (data: Record<string, unknown>) => {
    form.setData(data);
    await afterLitRenderSchedule();
  };
  const submit = async () => {
    formElement().dispatchEvent(new Event('submit', { cancelable: true }));
    await afterLitRenderSchedule();
  };
  const setConfig = async (nextConfig: StubConfig) => {
    form.config = nextConfig;
    await afterLitRenderSchedule();
  };
  return { form, formElement, setData, submit, setConfig };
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

/** The widget of the decoded definition with a uid, outside the row templates. */
const decodedWidgetOf = (state: State, uid: string) => decodedWidgetsByUid(state)[uid];

/**
 * Renders the widgets with these uids directly inside a form context, without their layout. A
 * layout removes a hidden child, so this is the only way to see what an adapter holds while its
 * widget is hidden.
 */
const mountWidgetsWithoutLayout = async (
  formDef: StubConfig['formDef'],
  data: Record<string, unknown>,
  uids: string[],
) => {
  const host = document.createElement('adapters-spec-widgets') as WidgetsWithoutLayoutElement;
  const { context } = host;
  context.initialize(loaders, [], noopValidators, 'eager', {}, undefined, {});
  context.store.dispatch({ type: 'INITIALIZE', payload: { formName: 'adapters', formDef } });
  context.store.dispatch({ type: 'SET_DATA', payload: { data } });
  const sources = decodedWidgetsByUid(context.store.getState());
  host.widgets = uids.map((uid) => sources[uid]);
  document.body.append(host);
  await afterLitRenderSchedule();
  const setData = async (nextData: Record<string, unknown>) => {
    context.store.dispatch({ type: 'SET_DATA', payload: { data: nextData } });
    await afterLitRenderSchedule();
  };
  return { setData };
};

const childUids = (adapter: LayoutAdapter) =>
  adapter.templateData.children.map((child) => child.uid);

beforeAll(async () => {
  // Preloaded widgets render in the first render, so no spec waits for a dynamic import.
  await preloadFormWidgets({ widgetLoaders: loaders });
});

afterEach(() => {
  document.body.innerHTML = '';
  recordedAdapters.length = 0;
});

describe('InputWidgetAdapter', () => {
  const requiredFirstName = rootLayout([
    { ...firstNameInput, label: 'First name', validator: { required: true } },
    { uid: 'save', kind: 'action', type: 'button', actionType: 'submit', label: 'Save' },
  ]);

  it('holds no errors and an untouched state before the form is touched', async () => {
    await mountForm(
      { formDef: requiredFirstName, widgetLoaders: loaders, data: {} },
      requiredValidators,
    );

    const { templateData } = lastAdapter<InputAdapter<string>>('firstName');
    expect(templateData.errors).toEqual([]);
    expect(templateData.touched).toBe(false);
  });

  it('holds the errors of a required empty input after a submit', async () => {
    const { submit } = await mountForm(
      { formDef: requiredFirstName, widgetLoaders: loaders, data: {} },
      requiredValidators,
    );

    await submit();

    const { templateData } = lastAdapter<InputAdapter<string>>('firstName');
    expect(templateData.errors).toEqual(['required']);
    expect(templateData.touched).toBe(true);
  });

  it('holds value, errors and touched inside templateData', async () => {
    await mountForm({
      formDef: rootLayout([{ ...firstNameInput, label: 'First name' }]),
      widgetLoaders: loaders,
      data: { firstName: 'Ada' },
    });

    const adapter = lastAdapter<InputAdapter<string>>('firstName');
    expect(adapter.templateData).toMatchObject({ value: 'Ada', errors: [], touched: false });
    expect(adapter.templateData).not.toHaveProperty('isTouched');
    expect(adapter).not.toHaveProperty('value');
  });

  it('flattens the calculated widget and its props into templateData, with lang and deps', async () => {
    const dependencies = { markdownParser: () => '' };
    await mountForm({
      formDef: rootLayout([
        { ...firstNameInput, label: 'First name', props: { hint: 'Hello {{$form.firstName}}' } },
      ]),
      widgetLoaders: loaders,
      data: { firstName: 'Ada' },
      dependencies,
      localization: identityTranslator('en-GB'),
    });

    const { templateData } = lastAdapter<InputAdapter<string>>('firstName');
    expect(templateData).toMatchObject({
      uid: 'firstName',
      kind: 'input',
      type: 'textinput',
      path: 'firstName',
      label: 'First name',
      hint: 'Hello Ada',
      lang: 'en-GB',
    });
    expect(templateData.deps).toBe(dependencies);
  });

  it('uses the value of a suffixed prop while its state is active', async () => {
    const { setData } = await mountForm({
      formDef: rootLayout(
        [{ ...firstNameInput, label: 'First name', 'label.adult': 'Legal name' }],
        { states: { adult: '$form.age >= 18' } },
      ),
      widgetLoaders: loaders,
      data: { age: 20 },
    });
    const adapter = lastAdapter<InputAdapter>('firstName');

    expect(adapter.templateData.label).toBe('Legal name');

    await setData({ age: 10 });

    expect(adapter.templateData.label).toBe('First name');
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
    const adapter = lastAdapter<InputAdapter<string>>('firstName');
    expect(adapter.templateData.label).toBe('Name: Ada');

    await setData({ firstName: 'Grace', hideFirstName: true });

    expect(adapter.templateData.value).toBe('Grace');
    expect(adapter.templateData.label).toBe('Name: Ada');
  });

  it('updates templateData.lang when the language changes', async () => {
    const translator = identityTranslator('en-US');
    await mountForm({
      formDef: rootLayout([firstNameInput]),
      widgetLoaders: loaders,
      data: {},
      localization: translator,
    });
    const adapter = lastAdapter<InputAdapter>('firstName');
    expect(adapter.templateData.lang).toBe('en-US');

    translator.setLang('es');

    expect(adapter.templateData.lang).toBe('es');
  });

  it('keeps an error that the widget reports for its first data', () => {
    const context = new LitFormContext<WithWidget>();
    context.initialize({}, [], noopValidators, 'eager', {}, undefined, {});
    context.store.dispatch({
      type: 'INITIALIZE',
      payload: { formDef: { form: [firstNameInput] }, formName: 'test' },
    });
    const adapter = new InputWidgetAdapter<string, Record<string, any>>();
    adapter.context = context;
    const reported = adapter.templateDataChanged$.subscribe(() => {
      reported.unsubscribe();
      adapter.injectValidationIssues(['The date is not complete']);
    });

    adapter.init(firstNameInput as InputWidget<string>);

    expect(adapter.templateData.errors).toEqual(['The date is not complete']);
    adapter.destroy();
  });
});

describe('InputWidgetAdapter for a repeater', () => {
  it('lists one row node per data row, with the row index in the uid', async () => {
    await mountForm({
      formDef: rootLayout([usersRepeater()]),
      widgetLoaders: loaders,
      data: { users: [{ name: 'Ada' }, { name: 'Linus' }] },
    });

    const { templateData } = lastAdapter<InputAdapter<unknown[]>>('users');
    expect(templateData.rows?.map((row) => row.uid)).toEqual(['userRow[0]', 'userRow[1]']);
  });

  it('keeps the last rows while the repeater is hidden', async () => {
    const formDef = rootLayout([usersRepeater({ exclude: { when: '$form.hideUsers === true' } })]);
    const { setData } = await mountWidgetsWithoutLayout(
      formDef,
      { users: [{ name: 'Ada' }, { name: 'Linus' }] },
      ['users'],
    );

    await setData({ users: [{ name: 'Ada' }], hideUsers: true });

    const { templateData } = lastAdapter<InputAdapter<unknown[]>>('users');
    expect(templateData.value).toEqual([{ name: 'Ada' }]);
    expect(templateData.rows?.map((row) => row.uid)).toEqual(['userRow[0]', 'userRow[1]']);
  });
});

describe('LayoutWidgetAdapter', () => {
  it('lists the children of a repeater row with the row index in the uid and the path', async () => {
    await mountForm({
      formDef: rootLayout([usersRepeater()]),
      widgetLoaders: loaders,
      data: { users: [{ name: 'Ada' }, { name: 'Linus' }] },
    });

    const secondRow = lastAdapter<LayoutAdapter>('userRow[1]');
    expect(secondRow.templateData.children).toEqual([
      expect.objectContaining({ uid: 'name[1]', path: 'users.1.name' }),
    ]);
    expect(lastAdapter<InputAdapter<string>>('name[1]').templateData.value).toBe('Linus');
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
      widgetLoaders: loaders,
      data: {},
    });
    expect(childUids(lastAdapter('root'))).toEqual(['firstName', 'nickname']);

    await setData({ hideNickname: true });

    expect(childUids(lastAdapter('root'))).toEqual(['firstName']);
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
    expect(childUids(lastAdapter('box'))).toEqual(['firstName', 'nickname']);

    // A visible layout would drop the hidden nickname.
    await setData({ hideBox: true, hideNickname: true });

    expect(childUids(lastAdapter('box'))).toEqual(['firstName', 'nickname']);
  });

  it('seeds templateData with the raw props and no children while the layout has never been visible', async () => {
    const formDef = rootLayout([
      {
        uid: 'box',
        kind: 'layout',
        type: 'flex',
        props: { gap: '{{$form.gap}}' },
        exclude: { when: '$form.hideBox === true' },
        children: [firstNameInput],
      },
    ]);
    const { setData } = await mountWidgetsWithoutLayout(formDef, { gap: 'large', hideBox: true }, [
      'box',
    ]);
    const adapter = lastAdapter<LayoutAdapter>('box');
    expect(adapter.templateData).toEqual({ children: [], gap: '{{$form.gap}}' });

    await setData({ gap: 'large', hideBox: false });

    expect(adapter.templateData).toMatchObject({ gap: 'large' });
    expect(childUids(adapter)).toEqual(['firstName']);
  });
});

describe('ActionWidgetAdapter', () => {
  it('sets templateData.invalid only after a submit of an invalid form', async () => {
    const { submit } = await mountForm(
      {
        formDef: rootLayout([
          { ...firstNameInput, validator: { required: true } },
          { uid: 'save', kind: 'action', type: 'button', actionType: 'submit', label: 'Save' },
        ]),
        widgetLoaders: loaders,
        data: {},
      },
      requiredValidators,
    );
    const adapter = lastAdapter<ActionAdapter>('save');
    expect(adapter.templateData.invalid).toBe(false);

    await submit();

    expect(adapter.templateData.invalid).toBe(true);
  });

  it('seeds templateData with the raw label, icon and iconPosition while the action has never been visible', async () => {
    const formDef = rootLayout([
      {
        uid: 'save',
        kind: 'action',
        type: 'button',
        label: 'Save {{$form.name}}',
        props: { icon: 'save', iconPosition: 'end' },
        exclude: { when: '$form.hideSave === true' },
      },
    ]);
    const { setData } = await mountWidgetsWithoutLayout(formDef, { name: 'Ada', hideSave: true }, [
      'save',
    ]);
    const adapter = lastAdapter<ActionAdapter>('save');
    expect(adapter.templateData).toEqual({
      label: 'Save {{$form.name}}',
      icon: 'save',
      iconPosition: 'end',
      invalid: false,
    });

    await setData({ name: 'Ada', hideSave: false });

    expect(adapter.templateData.label).toBe('Save Ada');
  });
});

describe('DisplayWidgetAdapter', () => {
  it('carries the calculated widget and its props in templateData', async () => {
    await mountForm({
      formDef: rootLayout([
        { uid: 'greeting', kind: 'display', type: 'text', props: { text: 'Hi {{$form.name}}' } },
      ]),
      widgetLoaders: loaders,
      data: { name: 'Ada' },
    });

    expect(lastAdapter<DisplayAdapter>('greeting').templateData).toMatchObject({
      uid: 'greeting',
      kind: 'display',
      type: 'text',
      text: 'Hi Ada',
    });
  });

  it('seeds templateData with the raw props while the widget has never been visible', async () => {
    const formDef = rootLayout([
      {
        uid: 'greeting',
        kind: 'display',
        type: 'text',
        props: { text: 'Hi {{$form.name}}' },
        exclude: { when: '$form.hideGreeting === true' },
      },
    ]);
    const { setData } = await mountWidgetsWithoutLayout(
      formDef,
      { name: 'Ada', hideGreeting: true },
      ['greeting'],
    );
    const adapter = lastAdapter<DisplayAdapter>('greeting');
    expect(adapter.templateData).toEqual({ text: 'Hi {{$form.name}}' });

    await setData({ name: 'Ada', hideGreeting: false });

    expect(adapter.templateData).toMatchObject({ text: 'Hi Ada' });
  });

  const customers = {
    uid: 'customers',
    kind: 'display',
    type: 'text',
    props: { text: 'Customers' },
    on: { click: 'openCustomer' },
  };

  const mountAndRecordFormEvents = async (children: unknown[]) => {
    const { form } = await mountForm({
      formDef: rootLayout(children),
      widgetLoaders: loaders,
      data: {},
    });
    const formEvents: FormEvent[] = [];
    form.addEventListener('formEvent', (event) =>
      formEvents.push((event as CustomEvent<FormEvent>).detail),
    );
    return { form, formEvents };
  };

  it('sends the click event of a display with the detail of emitClick', async () => {
    const { formEvents } = await mountAndRecordFormEvents([customers]);

    lastAdapter<DisplayAdapter>('customers').emitClick({ key: '42' });

    expect(formEvents).toHaveLength(1);
    expect(formEvents[0].name).toBe('openCustomer');
    expect(formEvents[0].detail).toEqual({ key: '42' });
    expect(formEvents[0].widget).toEqual({ uid: 'customers', type: 'text' });
    expect(formEvents[0].widget).not.toHaveProperty('path');
    expect(formEvents[0]).not.toHaveProperty('row');
  });

  it('sends the click event with an undefined detail from onClick', async () => {
    const { formEvents } = await mountAndRecordFormEvents([customers]);

    lastAdapter<DisplayAdapter>('customers').onClick();

    expect(formEvents).toHaveLength(1);
    expect(formEvents[0].name).toBe('openCustomer');
    expect('detail' in formEvents[0]).toBe(true);
    expect(formEvents[0].detail).toBeUndefined();
  });

  it('drops a DOM event that a template hands to onClick', async () => {
    const { formEvents } = await mountAndRecordFormEvents([customers]);
    const adapter = lastAdapter<DisplayAdapter>('customers');

    (adapter.onClick as (event: Event) => void).call(adapter, new Event('click'));

    expect(formEvents).toHaveLength(1);
    expect(formEvents[0].detail).toBeUndefined();
  });

  it('sends no form event for a click of a display after the form element is removed', async () => {
    const note = {
      ...customers,
      uid: 'note',
      props: { text: 'Note' },
      on: { click: 'noteClicked' },
    };
    const { form, formEvents } = await mountAndRecordFormEvents([note]);
    const adapter = lastAdapter<DisplayAdapter>('note');
    adapter.emitClick('before');
    expect(formEvents.map((event) => event.name)).toEqual(['noteClicked']);

    form.remove();
    adapter.emitClick('after');

    expect(formEvents.map((event) => event.name)).toEqual(['noteClicked']);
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

  it('uses a random id as the form element id and the store formName when formName is not set', async () => {
    const recorder = formNameRecorder();
    const { formElement } = await mountForm({
      formDef: rootLayout([firstNameInput]),
      widgetLoaders: loaders,
      data: {},
      middlewares: [recorder.middleware],
    });

    expect(formElement().id).toMatch(/^[0-9a-f]{8}$/);
    expect(recorder.formNames.at(-1)).toBe(formElement().id);
  });

  it('uses formName as the form element id and as the store formName', async () => {
    const recorder = formNameRecorder();
    const { formElement } = await mountForm({
      formDef: rootLayout([firstNameInput]),
      widgetLoaders: loaders,
      data: {},
      formName: 'signup',
      middlewares: [recorder.middleware],
    });

    expect(formElement().id).toBe('signup');
    expect(recorder.formNames.at(-1)).toBe('signup');
  });

  it('uses the formName of a new config object', async () => {
    const recorder = formNameRecorder();
    const config: StubConfig = {
      formDef: rootLayout([firstNameInput]),
      widgetLoaders: loaders,
      data: {},
      formName: 'signup',
      middlewares: [recorder.middleware],
    };
    const { formElement, setConfig } = await mountForm(config);

    await setConfig({ ...config, formName: 'checkout' });

    expect(formElement().id).toBe('checkout');
    expect(recorder.formNames.at(-1)).toBe('checkout');
  });

  it('gives two forms on one page different ids', async () => {
    const config = (): StubConfig => ({
      formDef: rootLayout([firstNameInput]),
      widgetLoaders: loaders,
      data: {},
    });
    const first = await mountForm(config());
    const second = await mountForm(config());

    expect(document.querySelectorAll('form')).toHaveLength(2);
    expect(first.formElement().id).not.toBe(second.formElement().id);
  });
});

describe('a formDef changed on the same config object', () => {
  it('renders nothing new until a new config object arrives', async () => {
    const config: StubConfig = {
      formDef: rootLayout([firstNameInput]),
      widgetLoaders: loaders,
      data: {},
    };
    const mounted = await mountForm(config);
    const renderedInputIds = () =>
      Array.from(mounted.form.querySelectorAll('input')).map((input) => input.id);
    expect(renderedInputIds()).toEqual(['firstName']);

    // Lit compares a property with the previous value by identity.
    config.formDef = rootLayout([
      { uid: 'email', kind: 'input', type: 'textinput', path: 'email' },
    ]);
    await mounted.setConfig(config);

    expect(renderedInputIds()).toEqual(['firstName']);

    await mounted.setConfig({ ...config });

    expect(renderedInputIds()).toEqual(['email']);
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
    const otherValidators: ValidatorFn<any> = (validator) => noopValidators(validator);
    const mounted = await mountForm({
      formDef: rootLayout([firstNameInput]),
      widgetLoaders: loaders,
      data: { firstName: 'Ada' },
      middlewares: [recordInitialize],
    });
    await mounted.setData({ firstName: 'Grace' });

    mounted.form.validators = noopValidators;
    mounted.form.requestUpdate();
    await afterLitRenderSchedule();

    expect(lastAdapter<InputAdapter<string>>('firstName').templateData).toMatchObject({
      value: 'Grace',
    });
    expect(initializeActions).toHaveLength(1);

    mounted.form.validators = otherValidators;
    await afterLitRenderSchedule();

    expect(lastAdapter<InputAdapter<string>>('firstName').templateData).toMatchObject({
      value: 'Ada',
    });
    expect(initializeActions).toHaveLength(2);
  });
});

describe('a new config object', () => {
  const firstNameConfig = (): StubConfig => ({
    formDef: rootLayout([firstNameInput]),
    widgetLoaders: loaders,
    data: {},
  });

  it('emits an ok health once more, and a render with the same config emits none', async () => {
    const healths: FormHealth[] = [];
    const config = firstNameConfig();
    const { form } = await mountForm(config, noopValidators, (health) => healths.push(health));
    expect(healths).toEqual([{ status: 'ok' }]);

    form.config = config;
    form.requestUpdate();
    await afterLitRenderSchedule();

    expect(healths).toEqual([{ status: 'ok' }]);

    form.config = { ...config };
    await afterLitRenderSchedule();

    expect(healths).toEqual([{ status: 'ok' }, { status: 'ok' }]);
  });

  it('follows the language of the new translator and ignores the old one', async () => {
    const firstTranslator = identityTranslator('en-US');
    const secondTranslator = identityTranslator('en-US');
    const mounted = await mountForm({ ...firstNameConfig(), localization: firstTranslator });
    await mounted.setConfig({ ...firstNameConfig(), localization: secondTranslator });

    firstTranslator.setLang('ar');
    await afterLitRenderSchedule();

    expect(mounted.formElement().dir).toBe('ltr');

    secondTranslator.setLang('ar');
    await afterLitRenderSchedule();

    expect(mounted.formElement().dir).toBe('rtl');
  });
});

describe('a call of a widget of the old form after a new config', () => {
  type FormAdapters = {
    firstName: InputAdapter<string>;
    users: InputAdapter<unknown[]>;
    save: ActionAdapter;
    root: LayoutAdapter;
    note: DisplayAdapter;
  };

  // A new config creates a new store with the same middlewares. Only the newest store records.
  const recordNewestStoreActions = () => {
    const actions: Action[] = [];
    let storeCount = 0;
    const middleware: Middleware<State, Action> = () => {
      storeCount += 1;
      const storeNumber = storeCount;
      return (next) => (action) => {
        if (storeNumber === storeCount) {
          actions.push(action);
        }
        next(action);
      };
    };
    return { actions, middleware };
  };

  const configWithEvents = (middleware: Middleware<State, Action>): StubConfig => ({
    formDef: {
      form: {
        uid: 'root',
        kind: 'layout',
        type: 'flex',
        on: { change: 'rootChanged' },
        children: [
          {
            ...firstNameInput,
            on: {
              change: 'firstNameChanged',
              filter: 'firstNameFiltered',
              blur: 'firstNameBlurred',
            },
          },
          usersRepeater({ on: { change: 'usersChanged' } }),
          {
            uid: 'save',
            kind: 'action',
            type: 'button',
            label: 'Save',
            on: { click: 'saveClicked' },
          },
          {
            uid: 'note',
            kind: 'display',
            type: 'text',
            props: { text: 'Note' },
            on: { click: 'noteClicked' },
          },
        ],
      },
    },
    widgetLoaders: loaders,
    data: { firstName: 'Ada', users: [{ name: 'Ada' }, { name: 'Linus' }] },
    middlewares: [middleware],
  });

  const lastAdapters = (): FormAdapters => ({
    firstName: lastAdapter<InputAdapter<string>>('firstName'),
    users: lastAdapter<InputAdapter<unknown[]>>('users'),
    save: lastAdapter<ActionAdapter>('save'),
    root: lastAdapter<LayoutAdapter>('root'),
    note: lastAdapter<DisplayAdapter>('note'),
  });

  /** Mounts the form and passes an equal new config. Records only what happens after that. */
  const mountAndPassNewConfig = async () => {
    const recorder = recordNewestStoreActions();
    const config = configWithEvents(recorder.middleware);
    const mounted = await mountForm(config);
    const oldAdapters = lastAdapters();
    await mounted.setConfig({ ...config });
    recorder.actions.length = 0;
    const formEventNames: string[] = [];
    mounted.form.addEventListener('formEvent', (event) => {
      formEventNames.push((event as CustomEvent<FormEvent>).detail.name);
    });
    return { oldAdapters, newAdapters: lastAdapters(), actions: recorder.actions, formEventNames };
  };

  const adapterCalls: { method: string; call: (adapters: FormAdapters) => void }[] = [
    {
      method: 'InputWidgetAdapter.onValueChanged',
      call: ({ firstName }) => firstName.onValueChanged('Grace'),
    },
    {
      method: 'InputWidgetAdapter.onRowRemoved',
      call: ({ users }) => users.onRowRemoved([{ name: 'Linus' }], 0),
    },
    {
      method: 'InputWidgetAdapter.onFilter',
      call: ({ firstName }) => firstName.onFilter('Gr'),
    },
    {
      method: 'InputWidgetAdapter.injectValidationIssues',
      call: ({ firstName }) => firstName.injectValidationIssues(['taken']),
    },
    { method: 'InputWidgetAdapter.onBlur', call: ({ firstName }) => firstName.onBlur() },
    { method: 'ActionWidgetAdapter.onClick', call: ({ save }) => save.onClick() },
    { method: 'ActionWidgetAdapter.emitClick', call: ({ save }) => save.emitClick('menu') },
    { method: 'LayoutWidgetAdapter.onChange', call: ({ root }) => root.onChange('second') },
    { method: 'DisplayWidgetAdapter.onClick', call: ({ note }) => note.onClick() },
    { method: 'DisplayWidgetAdapter.emitClick', call: ({ note }) => note.emitClick({ key: '42' }) },
  ];

  it.each(adapterCalls)(
    'sends no action to the new store and no form event for $method',
    async ({ call }) => {
      const { oldAdapters, actions, formEventNames } = await mountAndPassNewConfig();

      call(oldAdapters);

      expect(actions).toEqual([]);
      expect(formEventNames).toEqual([]);
    },
  );

  it('dispatches and emits as before for the widgets of the new form', async () => {
    const { newAdapters, actions, formEventNames } = await mountAndPassNewConfig();

    for (const { call } of adapterCalls) {
      call(newAdapters);
    }

    expect(actions.map((action) => action.type)).toEqual([
      'SET_WIDGET_DATA',
      'ATTEMPT_VALIDATION',
      'SET_WIDGET_DATA',
      'ATTEMPT_VALIDATION',
      'INJECT_VALIDATION_ISSUES',
      'ATTEMPT_VALIDATION',
    ]);
    expect(formEventNames).toEqual([
      'firstNameChanged',
      'usersChanged',
      'firstNameFiltered',
      'firstNameBlurred',
      'saveClicked',
      'saveClicked',
      'rootChanged',
      'noteClicked',
      'noteClicked',
    ]);
  });
});

describe('an input adapter whose init does not call setWidget', () => {
  class InputAdapterWithoutSetWidget extends InputWidgetAdapter<string, Record<string, never>> {
    override init(widget: InputWidget<string>) {
      this.widget = widget;
    }
  }

  it('still dispatches to the store and still sends its form event', () => {
    const actions: Action[] = [];
    const recordActions: Middleware<State, Action> = () => (next) => (action) => {
      actions.push(action);
      next(action);
    };
    const context = new LitFormContext<WithWidget>();
    context.initialize(loaders, [recordActions], noopValidators, 'eager', {}, undefined, {});
    const formDef = rootLayout([
      { ...firstNameInput, on: { change: 'firstNameChanged', blur: 'firstNameBlurred' } },
    ]);
    context.store.dispatch({ type: 'INITIALIZE', payload: { formName: 'adapters', formDef } });
    const formEventNames: string[] = [];
    context.events$.subscribe((event) => formEventNames.push(event.name));
    const adapter = new InputAdapterWithoutSetWidget();
    adapter.context = context;
    adapter.init(decodedWidgetOf(context.store.getState(), 'firstName') as InputWidget<string>);
    actions.length = 0;

    adapter.onValueChanged('Grace');
    adapter.onBlur();

    expect(actions.map((action) => action.type)).toEqual([
      'SET_WIDGET_DATA',
      'ATTEMPT_VALIDATION',
      'ATTEMPT_VALIDATION',
    ]);
    expect(formEventNames).toEqual(['firstNameChanged', 'firstNameBlurred']);
  });
});

describe('the props type of a custom widget', () => {
  // Type tests only: the adapters are never built, and the assertions are the `@ts-expect-error`.
  const typesOnly = (_check: () => void) => undefined;

  it('refuses a props type with the name of a field of the engine', () => {
    typesOnly(() => {
      // @ts-expect-error `rows` is a field of the engine for an input.
      new InputWidgetAdapter<string, { rows: number }>();
      // @ts-expect-error `children` is a field of the engine for a layout.
      new LayoutWidgetAdapter<{ children: string }>();
      // @ts-expect-error `invalid` is a field of the engine for an action.
      new ActionWidgetAdapter<{ invalid: boolean }>();
    });
    expect(true).toBe(true);
  });

  it('accepts other names, any and a display with a prop rows', () => {
    typesOnly(() => {
      new InputWidgetAdapter<string, { maxRating: number }>();
      new InputWidgetAdapter<string, any>();
      new InputWidgetAdapter<string, Record<string, any>>();
      new DisplayWidgetAdapter<{ rows: number; value: number }>();
    });
    expect(true).toBe(true);
  });
});
