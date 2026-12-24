import {
  type FormEvent,
  type FormHealth,
  type FormInitConfig,
  type FormSubmitEvent,
  type State,
  type ValidatorFn,
  type WidgetErrors,
  type WidgetLoaders,
  type WithWidget,
  formEventNames,
  formHealth,
  getDirectionFromLanguage,
  widgetErrors,
} from '@golemui/core';
import {
  cloneObject,
  createWidgetErrorLogger,
  type FormStore,
  hasSubmitAction,
  shortUUID,
  warnOfInnerFormSubmit,
} from '@golemui/core/internals';
import { provide } from '@lit/context';
import { html, LitElement, nothing, notEqual, type PropertyDeclaration } from 'lit';
import { property, state } from 'lit/decorators.js';
import { keyed } from 'lit/directives/keyed.js';
import { when } from 'lit/directives/when.js';
import { Subscription } from 'rxjs';
import { formContext, LitFormContext } from '../../context/form.context.js';
import { widgetErrorFallbackContext } from '../../context/widget-error-fallback.context.js';
import { safeDefine } from '@golemui/lit-utils';
import { unsubscribeAll } from '../../utils/subscriptions.js';
import '../widget/widget-element.js';
import type { WidgetErrorFallback } from '../widget/widget-error-fallback.js';
import { defaultFormHealthBoundary, type FormHealthBoundary } from './form-health-boundary.js';
import { type KeptFormCall, lastKeptData } from './kept-calls.js';

export class FormElement extends LitElement {
  @provide({ context: formContext })
  context = new LitFormContext();

  @property({ attribute: false }) config!: FormInitConfig<WithWidget>;
  @property({ attribute: false }) validators!: ValidatorFn<any>;
  @property({ type: String }) autocomplete: string | undefined = undefined;
  /** Wraps the form and renders the error UI for an errored {@link FormHealth}. Defaults to {@link defaultFormHealthBoundary} (a red banner). */
  @property({ attribute: false }) formHealthBoundary?: FormHealthBoundary;
  /**
   * Renders the content in the place of a widget that has an error and no computed values.
   * Defaults to a red box with the type, the uid and the error message of the widget.
   */
  @provide({ context: widgetErrorFallbackContext })
  @property({ attribute: false })
  widgetErrorFallback?: WidgetErrorFallback;
  /**
   * Renders a `div` with the `id` and the `dir` of the form in the place of the `<form>` when the
   * definition has no action with `actionType: 'submit'`. Without it, every definition gets a
   * `<form>`. In Lit it also stops the native `submit` event at the form.
   *
   * @internal
   */
  @property({ attribute: false }) formOnlyWithSubmit = false;
  /**
   * A form store that the host created and started. The form shows this store: it creates no store,
   * and it sends no action of its own when it starts or goes away. A widget can still report an
   * error of its value, or that it cannot be loaded. The calls of the methods below that came
   * before the first store go to this store. Of the `config`, the form reads only `widgetLoaders`,
   * `itemRenderers`, `localization` and `dependencies`. The form name and the language come from
   * the store.
   *
   * @internal
   */
  @property({ attribute: false }) startedStore?: FormStore;

  @state() direction: 'ltr' | 'rtl' = 'ltr';
  @state() health: FormHealth = { status: 'ok' };

  // Tracks the current form state for rendering. Not a @state() to avoid
  // re-rendering on every store emission - we call requestUpdate() explicitly
  // only when needed (on store subscription setup).
  private formState: State | undefined;

