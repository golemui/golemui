import { CommonModule } from '@angular/common';
import {
  type AfterViewInit,
  Component,
  computed,
  inject,
  InjectionToken,
  input,
  output,
  type Provider,
  type Type,
  viewChild,
} from '@angular/core';
import {
  type FormEvent,
  type FormHealth,
  type FormInitConfig,
  type FormSubmitEvent,
  type WidgetErrors,
  type WithWidget,
} from '@golemui/core';
import {
  buildWidgetSetForm,
  cloneObject,
  type WidgetSetDefinition,
  type WidgetSetFormInitConfig,
} from '@golemui/core/internals';
import type { AppWidgetSet } from '../app/app-widget-set';
import { type WidgetErrorFallback } from '../widget-error-fallback/widget-error-fallback.component';
import { FormCoreComponent } from './form.component';

/**
 * An Angular widget set definition: the loaders resolve to Angular component
 * classes.
 */
export type AngularWidgetSet<
  TConfig extends WidgetSetFormInitConfig<any> = WidgetSetFormInitConfig,
> = WidgetSetDefinition<Type<WithWidget>, TConfig>;

/**
 * The widget set a {@link WidgetSetFormComponent} renders. Provided through
 * {@link provideWidgetSet}.
 */
export const GOLEMUI_WIDGET_SET = new InjectionToken<AngularWidgetSet<any>>('GOLEMUI_WIDGET_SET');

/**
 * Provides a widget set for {@link WidgetSetFormComponent} and for `WidgetSetAppComponent`. A widget
 * set package puts this in the providers of its preconfigured components
 * (the gui set's `gui-form` and `gui-app` are two examples). An application using the
 * generic component directly can also provide it at component, route, or
 * application level.
 *
 * @param widgetSet - The widget set's loaders, validator factory and default dependencies. For
 * `WidgetSetAppComponent`, also the parts of an app.
 */
export function provideWidgetSet(widgetSet: AngularWidgetSet<any> | AppWidgetSet): Provider {
  return { provide: GOLEMUI_WIDGET_SET, useValue: widgetSet };
}

/**
 * The form component bound to the widget set provided through
 * {@link provideWidgetSet}. It accepts the widget set's form config,
 * applies the shared merge precedence rules, and renders the core
 * {@link FormCoreComponent}.
 *
 * Widget set packages wrap this in a preconfigured component with a typed
 * `config` input. Angular components cannot be returned from a factory
 * function like the React, Vue, and Lit form components, so the widget set
 * arrives through dependency injection instead.
 */
@Component({
  imports: [CommonModule, FormCoreComponent],
  selector: 'gui-widget-set-form',
  templateUrl: './widget-set-form.component.html',
})
export class WidgetSetFormComponent implements AfterViewInit {
  config = input.required<WidgetSetFormInitConfig<any>>();
  autocomplete = input<string | undefined>(undefined);
  /** Wraps the form and renders the error UI for an errored FormHealth. Defaults to a red banner. */
  formHealthBoundary = input<Type<unknown> | undefined>(undefined);
  /**
   * The component that the form shows in the place of a widget with an error and no computed
   * values. Defaults to a red box with the type, the uid and the message.
   */
  widgetErrorFallback = input<WidgetErrorFallback | undefined>(undefined);

  private widgetSet = inject(GOLEMUI_WIDGET_SET);
  private coreForm = viewChild(FormCoreComponent);
  // The core form does not exist before the view, so the calls wait for it. The view child exists
  // before the first change detection binds its inputs, so every call waits for the view to be
  // ready, and they keep their order.
  private viewReady = false;
  // The calls before the view is ready, in call order.
  private callsBeforeView: Array<(form: FormCoreComponent) => void> = [];
  // The data of the last kept setData call. getData returns it before the view is ready.
  private dataBeforeView: Record<string, any> | undefined;

  protected bundle = computed(() => buildWidgetSetForm(this.widgetSet, this.config()));

  // The bundle is built with untyped loaders. This widget set's loaders
  // resolve to Angular components, so the config is an Angular init config.
  protected coreConfig = computed(
    () => this.bundle().initConfig as FormInitConfig<Type<WithWidget>>,
  );

  protected allValidators = computed(() => this.bundle().validators);

  formHealth = output<FormHealth>();
  formEvent = output<FormEvent>();
  formSubmit = output<FormSubmitEvent>();
  /** The errors of the single widgets: the report of the started form first, then each new report. */
  widgetErrors = output<WidgetErrors>();

  protected onCoreFormEvent(event: FormEvent): void {
    this.formEvent.emit(event);
  }

  protected onCoreFormSubmitEvent(event: FormSubmitEvent): void {
    this.formSubmit.emit(event);
  }

  ngAfterViewInit(): void {
    this.viewReady = true;
    const calls = this.callsBeforeView;
    this.callsBeforeView = [];
    this.dataBeforeView = undefined;
    const form = this.coreForm();
    if (form) {
      for (const call of calls) {
        call(form);
      }
    }
  }

  /**
   * Returns a copy of the form data, as a form event would carry it now: without the values of
   * hidden inputs. Before the form has started, it returns the data the form will start with.
   */
  getData(): Record<string, any> {
    const coreForm = this.coreForm();
    if (coreForm && this.viewReady) {
      return coreForm.getData();
    }
    return cloneObject(this.dataBeforeView ?? this.config().data ?? {});
  }

  setData(data: Record<string, any>): void {
    if (!this.passOrKeep((form) => form.setData(data))) {
      this.dataBeforeView = data;
    }
  }

  setMeta(meta: Record<string, any>): void {
    this.passOrKeep((form) => form.setMeta(meta));
  }

  /**
   * Sets the form health. An errored health shows the boundary, freezes the form and stops its
   * submit event until `{ status: 'ok' }`.
   */
  setHealth(health: FormHealth): void {
    this.passOrKeep((form) => form.setHealth(health));
  }

  /** Gives the form a new definition and keeps its data and what the user did. A widget with the same uid, type and path keeps its component. */
  replaceDefinition(formDef: WidgetSetFormInitConfig<any>['formDef']): void {
    this.passOrKeep((form) => form.replaceDefinition(formDef));
  }

  // Passes a call to the inner form once the view is ready, else keeps it for ngAfterViewInit.
  // Returns true when the call was passed.
  private passOrKeep(call: (form: FormCoreComponent) => void): boolean {
    const form = this.coreForm();
    if (form && this.viewReady) {
      call(form);
      return true;
    }
    this.callsBeforeView.push(call);
    return false;
  }
}
