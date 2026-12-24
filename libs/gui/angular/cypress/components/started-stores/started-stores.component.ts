import { Component, computed, input, output, type Type, viewChildren } from '@angular/core';
import { FormCoreComponent, type WidgetErrorFallback } from '@golemui/angular';
import {
  type FormEvent,
  type FormHealth,
  type FormInitConfig,
  type FormSubmitEvent,
  type WidgetErrors,
  type WithWidget,
} from '@golemui/core';
import { buildWidgetSetForm, type FormStore } from '@golemui/core/internals';
import { type GuiFormInitConfig } from '@golemui/gui-shared';
import { initValidators } from '@golemui/gui-validators';
import { widgetLoaders } from '../../../src/lib/widget.loaders';

/**
 * One core form component for each started store, with the widgets of the gui widget set. The mount
 * uses it for `MountOptions.startedStore`.
 */
@Component({
  imports: [FormCoreComponent],
  selector: 'gui-test-started-stores',
  template: `@for (store of stores(); track $index) {
    <gui-core-form
      [config]="coreConfig()"
      [validators]="bundle().validators"
      [startedStore]="store"
      [autocomplete]="autocomplete()"
      [widgetErrorFallback]="widgetErrorFallback()"
      (formHealth)="formHealth.emit($event)"
      (widgetErrors)="widgetErrors.emit($event)"
      (formEvent)="formEvent.emit($event)"
      (formSubmit)="formSubmit.emit($event)"
    ></gui-core-form>
  }`,
})
export class StartedStoresComponent {
  config = input.required<GuiFormInitConfig>();
  stores = input.required<FormStore[]>();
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

  private coreForms = viewChildren(FormCoreComponent);

  /** The form of the first store. */
  firstForm(): FormCoreComponent {
    return this.coreForms()[0];
  }
}