  // The subscriptions to the store, replaced at each start. They stay open while the element is
  // detached, so a moved form still follows its store. Only this element holds the store, so a
  // removed form and its store are garbage collected together. The host holds a started store, so
  // the subscriptions to it end when the element is detached. A server render detaches no element,
  // so there they stay on the store.
  private storeSubs = new Subscription();
  // The last health and the last report that the element sent for the current store. A form that
  // moves in the document subscribes to a started store again, and sends only what changed.
  private sentHealth: FormHealth | undefined;
  private sentWidgetErrors: WidgetErrors | undefined;
  // Lit still updates a detached element, so a new config can arrive while it is detached.
  private detached = false;
  // Keys the widget tree. Every initialization bumps it, so the whole tree is destroyed
  // and recreated and every widget subscribes to the store INITIALIZE ran on.
  private storeGeneration = 0;
  // Subscriptions stable for the element lifetime.
  private eventSub: Subscription[] = [];
  private unsubscribeI18n: () => void = () => undefined;
  private readonly _defaultFormName = shortUUID();
  // The root layout that `definitionHasSubmit` was computed for. The render runs at each change of
  // the store, and the root layout changes only with a new definition.
  private checkedRoot: State['formDef']['form'] | undefined;
  private definitionHasSubmit = false;
  // False before the first initialization, and from the start of each initialization until the
  // calls kept for it were dispatched. The calls in that time wait in `callsBeforeStart`.
  private started = false;
  // True from a new config, validators or started store until the next update. The form starts with
  // the new value only in that update, so a call in that time belongs to the new form and waits
  // too. A call to a started store never waits.
  private newConfigOrValidatorsWaits = false;
  // The calls that wait for the start, in call order. The order matters: a new definition removes
  // the values of the inputs that it does not have, so a `setData` after it keeps them.
  private callsBeforeStart: KeptFormCall[] = [];
  // True during a start, from its first dispatch until the kept calls were dispatched. The store
  // has the result of the calls that it got, so `getData` reads the store and the calls that are
  // still kept.
  private startDispatches = false;
  // True after a start that threw. The exception leaves `willUpdate`, so Lit skips the render, and
  // the widgets of the old store stay in the form, where they ignore every call.
  private startThrew = false;

  static FORM_SUBMIT_EVENT = formEventNames.submit;
  static FORM_HEALTH_EVENT = formEventNames.health;
  static FORM_EVENT = formEventNames.event;
  static WIDGET_ERRORS_EVENT = formEventNames.widgetErrors;

  override connectedCallback() {
    super.connectedCallback();
    this.classList.add('gui-form');
    this.addEventListener('submit', this.onInnerFormSubmit, { capture: true });
    this.addEventListener('change', this.onInnerInputEvent, { capture: true });
    this.addEventListener('blur', this.onInnerInputEvent, { capture: true });
    this.configureLongLivedEvents();
    this.detached = false;
    this.context.isFormGone = false;
    if (this.context.startedStore) {
      // The next update shows another store. Then the host gets nothing of this one any more.
      if (this.showsStoreOfProperty() || !this.config) {
        this.subscribeToStartedStore();
      }
    } else if (this.storeGeneration > 0) {
      this.subscribeToLanguage();
      // The language listener was closed while the element was detached.
      const lang = this.context.localization.lang;
      if (this.context.store.getState().lang !== lang) {
        this.applyLanguage(lang);
      }
    }
  }

  /**
   * Stable events subscriptions.
   * ( Stable events are those that survive store replacements )
   */
  private configureLongLivedEvents() {
    this.eventSub.push(
      this.context.events$.subscribe((event) =>
        this.dispatchEvent(
          new CustomEvent<FormEvent>(FormElement.FORM_EVENT, { detail: event, bubbles: true }),
        ),
      ),
    );

    this.eventSub.push(
      this.context.submit$.subscribe((event) =>
        this.dispatchEvent(
          new CustomEvent<FormSubmitEvent>(FormElement.FORM_SUBMIT_EVENT, {
            detail: event,
            bubbles: true,
          }),
        ),
      ),
    );
  }

  // Runs before render (not in updated()) so a server render, which never reaches
  // updated(), computes the form in the same pass. On the client the first render
  // then shows the form instead of the loading fallback.
  override willUpdate(changed: Map<string, unknown>) {
    super.willUpdate(changed);
    this.newConfigOrValidatorsWaits = false;
    try {
      const hasNewStart =
        changed.has('config') || changed.has('validators') || changed.has('startedStore');
      if (hasNewStart && this.config) {
        this._reinitialize(this.config);
      } else if (this.started) {
        // No new start, for example after `config = undefined`. The calls belong to the form there.
        this.dispatchCallsBeforeStart();
      }
    } finally {
      // A listener of the host can assign a config during the start. Lit starts no update for a
      // change in willUpdate, so the field must not stay true.
      this.newConfigOrValidatorsWaits = false;
    }
  }

  // Lit calls this from the property setter, with the change check of the property.
  override requestUpdate(
    name?: PropertyKey,
    oldValue?: unknown,
    options?: PropertyDeclaration,
    useNewValue?: boolean,
    newValue?: unknown,
  ): void {
    super.requestUpdate(name, oldValue, options, useNewValue, newValue);
    if (name !== 'config' && name !== 'validators' && name !== 'startedStore') {
      return;
    }
    const value = useNewValue ? newValue : this[name];
    if (!(options?.hasChanged ?? notEqual)(value, oldValue)) {
      return;
    }
    // On a form that has started before, a config or a started store that replaces a waiting start
    // before the update: the waiting one never starts, so the calls kept for it are dropped. A form
    // that has never started keeps every call for its first start. An undefined config starts
    // nothing, so willUpdate gives the calls to the form there.
    const startedBefore = this.storeGeneration > 0;
    if (name !== 'validators' && value && this.newConfigOrValidatorsWaits && startedBefore) {
      this.callsBeforeStart = [];
    }
    this.newConfigOrValidatorsWaits = true;
  }

