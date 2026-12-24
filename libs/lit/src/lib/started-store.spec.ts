// @vitest-environment jsdom
import {
  type FormEvent,
  type FormHealth,
  type FormSubmitEvent,
  type I18nTranslator,
  identityTranslator,
  preloadFormWidgets,
  type WidgetErrors,
  type WithWidget,
} from '@golemui/core';
import type { FormStore } from '@golemui/core/internals';
import { safeDefine } from '@golemui/lit-utils';
import { consume } from '@lit/context';
import { html, LitElement } from 'lit';
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { ActionWidgetAdapter } from './adapters/action-widget.adapter';
import type { FormElement } from './components/form/form.element';
import { formContext, type LitFormContext } from './context/form.context';
import {
  afterLitRenderSchedule,
  buildConfig,
  type InputAdapter,
  lastAdapter,
  noopValidators,
  recordActionsByStore,
  stubWidgetLoaders,
} from './ssr.fixture';
import {
  formDefWithBlurEvent,
  formDefWithWidgetError,
  type LeaveEventName,
  sendLeaveEvent,
  startStore,
} from './started-store.fixture';
import type { Type } from './utils/type';

/**
 * A form element that shows a store that the host created and started.
 *
 * Run: npx vitest run --config libs/lit/vite.config.ts src/lib/started-store.spec.ts
 */

/** A submit button, as the button of a widget set. */
class StubSubmitButtonElement extends LitElement implements WithWidget {
  static override properties = { formContext: { attribute: false } };
  declare formContext: LitFormContext<any>;
  widget!: any;
  adapter = new ActionWidgetAdapter<Record<string, any>>();

  override createRenderRoot() {
    return this;
  }

  override connectedCallback() {
    super.connectedCallback();
    this.adapter.context = this.formContext;
    this.adapter.init(this.widget);
  }

  override render() {
    return html`<button
      type="submit"
      data-testid="submit"
      @click=${() => this.adapter.onClick()}
    ></button>`;
  }
}
consume({ context: formContext })(StubSubmitButtonElement.prototype, 'formContext');
safeDefine('gui-stub-submit-button', StubSubmitButtonElement);

const widgetLoaders = {
  ...stubWidgetLoaders,
  submitButton: async () => StubSubmitButtonElement as Type<WithWidget>,
};

// The definition, the data and the name of this config are not the ones of a started store.
// `FormElement.config` is typed with the widget instance, the fixture with the widget class.
const buildOtherConfig = () =>
  ({
    ...buildConfig(),
    formDef: { form: { uid: 'root', kind: 'layout', type: 'flex', children: [] } },
    data: { firstName: 'Data of the config' },
    meta: { fromConfig: true },
    formName: 'formOfTheConfig',
    widgetLoaders,
  }) as unknown as FormElement['config'];

let consoleError: ReturnType<typeof vi.spyOn>;
let listeners = new AbortController();

function createForm(store: FormStore | undefined, config = buildOtherConfig()): FormElement {
  const form = document.createElement('gui-core-form') as FormElement;
  form.validators = noopValidators;
  form.config = config;
  form.startedStore = store;
  return form;
}

async function mountForm(store: FormStore | undefined, config = buildOtherConfig()) {
  const form = createForm(store, config);
  document.body.append(form);
  await afterLitRenderSchedule();
  return form;
}

function recordEvents<Detail>(name: string): Detail[] {
  const details: Detail[] = [];
  document.body.addEventListener(
    name,
    (event) => details.push((event as CustomEvent<Detail>).detail),
    { signal: listeners.signal },
  );
  return details;
}

const firstNameInput = () => document.querySelector<HTMLInputElement>('#firstName-textinput');
const firstNameAdapter = () => lastAdapter<InputAdapter>('firstName-textinput');
/** An input can write a value in both events: a part of a date, or a tag that is not complete. */
const leaveFirstName = (eventName: LeaveEventName = 'blur') => {
  const adapter = firstNameAdapter();
  sendLeaveEvent(firstNameInput(), eventName, () => {
    adapter.onValueChanged('Half');
    if (eventName === 'blur') {
      adapter.onBlur();
    }
  });
};
const formElement = () => document.querySelector('form');
const widgetErrorLines = () =>
  consoleError.mock.calls
    .map((call: unknown[]) => String(call[0]))
    .filter((line: string) => line.startsWith('[GolemUI] The widget'));

beforeAll(async () => {
  await preloadFormWidgets({ widgetLoaders });
});

beforeEach(() => {
  consoleError = vi.spyOn(console, 'error').mockImplementation(() => undefined);
});

