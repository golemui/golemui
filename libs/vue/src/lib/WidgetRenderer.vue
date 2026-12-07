<script setup lang="ts">
import { type FormWidget, errorCodes } from '@golemui/core';
import { computed, onMounted, onUnmounted, shallowRef, toRef, watch, type Component } from 'vue';
import WidgetErrorBoundary from './WidgetErrorBoundary.vue';
import { provideLatestWidget } from './composables/latest-widget';
import { useVueFormContext } from './provideFormContext';

// Repeater rows arrive from the store with their indexes already applied to `uid` and `path`,
// so there is no index handling here.
const props = defineProps<{
  widget: FormWidget<string>;
}>();

const formContext = useVueFormContext();

// What makes a widget keep its component when a new definition comes: the same uid, the same type
// and, for an input, the same path. A widget with the same identity gets the new object as its
// prop, and its composables read it.
const widgetIdentity = (widget: FormWidget<string>): string =>
  JSON.stringify(
    widget.kind === 'input' ? [widget.uid, widget.type, widget.path] : [widget.uid, widget.type],
  );
const identity = computed(() => widgetIdentity(props.widget));
provideLatestWidget(toRef(props, 'widget'));

// The component of the widget and the identity it was resolved for. The identity keys the
// component, so a new type gets a new instance also when both types have the same component.
const shown = shallowRef<{ identity: string; component: Component } | null>(null);
let isMounted = false;
// Counts the loads, so a load that a newer widget replaced shows nothing.
let loadRun = 0;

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

const load = async (widget: FormWidget<string>) => {
  const run = ++loadRun;
  // A new config replaces the store of the same context during the load, and a failure of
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
  }
};

if (!showPreloaded(props.widget) && typeof window === 'undefined') {
  // A server render cannot wait for the dynamic import in onMounted, so the widget stays empty.
  console.warn(
    `[GolemUI] Widget "${props.widget.type}" was not preloaded; its server markup will be empty. ` +
      'Call preloadFormWidgets() before rendering.',
  );
}

// Another identity: the component of the old widget goes, and the new one shows when it is ready.
watch(identity, () => {
  loadRun += 1;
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
</script>

<template>
  <WidgetErrorBoundary v-if="shown" :key="shown.identity" :widget="props.widget">
    <component :is="shown.component" :widget="props.widget" />
  </WidgetErrorBoundary>
</template>
