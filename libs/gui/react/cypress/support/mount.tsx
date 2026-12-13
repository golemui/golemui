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
import type { FormComponentHandle, WidgetErrorFallback } from '@golemui/react';
import {
  afterTwoFrames,
  CUSTOM_WIDGET_ERROR_CLASS,
  customWidgetErrorContent,
  type MountOptions,
  type SetConfigInput,
} from '@golemui/ui-testing';
import { mount } from 'cypress/react';
import {
  type ComponentType,
  createRef,
  forwardRef,
  type Ref,
  useImperativeHandle,
  useState,
} from 'react';
import { GuiForm } from '../../src/lib/components/Form';
import { widgetLoaders } from '../../src/lib/widget.loaders';
import { CustomItemRenderer } from '../components/custom-item-renderer/CustomItemRenderer';

interface ConfigHarnessHandle {
  setConfig: (next: SetConfigInput) => void;
  rerender: () => void;
}

interface ConfigHarnessProps {
  initialConfig: GuiFormInitConfig;
  formRef: Ref<FormComponentHandle>;
  formEvent: (event: FormEvent) => void | Promise<void>;
  formHealth: (health: FormHealth) => void | Promise<void>;
  formSubmit: (event: FormSubmitEvent) => void;
  widgetErrors: (report: WidgetErrors) => void;
  widgetErrorFallback?: WidgetErrorFallback;
  autocomplete?: string;
}

/** The fallback of `MountOptions.withCustomWidgetErrorFallback`. */
const customWidgetErrorFallback: WidgetErrorFallback = (error, widget) => {
  const { code, text } = customWidgetErrorContent(error, widget.uid);
  return (
    <div className={CUSTOM_WIDGET_ERROR_CLASS} data-code={code}>
      {text}
    </div>
  );
};

// Holds the config in state so a test can replace it, which is how a host app
// triggers a form reinitialization.
const ConfigHarness = forwardRef<ConfigHarnessHandle, ConfigHarnessProps>(function ConfigHarness(
  {
    initialConfig,
    formRef,
    formEvent,
    formHealth,
    formSubmit,
    widgetErrors,
    widgetErrorFallback,
    autocomplete,
  },
  ref,
) {
  const [config, setConfig] = useState(initialConfig);
  const [, setRenderCount] = useState(0);
  useImperativeHandle(ref, () => ({
    setConfig: (next) =>
      setConfig((current) => ({
        ...current,
        formDef: next.formDef,
        data: next.data,
        meta: next.meta,
        formName: 'formName' in next ? next.formName : current.formName,
        localization: 'localization' in next ? next.localization : current.localization,
      })),
    rerender: () => setRenderCount((count) => count + 1),
  }));
  return (
    <GuiForm
      ref={formRef}
      config={config}
      formEvent={formEvent}
      formHealth={formHealth}
      formSubmit={formSubmit}
      widgetErrors={widgetErrors}
      widgetErrorFallback={widgetErrorFallback}
      autocomplete={autocomplete}
    />
  );
});

export const mountFramework = (options: MountOptions) => {
  const customWidgetLoaders: WidgetLoaders<ComponentType<WithWidget>> = options.withCustomComponent
    ? {
        'app-heading': async () =>
          (await import('../components/heading/heading.component')).HeadingComponent,
        'app-customDate': async () =>
          (await import('../components/custom-date/Customdate')).Customdate,
        'app-customLayout': async () =>
          (await import('../components/custom-layout/CustomLayout')).CustomLayout,
        'app-customAction': async () =>
          (await import('../components/custom-action/CustomAction')).CustomAction,
      }
    : {};

  const handleFormEvent = options.formEvent ? options.formEvent : cy.spy().as('formEvent');

  const handleFormHealth = options.formHealth ? options.formHealth : cy.spy().as('formHealth');

  const handleFormSubmit = options.formSubmit ? options.formSubmit : cy.spy().as('formSubmit');

  const handleWidgetErrors = options.widgetErrors
    ? options.widgetErrors
    : cy.spy().as('widgetErrors');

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
    itemRenderers: options.withCustomItemRenderer ? { custom: CustomItemRenderer } : undefined,
  };

  if (options.preloadWidgets) {
    // The same loader references as the form, because the loaded components are stored by loader.
    cy.then(() =>
      preloadFormWidgets({ widgetLoaders: { ...widgetLoaders, ...customWidgetLoaders } }),
    );
  }

  const formRef = createRef<FormComponentHandle>();
  const harnessRef = createRef<ConfigHarnessHandle>();

  mount(
    <>
      <ConfigHarness
        ref={harnessRef}
        initialConfig={config}
        formRef={formRef}
        formEvent={handleFormEvent}
        formHealth={handleFormHealth}
        formSubmit={handleFormSubmit}
        widgetErrors={handleWidgetErrors}
        widgetErrorFallback={widgetErrorFallback}
        autocomplete={options.autocomplete}
      />
      {(options.extraForms ?? []).map((extra, index) => (
        <GuiForm
          key={index}
          config={{ ...config, formName: extra.formName }}
          formEvent={handleFormEvent}
          formHealth={handleFormHealth}
          formSubmit={(event) => extra.formSubmit?.(event)}
          widgetErrors={handleWidgetErrors}
          widgetErrorFallback={widgetErrorFallback}
          autocomplete={options.autocomplete}
        />
      ))}
    </>,
  );

  if (options.onFormReady) {
    // mount().then() fires before React's commit phase completes, so formRef.current
    // is still null. The retry loop yields the browser event loop on each attempt,
    // allowing useImperativeHandle and useEffect (store init) to run first.
    cy.wrap(formRef)
      .its('current')
      .should('not.be.null')
      .then(() => {
        options.onFormReady!({
          getData: () => formRef.current!.getData(),
          setData: (data) => formRef.current!.setData(data),
          setMeta: (meta) => formRef.current!.setMeta(meta),
          setHealth: (health) => formRef.current!.setHealth(health),
          replaceDefinition: (formDef) => formRef.current!.replaceDefinition(formDef),
          setConfig: (next) => harnessRef.current!.setConfig(next),
          rerender: () => {
            harnessRef.current!.rerender();
            return afterTwoFrames();
          },
        });
      });
  }
};