afterEach(() => {
  listeners.abort();
  listeners = new AbortController();
  document.body.innerHTML = '';
  vi.restoreAllMocks();
});

describe('a form element with a started store', () => {
  it('shows the values and the name of the store, and sends no action at its start and at its end', async () => {
    const { store, actionTypes } = startStore();

    const form = await mountForm(store);

    expect(firstNameInput()?.value).toBe('Ada');
    expect(formElement()?.id).toBe('orders');
    expect(firstNameAdapter().domId).toBe('orders-firstName-textinput');

    form.remove();
    await afterLitRenderSchedule();
    expect(actionTypes).toEqual([]);
  });

  it('leaves no subscription on the store when it goes away', async () => {
    const { store, subscriptionCount, openSubscriptionCount } = startStore();
    const form = await mountForm(store);
    expect(subscriptionCount()).toBeGreaterThan(0);

    form.remove();

    expect(openSubscriptionCount()).toBe(0);
  });

  it('shows what the user typed in an earlier element of the same store', async () => {
    const { store } = startStore();
    const form = await mountForm(store);
    firstNameAdapter().onValueChanged('Grace');
    form.remove();

    await mountForm(store);

    expect(firstNameInput()?.value).toBe('Grace');
  });

  it('sends the health, the report and the load events for each element, and writes the console line of a widget error one time', async () => {
    const { store } = startStore({ formDef: formDefWithWidgetError });
    const healths = recordEvents<FormHealth>('formHealth');
    const reports = recordEvents<WidgetErrors>('widgetErrors');
    const events = recordEvents<FormEvent>('formEvent');
    const form = await mountForm(store);
    form.remove();

    await mountForm(store);

    expect(healths).toEqual([{ status: 'ok' }, { status: 'ok' }]);
    expect(reports.map((report) => Object.keys(report))).toEqual([['total'], ['total']]);
    expect(events.map((event) => event.name)).toEqual(['nameLoaded', 'nameLoaded']);
    expect(widgetErrorLines()).toEqual([
      expect.stringContaining('The widget "total" failed: [40]'),
    ]);
  });

  it('reads the language from the store, and does not listen to the translator', async () => {
    const { store, actionTypes } = startStore({ lang: 'ar' });
    const localization: I18nTranslator = {
      lang: 'en',
      translate: (key) => key,
      subscribe: vi.fn(() => () => undefined),
    };
    const form = await mountForm(store, { ...buildOtherConfig(), localization });

    expect(formElement()?.dir).toBe('rtl');
    expect(localization.subscribe).not.toHaveBeenCalled();

    // A move in the document disconnects and connects the element.
    document.body.append(form);
    await afterLitRenderSchedule();
    expect(formElement()?.dir).toBe('rtl');
    expect(localization.subscribe).not.toHaveBeenCalled();
    expect(actionTypes).toEqual([]);

    store.dispatch({ type: 'SET_LANGUAGE', payload: { lang: 'en' } });
    await afterLitRenderSchedule();
    expect(formElement()?.dir).toBe('ltr');
  });

  it('gives the widgets the item renderers and the dependencies of its config', async () => {
    const { store } = startStore();
    const initials = () => html`AL`;
    const dependencies = { separator: '.' };
    const config = { ...buildOtherConfig(), itemRenderers: { initials }, dependencies };

    await mountForm(store, config);

    const adapter = lastAdapter<InputAdapter>('firstName-textinput');
    expect(adapter.getItemRenderer('initials', () => html``)).toBe(initials);
    expect(adapter.templateData.deps).toBe(dependencies);
  });

  it('draws the widgets again for another store, and leaves the first store as it is', async () => {
    const first = startStore();
    const second = startStore({ formName: 'invoices', data: { firstName: 'Grace' } });
    const form = await mountForm(first.store);
    const inputOfFirstStore = firstNameInput();

    form.startedStore = second.store;
    await afterLitRenderSchedule();

    expect(firstNameInput()?.value).toBe('Grace');
    expect(firstNameInput()).not.toBe(inputOfFirstStore);
    expect(formElement()?.id).toBe('invoices');
    expect(first.openSubscriptionCount()).toBe(0);
    expect(first.actionTypes).toEqual([]);
    expect(second.actionTypes).toEqual([]);
  });

  it('starts its own store from the config when the started store is taken away, with the calls before that start', async () => {
    const { store, actionTypes, openSubscriptionCount } = startStore();
    const localization = identityTranslator('en');
    const form = await mountForm(store, {
      ...(buildConfig() as unknown as FormElement['config']),
      formName: 'own',
      localization,
    });

    form.startedStore = undefined;
    form.setData({ firstName: 'Grace' });
    expect(form.getData()).toEqual({ firstName: 'Grace' });
    await afterLitRenderSchedule();

    expect(formElement()?.id).toBe('own');
    expect(firstNameInput()?.value).toBe('Grace');
    expect(openSubscriptionCount()).toBe(0);
    expect(actionTypes).toEqual([]);

    // The element listens to its translator again.
    localization.setLang('ar');
    await afterLitRenderSchedule();
    expect(formElement()?.dir).toBe('rtl');
  });

  it('acts on the store with each of its methods, also before it is on the page', async () => {
    const { store, actionTypes } = startStore();
    const form = createForm(store);
    expect(form.getData()).toEqual({ firstName: 'Ada', lastName: 'Lovelace' });

    form.setData({ firstName: 'Grace', lastName: 'Hopper' });
    form.setMeta({ tier: 'paid' });
    form.setHealth({ status: 'ok' });
    form.replaceDefinition(formDefWithWidgetError);

    const expectedActions = ['SET_DATA', 'SET_META', 'SET_FORM_HEALTH', 'REPLACE_DEFINITION'];
    expect(actionTypes).toEqual(expectedActions);
    expect(form.getData()).toEqual({ firstName: 'Grace' });

    document.body.append(form);
    await afterLitRenderSchedule();
    expect(actionTypes).toEqual(expectedActions);
    expect(document.querySelector<HTMLInputElement>('#firstName')?.value).toBe('Grace');

    form.setData({ firstName: 'Barbara' });
    expect(store.getState().data).toEqual({ firstName: 'Barbara' });
  });

  it('shows the new root when the host replaces the definition of its store', async () => {
    const { store } = startStore();
    await mountForm(store);
    const { form } = formDefWithWidgetError;

    store.dispatch({
      type: 'REPLACE_DEFINITION',
      payload: { formDef: { form: { ...form, uid: 'newRoot' } } },
    });
    await afterLitRenderSchedule();

    expect(document.querySelector('.stub-flex')?.id).toBe('newRoot');
  });

  it('gives a started store the calls that came before the store', async () => {
    const { store, actionTypes } = startStore();
    const form = createForm(undefined);
    form.setData({ firstName: 'Grace' });

    form.startedStore = store;
    document.body.append(form);
    await afterLitRenderSchedule();

    expect(actionTypes).toEqual(['SET_DATA']);
    expect(firstNameInput()?.value).toBe('Grace');
  });

  it.each(['change', 'blur'] as const)(
    'takes no value and no blur of an input that goes away with the element, in its %s',
    async (eventName) => {
      const { store, actionTypes } = startStore();
      const form = await mountForm(store);

      leaveFirstName(eventName);
      form.remove();
      await afterLitRenderSchedule();

      expect(actionTypes).toEqual([]);
      expect(store.getState().data).toEqual({ firstName: 'Ada', lastName: 'Lovelace' });
    },
  );

  it('takes no value that a widget sends after the element is gone, for example at the end of an upload', async () => {
    const { store, actionTypes } = startStore();
    const form = await mountForm(store);
    const adapter = firstNameAdapter();

    form.remove();
    adapter.onValueChanged('Late');

    expect(actionTypes).toEqual([]);
  });

  it('takes no value and no blur of an input that a new config replaces', async () => {
    const { store, actionTypes } = startStore();
    const form = await mountForm(store);
    const inputBefore = firstNameInput();
    const rootWidget = formElement()?.querySelector('gui-widget') as HTMLElement;
    const remove = rootWidget.remove.bind(rootWidget);
    let isRemoved = false;
    rootWidget.remove = () => {
      isRemoved = true;
      leaveFirstName();
      remove();
    };

    // The form draws the widgets again for the same store.
    form.config = buildOtherConfig();
    await afterLitRenderSchedule();

    expect(isRemoved).toBe(true);
    expect(firstNameInput()).not.toBe(inputBefore);
    expect(actionTypes).toEqual([]);
    expect(firstNameInput()?.value).toBe('Ada');
  });

  it('marks an input as touched at once when the user leaves it', async () => {
    const { store, actionTypes } = startStore({ formDef: formDefWithBlurEvent });
    const events = recordEvents<FormEvent>('formEvent');
    await mountForm(store);

    // The browser runs its microtasks before the widget gets the `blur` of a user, so the form does
    // not wait in this call.
    firstNameAdapter().onBlur();

    expect(actionTypes).toEqual(['ATTEMPT_VALIDATION']);
    expect(events.map((event) => event.name)).toEqual(['nameLeft']);
  });

  it('takes the value and the blur of an input when a script moves the element in the document', async () => {
    const { store, actionTypes } = startStore({ formDef: formDefWithBlurEvent });
    const events = recordEvents<FormEvent>('formEvent');
    const form = await mountForm(store);

    leaveFirstName();
    form.remove();
    document.body.append(form);
    await afterLitRenderSchedule();

    // The change of the value and the blur both validate the input.
    expect(actionTypes).toEqual(['SET_WIDGET_DATA', 'ATTEMPT_VALIDATION', 'ATTEMPT_VALIDATION']);
    expect(store.getState().data).toEqual({ firstName: 'Half', lastName: 'Lovelace' });
    expect(events.map((event) => event.name)).toEqual(['nameLeft']);
  });

  it('takes the value and the blur of an input before a submit of the same script', async () => {
    const { store, actionTypes } = startStore();
    const submits = recordEvents<FormSubmitEvent>('formSubmit');
    await mountForm(store);

    leaveFirstName();
    formElement()?.dispatchEvent(new Event('submit', { cancelable: true }));

    expect(submits.map((submit) => submit.data)).toEqual([
      { firstName: 'Half', lastName: 'Lovelace' },
    ]);
    expect(actionTypes.at(-1)).toBe('VALIDATE_ALL');
  });

  it('takes the value of an input before a call of the same script to a method of the form', async () => {
    const { store } = startStore();
    const form = await mountForm(store);

    leaveFirstName();
    expect(form.getData()).toEqual({ firstName: 'Half', lastName: 'Lovelace' });
    leaveFirstName();
    form.setData({ firstName: 'Grace' });
    await afterLitRenderSchedule();

    expect(store.getState().data).toEqual({ firstName: 'Grace' });
  });

  it('takes no value and no blur of an input whose store another store replaced', async () => {
    const first = startStore();
    const second = startStore();
    const form = await mountForm(first.store);
    const adapterBefore = firstNameAdapter();
    form.startedStore = second.store;
    await afterLitRenderSchedule();

    adapterBefore.onValueChanged('Half');
    adapterBefore.onBlur();

    expect(first.actionTypes).toEqual([]);
    expect(second.actionTypes).toEqual([]);
  });

  it('sends each blur at once and one time after the started store is taken away', async () => {
    const { actionTypesByStore, middleware } = recordActionsByStore();
    const form = await mountForm(startStore().store, {
      ...(buildConfig() as unknown as FormElement['config']),
      middlewares: [middleware],
    });
    form.startedStore = undefined;
    await afterLitRenderSchedule();
    const [actionTypes] = actionTypesByStore;
    actionTypes.length = 0;

    firstNameAdapter().onBlur();

    expect(actionTypes).toEqual(['ATTEMPT_VALIDATION']);
    await afterLitRenderSchedule();
    expect(actionTypes).toEqual(['ATTEMPT_VALIDATION']);
  });

  it('gives the calls that came before its first store to the store before the first call after it', async () => {
    const { store, actionTypes } = startStore();
    const form = createForm(undefined);
    form.setData({ firstName: 'Grace' });

    form.startedStore = store;
    expect(form.getData()).toEqual({ firstName: 'Grace' });
    form.setData({ firstName: 'Barbara' });

    expect(actionTypes).toEqual(['SET_DATA', 'SET_DATA']);
    expect(store.getState().data).toEqual({ firstName: 'Barbara' });
    document.body.append(form);
    await afterLitRenderSchedule();
    expect(actionTypes).toEqual(['SET_DATA', 'SET_DATA']);
    expect(firstNameInput()?.value).toBe('Barbara');
  });

  it('drops the calls that wait for a config when a started store replaces that start', async () => {
    const { store, actionTypes } = startStore();
    const form = await mountForm(undefined, buildConfig() as unknown as FormElement['config']);
    form.config = buildConfig() as unknown as FormElement['config'];
    form.setData({ firstName: 'Data for the config' });

    form.startedStore = store;
    await afterLitRenderSchedule();

    expect(actionTypes).toEqual([]);
    expect(firstNameInput()?.value).toBe('Ada');
  });

  it('shows the store that a listener of the health sets during the start of another store', async () => {
    const second = startStore({ formName: 'invoices', data: { firstName: 'Grace' } });
    const first = startStore();
    const form = createForm(first.store);
    form.addEventListener('formHealth', () => (form.startedStore = second.store), { once: true });

    document.body.append(form);
    await afterLitRenderSchedule();

    expect(formElement()?.id).toBe('invoices');
    expect(firstNameInput()?.value).toBe('Grace');
    expect(first.openSubscriptionCount()).toBe(0);
  });

  it('leaves no subscription on the store when a listener of the health removes the element', async () => {
    const { store, subscriptionCount, openSubscriptionCount } = startStore();
    const form = createForm(store);
    form.addEventListener('formHealth', () => form.remove());

    document.body.append(form);
    await afterLitRenderSchedule();

    expect(subscriptionCount()).toBeGreaterThan(0);
    expect(openSubscriptionCount()).toBe(0);
  });

  it('writes no error into the store when a widget of a removed element cannot be loaded', async () => {
    const { store, actionTypes } = startStore();
    let failLoad: ((error: Error) => void) | undefined;
    const form = await mountForm(store, {
      ...buildOtherConfig(),
      widgetLoaders: {
        ...widgetLoaders,
        textinput: () => new Promise((_, reject) => (failLoad = reject)),
      } as unknown as FormElement['config']['widgetLoaders'],
    });
    await vi.waitFor(() => expect(failLoad).toBeDefined());

    form.remove();
    failLoad?.(new Error('The file was not found'));
    await afterLitRenderSchedule();

    expect(actionTypes).toEqual([]);
    expect(store.getState().formHealth).toEqual({ status: 'ok' });
  });
});

