import { Subject } from 'rxjs';
import { createFormStore, type FormStore } from '../form-store.js';
import { type FormStoreOptions } from '../form-store-options.js';
import { type ValidatorFn } from '../form-validator.js';
import { type FormWidget, type InputWidget, type On } from '../form-widget.js';
import { type I18nTranslator, identityTranslator } from '../i18n.js';
import { type ItemRenderer } from '../item-renderer.js';
import {
  type EventHandlerCallback,
  type EventName,
  type ExpressionFunctions,
  type FormEvent,
  type FormSubmitEvent,
  type ValidateOn,
} from '../shared.js';
import { type Action } from '../store/actions.js';
import { type Middleware, type State } from '../store/model.js';
import { isDevMode } from '../utils/dev-mode.js';
import { type ExpressionPolicy } from '../utils/check-expression.js';
import { queueBrowserMicrotask } from '../utils/browser-microtask.js';
import { pruneHiddenData } from '../utils/form.js';
import { getFormEventRow } from '../utils/repeater.js';
import { forgetPartsToOpen, showFirstWrongInput } from './layout-parts.js';
import { type WidgetLoaders, WidgetRegistry } from './widget-registry.js';

/** The part of a DOM element that tells if the form is on the page. */
type FormOnPage = { readonly isConnected: boolean };

// The browser reports an exception of a listener and calls the next listener.
const runAsListener = (call: () => void) => {
  try {
    call();
  } catch (error) {
    queueMicrotask(() => {
      throw error;
    });
  }
};

export class FormContext<ComponentType> {
  widgetRegistry = new WidgetRegistry<ComponentType>();
  store: FormStore = {} as FormStore;
  events$ = new Subject<FormEvent>();
  submit$ = new Subject<FormSubmitEvent>();
  itemRenderers: Record<string, ItemRenderer> = {};
  localization!: I18nTranslator;
  /**
   * Dependencies are any 3rd party service components may need internally.
   * e.g. a markdown parser for the Markdown component
   */
  dependencies: Record<string, unknown> = {};
  /**
   * The store of `useStore`. Undefined for a form that created its own store. The host still uses a
   * started store after the form is gone or shows another store.
   *
   * @internal
   */
  startedStore: FormStore | undefined;
  /**
   * How often `useStore` ran. Each run draws the widgets again, also for the same store. So a
   * widget that keeps the number of its start knows if the form replaced it.
   *
   * @internal
   */
  startedStoreRuns = 0;
  /**
   * True while the form is not on the page any more. The form component sets it.
   *
   * @internal
   */
  isFormGone = false;
  /**
   * Runs the calls of `runWaitingCalls`. The Angular form replaces it, to run them in its zone.
   *
   * @internal
   */
  runInZone: (runCalls: () => void) => void = (runCalls) => runCalls();
  private waiting: { form: FormOnPage; calls: (() => void)[] } | undefined;

  /**
   * The name of the form, which the widgets put in front of their DOM ids (see `toDomId`). Empty
   * until the store is initialized.
   */
  get formName(): string {
    return this.store.getState?.().formName ?? '';
  }

  initialize(
    widgetLoaders: WidgetLoaders<ComponentType>,
    middlewares: Middleware<State, Action>[] = [],
    validators: ValidatorFn<any>,
    validateOn: ValidateOn,
    itemRenderers: Record<string, ItemRenderer>,
    localization: I18nTranslator = identityTranslator(),
    dependencies: Record<string, unknown>,
    functions: ExpressionFunctions = {},
    expressionPolicy: ExpressionPolicy = 'warn',
    metaScopeRoots?: readonly string[],
    options?: FormStoreOptions,
  ) {
    this.localization = localization;
    this.dependencies = dependencies;
    this.widgetRegistry.setWidgetLoaders(widgetLoaders);
    this.itemRenderers = itemRenderers;
    this.store = createFormStore(
      middlewares,
      validators,
      validateOn,
      localization,
      functions,
      expressionPolicy,
      metaScopeRoots,
      options,
    );
    this.startedStore = undefined;
  }

  /**
   * Shows a form store that other code created and started, in the place of `initialize`, which
   * creates a new store. It sends no action, and the other code can still use the store after the
   * form is gone.
   *
   * The other code starts a store one time. The widgets are not drawn again for an `INITIALIZE` of
   * a store that a form shows. Two forms that show one store have the same DOM ids.
   *
   * @internal
   * @param store - The started store.
   * @param widgetLoaders - The loaders of the widgets, by widget type.
   * @param itemRenderers - The item renderers, by the name that a widget uses.
   * @param localization - The translator. It does not change the language of the store.
   * @param dependencies - The services that the widgets read.
   */
  useStore(
    store: FormStore,
    widgetLoaders: WidgetLoaders<ComponentType>,
    itemRenderers: Record<string, ItemRenderer> = {},
    localization: I18nTranslator = identityTranslator(),
    dependencies: Record<string, unknown> = {},
  ) {
    this.localization = localization;
    this.dependencies = dependencies;
    this.widgetRegistry.setWidgetLoaders(widgetLoaders);
    this.itemRenderers = itemRenderers;
    this.store = store;
    this.startedStore = store;
    this.startedStoreRuns += 1;
  }

  /**
   * Runs a call of an input widget, for example a new value or a blur.
   *
   * The host still uses a started store after the form is gone. So a widget of a form that is gone
   * changes nothing, and a call during an event that a script causes waits, see `inputEventStarts`.
   * A form with its own store runs each call at once.
   *
   * @internal
   * @param call - Changes the store and sends the event of the widget.
   */
  callFromWidget(call: () => void) {
    if (this.startedStore && this.waiting) {
      this.waiting.calls.push(call);
    } else if (!this.startedStore || !this.isFormGone) {
      call();
    }
  }

