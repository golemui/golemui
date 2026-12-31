import {
  Component,
  inject,
  NgZone,
  type OnInit,
  provideZoneChangeDetection,
  signal,
  type Type,
  viewChildren,
} from '@angular/core';
import { type ComponentFixture, TestBed } from '@angular/core/testing';
import {
  type Action,
  type ActionWidget,
  type FormEvent,
  type FormHealth,
  type FormInitConfig,
  type FormSubmitEvent,
  type I18nTranslator,
  identityTranslator,
  type ItemRenderItemData,
  type Middleware,
  preloadFormWidgets,
  type State,
  type WidgetErrors,
  type WithWidget,
} from '@golemui/core';
import type { FormStore } from '@golemui/core/internals';
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { ActionWidgetAdapter } from './adapters/action-widget-adapter.service';
import { FormCoreComponent } from './components/form/form.component';
import type { AngularItemRenderer } from './components/item-renderers/item-renderer';
import {
  buildConfig,
  type InputAdapter,
  lastAdapter,
  noopValidators,
  recordedAdapters,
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
 * Run: npx vitest run --config libs/angular/vite.config.mts src/lib/started-store.spec.ts
 */

/** A submit button, as the button of a widget set. */
@Component({
  standalone: true,
  selector: 'gui-stub-submit-button',
  providers: [ActionWidgetAdapter],
  template: `<button type="submit" data-testid="submit" (click)="adapter.onClick()">Save</button>`,
})
class StubSubmitButtonComponent implements OnInit, WithWidget {
  widget!: ActionWidget;
  protected adapter: ActionWidgetAdapter<Record<string, any>> = inject(ActionWidgetAdapter);

  ngOnInit(): void {
    this.adapter.init(this.widget);
  }
}

const widgetLoaders = {
  ...stubWidgetLoaders,
  submitButton: async (): Promise<Type<WithWidget>> => StubSubmitButtonComponent,
};

type StubConfig = FormInitConfig<Type<WithWidget>>;

// The definition, the data and the name of this config are not the ones of a started store.
const buildOtherConfig = (): StubConfig => ({
  ...buildConfig(),
  formDef: { form: { uid: 'root', kind: 'layout', type: 'flex', children: [] } },
  data: { firstName: 'Data of the config' },
  meta: { fromConfig: true },
  formName: 'formOfTheConfig',
  widgetLoaders,
});

@Component({
  standalone: true,
  imports: [FormCoreComponent],
  template: `@if (isShown()) {
    <gui-core-form
      [config]="config()"
      [validators]="validators"
      [startedStore]="startedStore()"
      (formEvent)="onFormEvent($event)"
      (formHealth)="healths.push($event)"
      (widgetErrors)="reports.push($event)"
      (formSubmit)="onFormSubmit($event)"
    />
  }`,
})
class StartedStoreHostComponent {
  isShown = signal(true);
  config = signal<StubConfig>(buildOtherConfig());
  startedStore = signal<FormStore | undefined>(undefined);
  validators = noopValidators;
  healths: FormHealth[] = [];
  reports: WidgetErrors[] = [];
  /** The names of the form events, and `submit` for a submit, in the order of their arrival. */
  calls: string[] = [];
  submits: FormSubmitEvent['data'][] = [];
  /** For each form event: if its listener ran in the zone of Angular. */
  zonesOfEvents: boolean[] = [];
  forms = viewChildren(FormCoreComponent);

  onFormSubmit(event: FormSubmitEvent) {
    this.calls.push('submit');
    this.submits.push(event.data);
  }

  onFormEvent(event: FormEvent) {
    this.zonesOfEvents.push(NgZone.isInAngularZone());
    this.calls.push(event.name);
  }
}

let fixture: ComponentFixture<StartedStoreHostComponent>;
let host: StartedStoreHostComponent;
let consoleError: ReturnType<typeof vi.spyOn>;

const mountForm = (store: FormStore | undefined, config = buildOtherConfig()) => {
  fixture = TestBed.createComponent(StartedStoreHostComponent);
  host = fixture.componentInstance;
  host.config.set(config);
  host.startedStore.set(store);
  fixture.detectChanges();
};

const showForm = (isShown: boolean) => {
  host.isShown.set(isShown);
  fixture.detectChanges();
};

const page = () => fixture.nativeElement as HTMLElement;
const firstNameInput = () => page().querySelector<HTMLInputElement>('input[name="firstName"]');
const formElement = () => page().querySelector('form');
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
/** Leaves the first name while Angular removes an element. */
const leaveFirstNameDuringRemoval = (element: HTMLElement, eventName?: LeaveEventName) => {
  const remove = element.remove.bind(element);
  const removal = { isDone: false };
  element.remove = () => {
    removal.isDone = true;
    leaveFirstName(eventName);
    remove();
  };
  return removal;
};
const nextTask = () => new Promise((resolve) => setTimeout(resolve, 0));
const widgetErrorLines = () =>
  consoleError.mock.calls
    .map((call: unknown[]) => String(call[0]))
    .filter((line: string) => line.startsWith('[GolemUI] The widget'));

beforeAll(async () => {
  await preloadFormWidgets({ widgetLoaders });
});

beforeEach(() => {
  recordedAdapters.length = 0;
  consoleError = vi.spyOn(console, 'error').mockImplementation(() => undefined);
});

afterEach(() => {
  TestBed.resetTestingModule();
  vi.restoreAllMocks();
});

describe('a form component with a started store', () => {
  it('shows the values and the name of the store, and sends no action at its start and at its end', () => {
    const { store, actionTypes } = startStore();

    mountForm(store);

    expect(firstNameInput()?.value).toBe('Ada');
    expect(formElement()?.id).toBe('orders');
    expect(firstNameAdapter().domId).toBe('orders-firstName-textinput');

    showForm(false);
    expect(actionTypes).toEqual([]);
  });

  it('writes a console line for a fault of the library, and none for an error that the host set', () => {
    const line = 'GolemUI form failed to initialize:';
    const hasLine = () => consoleError.mock.calls.some(([text]: unknown[]) => text === line);
    const setCode = (store: FormStore, code: number) => {
      const formHealth: FormHealth = { status: 'errored', code, message: `Code ${code}` };
      store.dispatch({ type: 'SET_FORM_HEALTH', payload: { formHealth } });
    };
    const { store } = startStore();
    mountForm(store);

    setCode(store, 1000);
    expect(hasLine()).toBe(false);
    setCode(store, 999);
    expect(hasLine()).toBe(true);

    // A form with its own store writes the line for each error.
    consoleError.mockClear();
    mountForm(undefined);
    host.forms()[0].setHealth({ status: 'errored', code: 1000, message: 'Offline' });
    expect(hasLine()).toBe(true);
  });

  it('leaves no subscription on the store when it goes away', () => {
    const { store, subscriptionCount, openSubscriptionCount } = startStore();
    mountForm(store);
    expect(subscriptionCount()).toBeGreaterThan(0);

    showForm(false);

    expect(openSubscriptionCount()).toBe(0);
  });

  it('shows what the user typed in an earlier component of the same store', () => {
    const { store } = startStore();
    mountForm(store);
    firstNameAdapter().onValueChanged('Grace');
    showForm(false);

    showForm(true);

    expect(firstNameInput()?.value).toBe('Grace');
  });

  it('sends the health, the report and the load events for each component, and writes the console line of a widget error one time', async () => {
    const { store } = startStore({ formDef: formDefWithWidgetError });
    mountForm(store);
    await nextTask();
    showForm(false);

    showForm(true);
    await nextTask();

    expect(host.healths).toEqual([{ status: 'ok' }, { status: 'ok' }]);
    expect(host.reports.map((report) => Object.keys(report))).toEqual([['total'], ['total']]);
    expect(host.calls).toEqual(['nameLoaded', 'nameLoaded']);
    expect(widgetErrorLines()).toEqual([
      expect.stringContaining('The widget "total" failed: [40]'),
    ]);
  });

  it('reads the language from the store, and does not listen to the translator', () => {
    const { store, actionTypes } = startStore({ lang: 'ar' });
    const localization: I18nTranslator = {
      lang: 'en',
      translate: (key) => key,
      subscribe: vi.fn(() => () => undefined),
    };
    mountForm(store, { ...buildOtherConfig(), localization });
    fixture.detectChanges();

    expect(formElement()?.dir).toBe('rtl');
    expect(localization.subscribe).not.toHaveBeenCalled();
    expect(actionTypes).toEqual([]);

    store.dispatch({ type: 'SET_LANGUAGE', payload: { lang: 'en' } });
    fixture.detectChanges();
    expect(formElement()?.dir).toBe('ltr');
  });

  it('gives the widgets the item renderers and the dependencies of its config', () => {
    const initials = class {} as AngularItemRenderer<ItemRenderItemData>;
    const defaultRenderer = class {} as AngularItemRenderer<ItemRenderItemData>;
    const dependencies = { separator: '.' };
    const { store } = startStore();

    mountForm(store, { ...buildOtherConfig(), itemRenderers: { initials }, dependencies });

    expect(firstNameAdapter().getItemRenderer('initials', defaultRenderer)).toBe(initials);
    expect(firstNameAdapter().templateData().deps).toBe(dependencies);
  });

  it('draws the widgets again for another store, and leaves the first store as it is', () => {
    const first = startStore();
    const second = startStore({ formName: 'invoices', data: { firstName: 'Grace' } });
    mountForm(first.store);
    const inputOfFirstStore = firstNameInput();

    host.startedStore.set(second.store);
    fixture.detectChanges();

    expect(firstNameInput()?.value).toBe('Grace');
    expect(firstNameInput()).not.toBe(inputOfFirstStore);
    expect(formElement()?.id).toBe('invoices');
    expect(first.openSubscriptionCount()).toBe(0);
    expect(first.actionTypes).toEqual([]);
    expect(second.actionTypes).toEqual([]);
  });

  it('starts its own store from the config when the started store is taken away', () => {
    const { store, actionTypes, openSubscriptionCount } = startStore();
    const localization = identityTranslator('en');
    mountForm(store, { ...buildConfig(), formName: 'own', localization });
    firstNameAdapter().onValueChanged('Grace');
    actionTypes.length = 0;

    host.startedStore.set(undefined);
    fixture.detectChanges();

    expect(formElement()?.id).toBe('own');
    expect(firstNameInput()?.value).toBe('Ada');
    expect(openSubscriptionCount()).toBe(0);
    expect(actionTypes).toEqual([]);

    firstNameAdapter().onBlur();
    host.forms()[0].setData({ firstName: 'Barbara' });
    expect(host.forms()[0].getData()).toEqual({ firstName: 'Barbara' });
    expect(store.getState().data).toEqual({ firstName: 'Grace', lastName: 'Lovelace' });
    expect(actionTypes).toEqual([]);

    // The form listens to its translator again.
    localization.setLang('ar');
    fixture.detectChanges();
    expect(formElement()?.dir).toBe('rtl');
  });

  it('acts on the store with each of its methods', () => {
    const { store, actionTypes } = startStore();
    mountForm(store);
    const form = host.forms()[0];

    form.setData({ firstName: 'Grace', lastName: 'Hopper' });
    form.setMeta({ tier: 'paid' });
    form.setHealth({ status: 'ok' });
    form.replaceDefinition(formDefWithWidgetError);
    fixture.detectChanges();

    expect(actionTypes).toEqual(['SET_DATA', 'SET_META', 'SET_FORM_HEALTH', 'REPLACE_DEFINITION']);
    expect(store.getState().meta).toEqual({ tier: 'paid' });
    expect(form.getData()).toEqual({ firstName: 'Grace' });
    expect(firstNameInput()?.value).toBe('Grace');
  });

  it('acts on the store before its first change detection', () => {
    const { store, actionTypes } = startStore();
    const formFixture = TestBed.createComponent(FormCoreComponent);
    formFixture.componentRef.setInput('config', buildOtherConfig());
    formFixture.componentRef.setInput('validators', noopValidators);
    formFixture.componentRef.setInput('startedStore', store);
    const form = formFixture.componentInstance;

    expect(form.getData()).toEqual({ firstName: 'Ada', lastName: 'Lovelace' });
    form.setData({ firstName: 'Grace' });

    expect(form.getData()).toEqual({ firstName: 'Grace' });
    expect(store.getState().data).toEqual({ firstName: 'Grace' });
    formFixture.detectChanges();
    expect(actionTypes).toEqual(['SET_DATA']);
    formFixture.destroy();
  });

  it.each(['change', 'blur'] as const)(
    'takes no value and no blur of an input that goes away with the form, in its %s',
    async (eventName) => {
      const { store, actionTypes } = startStore();
      mountForm(store);
      const removal = leaveFirstNameDuringRemoval(
        page().querySelector('gui-core-form') as HTMLElement,
        eventName,
      );

      showForm(false);
      await nextTask();

      expect(removal.isDone).toBe(true);
      expect(actionTypes).toEqual([]);
      expect(store.getState().data).toEqual({ firstName: 'Ada', lastName: 'Lovelace' });
    },
  );

  it('takes no value that a widget sends after the form is gone, for example at the end of an upload', () => {
    const { store, actionTypes } = startStore();
    mountForm(store);
    const adapter = firstNameAdapter();

    showForm(false);
    adapter.onValueChanged('Late');

    expect(actionTypes).toEqual([]);
  });

  it('takes no value and no blur of an input that a new config replaces', async () => {
    const { store, actionTypes } = startStore();
    mountForm(store);
    const inputBefore = firstNameInput();
    const removal = leaveFirstNameDuringRemoval(formElement()?.firstElementChild as HTMLElement);

    // The form draws the widgets again for the same store.
    host.config.set(buildOtherConfig());
    fixture.detectChanges();
    await nextTask();

    expect(removal.isDone).toBe(true);
    expect(firstNameInput()).not.toBe(inputBefore);
    expect(actionTypes).toEqual([]);
    expect(firstNameInput()?.value).toBe('Ada');
  });

  it('marks an input as touched at once when the user leaves it', () => {
    const { store, actionTypes } = startStore({ formDef: formDefWithBlurEvent });
    mountForm(store);

    // The browser runs its microtasks before the widget gets the `blur` of a user, so the form does
    // not wait in this call.
    firstNameAdapter().onBlur();

    expect(actionTypes).toEqual(['ATTEMPT_VALIDATION']);
    expect(host.calls).toEqual(['nameLeft']);
  });

  it('takes the value and the blur of an input before a submit of the same script', () => {
    const { store, actionTypes } = startStore();
    mountForm(store);

    leaveFirstName();
    formElement()?.dispatchEvent(new Event('submit', { cancelable: true }));

    expect(host.submits).toEqual([{ firstName: 'Half', lastName: 'Lovelace' }]);
    expect(actionTypes.at(-1)).toBe('VALIDATE_ALL');
  });

  it('takes the value of an input before a call of the same script to a method of the form', async () => {
    const { store } = startStore();
    mountForm(store);
    const [form] = host.forms();

    leaveFirstName();
    expect(form.getData()).toEqual({ firstName: 'Half', lastName: 'Lovelace' });
    leaveFirstName();
    form.setData({ firstName: 'Grace' });
    await nextTask();

    expect(store.getState().data).toEqual({ firstName: 'Grace' });
  });

  it('sends the event of a blur that a script causes in the zone of Angular, which updates the page of an app with zone.js', async () => {
    TestBed.configureTestingModule({ providers: [provideZoneChangeDetection()] });
    mountForm(startStore({ formDef: formDefWithBlurEvent }).store);

    leaveFirstName();
    await nextTask();

    expect(host.calls).toEqual(['nameLeft']);
    expect(host.zonesOfEvents).toEqual([true]);
  });

  it('gives the calls that came before its first store to the store before the first call after it', () => {
    const { store, actionTypes } = startStore();
    const formFixture = TestBed.createComponent(FormCoreComponent);
    formFixture.componentRef.setInput('config', buildOtherConfig());
    formFixture.componentRef.setInput('validators', noopValidators);
    const form = formFixture.componentInstance;
    form.setData({ firstName: 'Grace' });

    formFixture.componentRef.setInput('startedStore', store);
    expect(form.getData()).toEqual({ firstName: 'Grace' });
    form.setData({ firstName: 'Barbara' });

    expect(actionTypes).toEqual(['SET_DATA', 'SET_DATA']);
    expect(store.getState().data).toEqual({ firstName: 'Barbara' });
    formFixture.detectChanges();
    expect(actionTypes).toEqual(['SET_DATA', 'SET_DATA']);
  });

  it('keeps a call after the started store is taken away for the start of its own store', () => {
    const { store, actionTypes } = startStore();
    const formFixture = TestBed.createComponent(FormCoreComponent);
    formFixture.componentRef.setInput('config', buildConfig());
    formFixture.componentRef.setInput('validators', noopValidators);
    formFixture.componentRef.setInput('startedStore', store);
    formFixture.detectChanges();
    const form = formFixture.componentInstance;

    formFixture.componentRef.setInput('startedStore', undefined);
    form.setData({ firstName: 'Barbara' });
    expect(form.getData()).toEqual({ firstName: 'Barbara' });
    formFixture.detectChanges();

    expect(actionTypes).toEqual([]);
    expect(form.getData()).toEqual({ firstName: 'Barbara' });
  });

  it('sends each blur at once and one time after the started store is taken away', async () => {
    const actionTypes: Action['type'][] = [];
    const recordActions: Middleware<State, Action> = () => (next) => (action) => {
      actionTypes.push(action.type);
      next(action);
    };
    mountForm(startStore().store, { ...buildConfig(), middlewares: [recordActions] });
    host.startedStore.set(undefined);
    fixture.detectChanges();
    actionTypes.length = 0;

    firstNameAdapter().onBlur();

    expect(actionTypes).toEqual(['ATTEMPT_VALIDATION']);
    await nextTask();
    expect(actionTypes).toEqual(['ATTEMPT_VALIDATION']);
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
    mountForm(store(), { ...buildOtherConfig(), formDef });

    page().querySelector<HTMLButtonElement>('[data-testid="submit"]')?.click();

    // No other task can run between the click and this line.
    expect(host.calls).toEqual(['saveClicked', 'submit']);
  });
});
