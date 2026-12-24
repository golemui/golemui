<script setup lang="ts">
import {
  type FormWidget,
  type WidgetError,
  errorCodes,
  formHealth as watchFormHealth,
} from '@golemui/core';
import {
  computed,
  nextTick,
  onMounted,
  onScopeDispose,
  onUnmounted,
  shallowRef,
  toRef,
  watch,
  type Component,
} from 'vue';
import WidgetErrorBoundary from './WidgetErrorBoundary.vue';
import { provideLatestWidget } from './composables/latest-widget.js';
import { useVueFormContext } from './provideFormContext.js';
import type { VueFormContext } from './VueFormContext.js';
import { errorOfWidgetError } from '@golemui/core/internals';
import { useWidgetErrorFallback, useWidgetErrorSource } from './widget-errors.js';

// Repeater rows arrive from the store with their indexes already applied to `uid` and `path`,
// so there is no index handling here.
const props = defineProps<{
  widget: FormWidget<string>;
}>();

const formContext = useVueFormContext();
const widgetErrorSource = useWidgetErrorSource();
const widgetErrorFallback = useWidgetErrorFallback();
const isServerRender = typeof window === 'undefined';

// What makes a widget keep its component when a new definition comes: the same uid, the same type
// and, for an input, the same path. A widget with the same identity gets the new object as its
// prop, and its composables read it.
const widgetIdentity = (widget: FormWidget<string>): string =>
  JSON.stringify(
    widget.kind === 'input' ? [widget.uid, widget.type, widget.path] : [widget.uid, widget.type],
  );
const identity = computed(() => widgetIdentity(props.widget));
provideLatestWidget(toRef(props, 'widget'));

// The error of the widget, read before its component exists.
const widgetError = shallowRef<WidgetError | undefined>(widgetErrorSource.get(props.widget.uid));
// Only an error without computed values changes what this renderer shows, so an error that keeps
// the values of before does not render it again.
const fallbackError = computed(() =>
  widgetError.value?.hasGoodUpdate === false ? widgetError.value : undefined,
);
// A server render shows the error of the first state only, so it needs no subscription.
if (!isServerRender) {
  watch(
    () => props.widget.uid,
    (uid, _previousUid, onCleanup) => {
      widgetError.value = widgetErrorSource.get(uid);
      onCleanup(
        widgetErrorSource.subscribe(uid, () => {
          widgetError.value = widgetErrorSource.get(uid);
        }),
      );
    },
    { immediate: true },
  );
}

// The component of the widget and the identity it was resolved for. The identity keys the
// component, so a new type gets a new instance also when both types have the same component.
const shown = shallowRef<{ identity: string; component: Component } | null>(null);
let isMounted = false;
// Counts the loads, so a load that a newer widget replaced shows nothing.
let loadRun = 0;
// Ends the wait for a form health of ok after a failed load.
let stopWaitingForHealthOk: () => void = () => undefined;

// A preloaded component shows at once, also in the very first render. A server render never
// reaches onMounted and cannot await the dynamic import, so this read must happen in setup.
const showPreloaded = (widget: FormWidget<string>): boolean => {
  const preloaded = formContext.widgetRegistry.getIfLoaded(widget.type);
  if (preloaded) {
    shown.value = { identity: widgetIdentity(widget), component: preloaded };
    return true;
  }
  return false;
};

// After a failed load, the type loads again one time when the form health changes to ok.
const loadAgainWhenHealthIsOk = (store: VueFormContext['store'], run: number) => {
  stopWaitingForHealthOk();
  // The first value is the health of now, which the failed load has just set.
  let isCurrentHealth = true;
  const subscription = watchFormHealth(store.state$).subscribe((health) => {
    if (isCurrentHealth) {
      isCurrentHealth = false;
      return;
    }
    if (health.status !== 'ok') {
      return;
    }
    stopWaitingForHealthOk();
    // After the render of this change: a definition that waited for the health is derived now,
    // and a new identity of the widget starts its own load in that render.
    void nextTick(() => {
      if (isMounted && run === loadRun) {
        void load(props.widget);
      }
    });
  });
  stopWaitingForHealthOk = () => {
    subscription.unsubscribe();
    stopWaitingForHealthOk = () => undefined;
  };
};

const load = async (widget: FormWidget<string>) => {
  const run = ++loadRun;
  // A new config can replace the store of the same context during the load, and a failure of
  // this widget must not mark the newer form as errored.
  const store = formContext.store;
  try {
    const loaded = await formContext.widgetRegistry.loadWidget(widget.type);
    if (!isMounted || run !== loadRun) return;
    shown.value = { identity: widgetIdentity(widget), component: loaded };
  } catch {
    // A new formDef on the same store unmounts this widget, and the form no longer shows it.
    if (!isMounted || run !== loadRun) {
      return;
    }
    const code = errorCodes.widgetCouldNotBeLoaded;
    store.dispatch({
      type: 'SET_FORM_HEALTH',
      payload: {
        formHealth: {
          status: 'errored',
          message: `[${code}] Widget "${widget.type}" could not be loaded`,
          code,
        },
      },
    });
    loadAgainWhenHealthIsOk(store, run);
  }
};

if (!showPreloaded(props.widget) && isServerRender) {
  // A server render cannot wait for the dynamic import in onMounted, so the widget stays empty.
  console.warn(
    `[GolemUI] Widget "${props.widget.type}" was not preloaded; its server markup will be empty. ` +
      'Call preloadFormWidgets() before rendering.',
  );
}

// Another identity: the component of the old widget goes, and the new one shows when it is ready.
watch(identity, () => {
  loadRun += 1;
  stopWaitingForHealthOk();
  if (showPreloaded(props.widget)) {
    return;
  }
  shown.value = null;
  if (isMounted) {
    void load(props.widget);
  }
});

onMounted(() => {
  isMounted = true;
  if (!shown.value) {
    void load(props.widget);
  }
});

onUnmounted(() => {
  isMounted = false;
});

// Vue does not run `onUnmounted` when a `<Suspense>` drops the page of the form while it loads.
onScopeDispose(() => stopWaitingForHealthOk());
</script>

<template>
  <component
    :is="widgetErrorFallback()"
    v-if="fallbackError"
    :error="errorOfWidgetError(fallbackError)"
    :widget="props.widget"
  />
  <WidgetErrorBoundary v-else-if="shown" :key="shown.identity" :widget="props.widget">
    <component :is="shown.component" :widget="props.widget" />
  </WidgetErrorBoundary>
</template>