  /**
   * The form component calls this for each `change` and each `blur` inside the form, before the
   * widget gets the event.
   *
   * Chrome sends both events also when a script removes the input with the focus. The form does not
   * know yet that it goes away, and a widget can write a value then, for example a tag that is not
   * complete. The user did not leave the input, so the store must not change. When the user leaves
   * an input, the browser empties its microtasks before the widget gets the event. So nothing
   * waits then.
   *
   * @internal
   * @param form - An element of the form that is in the document while the form is on the page.
   */
  inputEventStarts(form: FormOnPage) {
    if (!this.startedStore || this.waiting) {
      return;
    }
    // Before the next line: when this throws, no call may wait.
    queueBrowserMicrotask(() => this.runWaitingCalls());
    this.waiting = { form, calls: [] };
  }

  /**
   * Runs the calls that wait for the end of a script, or drops them when the form is gone. A click,
   * a submit and each method of the form do this first, because a script can leave an input and
   * then do one of them.
   *
   * @internal
   */
  runWaitingCalls() {
    const { waiting } = this;
    this.waiting = undefined;
    if (waiting && waiting.calls.length > 0 && waiting.form.isConnected && !this.isFormGone) {
      this.runInZone(() => waiting.calls.forEach(runAsListener));
    }
  }

  emitEvent(eventType: keyof On<string>, widget: FormWidget<string>, detail?: any) {
    this.runWaitingCalls();
    // The `on` of a display has only `click`, so another name reads `undefined`.
    const on = widget.on as Record<string, EventName | undefined> | undefined;
    const currentStates = this.store.getState().currentStates;
    const matchedStates = currentStates.filter((currentState) => {
      return on?.[`${eventType}.${currentState}`] !== undefined;
    });

    // Once per event, not once per matched state: N matching handlers used to run N full
    // validate-and-derive passes for one change.
    this.attemptValidation(eventType, widget);

    // More than one event can be emitted if more than one currentstate matches
    if (matchedStates.length > 0) {
      matchedStates.forEach((currentState) => {
        const eventName = on?.[`${eventType}.${currentState}`];
        if (eventName) {
          this.events$.next(this.createFormEvent(eventName, widget, detail ?? undefined));
        }
      });
    } else {
      const eventName = on?.[eventType];
      if (eventName) {
        this.events$.next(this.createFormEvent(eventName, widget, detail));
      }
    }
  }

  private createFormEvent(name: EventName, widget: FormWidget<string>, detail: any): FormEvent {
    const { startedStore } = this;
    const state = this.store.getState();
    const row = getFormEventRow(state, widget.uid);
    return {
      name,
      data: pruneHiddenData(state),
      detail,
      widget: {
        uid: widget.uid,
        type: widget.type,
        // No `path` key for the widgets that have none (actions, layouts, displays).
        ...(widget.kind === 'input' ? { path: widget.path } : {}),
      },
      // No `row` key outside a repeater, so the events of other widgets keep their shape.
      ...(row !== undefined ? { row } : {}),
      callback: (action: EventHandlerCallback) => {
        // The host can call this after the form shows another store.
        (startedStore ?? this.store).dispatch(action);
      },
    };
  }

  /**
   * Returns the data a form event would carry now: a copy of the form data without the values of
   * hidden inputs.
   */
  getData(): Record<string, any> {
    this.runWaitingCalls();
    return pruneHiddenData(this.store.getState());
  }

  emitSubmitEvent() {
    this.runWaitingCalls();
    const { startedStore } = this;
    this.store.dispatch({
      type: 'VALIDATE_ALL',
    });

    const state = this.store.getState();
    // With no root widget the form has no definition that it can use, also when the host sets the
    // health to ok.
    const isStopped =
      state.formHealth.status !== 'ok' ||
      state.instances.root === undefined ||
      state.stoppedAtLimit === true;
    if (state.stoppedAtLimit === true && isDevMode()) {
      // The health is ok and no message shows at an input, so nothing else gives this reason.
      console.warn(
        '[GolemUI] The form sends no submit event, because all its expressions together passed a limit in the last computation. Do less work in the expressions, or give the form higher `limits`.',
      );
    }
    if (isStopped) {
      return;
    }
    if (state.isFormValid) {
      forgetPartsToOpen(state.formName);
      this.submit$.next({
        data: pruneHiddenData(state),
        callback: (action: EventHandlerCallback) => {
          // The host can call this after the form shows another store.
          (startedStore ?? this.store).dispatch(action);
        },
      });
    } else {
      const { store } = this;
      showFirstWrongInput(state, {
        currentState: () =>
          this.isFormGone || this.store !== store ? undefined : store.getState(),
        isTypeMissing: (type) => this.widgetRegistry.isMissing(type),
      });
    }
  }

  private attemptValidation(eventType: keyof On<string>, widget: FormWidget<string>) {
    // Some layouts (e.g. tabs that are clicked) emit events, but we don't trigger validation for them.
    if (widget.kind === 'layout') {
      return;
    }

    // A display holds no value, so none of its events validates.
    if (widget.kind === 'display') {
      return;
    }

    // A click on a submit button does not validate here. The form submit that follows the click
    // calls `emitSubmitEvent`, which validates once.
    if (eventType === 'change') {
      this.store.dispatch({
        type: 'ATTEMPT_VALIDATION',
        payload: {
          reason: 'change',
          path: (widget as InputWidget<any, string>).path,
          uid: widget.uid,
        },
      });
    }
  }
}
