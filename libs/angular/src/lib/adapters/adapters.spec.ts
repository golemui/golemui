import {
  Component,
  inject,
  Injector,
  type OnInit,
  PLATFORM_ID,
  runInInjectionContext,
  signal,
  type Type,
  viewChild,
} from '@angular/core';
import { type ComponentFixture, TestBed } from '@angular/core/testing';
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
import { afterEach, beforeAll, describe, expect, it } from 'vitest';
import { FormCoreComponent } from '../components/form/form.component';
import { AngularFormContext } from '../context/form.context';
import { WidgetDirective } from '../directives/widget.directive';
import { ActionWidgetAdapter } from './action-widget-adapter.service';
import { DisplayWidgetAdapter } from './display-widget-adapter.service';
import { InputWidgetAdapter } from './input-widget-adapter.service';
import { LayoutWidgetAdapter } from './layout-widget-adapter.service';
import {
  type ActionAdapter,
  type DisplayAdapter,
  type InputAdapter,
  type LayoutAdapter,
  lastAdapter,
  noopValidators,
  recordedAdapters,
  stubWidgetLoaders,
} from '../ssr.fixture';

/**
 * Checks what the widget adapters hold in templateData, with a real store and the stub widgets
 * of the fixture.
 *
 * Run: npx vitest run --config libs/angular/vite.config.mts src/lib/adapters/adapters.spec.ts
 */

type StubConfig = FormInitConfig<Type<WithWidget>>;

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

@Component({
  standalone: true,
  imports: [FormCoreComponent],
  template: `<gui-core-form
    [config]="config()"
    [validators]="validators()"
    (formHealth)="healths.push($event)"
    (formEvent)="formEvents.push($event)"
  />`,
})
class FormHostComponent {
  config = signal<StubConfig>({ formDef: rootLayout([]), widgetLoaders: stubWidgetLoaders });
  validators = signal<ValidatorFn<any>>(noopValidators);
  healths: FormHealth[] = [];
  formEvents: FormEvent[] = [];
  form = viewChild.required(FormCoreComponent);
}

@Component({
  standalone: true,
  imports: [FormCoreComponent],
  template: `<gui-core-form [config]="config()" [validators]="validators" />
    <gui-core-form [config]="config()" [validators]="validators" />`,
})
class TwoFormsHostComponent {
  config = signal<StubConfig>({ formDef: rootLayout([]), widgetLoaders: stubWidgetLoaders });
  validators = noopValidators;
}

/** Renders widgets inside a form context, without a layout above them. */
@Component({
  standalone: true,
  imports: [WidgetDirective],
  providers: [AngularFormContext],
  template: `@for (widget of widgets; track widget.uid) {
    <ng-container guiWidget [widget]="widget" />
  }`,
})
class WidgetsWithoutLayoutHostComponent {
  context: AngularFormContext<Type<WithWidget>> = inject(AngularFormContext);
  widgets: FormWidget<string>[] = [];
}

let fixture: ComponentFixture<unknown> | null = null;

