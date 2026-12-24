import { CommonModule } from '@angular/common';
import { EventEmitter, provideZoneChangeDetection, type Type } from '@angular/core';
import { FormCoreComponent } from '@golemui/angular';
import {
  type FormEvent,
  type FormHealth,
  type FormSubmitEvent,
  preloadFormWidgets,
  type WidgetErrors,
  type WidgetLoaders,
  type WithWidget,
} from '@golemui/core';
import { type Dependencies, type GuiFormInitConfig } from '@golemui/gui-shared';
import { afterTwoFrames, type MountOptions } from '@golemui/ui-testing';
import { createOutputSpy, mount } from 'cypress/angular';
import { FormComponent } from '../../src/lib/components/form/form.component';
import { widgetLoaders } from '../../src/lib/widget.loaders';
import { CustomItemRendererComponent } from '../components/custom-item-renderer/custom-item-renderer.component';
import { CustomWidgetErrorFallbackComponent } from '../components/custom-widget-error-fallback/custom-widget-error-fallback.component';
import { FormOnlyWithSubmitComponent } from '../components/form-only-with-submit/form-only-with-submit.component';
import { StartedStoresComponent } from '../components/started-stores/started-stores.component';

export const mountFramework = (options: MountOptions) => {
  const customWidgetLoaders: WidgetLoaders<Type<WithWidget>> = options.withCustomComponent
    ? {
        'app-heading': async () =>
          (await import('../components/heading/heading.component')).HeadingComponent,
        'app-customDate': async () =>
          (await import('../components/custom-date/custom-date.component')).CustomdateComponent,
        'app-customLayout': async () =>
          (await import('../components/custom-layout/custom-layout.component'))
            .CustomLayoutComponent,
        'app-customAction': async () =>
          (await import('../components/custom-action/custom-action.component'))
            .CustomActionComponent,
      }
    : {};

  let formEventOutput;
  if (options.formEvent) {
    const emitter = new EventEmitter<FormEvent>();
    emitter.subscribe((e) => options.formEvent!(e));
    formEventOutput = emitter;
  } else {
    formEventOutput = createOutputSpy('formEvent');
  }

  let formHealthOutput;
  if (options.formHealth) {
    const emitter = new EventEmitter<FormHealth>();
    emitter.subscribe((e) => options.formHealth!(e));
    formHealthOutput = emitter;
  } else {
    formHealthOutput = createOutputSpy('formHealth');
  }

  let widgetErrorsOutput;
  const onWidgetErrors = options.widgetErrors;
  if (onWidgetErrors) {
    const emitter = new EventEmitter<WidgetErrors>();
    emitter.subscribe((report) => onWidgetErrors(report));
    widgetErrorsOutput = emitter;
  } else {
    widgetErrorsOutput = createOutputSpy('widgetErrors');
  }

  const widgetErrorFallback = options.withCustomWidgetErrorFallback
    ? CustomWidgetErrorFallbackComponent
    : undefined;

  let formSubmitOutput;
  if (options.formSubmit) {
    const emitter = new EventEmitter<FormSubmitEvent>();
    emitter.subscribe((e) => options.formSubmit!(e));
    formSubmitOutput = emitter;
  } else {
    formSubmitOutput = createOutputSpy('formSubmit');
  }

  const config: GuiFormInitConfig = {
    formDef: options.formDef,
    data: options.data,
    meta: options.meta,
    customWidgetLoaders,
    middlewares: options.middlewares ?? [],
    customValidators: options.validators,
    validateOn: options.validateOn ?? 'eager',
    localization: options.localization,
    // The conformance MountOptions declare the open dependency record. The gui suites pass gui dependencies.
    dependencies: options.dependencies as Dependencies | undefined,
    functions: options.functions,
    formName: options.formName,
    itemRenderers: options.withCustomItemRenderer
      ? { custom: CustomItemRendererComponent }
      : undefined,
  };

  if (options.preloadWidgets) {
    // The same loader references as the form, because the loaded components are stored by loader.
    cy.then(() =>
      preloadFormWidgets({ widgetLoaders: { ...widgetLoaders, ...customWidgetLoaders } }),
    );
  }

  if (options.extraForms?.length) {
    // Several forms side by side, from a host template. `onFormReady` is not supported here.
    mount(
      `<gui-form [config]="config" [autocomplete]="autocomplete"
          [widgetErrorFallback]="widgetErrorFallback" (formEvent)="formEvent.emit($event)"
          (formHealth)="formHealth.emit($event)" (widgetErrors)="widgetErrors.emit($event)"
          (formSubmit)="formSubmit.emit($event)"></gui-form>
        @for (extra of extraForms; track $index) {
          <gui-form [config]="extra.config" [autocomplete]="autocomplete"
            [widgetErrorFallback]="widgetErrorFallback" (formEvent)="formEvent.emit($event)"
            (formHealth)="formHealth.emit($event)" (widgetErrors)="widgetErrors.emit($event)"
            (formSubmit)="extra.formSubmit?.($event)"></gui-form>
        }`,
      {
        imports: [CommonModule, FormComponent],
        providers: [provideZoneChangeDetection()],
        componentProperties: {
          config,
          autocomplete: options.autocomplete,
          widgetErrorFallback,
          formHealth: formHealthOutput,
          widgetErrors: widgetErrorsOutput,
          formEvent: formEventOutput,
          formSubmit: formSubmitOutput,
          extraForms: options.extraForms.map((extra) => ({
            config: { ...config, formName: extra.formName },
            formSubmit: extra.formSubmit,
          })),
        },
      },
    );
    return;
  }

  if (options.startedStore) {
    mount(StartedStoresComponent, {
      providers: [provideZoneChangeDetection()],
      componentProperties: {
        config,
        stores: [options.startedStore],
        autocomplete: options.autocomplete,
        widgetErrorFallback,
        formHealth: formHealthOutput,
        widgetErrors: widgetErrorsOutput,
        formEvent: formEventOutput,
        formSubmit: formSubmitOutput,
      },
    }).then(({ fixture }) => {
      // The second run starts the form, as below.
      fixture.detectChanges();
      const coreForm = () => fixture.componentRef.instance.firstForm();
      options.onFormReady?.({
        getData: () => coreForm().getData(),
        setData: (data) => coreForm().setData(data),
        setMeta: (meta) => coreForm().setMeta(meta),
        setHealth: (health) => coreForm().setHealth(health),
        replaceDefinition: (formDef) => coreForm().replaceDefinition(formDef),
        setConfig: () => {
          throw new Error('setConfig is not supported with startedStore');
        },
        rerender: () => {
          fixture.detectChanges();
          fixture.detectChanges();
          return afterTwoFrames();
        },
        showStores: (stores) => {
          fixture.componentRef.setInput('stores', stores);
          fixture.detectChanges();
          fixture.detectChanges();
        },
      });
    });
    return;
  }

  // Both components have the same inputs, outputs and handle methods.
  const component: Type<FormComponent | FormOnlyWithSubmitComponent> = options.formOnlyWithSubmit
    ? FormOnlyWithSubmitComponent
    : FormComponent;
  mount(component, {
    imports: [CommonModule, FormCoreComponent],
    providers: [provideZoneChangeDetection()],
    componentProperties: {
      config,
      autocomplete: options.autocomplete,
      widgetErrorFallback,
      formHealth: formHealthOutput,
      widgetErrors: widgetErrorsOutput,
      formEvent: formEventOutput,
      formSubmit: formSubmitOutput,
    },
  }).then(({ fixture }) => {
    // toObservable()'s internal effect is scheduled, not run, during the first detectChanges() call
    // made by mount(). A second call flushes it so config$ emits and the store is initialized
    // before onFormReady exposes the handle to the test.
    fixture.detectChanges();
    let currentConfig = config;
    options.onFormReady?.({
      getData: () => fixture.componentRef.instance.getData(),
      setData: (data) => fixture.componentRef.instance.setData(data),
      setMeta: (meta) => fixture.componentRef.instance.setMeta(meta),
      setHealth: (health) => fixture.componentRef.instance.setHealth(health),
      replaceDefinition: (formDef) => fixture.componentRef.instance.replaceDefinition(formDef),
      setConfig: (next) => {
        currentConfig = {
          ...currentConfig,
          formDef: next.formDef,
          data: next.data,
          meta: next.meta,
          formName: 'formName' in next ? next.formName : currentConfig.formName,
          localization: 'localization' in next ? next.localization : currentConfig.localization,
        };
        fixture.componentRef.setInput('config', currentConfig);
        // Two runs for the same reason as above: the first schedules the toObservable effect,
        // the second flushes it.
        fixture.detectChanges();
        fixture.detectChanges();
      },
      rerender: () => {
        // A host template that renders again with the same object sets no input. Only change
        // detection runs again.
        fixture.detectChanges();
        fixture.detectChanges();
        return afterTwoFrames();
      },
    });
  });
};
