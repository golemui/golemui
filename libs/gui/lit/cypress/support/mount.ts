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
import { type Type, type WidgetErrorFallback } from '@golemui/lit';
import {
  afterTwoFrames,
  CUSTOM_WIDGET_ERROR_CLASS,
  customWidgetErrorContent,
  type FormHandle,
  type MountOptions,
} from '@golemui/ui-testing';
import { html } from 'lit';
import '../../src/lib/components/form.element';
import { widgetLoaders } from '../../src/lib/widget.loaders';
import { customItemRenderer } from '../components/custom-item-renderer/custom-item-renderer';

const customWidgetErrorFallback: WidgetErrorFallback = (error, widget) => {
  const { code, text } = customWidgetErrorContent(error, widget.uid as string);
  return html`<div class=${CUSTOM_WIDGET_ERROR_CLASS} data-code=${code}>${text}</div>`;
};

export const mountFramework = (options: MountOptions) => {
  const customWidgetLoaders: WidgetLoaders<Type<WithWidget>> = options.withCustomComponent
    ? {
        'app-heading': async () =>
          (await import('../components/heading/heading.element')).HeadingElement,
        'app-customDate': async () =>
          (await import('../components/custom-date/customdate.element')).CustomdateElement,
        'app-customLayout': async () =>
          (await import('../components/custom-layout/custom-layout.element')).CustomLayoutElement,
        'app-customAction': async () =>
          (await import('../components/custom-action/custom-action.element')).CustomActionElement,
      }
    : {};

  // One spy per mount, so an alias records every call, as in the other framework mounts.
  const onFormEvent = options.formEvent ?? cy.spy().as('formEvent');
  const onFormHealth = options.formHealth ?? cy.spy().as('formHealth');
  const onFormSubmit = options.formSubmit ?? cy.spy().as('formSubmit');
  const onWidgetErrors = options.widgetErrors ?? cy.spy().as('widgetErrors');

  const handleFormEvent = (e: CustomEvent<FormEvent>) => onFormEvent(e.detail);
  const handleFormHealth = (e: CustomEvent<FormHealth>) => onFormHealth(e.detail);
  const handleFormSubmit = (e: CustomEvent<FormSubmitEvent>) => onFormSubmit(e.detail);
  const handleWidgetErrors = (e: CustomEvent<WidgetErrors>) => onWidgetErrors(e.detail);
  const widgetErrorFallback = options.withCustomWidgetErrorFallback
    ? customWidgetErrorFallback
    : undefined;

  const config: GuiFormInitConfig = {
    formDef: options.formDef,
    data: options.data,
    meta: options.meta,
    middlewares: options.middlewares ?? [],
    customValidators: options.validators,
    validateOn: options.validateOn ?? 'eager',
    localization: options.localization,
    // The conformance MountOptions declare the open dependency record. The gui suites pass gui dependencies.
    dependencies: options.dependencies as Dependencies | undefined,
    functions: options.functions,
    formName: options.formName,
    customWidgetLoaders,
    itemRenderers: options.withCustomItemRenderer ? { custom: customItemRenderer } : undefined,
  };

  if (options.preloadWidgets) {
    // The same loader references as the form, because the loaded components are stored by loader.
    cy.then(() =>
      preloadFormWidgets({ widgetLoaders: { ...widgetLoaders, ...customWidgetLoaders } }),
    );
  }

  cy.mount(
    html`<gui-form
        .config=${config}
        .autocomplete=${options.autocomplete}
        .widgetErrorFallback=${widgetErrorFallback}
        @formEvent=${handleFormEvent}
        @formHealth=${handleFormHealth}
        @formSubmit=${handleFormSubmit}
        @widgetErrors=${handleWidgetErrors}
      ></gui-form>
      ${(options.extraForms ?? []).map(
        (extra) =>
          html`<gui-form
            .config=${{ ...config, formName: extra.formName }}
            .autocomplete=${options.autocomplete}
            .widgetErrorFallback=${widgetErrorFallback}
            @formEvent=${handleFormEvent}
            @formHealth=${handleFormHealth}
            @formSubmit=${(e: CustomEvent<FormSubmitEvent>) => extra.formSubmit?.(e.detail)}
            @widgetErrors=${handleWidgetErrors}
          ></gui-form>`,
      )}`,
  ).then(() => {
    const el = document.querySelector('gui-form') as HTMLElement & {
      config: GuiFormInitConfig;
      getData: FormHandle['getData'];
      setData: FormHandle['setData'];
      setMeta: FormHandle['setMeta'];
      setHealth: FormHandle['setHealth'];
      replaceDefinition: NonNullable<FormHandle['replaceDefinition']>;
      requestUpdate: () => void;
    };
    options.onFormReady?.({
      getData: () => el.getData(),
      setData: (data) => el.setData(data),
      setMeta: (meta) => el.setMeta(meta),
      setHealth: (health) => el.setHealth(health),
      replaceDefinition: (formDef) => el.replaceDefinition(formDef),
      setConfig: (next) => {
        el.config = {
          ...el.config,
          formDef: next.formDef,
          data: next.data,
          meta: next.meta,
          formName: 'formName' in next ? next.formName : el.config.formName,
          localization: 'localization' in next ? next.localization : el.config.localization,
        };
      },
      rerender: () => {
        // Lit ignores a set with the same config object, so only the form renders again.
        el.requestUpdate();
        return afterTwoFrames();
      },
    });
  });
};