const mountForm = (config: StubConfig, validators: ValidatorFn<any> = noopValidators) => {
  const formFixture = TestBed.createComponent(FormHostComponent);
  fixture = formFixture;
  formFixture.componentInstance.config.set(config);
  formFixture.componentInstance.validators.set(validators);
  formFixture.detectChanges();
  const formElement = () => formFixture.nativeElement.querySelector('form') as HTMLFormElement;
  const setData = (data: Record<string, unknown>) => {
    formFixture.componentInstance.form().setData(data);
    formFixture.detectChanges();
  };
  const submit = () => {
    formElement().dispatchEvent(new Event('submit', { cancelable: true }));
    formFixture.detectChanges();
  };
  const setConfig = (nextConfig: StubConfig) => {
    formFixture.componentInstance.config.set(nextConfig);
    formFixture.detectChanges();
  };
  return { fixture: formFixture, formElement, setData, submit, setConfig };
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
const mountWidgetsWithoutLayout = (
  formDef: StubConfig['formDef'],
  data: Record<string, unknown>,
  uids: string[],
) => {
  const hostFixture = TestBed.createComponent(WidgetsWithoutLayoutHostComponent);
  fixture = hostFixture;
  const { context } = hostFixture.componentInstance;
  context.initialize(stubWidgetLoaders, [], noopValidators, 'eager', {}, undefined, {});
  context.store.dispatch({ type: 'INITIALIZE', payload: { formName: 'adapters', formDef } });
  context.store.dispatch({ type: 'SET_DATA', payload: { data } });
  const sources = decodedWidgetsByUid(context.store.getState());
  hostFixture.componentInstance.widgets = uids.map((uid) => sources[uid]);
  hostFixture.detectChanges();
  const setData = (nextData: Record<string, unknown>) => {
    context.store.dispatch({ type: 'SET_DATA', payload: { data: nextData } });
    hostFixture.detectChanges();
  };
  return { setData };
};

const childUids = (adapter: LayoutAdapter) =>
  adapter.templateData().children.map((child) => child.uid);

beforeAll(async () => {
  // Preloaded widgets are created in the same change detection pass, so no spec waits for a
  // dynamic import.
  await preloadFormWidgets({ widgetLoaders: stubWidgetLoaders });
});

afterEach(() => {
  fixture?.destroy();
  fixture = null;
  recordedAdapters.length = 0;
});

describe('InputWidgetAdapter', () => {
  const requiredFirstName = rootLayout([
    { ...firstNameInput, label: 'First name', validator: { required: true } },
    { uid: 'save', kind: 'action', type: 'button', actionType: 'submit', label: 'Save' },
  ]);

  it('holds no errors and an untouched state before the form is touched', () => {
    mountForm(
      { formDef: requiredFirstName, widgetLoaders: stubWidgetLoaders, data: {} },
      requiredValidators,
    );

    const templateData = lastAdapter<InputAdapter<string>>('firstName').templateData();
    expect(templateData.errors).toEqual([]);
    expect(templateData.touched).toBe(false);
  });

  it('holds the errors of a required empty input after a submit', () => {
    const { submit } = mountForm(
      { formDef: requiredFirstName, widgetLoaders: stubWidgetLoaders, data: {} },
      requiredValidators,
    );

    submit();

    const templateData = lastAdapter<InputAdapter<string>>('firstName').templateData();
    expect(templateData.errors).toEqual(['required']);
    expect(templateData.touched).toBe(true);
  });

  it('holds value, errors and touched inside templateData', () => {
    mountForm({
      formDef: rootLayout([{ ...firstNameInput, label: 'First name' }]),
      widgetLoaders: stubWidgetLoaders,
      data: { firstName: 'Ada' },
    });

    const adapter = lastAdapter<InputAdapter<string>>('firstName');
    expect(adapter.templateData()).toMatchObject({ value: 'Ada', errors: [], touched: false });
    expect(adapter.templateData()).not.toHaveProperty('isTouched');
    expect(adapter).not.toHaveProperty('value');
  });

  it('flattens the calculated widget and its props into templateData, with lang and deps', () => {
    const dependencies = { markdownParser: () => '' };
    mountForm({
      formDef: rootLayout([
        { ...firstNameInput, label: 'First name', props: { hint: 'Hello {{$form.firstName}}' } },
      ]),
      widgetLoaders: stubWidgetLoaders,
      data: { firstName: 'Ada' },
      dependencies,
      localization: identityTranslator('en-GB'),
    });

    const templateData = lastAdapter<InputAdapter<string>>('firstName').templateData();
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

  it('uses the value of a suffixed prop while its state is active', () => {
    const { setData } = mountForm({
      formDef: rootLayout(
        [{ ...firstNameInput, label: 'First name', 'label.adult': 'Legal name' }],
        { states: { adult: '$form.age >= 18' } },
      ),
      widgetLoaders: stubWidgetLoaders,
      data: { age: 20 },
    });
    const adapter = lastAdapter<InputAdapter>('firstName');

    expect(adapter.templateData().label).toBe('Legal name');

    setData({ age: 10 });

    expect(adapter.templateData().label).toBe('First name');
  });

  it('keeps the last visible templateData while hidden, and still updates the value', () => {
    const formDef = rootLayout([
      {
        ...firstNameInput,
        label: 'Name: {{$form.firstName}}',
        exclude: { when: '$form.hideFirstName === true' },
      },
    ]);
    const { setData } = mountWidgetsWithoutLayout(formDef, { firstName: 'Ada' }, ['firstName']);
    const adapter = lastAdapter<InputAdapter<string>>('firstName');
    expect(adapter.templateData().label).toBe('Name: Ada');

    setData({ firstName: 'Grace', hideFirstName: true });

    expect(adapter.templateData().value).toBe('Grace');
    expect(adapter.templateData().label).toBe('Name: Ada');
  });

  it('updates templateData.lang when the language changes', () => {
    const translator = identityTranslator('en-US');
    mountForm({
      formDef: rootLayout([firstNameInput]),
      widgetLoaders: stubWidgetLoaders,
      data: {},
      localization: translator,
    });
    const adapter = lastAdapter<InputAdapter>('firstName');
    expect(adapter.templateData().lang).toBe('en-US');

    translator.setLang('es');

    expect(adapter.templateData().lang).toBe('es');
  });

  it('keeps an error that the widget reports directly after its start', async () => {
    @Component({ standalone: true, template: '', providers: [InputWidgetAdapter] })
    class InputWithEarlyErrorComponent implements WithWidget, OnInit {
      widget!: InputWidget<string>;
      adapter = inject<InputWidgetAdapter<string, Record<string, never>>>(InputWidgetAdapter);

      ngOnInit() {
        this.adapter.init(this.widget);
        this.adapter.injectValidationIssues(['The date is not complete']);
        started.push(this.adapter);
      }
    }
    const started: InputWidgetAdapter<string, Record<string, never>>[] = [];

    const widgetLoaders = {
      ...stubWidgetLoaders,
      early: async () => InputWithEarlyErrorComponent,
    };
    await preloadFormWidgets({ widgetLoaders });

    mountForm({
      formDef: rootLayout([{ ...firstNameInput, type: 'early' }]),
      widgetLoaders,
      data: {},
    });

    expect(started).toHaveLength(1);
    expect(started[0].templateData().errors).toEqual(['The date is not complete']);
  });
});

describe('InputWidgetAdapter for a repeater', () => {
  it('lists one row node per data row, with the row index in the uid', () => {
    mountForm({
      formDef: rootLayout([usersRepeater()]),
      widgetLoaders: stubWidgetLoaders,
      data: { users: [{ name: 'Ada' }, { name: 'Linus' }] },
    });

    const templateData = lastAdapter<InputAdapter<unknown[]>>('users').templateData();
    expect(templateData.rows?.map((row) => row.uid)).toEqual(['userRow[0]', 'userRow[1]']);
  });

  it('keeps the last rows while the repeater is hidden', () => {
    const formDef = rootLayout([usersRepeater({ exclude: { when: '$form.hideUsers === true' } })]);
    const { setData } = mountWidgetsWithoutLayout(
      formDef,
      { users: [{ name: 'Ada' }, { name: 'Linus' }] },
      ['users'],
    );

    setData({ users: [{ name: 'Ada' }], hideUsers: true });

    const templateData = lastAdapter<InputAdapter<unknown[]>>('users').templateData();
    expect(templateData.value).toEqual([{ name: 'Ada' }]);
    expect(templateData.rows?.map((row) => row.uid)).toEqual(['userRow[0]', 'userRow[1]']);
  });
});

describe('LayoutWidgetAdapter', () => {
  it('lists the children of a repeater row with the row index in the uid and the path', () => {
    mountForm({
      formDef: rootLayout([usersRepeater()]),
      widgetLoaders: stubWidgetLoaders,
      data: { users: [{ name: 'Ada' }, { name: 'Linus' }] },
    });

    const secondRow = lastAdapter<LayoutAdapter>('userRow[1]');
    expect(secondRow.templateData().children).toEqual([
      expect.objectContaining({ uid: 'name[1]', path: 'users.1.name' }),
    ]);
    expect(lastAdapter<InputAdapter<string>>('name[1]').templateData().value).toBe('Linus');
  });

  it('removes a hidden child from children', () => {
    const { setData } = mountForm({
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
    expect(childUids(lastAdapter('root'))).toEqual(['firstName', 'nickname']);

    setData({ hideNickname: true });

    expect(childUids(lastAdapter('root'))).toEqual(['firstName']);
  });

  it('keeps the last children while the layout is hidden', () => {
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
    const { setData } = mountWidgetsWithoutLayout(formDef, {}, ['box']);
    expect(childUids(lastAdapter('box'))).toEqual(['firstName', 'nickname']);

    // A visible layout would drop the hidden nickname.
    setData({ hideBox: true, hideNickname: true });

    expect(childUids(lastAdapter('box'))).toEqual(['firstName', 'nickname']);
  });

  it('seeds templateData with the raw props and no children while the layout has never been visible', () => {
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
    const { setData } = mountWidgetsWithoutLayout(formDef, { gap: 'large', hideBox: true }, [
      'box',
    ]);
    const adapter = lastAdapter<LayoutAdapter>('box');
    expect(adapter.templateData()).toEqual({ children: [], gap: '{{$form.gap}}' });

    setData({ gap: 'large', hideBox: false });

    expect(adapter.templateData()).toMatchObject({ gap: 'large' });
    expect(childUids(adapter)).toEqual(['firstName']);
  });
});

describe('ActionWidgetAdapter', () => {
  it('sets templateData.invalid only after a submit of an invalid form', () => {
    const { submit } = mountForm(
      {
        formDef: rootLayout([
          { ...firstNameInput, validator: { required: true } },
          { uid: 'save', kind: 'action', type: 'button', actionType: 'submit', label: 'Save' },
        ]),
        widgetLoaders: stubWidgetLoaders,
        data: {},
      },
      requiredValidators,
    );
    const adapter = lastAdapter<ActionAdapter>('save');
    expect(adapter.templateData().invalid).toBe(false);

    submit();

    expect(adapter.templateData().invalid).toBe(true);
  });

  it('seeds templateData with the raw label only while the action has never been visible', () => {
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
    const { setData } = mountWidgetsWithoutLayout(formDef, { name: 'Ada', hideSave: true }, [
      'save',
    ]);
    const adapter = lastAdapter<ActionAdapter>('save');
    expect(adapter.templateData()).toEqual({ label: 'Save {{$form.name}}', invalid: false });

    setData({ name: 'Ada', hideSave: false });

    expect(adapter.templateData()).toMatchObject({
      label: 'Save Ada',
      icon: 'save',
      iconPosition: 'end',
    });
  });
});

describe('DisplayWidgetAdapter', () => {
  it('carries the calculated widget and its props in templateData', () => {
    mountForm({
      formDef: rootLayout([
        { uid: 'greeting', kind: 'display', type: 'text', props: { text: 'Hi {{$form.name}}' } },
      ]),
      widgetLoaders: stubWidgetLoaders,
      data: { name: 'Ada' },
    });

    expect(lastAdapter<DisplayAdapter>('greeting').templateData()).toMatchObject({
      uid: 'greeting',
      kind: 'display',
      type: 'text',
      text: 'Hi Ada',
    });
  });

  it('seeds templateData with the raw props while the widget has never been visible', () => {
    const formDef = rootLayout([
      {
        uid: 'greeting',
        kind: 'display',
        type: 'text',
        props: { text: 'Hi {{$form.name}}' },
        exclude: { when: '$form.hideGreeting === true' },
      },
    ]);
    const { setData } = mountWidgetsWithoutLayout(formDef, { name: 'Ada', hideGreeting: true }, [
      'greeting',
    ]);
    const adapter = lastAdapter<DisplayAdapter>('greeting');
    expect(adapter.templateData()).toEqual({ text: 'Hi {{$form.name}}' });

    setData({ name: 'Ada', hideGreeting: false });

    expect(adapter.templateData()).toMatchObject({ text: 'Hi Ada' });
  });

  const customers = {
    uid: 'customers',
    kind: 'display',
    type: 'text',
    props: { text: 'Customers' },
    on: { click: 'openCustomer' },
  };

  it('sends the click event of a display with the detail of emitClick', () => {
    const { fixture } = mountForm({
      formDef: rootLayout([customers]),
      widgetLoaders: stubWidgetLoaders,
      data: {},
    });
    const { formEvents } = fixture.componentInstance;
    formEvents.length = 0;

    lastAdapter<DisplayAdapter>('customers').emitClick({ key: '42' });

    expect(formEvents).toHaveLength(1);
    expect(formEvents[0].name).toBe('openCustomer');
    expect(formEvents[0].detail).toEqual({ key: '42' });
    expect(formEvents[0].widget).toEqual({ uid: 'customers', type: 'text' });
    expect(formEvents[0].widget).not.toHaveProperty('path');
    expect(formEvents[0]).not.toHaveProperty('row');
  });

  it('sends the click event with an undefined detail from onClick', () => {
    const { fixture } = mountForm({
      formDef: rootLayout([customers]),
      widgetLoaders: stubWidgetLoaders,
      data: {},
    });
    const { formEvents } = fixture.componentInstance;
    formEvents.length = 0;

    lastAdapter<DisplayAdapter>('customers').onClick();

    expect(formEvents).toHaveLength(1);
    expect(formEvents[0].name).toBe('openCustomer');
    expect('detail' in formEvents[0]).toBe(true);
    expect(formEvents[0].detail).toBeUndefined();
  });

  it('drops a DOM event that a template hands to onClick', () => {
    const { fixture } = mountForm({
      formDef: rootLayout([customers]),
      widgetLoaders: stubWidgetLoaders,
      data: {},
    });
    const { formEvents } = fixture.componentInstance;
    formEvents.length = 0;
    const adapter = lastAdapter<DisplayAdapter>('customers');

    (adapter.onClick as (event: Event) => void).call(adapter, new Event('click'));

    expect(formEvents).toHaveLength(1);
    expect(formEvents[0].detail).toBeUndefined();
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

  it('uses a random id as the form element id and the store formName when formName is not set', () => {
    const recorder = formNameRecorder();
    const { formElement } = mountForm({
      formDef: rootLayout([firstNameInput]),
      widgetLoaders: stubWidgetLoaders,
      data: {},
      middlewares: [recorder.middleware],
    });

    expect(formElement().id).toMatch(/^[0-9a-f]{8}$/);
    expect(recorder.formNames.at(-1)).toBe(formElement().id);
  });

  it('uses formName as the form element id and as the store formName', () => {
    const recorder = formNameRecorder();
    const { formElement } = mountForm({
      formDef: rootLayout([firstNameInput]),
      widgetLoaders: stubWidgetLoaders,
      data: {},
      formName: 'signup',
      middlewares: [recorder.middleware],
    });

    expect(formElement().id).toBe('signup');
    expect(recorder.formNames.at(-1)).toBe('signup');
  });

  it('uses the formName of a new config object', () => {
    const recorder = formNameRecorder();
    const config: StubConfig = {
      formDef: rootLayout([firstNameInput]),
      widgetLoaders: stubWidgetLoaders,
      data: {},
      formName: 'signup',
      middlewares: [recorder.middleware],
    };
    const { formElement, setConfig } = mountForm(config);

    setConfig({ ...config, formName: 'checkout' });

    expect(formElement().id).toBe('checkout');
    expect(recorder.formNames.at(-1)).toBe('checkout');
  });

  it('gives two forms on one page different ids', () => {
    const twoFormsFixture = TestBed.createComponent(TwoFormsHostComponent);
    fixture = twoFormsFixture;
    twoFormsFixture.componentInstance.config.set({
      formDef: rootLayout([firstNameInput]),
      widgetLoaders: stubWidgetLoaders,
      data: {},
    });
    twoFormsFixture.detectChanges();

    const ids = Array.from<HTMLFormElement>(
      twoFormsFixture.nativeElement.querySelectorAll('form'),
    ).map((form) => form.id);
    expect(ids).toHaveLength(2);
    expect(ids[0]).not.toBe(ids[1]);
  });
});

describe('a formDef changed on the same config object', () => {
  it('renders nothing new until a new config object arrives', () => {
    const config: StubConfig = {
      formDef: rootLayout([firstNameInput]),
      widgetLoaders: stubWidgetLoaders,
      data: {},
    };
    const mounted = mountForm(config);
    const renderedInputIds = () =>
      Array.from<HTMLInputElement>(mounted.fixture.nativeElement.querySelectorAll('input')).map(
        (input) => input.id,
      );
    expect(renderedInputIds()).toEqual(['firstName']);

    // The config input is a signal, and a signal ignores a set with the same object.
    config.formDef = rootLayout([
      { uid: 'email', kind: 'input', type: 'textinput', path: 'email' },
    ]);
    mounted.setConfig(config);

    expect(renderedInputIds()).toEqual(['firstName']);

    mounted.setConfig({ ...config });

    expect(renderedInputIds()).toEqual(['email']);
  });
});

describe('a new validators object', () => {
  it('reinitializes the form with the config data, and the same validators object does not', () => {
    const initializeActions: Action[] = [];
    const recordInitialize: Middleware<State, Action> = () => (next) => (action) => {
      if (action.type === 'INITIALIZE') {
        initializeActions.push(action);
      }
      next(action);
    };
    const otherValidators: ValidatorFn<any> = (validator) => noopValidators(validator);
    const mounted = mountForm({
      formDef: rootLayout([firstNameInput]),
      widgetLoaders: stubWidgetLoaders,
      data: { firstName: 'Ada' },
      middlewares: [recordInitialize],
    });
    mounted.setData({ firstName: 'Grace' });

    mounted.fixture.componentInstance.validators.set(noopValidators);
    mounted.fixture.detectChanges();

    expect(lastAdapter<InputAdapter<string>>('firstName').templateData()).toMatchObject({
      value: 'Grace',
    });
    expect(initializeActions).toHaveLength(1);

    mounted.fixture.componentInstance.validators.set(otherValidators);
    mounted.fixture.detectChanges();

    expect(lastAdapter<InputAdapter<string>>('firstName').templateData()).toMatchObject({
      value: 'Ada',
    });
    expect(initializeActions).toHaveLength(2);
  });
});

describe('a new config object', () => {
  const firstNameConfig = (): StubConfig => ({
    formDef: rootLayout([firstNameInput]),
    widgetLoaders: stubWidgetLoaders,
    data: {},
  });

  it('emits an ok health once more, and a render with the same config emits none', () => {
    const config = firstNameConfig();
    const mounted = mountForm(config);
    const { healths } = mounted.fixture.componentInstance;
    expect(healths).toEqual([{ status: 'ok' }]);

    // A host that renders again with the same object sets no input. Only change detection runs.
    mounted.fixture.detectChanges();

    expect(healths).toEqual([{ status: 'ok' }]);

    mounted.setConfig({ ...config });

    expect(healths).toEqual([{ status: 'ok' }, { status: 'ok' }]);
  });

  it('follows the language of the new translator and ignores the old one', () => {
    const firstTranslator = identityTranslator('en-US');
    const secondTranslator = identityTranslator('en-US');
    const mounted = mountForm({ ...firstNameConfig(), localization: firstTranslator });
    mounted.setConfig({ ...firstNameConfig(), localization: secondTranslator });

    firstTranslator.setLang('ar');
    mounted.fixture.detectChanges();

    expect(mounted.formElement().dir).toBe('ltr');

    secondTranslator.setLang('ar');
    mounted.fixture.detectChanges();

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
    widgetLoaders: stubWidgetLoaders,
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
  const mountAndPassNewConfig = () => {
    const recorder = recordNewestStoreActions();
    const config = configWithEvents(recorder.middleware);
    const mounted = mountForm(config);
    const oldAdapters = lastAdapters();
    mounted.setConfig({ ...config });
    recorder.actions.length = 0;
    const { formEvents } = mounted.fixture.componentInstance;
    formEvents.length = 0;
    const formEventNames = () => formEvents.map((event) => event.name);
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
    ({ call }) => {
      const { oldAdapters, actions, formEventNames } = mountAndPassNewConfig();

      call(oldAdapters);

      expect(actions).toEqual([]);
      expect(formEventNames()).toEqual([]);
    },
  );

  it('dispatches and emits as before for the widgets of the new form', () => {
    const { newAdapters, actions, formEventNames } = mountAndPassNewConfig();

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
    expect(formEventNames()).toEqual([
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
    const context = new AngularFormContext<Type<WithWidget>>();
    context.initialize(
      stubWidgetLoaders,
      [recordActions],
      noopValidators,
      'eager',
      {},
      undefined,
      {},
    );
    const formDef = rootLayout([
      { ...firstNameInput, on: { change: 'firstNameChanged', blur: 'firstNameBlurred' } },
    ]);
    context.store.dispatch({ type: 'INITIALIZE', payload: { formName: 'adapters', formDef } });
    const formEventNames: string[] = [];
    context.events$.subscribe((event) => formEventNames.push(event.name));
    const injector = Injector.create({
      providers: [
        { provide: AngularFormContext, useValue: context },
        { provide: PLATFORM_ID, useValue: 'browser' },
      ],
    });
    const adapter = runInInjectionContext(injector, () => new InputAdapterWithoutSetWidget());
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