  // Lit accepts a new update only after the failed one has ended. That update renders the widgets
  // of the new store and does not start the form again, because the config did not change.
  protected override performUpdate() {
    try {
      super.performUpdate();
    } finally {
      if (this.startThrew) {
        this.startThrew = false;
        this.requestUpdate();
      }
    }
    // A listener of the host can set another store during the start of this one. Lit starts no
    // update for a change in willUpdate.
    if (this.config && !this.showsStoreOfProperty()) {
      this.requestUpdate('startedStore', this.context.startedStore);
    }
  }

  private showsStoreOfProperty(): boolean {
    return this.startedStore === this.context.startedStore;
  }

  private _reinitialize(c: FormInitConfig<WithWidget>) {
    this.started = false;
    // Tear down subscriptions tied to the previous store instance.
    this.unsubscribeI18n();
    this.unsubscribeFromStore();
    this.sentHealth = undefined;
    this.sentWidgetErrors = undefined;
    this.storeGeneration += 1;

    if (this.startedStore) {
      this.showStartedStore(c, this.startedStore);
      return;
    }

    this.context.initialize(
      c.widgetLoaders as WidgetLoaders<WithWidget>,
      c.middlewares ?? [],
      this.validators,
      c.validateOn ?? 'eager',
      c.itemRenderers ?? {},
      c.localization,
      c.dependencies ?? {},
      c.functions ?? {},
      c.expressionPolicy ?? 'warn',
      c.metaScopeRoots,
    );

    this.direction = getDirectionFromLanguage(this.context.localization.lang);

    this.storeSubs.add(
      this.context.store.state$.subscribe((s) => {
        this.formState = s;
        this.requestUpdate();
      }),
    );

    try {
      this.startDispatches = true;
      this.context.store.dispatch({
        type: 'INITIALIZE',
        payload: { formName: c.formName ?? this._defaultFormName, formDef: c.formDef },
      });
      // The `setData` and `setMeta` calls before any other kept call give the data and the meta
      // that the form starts with. The other calls wait for the health subscription below.
      let data = c.data ?? {};
      let meta = c.meta ?? {};
      while (this.callsBeforeStart.length > 0) {
        const call = this.callsBeforeStart[0];
        if (call.type === 'SET_DATA') {
          data = call.payload.data;
        } else if (call.type === 'SET_META') {
          meta = call.payload.meta;
        } else {
          break;
        }
        this.callsBeforeStart.shift();
      }
      this.context.store.dispatch({ type: 'SET_DATA', payload: { data } });
      this.context.store.dispatch({ type: 'SET_META', payload: { meta } });
    } catch (error) {
      this.startThrew = true;
      throw error;
    } finally {
      // Also after an exception of a middleware, so that the later calls are applied.
      // The store sends its current health on subscribe, and the first event must be the health
      // of the started form: ok or the definition error.
      this.subscribeToHealth();
      this.subscribeToWidgetErrors();

      this.dispatchCallsBeforeStart();
    }

    // A detached element subscribes in connectedCallback.
    if (!this.detached) {
      this.subscribeToLanguage();
    }
  }

  private showStartedStore(config: FormInitConfig<WithWidget>, startedStore: FormStore) {
    this.context.useStore(
      startedStore,
      config.widgetLoaders as WidgetLoaders<WithWidget>,
      config.itemRenderers ?? {},
      config.localization,
      config.dependencies ?? {},
    );
    if (this.detached) {
      // A detached element keeps no subscription to the store. `connectedCallback` subscribes.
      this.showState(startedStore.getState());
    } else {
      this.subscribeToStartedStore();
    }
    this.dispatchCallsBeforeStart();
  }

  private subscribeToStartedStore() {
    const { storeSubs } = this;
    this.storeSubs.add(
      this.context.store.state$.subscribe((storeState) => this.showState(storeState)),
    );
    this.subscribeToHealth();
    // A listener of the health can remove the form, which closes the subscriptions.
    if (!storeSubs.closed) {
      this.subscribeToWidgetErrors();
    }
  }

  private showState(storeState: State) {
    this.formState = storeState;
    this.direction = getDirectionFromLanguage(storeState.lang);
    this.requestUpdate();
  }

  private unsubscribeFromStore() {
    this.storeSubs.unsubscribe();
    this.storeSubs = new Subscription();
  }

