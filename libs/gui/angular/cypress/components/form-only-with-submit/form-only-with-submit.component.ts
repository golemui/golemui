import { Component, computed, input, output, type Type, viewChild } from '@angular/core';
import { FormCoreComponent, type WidgetErrorFallback } from '@golemui/angular';
import {
  type FormEvent,
  type FormHealth,
  type FormInitConfig,
  type FormSubmitEvent,
  type WidgetErrors,
  type WithWidget,
} from '@golemui/core';
import { buildWidgetSetForm } from '@golemui/core/internals';
import { type GuiFormInitConfig } from '@golemui/gui-shared';
import { initValidators } from '@golemui/gui-validators';
import { widgetLoaders } from '../../../src/lib/widget.loaders';

/**
 * The core form component with the widgets and the validators of the gui widget set, and with its
 * internal switch `formOnlyWithSubmit` on. The mount uses it for `MountOptions.formOnlyWithSubmit`.
 */
@Component({
  imports: [FormCoreComponent],
  selector: 'gui-test-form-only-with-submit',
  template: `<gui-core-form
    [config]="coreConfig()"
    [validators]="bundle().validators"
    [autocomplete]="autocomplete()"
    [widgetErrorFallback]="widgetErrorFallback()"
    [formOnlyWithSubmit]="true"
    (formHealth)="formHealth.emit($event)"
    (widgetErrors)="widgetErrors.emit($event)"
    (formEvent)="formEvent.emit($event)"
    (formSubmit)="formSubmit.emit($event)"
  ></gui-core-form>`,
})
export class FormOnlyWithSubmitComponent {
  config = input.required<GuiFormInitConfig>();
  autocomplete = input<string | undefined>(undefined);
  widgetErrorFallback = input<WidgetErrorFallback | undefined>(undefined);

  formHealth = output<FormHealth>();
  formEvent = output<FormEvent>();
  formSubmit = output<FormSubmitEvent>();
  widgetErrors = output<WidgetErrors>();

  protected bundle = computed(() =>
    buildWidgetSetForm({ widgetLoaders, validators: initValidators }, this.config()),
  );
  protected coreConfig = computed(
    () => this.bundle().initConfig as FormInitConfig<Type<WithWidget>>,
  );

  private coreForm = viewChild.required(FormCoreComponent);

  getData(): Record<string, any> {
    return this.coreForm().getData();
  }

  setData(data: Record<string, any>): void {
    this.coreForm().setData(data);
  }

  setMeta(meta: Record<string, any>): void {
    this.coreForm().setMeta(meta);
  }

  setHealth(health: FormHealth): void {
    this.coreForm().setHealth(health);
  }

  replaceDefinition(formDef: GuiFormInitConfig['formDef']): void {
    this.coreForm().replaceDefinition(formDef);
  }
}
