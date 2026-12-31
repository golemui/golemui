<script setup lang="ts">
import {
  type AppTexts,
  type AppViewSurface,
  loadSurfaceWidgets,
  pageErrorContent,
  type TextDirection,
  widgetErrorContent,
} from '@golemui/apps/internals';
import type { AppRuntimeView } from '@golemui/apps/runtime';
import type { FormInitConfig, ValidatorFn, WithWidget } from '@golemui/core';
import {
  type Component,
  computed,
  type FunctionalComponent,
  h,
  onMounted,
  onUnmounted,
  shallowRef,
} from 'vue';
import type { AppErrorView, WidgetErrorView } from './AppComponent.types.js';
import AppErrorBoundary from './AppErrorBoundary.vue';
import DefaultAppErrorView from './DefaultAppErrorView.vue';
import DefaultWidgetErrorView from './DefaultWidgetErrorView.vue';
import FormComponent from './FormComponent.vue';
import type { FormHealthBoundaryProps, WidgetErrorFallbackProps } from './FormComponent.types.js';

/**
 * Draws a page or dialog with its error view. Its key is the one of the surface, so its load is for
 * one page or dialog.
 */
const props = defineProps<{
  surface: AppViewSurface;
  texts: AppTexts;
  dir?: TextDirection;
  runtimeView: AppRuntimeView;
  config: FormInitConfig<Component<WithWidget>>;
  validators: ValidatorFn<any>;
  errorView?: AppErrorView;
  widgetErrorView?: WidgetErrorView;
}>();

const error = computed(() => pageErrorContent(props.surface.view.health, props.texts));
// The widgets of a dialog with an error cannot close it, and a phone has no key Escape.
const hasCloseButton = computed(() => error.value && props.surface.view.kind === 'dialog');
// `undefined` and not `false`: where an element has no property `inert`, Vue writes the attribute with
// the text "false", and any text turns it on.
const inert = computed(() => error.value?.page === 'inert' || undefined);

// New loaders of the host start no new load: with a loader that is new in each render, the page
// would never appear.
const load = loadSurfaceWidgets(props.surface.view, props.config.widgetLoaders);
const isReady = shallowRef(load.ready);
let endWait: (() => void) | undefined;
// A server render never mounts, so it loads nothing.
onMounted(() => (endWait = load.whenReady(() => (isReady.value = true))));
onUnmounted(() => endWait?.());

// The runtime reads the health and the errors of the widgets from the store, so the form gets no
// listener for them. This component draws the error view itself, beside the form. With the default view of the form,
// the user would see two of them.
const FormOnly: FunctionalComponent<FormHealthBoundaryProps> = (_props, { slots }) =>
  slots['default']?.();

const DefaultWidgetErrorFallback: FunctionalComponent<WidgetErrorFallbackProps> = (fallback) =>
  h(DefaultWidgetErrorView, {
    content: widgetErrorContent(fallback.error, fallback.widget, props.texts),
  });
</script>

<template>
  <AppErrorBoundary v-if="error" :view="errorView" :health="surface.view.health">
    <DefaultAppErrorView :content="error" :dir="dir" />
  </AppErrorBoundary>
  <button
    v-if="hasCloseButton"
    type="button"
    class="gui-app-close"
    @click="runtimeView.closeDialog()"
  >
    {{ texts.close }}
  </button>
  <div
    v-if="isReady"
    class="gui-app-surface"
    :data-kind="surface.view.kind"
    :hidden="error?.page === 'hidden'"
    :inert="inert"
  >
    <FormComponent
      :config="config"
      :validators="validators"
      :started-store="surface.view.store"
      form-only-with-submit
      :form-health-boundary="FormOnly"
      :widget-error-fallback="widgetErrorView ?? DefaultWidgetErrorFallback"
      @form-event="(event) => runtimeView.handleFormEvent(surface.view.key, event)"
      @form-submit="runtimeView.handleFormSubmit(surface.view.key)"
    />
  </div>
</template>
