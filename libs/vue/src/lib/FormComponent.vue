<script setup lang="ts">
import {
  type FormEvent,
  type FormHealth,
  type FormSubmitEvent,
  type LayoutWidget,
  type WidgetErrors,
  formHealth as watchFormHealth,
  getDirectionFromLanguage,
  widgetErrors as watchWidgetErrors,
} from '@golemui/core';
import {
  createWidgetErrorLogger,
  createWidgetErrorSource,
  hasSubmitAction,
  noWidgetErrorSource,
  shortUUID,
  warnOfInnerFormSubmit,
  type WidgetErrorSource,
} from '@golemui/core/internals';
import { computed, onMounted, onUnmounted, ref, toRef, useId, watch } from 'vue';
import DefaultFormHealthBoundary from './DefaultFormHealthBoundary.vue';
import WidgetErrorBoundary from './WidgetErrorBoundary.vue';
import WidgetRenderer from './WidgetRenderer.vue';
import { VueFormContext } from './VueFormContext.js';
import { provideFormContext } from './provideFormContext.js';
import { provideWidgetErrorContext } from './widget-errors.js';
import type { FormComponentHandle, FormComponentProps } from './FormComponent.types.js';

const props = defineProps<FormComponentProps>();
const emit = defineEmits<{
  'form-event': [event: FormEvent];
  'form-submit': [event: FormSubmitEvent];
  'form-health': [health: FormHealth];
  'widget-errors': [report: WidgetErrors];
}>();

const formContext = new VueFormContext();
// The id of this component for every config without a formName. `useId` gives the same id on
// the server and the client. It runs only when the first config has no formName, because each
// call changes the `useId` values of the components that render after this form.
let generatedFormName: string | undefined;
if (props.config.formName === undefined || props.config.formName === null) {
  generatedFormName = useId();
}

const formNameOfCurrentConfig = (): string => {
  if (props.config.formName !== undefined && props.config.formName !== null) {
    return props.config.formName;
  }
  // Created only when a start needs it: `shortUUID` uses `crypto.randomUUID`, which a page
  // that is not a secure context does not have.
  if (generatedFormName === undefined) {
    generatedFormName = shortUUID();
  }
  return generatedFormName;
};

// Set before each INITIALIZE, which dispatches this same value, so the form id always matches
// the DOM ids of the widgets of the current store.
const formName = ref<string>('');
const formLayoutField = ref<LayoutWidget<string> | null>(null);
// The definition decides, so the element stays while the user changes the data.
const rendersForm = computed(
  () =>
    !props.formOnlyWithSubmit ||
    (formLayoutField.value !== null && hasSubmitAction(formLayoutField.value)),
);
const health = ref<FormHealth>({ status: 'ok' });
const direction = ref<'ltr' | 'rtl'>('ltr');
const storeVersion = ref(0);
// Keys the widget tree. Every INITIALIZE bumps it, so the whole tree is destroyed and
// recreated and every widget subscribes to the store that INITIALIZE ran on.
const treeGeneration = ref(0);

// One source for each store. `reinit` makes a new store.
let widgetErrorSource: WidgetErrorSource = noWidgetErrorSource;

provideFormContext(formContext);
provideWidgetErrorContext({
  source: () => widgetErrorSource,
  fallback: toRef(props, 'widgetErrorFallback'),
});

const reinit = () => {
  formContext.initialize(
    props.config.widgetLoaders,
    props.config.middlewares ?? [],
    props.validators,
    props.config.validateOn ?? 'eager',
    props.config.itemRenderers ?? {},
    props.config.localization,
    props.config.dependencies ?? {},
    props.config.functions ?? {},
    props.config.expressionPolicy ?? 'warn',
    props.config.metaScopeRoots,
  );
  widgetErrorSource = createWidgetErrorSource(formContext.store);
  storeVersion.value += 1;
};

reinit();

// This watcher is created before the ones below, so on a config replacement it runs first
// in the same flush: the store is already the new one when they dispatch into it.
watch(
  () => [props.config, props.validators],
  () => reinit(),
);

// INITIALIZE resets the store and derives nothing. A new store gets its data and meta from the
// watchers below, but a formDef replaced on the same config object does not bump storeVersion,
// so this watcher dispatches them itself.
let initializedStoreVersion = -1;
let initializedConfig: FormComponentProps['config'] | null = null;
watch(
  () => [props.config.formDef, storeVersion.value],
  () => {
    const storeIsNew = storeVersion.value !== initializedStoreVersion;
    const configIsNew = props.config !== initializedConfig;
    initializedStoreVersion = storeVersion.value;
    initializedConfig = props.config;
    treeGeneration.value += 1;
    // Read at every INITIALIZE, so a formName changed together with the formDef on the same
    // config object is used too.
    formName.value = formNameOfCurrentConfig();
    formContext.store.dispatch({
      type: 'INITIALIZE',
      payload: {
        formName: formName.value,
        formDef: props.config.formDef,
      },
    });
    if (storeIsNew || configIsNew) {
      return;
    }
    formContext.store.dispatch({
      type: 'SET_DATA',
      payload: { data: props.config.data || {} },
    });
    formContext.store.dispatch({
      type: 'SET_META',
      payload: { meta: props.config.meta || {} },
    });
  },
  { immediate: true },
);

watch(
  () => [props.config.data, storeVersion.value],
  () => {
    formContext.store.dispatch({
      type: 'SET_DATA',
      payload: { data: props.config.data || {} },
    });
  },
  { immediate: true },
);

