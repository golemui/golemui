import { CommonModule } from '@angular/common';
import { type AfterViewInit, Component, input, output, type Type, viewChild } from '@angular/core';
import {
  type AngularWidgetSet,
  provideWidgetSet,
  type WidgetErrorFallback,
  WidgetSetFormComponent,
} from '@golemui/angular';
import {
  type FormEvent,
  type FormHealth,
  type FormSubmitEvent,
  type WidgetErrors,
} from '@golemui/core';
import { cloneObject } from '@golemui/core/internals';
import { type GuiFormInitConfig } from '@golemui/gui-shared';
import { initValidators } from '@golemui/gui-validators';
import { widgetLoaders } from '../../widget.loaders';

// The gui widget set: loaders and validators. The generic WidgetSetFormComponent reads it
// through dependency injection and applies the shared merge precedence rules.
const guiWidgetSet: AngularWidgetSet<GuiFormInitConfig> = {
  widgetLoaders,
  validators: initValidators,
};

@Component({
  imports: [CommonModule, WidgetSetFormComponent],
  selector: 'gui-form',
  providers: [provideWidgetSet(guiWidgetSet)],
  templateUrl: './form.component.html',
})
export class FormComponent implements AfterViewInit {
  config = input.required<GuiFormInitConfig>();
  autocomplete = input<string | undefined>(undefined);
  /** Wraps the form and renders the error UI for an errored FormHealth. Defaults to a red banner. */
  formHealthBoundary = input<Type<unknown> | undefined>(undefined);
  /**
   * The component that the form shows in the place of a widget with an error and no computed
   * values. The form sets its inputs `error` and `widget`. Defaults to a red box with the type,
   * the uid and the message.
   */
  widgetErrorFallback = input<WidgetErrorFallback | undefined>(undefined);

  private innerForm = viewChild(WidgetSetFormComponent);
  // The inner form does not exist before the view, so the calls wait for it. The view child exists
  // before the first change detection binds its inputs, so every call waits for the view to be
  // ready, and they keep their order.
  private viewReady = false;
  // The calls before the view is ready, in call order.
  private callsBeforeView: Array<(form: WidgetSetFormComponent) => void> = [];
  // The data of the last kept setData call. getData returns it before the view is ready.
  private dataBeforeView: Record<string, any> | undefined;

  formHealth = output<FormHealth>();
  formEvent = output<FormEvent>();
  formSubmit = output<FormSubmitEvent>();
  /**
   * The errors of the single widgets: the report of the started form first, also when it is
   * empty, then each new report. Not sent during a server render.
   */
  widgetErrors = output<WidgetErrors>();

  ngAfterViewInit(): void {
    this.viewReady = true;
    const calls = this.callsBeforeView;
    this.callsBeforeView = [];
    this.dataBeforeView = undefined;
    const form = this.innerForm();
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
    const innerForm = this.innerForm();
    if (innerForm && this.viewReady) {
      return innerForm.getData();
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
  replaceDefinition(formDef: GuiFormInitConfig['formDef']): void {
    this.passOrKeep((form) => form.replaceDefinition(formDef));
  }

  // Passes a call to the inner form once the view is ready, else keeps it for ngAfterViewInit.
  // Returns true when the call was passed.
  private passOrKeep(call: (form: WidgetSetFormComponent) => void): boolean {
    const form = this.innerForm();
    if (form && this.viewReady) {
      call(form);
      return true;
    }
    this.callsBeforeView.push(call);
    return false;
  }
}
