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
import { pruneHiddenData } from '../utils/form.js';
import { getFormEventRow } from '../utils/repeater.js';
import { type WidgetLoaders, WidgetRegistry } from './widget-registry.js';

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
  }

  emitEvent(eventType: keyof On<string>, widget: FormWidget<string>, detail?: any) {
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
        this.store.dispatch(action);
      },
    };
  }

  /**
   * Returns the data a form event would carry now: a copy of the form data without the values of
   * hidden inputs.
   */
  getData(): Record<string, any> {
    return pruneHiddenData(this.store.getState());
  }

  emitSubmitEvent() {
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
    if (state.isFormValid && !isStopped) {
      this.submit$.next({
        data: pruneHiddenData(state),
        callback: (action: EventHandlerCallback) => {
          this.store.dispatch(action);
        },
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