describe('a form element with a started store that moves in the document', () => {
  it('sends no health and no report again', async () => {
    const { store } = startStore({ formDef: formDefWithWidgetError });
    const healths = recordEvents<FormHealth>('formHealth');
    const reports = recordEvents<WidgetErrors>('widgetErrors');
    const form = await mountForm(store);

    document.body.append(form);
    await afterLitRenderSchedule();

    expect(healths).toHaveLength(1);
    expect(reports).toHaveLength(1);
    expect(widgetErrorLines()).toHaveLength(1);
  });

  it('shows and sends what changed while it was out of the document', async () => {
    const { store, openSubscriptionCount } = startStore({ formDef: formDefWithWidgetError });
    const healths = recordEvents<FormHealth>('formHealth');
    const reports = recordEvents<WidgetErrors>('widgetErrors');
    const form = await mountForm(store);
    form.remove();
    const errored: FormHealth = { status: 'errored', code: 1000, message: 'Stopped' };

    store.dispatch({ type: 'SET_DATA', payload: { data: { firstName: 'Grace', price: 2 } } });
    store.dispatch({ type: 'SET_LANGUAGE', payload: { lang: 'ar' } });
    store.dispatch({ type: 'SET_FORM_HEALTH', payload: { formHealth: errored } });
    expect(openSubscriptionCount()).toBe(0);
    document.body.append(form);
    await afterLitRenderSchedule();

    expect(healths).toEqual([{ status: 'ok' }, errored]);
    expect(reports.map((report) => Object.keys(report))).toEqual([['total'], []]);
    expect(formElement()?.dir).toBe('rtl');

    // Another message of an errored health is another health.
    form.remove();
    const erroredAgain: FormHealth = { status: 'errored', code: 1000, message: 'Stopped again' };
    store.dispatch({ type: 'SET_FORM_HEALTH', payload: { formHealth: erroredAgain } });
    document.body.append(form);
    expect(healths).toEqual([{ status: 'ok' }, errored, erroredAgain]);
    form.remove();
    document.body.append(form);
    expect(healths).toHaveLength(3);
  });

  it('keeps no subscription on a store that it gets while it is out of the document', async () => {
    const first = startStore();
    const second = startStore({ formName: 'invoices', data: { firstName: 'Grace' }, lang: 'ar' });
    const healths = recordEvents<FormHealth>('formHealth');
    const form = await mountForm(first.store);
    form.remove();

    form.startedStore = second.store;
    await afterLitRenderSchedule();

    expect(form.querySelector('form')?.id).toBe('invoices');
    expect(form.querySelector('form')?.dir).toBe('rtl');
    expect(first.openSubscriptionCount()).toBe(0);
    expect(second.openSubscriptionCount()).toBe(0);

    document.body.append(form);
    await afterLitRenderSchedule();
    expect(firstNameInput()?.value).toBe('Grace');
    expect(healths).toHaveLength(2);
    expect(second.actionTypes).toEqual([]);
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
    await mountForm(store(), { ...buildOtherConfig(), formDef });
    const options = { signal: listeners.signal };
    document.body.addEventListener(
      'formEvent',
      (event) => calls.push((event as CustomEvent<FormEvent>).detail.name),
      options,
    );
    document.body.addEventListener('formSubmit', () => calls.push('submit'), options);

    document.querySelector<HTMLButtonElement>('[data-testid="submit"]')?.click();

    // No other task can run between the click and this line.
    expect(calls).toEqual(['saveClicked', 'submit']);
  });
});