  // The subscription sends the first health before `add` gets it. When a listener of the host
  // removes the form then, `add` ends the subscription.
  private subscribeToHealth() {
    this.storeSubs.add(
      formHealth(this.context.store.state$).subscribe((health) => {
        if (isSameHealth(health, this.sentHealth)) {
          return;
        }
        this.sentHealth = health;
        this.health = health;
        // A code from 1000 in a started store is an error that the host of the store set itself.
        const isErrorOfHost =
          this.startedStore !== undefined && health.status === 'errored' && health.code >= 1000;
        if (health.status === 'errored' && !isErrorOfHost) {
          console.error('GolemUI form failed to initialize:', health.message);
        }
        this.dispatchEvent(
          new CustomEvent<FormHealth>(FormElement.FORM_HEALTH_EVENT, {
            detail: health,
            bubbles: true,
          }),
        );
      }),
    );
  }

  // The report of the started form first, also when it is empty, then each new report. A server
  // render has no listener, so it sends nothing and writes nothing to the console.
  private subscribeToWidgetErrors() {
    if (typeof document === 'undefined') {
      return;
    }
    const logWidgetErrors = createWidgetErrorLogger(this.context.store);
    this.storeSubs.add(
      widgetErrors(this.context.store.state$).subscribe((report) => {
        if (report === this.sentWidgetErrors) {
          return;
        }
        this.sentWidgetErrors = report;
        logWidgetErrors(report);
        this.dispatchEvent(
          new CustomEvent<WidgetErrors>(FormElement.WIDGET_ERRORS_EVENT, {
            detail: report,
            bubbles: true,
          }),
        );
      }),
    );
  }

  // Runs after the first health event, so a kept call never comes before that event. The form
  // counts as not started during the loop, so a call that a host listener makes during a dispatch
  // joins the end of the list, and the loop dispatches it in call order.
  private dispatchCallsBeforeStart() {
    this.startDispatches = true;
    try {
      while (this.callsBeforeStart.length > 0) {
        const call = this.callsBeforeStart.shift() as KeptFormCall;
        this.context.store.dispatch(call);
      }
    } finally {
      // Also after a dispatch that throws, or every later call would be kept and never dispatched.
      this.callsBeforeStart = [];
      this.startDispatches = false;
      this.started = true;
    }
  }

  // A call before the start, or before the start of a new config, waits for it. A started store
  // needs no start of this form, so it gets the calls that still wait and then this call.
  private dispatchOrKeep(call: KeptFormCall) {
    this.context.runWaitingCalls();
    if (this.startedStore) {
      const calls = [...this.callsBeforeStart, call];
      this.callsBeforeStart = [];
      calls.forEach((waitingCall) => this.startedStore?.dispatch(waitingCall));
      return;
    }
    if (!this.started || this.newConfigOrValidatorsWaits) {
      this.callsBeforeStart.push(call);
      return;
    }
    this.context.store.dispatch(call);
  }

  private subscribeToLanguage() {
    this.unsubscribeI18n = this.context.localization.subscribe((lang) => this.applyLanguage(lang));
  }

  private applyLanguage(lang: string) {
    this.direction = getDirectionFromLanguage(lang);
    this.context.store.dispatch({ type: 'SET_LANGUAGE', payload: { lang } });
  }

  override createRenderRoot() {
    return this;
  }

  override render() {
    const ready = this.formState?.formDef && this.context.widgetRegistry.ready;
    const formName = this.currentFormName();
    const isErrored = this.health.status === 'errored';

    // Always render the form inside the boundary so a recovered health clears the error in place.
    const widgets = this.renderWidgets(ready, isErrored);
    const formElement = html`
      <form
        id=${formName}
        novalidate
        dir=${this.direction}
        autocomplete=${this.autocomplete || nothing}
        @submit=${this.onFormSubmit}
      >
        ${widgets}
      </form>
    `;
    const form = this.rendersForm()
      ? formElement
      : html`<div id=${formName} dir=${this.direction}>${widgets}</div>`;

    const boundary = this.formHealthBoundary ?? defaultFormHealthBoundary;
    return boundary({ health: this.health, form });
  }

  private currentFormName(): string {
    return this.context.startedStore
      ? this.context.formName
      : (this.config?.formName ?? this._defaultFormName);
  }

  private renderWidgets(ready: unknown, isErrored: boolean) {
    return when(
      ready,
      () =>
        keyed(
          this.storeGeneration,
          html` <gui-widget .widget=${this.formState?.formDef.form}></gui-widget>`,
        ),
      () => (isErrored ? nothing : html` <div>Loading form...</div>`),
    );
  }

