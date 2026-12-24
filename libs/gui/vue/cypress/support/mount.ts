import {
  type FormSubmitEvent,
  type FormWidget,
  preloadFormWidgets,
  type WidgetLoaders,
  type WithWidget,
} from '@golemui/core';
import { buildWidgetSetForm, type FormStore } from '@golemui/core/internals';
import type { Dependencies, GuiFormInitConfig } from '@golemui/gui-shared';
import { initValidators } from '@golemui/gui-validators';
import { FormComponent } from '@golemui/vue';
import {
  afterTwoFrames,
  CUSTOM_WIDGET_ERROR_CLASS,
  customWidgetErrorContent,
  type MountOptions,
} from '@golemui/ui-testing';
import { computed, defineComponent, h, type PropType, ref, shallowRef, type Component } from 'vue';
import GuiForm from '../../src/lib/components/Form';
import type { GuiFormHandle } from '../../src/lib/components/Form.types';
import { widgetLoaders } from '../../src/lib/widget.loaders';
import CustomItemRenderer from '../components/custom-item-renderer/CustomItemRenderer.vue';

/** The fallback of `MountOptions.withCustomWidgetErrorFallback`. */
const CustomWidgetErrorFallback = defineComponent({
  name: 'CustomWidgetErrorFallback',
  props: {
    error: { type: Object as PropType<Error>, required: true },
    widget: { type: Object as PropType<FormWidget<string>>, required: true },
  },
  setup(props) {
    return () => {
      const { code, text } = customWidgetErrorContent(props.error, props.widget.uid);
      return h('div', { class: CUSTOM_WIDGET_ERROR_CLASS, 'data-code': code }, text);
    };
  },
});

export const mountFramework = (options: MountOptions) => {
  const customWidgetLoaders: WidgetLoaders<Component<WithWidget>> = options.withCustomComponent
    ? {
        'app-heading': async () =>
          (await import('../components/heading/HeadingComponent.vue')).default,
        'app-customDate': async () =>
          (await import('../components/custom-date/Customdate.vue')).default,
        'app-customLayout': async () =>
          (await import('../components/custom-layout/CustomLayout.vue')).default,
        'app-customAction': async () =>
          (await import('../components/custom-action/CustomAction.vue')).default,
      }
    : {};

  const handleFormEvent = options.formEvent ? options.formEvent : cy.spy().as('formEvent');
  const handleFormHealth = options.formHealth ? options.formHealth : cy.spy().as('formHealth');
  const handleWidgetErrors = options.widgetErrors
    ? options.widgetErrors
    : cy.spy().as('widgetErrors');
  const widgetErrorFallback = options.withCustomWidgetErrorFallback
    ? CustomWidgetErrorFallback
    : undefined;
  const handleFormSubmit = options.formSubmit
    ? options.formSubmit
    : (cy.spy().as('formSubmit') as unknown as (event: FormSubmitEvent) => void);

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

  const formRef = ref<GuiFormHandle | null>(null);
  // `shallowRef` so the config object is handed to the form as it is, not wrapped in a
  // deep reactive proxy. Replacing `.value` is what triggers the re-render.
  const configRef = shallowRef<GuiFormInitConfig>(config);
  const hostRenders = ref(0);
  // The stores of `startedStore` and of `showStores`. The host renders one core form component for
  // each one.
  const startedStores = shallowRef<FormStore[]>(options.startedStore ? [options.startedStore] : []);
  // With `formOnlyWithSubmit`, the mount renders the core form component with the widgets and the
  // validators of the gui widget set, and with its internal switch on.
  const bundle = computed(() =>
    buildWidgetSetForm({ widgetLoaders, validators: initValidators }, configRef.value),
  );

  // Use the render-function variant of cy.mount so we can attach a template ref
  // (defineExpose) to the GuiForm instance for setData / setMeta / setHealth / replaceDefinition
  // access.
  cy.mount(() => {
    // Read so that `rerender` renders this host again.
    void hostRenders.value;
    if (options.startedStore) {
      return h(
        'div',
        startedStores.value.map((startedStore, index) =>
          h(FormComponent as Component, {
            key: index,
            ref: index === 0 ? formRef : undefined,
            config: bundle.value.initConfig,
            validators: bundle.value.validators,
            startedStore,
            autocomplete: options.autocomplete,
            widgetErrorFallback,
            'onForm-event': handleFormEvent,
            'onForm-health': handleFormHealth,
            'onForm-submit': handleFormSubmit,
            'onWidget-errors': handleWidgetErrors,
          }),
        ),
      );
    }
    const form = h((options.formOnlyWithSubmit ? FormComponent : GuiForm) as Component, {
      ref: formRef,
      ...(options.formOnlyWithSubmit
        ? {
            config: bundle.value.initConfig,
            validators: bundle.value.validators,
            formOnlyWithSubmit: true,
          }
        : { config: configRef.value }),
      autocomplete: options.autocomplete,
      widgetErrorFallback,
      'onForm-event': handleFormEvent,
      'onForm-health': handleFormHealth,
      'onForm-submit': handleFormSubmit,
      'onWidget-errors': handleWidgetErrors,
    });
    if (!options.extraForms?.length) return form;
    return h('div', [
      form,
      ...options.extraForms.map((extra) =>
        h(GuiForm as Component, {
          config: { ...configRef.value, formName: extra.formName },
          autocomplete: options.autocomplete,
          widgetErrorFallback,
          'onForm-event': handleFormEvent,
          'onForm-health': handleFormHealth,
          'onForm-submit': (event: FormSubmitEvent) => extra.formSubmit?.(event),
          'onWidget-errors': handleWidgetErrors,
        }),
      ),
    ]);
  });

  const onFormReady = options.onFormReady;
  if (onFormReady) {
    // mount().then() resolves before Vue commits the first render and
    // defineExpose populates the ref. Retry until the ref is set.
    cy.wrap(formRef)
      .its('value')
      .should('not.be.null')
      .then(() => {
        // `showStores` can replace the form, so each method reads the form of now.
        const currentForm = () => {
          if (!formRef.value) {
            throw new Error('No form is on the page');
          }
          return formRef.value;
        };
        onFormReady({
          getData: () => currentForm().getData(),
          setData: (data) => currentForm().setData(data),
          setMeta: (meta) => currentForm().setMeta(meta),
          setHealth: (health) => currentForm().setHealth(health),
          replaceDefinition: (formDef) => currentForm().replaceDefinition(formDef),
          setConfig: (next) => {
            if (options.startedStore) {
              throw new Error('setConfig is not supported with startedStore');
            }
            configRef.value = {
              ...configRef.value,
              formDef: next.formDef,
              data: next.data,
              meta: next.meta,
              formName: 'formName' in next ? next.formName : configRef.value.formName,
              localization:
                'localization' in next ? next.localization : configRef.value.localization,
            };
          },
          rerender: () => {
            hostRenders.value += 1;
            return afterTwoFrames();
          },
          ...(options.startedStore
            ? { showStores: (stores: FormStore[]) => (startedStores.value = stores) }
            : {}),
        });
      });
  }
};