watch(
  () => [props.config.meta, storeVersion.value],
  () => {
    formContext.store.dispatch({
      type: 'SET_META',
      payload: { meta: props.config.meta || {} },
    });
  },
  { immediate: true },
);

let entrySub: { unsubscribe(): void } | null = null;
watch(
  () => storeVersion.value,
  () => {
    entrySub?.unsubscribe();
    entrySub = formContext.store.state$.subscribe((state) => {
      formLayoutField.value = state.formDef.form;
      direction.value = getDirectionFromLanguage(formContext.localization.lang);
    });
  },
  { immediate: true },
);

// A server render sends no widget errors and writes no console line for them. The browser does.
const isServerRender = typeof window === 'undefined';
let healthSub: { unsubscribe(): void } | null = null;
let widgetErrorsSub: { unsubscribe(): void } | null = null;
watch(
  () => storeVersion.value,
  () => {
    healthSub?.unsubscribe();
    healthSub = watchFormHealth(formContext.store.state$).subscribe((next) => {
      health.value = next;
      if (next.status === 'errored') {
        console.error('GolemUI form failed to initialize:', next.message);
      }
      emit('form-health', next);
    });
    widgetErrorsSub?.unsubscribe();
    widgetErrorsSub = null;
    if (!isServerRender) {
      // One logger for each store, so a render of the host with the same config writes no line
      // again.
      const logWidgetErrors = createWidgetErrorLogger();
      widgetErrorsSub = watchWidgetErrors(formContext.store.state$).subscribe((report) => {
        logWidgetErrors(report);
        emit('widget-errors', report);
      });
    }
  },
  { immediate: true },
);

/**
 * Stable events subscriptions.
 * ( Stable events are those that survive store replacements )
 */
const eventSub = formContext.events$.subscribe((event) => emit('form-event', event));
const submitSub = formContext.submit$.subscribe((event) => emit('form-submit', event));

// A new config or a new `validators` value gives a new store, and the listener moves to the
// translator of the current config. A server render never mounts, so it adds no listener.
onMounted(() => {
  // Vue stops a watcher created in a lifecycle hook when the component unmounts, and runs its
  // cleanup then.
  watch(
    () => storeVersion.value,
    (_storeVersion, _previousStoreVersion, onCleanup) => {
      // A translator written in JavaScript can return nothing, although the type asks for a function.
      const unsubscribe: (() => void) | undefined = formContext.localization.subscribe((lang) => {
        direction.value = getDirectionFromLanguage(lang);
        formContext.store.dispatch({
          type: 'SET_LANGUAGE',
          payload: { lang },
        });
      });
      onCleanup(() => unsubscribe?.());
    },
    { immediate: true },
  );
});

onUnmounted(() => {
  entrySub?.unsubscribe();
  healthSub?.unsubscribe();
  widgetErrorsSub?.unsubscribe();
  eventSub.unsubscribe();
  submitSub.unsubscribe();
});

defineExpose<FormComponentHandle>({
  getData: () => formContext.getData(),
  setData: (data) => formContext.store.dispatch({ type: 'SET_DATA', payload: { data } }),
  setMeta: (meta) => formContext.store.dispatch({ type: 'SET_META', payload: { meta } }),
  setHealth: (health) =>
    formContext.store.dispatch({ type: 'SET_FORM_HEALTH', payload: { formHealth: health } }),
  replaceDefinition: (formDef) =>
    formContext.store.dispatch({ type: 'REPLACE_DEFINITION', payload: { formDef } }),
});

const onFormSubmit = (event: SubmitEvent) => {
  event.preventDefault();
  formContext.emitSubmitEvent();
};

// The browser stops the submit of a `<form>` inside the form at the form, so `onFormSubmit` never
// gets it. Only a capture listener sees it. HTML does not allow a form inside a form. The listener
// is on the parent of the form, and it is no Vue listener: Vue skips a second Vue listener of an
// event that comes in the millisecond of its mount, which would drop the submit of the form.
const formParent = ref<HTMLElement | null>(null);
const onInnerFormSubmit = (event: Event) => {
  const ownForm = (event.currentTarget as HTMLElement).querySelector(':scope > form');
  const target = event.target as Node | null;
  if (ownForm && target !== ownForm && ownForm.contains(target)) {
    warnOfInnerFormSubmit(formName.value, target);
  }
};
watch(
  formParent,
  (element, _previousElement, onCleanup) => {
    if (!element) {
      return;
    }
    element.addEventListener('submit', onInnerFormSubmit, { capture: true });
    onCleanup(() => element.removeEventListener('submit', onInnerFormSubmit, { capture: true }));
  },
  { flush: 'post' },
);
</script>

<template>
  <!-- Always render the form inside the boundary so a recovered health clears the error in place. -->
  <component :is="formHealthBoundary ?? DefaultFormHealthBoundary" :health="health">
    <div ref="formParent" class="gui-form">
      <form
        v-if="rendersForm"
        :id="formName"
        novalidate
        :dir="direction"
        :autocomplete="autocomplete"
        @submit.stop="onFormSubmit"
      >
        <WidgetErrorBoundary v-if="formLayoutField" :key="treeGeneration" :widget="formLayoutField">
          <WidgetRenderer :widget="formLayoutField" />
        </WidgetErrorBoundary>
      </form>
      <div v-else :id="formName" :dir="direction">
        <WidgetErrorBoundary v-if="formLayoutField" :key="treeGeneration" :widget="formLayoutField">
          <WidgetRenderer :widget="formLayoutField" />
        </WidgetErrorBoundary>
      </div>
    </div>
  </component>
</template>