  // The definition decides, so the element stays while the user changes the data.
  private rendersForm(): boolean {
    if (!this.formOnlyWithSubmit) {
      return true;
    }
    const root = this.formState?.formDef.form;
    if (root !== this.checkedRoot) {
      this.checkedRoot = root;
      this.definitionHasSubmit = root !== undefined && hasSubmitAction(root);
    }
    return this.definitionHasSubmit;
  }

  private onFormSubmit(event: SubmitEvent) {
    event.preventDefault();
    if (this.formOnlyWithSubmit) {
      // The form is a part of a running app. An element around the app must not take it for its own
      // submit.
      event.stopPropagation();
    }
    this.context.emitSubmitEvent();
  }

  // The browser stops the submit of a `<form>` inside the form at the form, so `onFormSubmit` never
  // gets it. Only a capture listener sees it. HTML does not allow a form inside a form.
  private readonly onInnerFormSubmit = (event: Event) => {
    const ownForm = this.rendersForm() ? this.querySelector('form') : null;
    const target = event.target as Node | null;
    if (ownForm && target !== ownForm && ownForm.contains(target)) {
      warnOfInnerFormSubmit(this.currentFormName(), target);
    }
  };

  private readonly onInnerInputEvent = () => this.context.inputEventStarts(this);

  /**
   * Returns a copy of the form data, as a form event would carry it now: without the values of
   * hidden inputs. Before the form has started, it returns the data the form will start with.
   */
  getData(): Record<string, any> {
    this.context.runWaitingCalls();
    if (this.startedStore) {
      const keptData = lastKeptData(this.callsBeforeStart);
      if (keptData) {
        return cloneObject(keptData);
      }
      // The form context gets a new started store only in the next update.
      const context = new LitFormContext();
      context.store = this.startedStore;
      return context.getData();
    }
    const waitsForStart = !this.started || this.newConfigOrValidatorsWaits;
    // An undefined config starts nothing, so a form that has started before keeps its data.
    const keepsTheFormThere = this.storeGeneration > 0 && !this.config;
    if (waitsForStart && !keepsTheFormThere) {
      const keptData = lastKeptData(this.callsBeforeStart);
      if (keptData) {
        return cloneObject(keptData);
      }
      // During the start, the store has the result of the calls that it got, also a removal.
      if (this.startDispatches) {
        return this.context.getData();
      }
      return cloneObject(this.config?.data ?? {});
    }
    return this.context.getData();
  }

  setData(data: Record<string, any>): void {
    this.dispatchOrKeep({ type: 'SET_DATA', payload: { data } });
  }

  setMeta(meta: Record<string, any>): void {
    this.dispatchOrKeep({ type: 'SET_META', payload: { meta } });
  }

  /**
   * Sets the health of the form. An errored health with a code outside the core's own derive
   * errors freezes the form, stops its submit event and shows the {@link formHealthBoundary} until
   * a call with `{ status: 'ok' }` clears it. The form dispatches `formHealth` as for any other
   * change of health.
   *
   * @param health - The new health. Codes below 1000 belong to the core.
   */
  setHealth(health: FormHealth): void {
    this.dispatchOrKeep({ type: 'SET_FORM_HEALTH', payload: { formHealth: health } });
  }

  /** Gives the form a new definition and keeps its data and what the user did. A widget with the same uid, type and path keeps its element. */
  replaceDefinition(formDef: FormInitConfig<WithWidget>['formDef']): void {
    this.dispatchOrKeep({ type: 'REPLACE_DEFINITION', payload: { formDef } });
  }

  override disconnectedCallback() {
    super.disconnectedCallback();
    this.detached = true;
    this.removeEventListener('submit', this.onInnerFormSubmit, { capture: true });
    this.removeEventListener('change', this.onInnerInputEvent, { capture: true });
    this.removeEventListener('blur', this.onInnerInputEvent, { capture: true });
    // `connectedCallback` refills the array on a reconnect, so it must be emptied here.
    unsubscribeAll(this.eventSub);
    // The translator belongs to the app, so its listener would keep a removed form in memory.
    this.unsubscribeI18n();
    this.context.isFormGone = true;
    if (this.context.startedStore) {
      this.unsubscribeFromStore();
    }
  }
}

function isSameHealth(health: FormHealth, sent: FormHealth | undefined): boolean {
  if (health.status === 'errored' && sent?.status === 'errored') {
    return health.message === sent.message && health.code === sent.code;
  }
  return health.status === sent?.status;
}

safeDefine('gui-core-form', FormElement);
