<script setup lang="ts">
import type { AppHealth } from '@golemui/apps/runtime';
import { onErrorCaptured, shallowRef, watch } from 'vue';
import type { AppErrorView } from './AppComponent.types.js';

/**
 * Draws the error view of the host. When there is none, or when it throws, the default slot shows in
 * its place. Without this boundary, the user would see nothing in the place of a view that throws.
 */
const props = defineProps<{
  view?: AppErrorView;
  health: AppHealth;
}>();

/** What Vue tells about an error of an event handler, in a development and in a production build. */
const EVENT_HANDLER = /event handler$|#runtime-[56]$/;

const hasFailed = shallowRef(false);

// Another view or another health gets a new try.
watch(
  () => [props.view, props.health],
  () => (hasFailed.value = false),
);

onErrorCaptured((error, _instance, info) => {
  if (EVENT_HANDLER.test(info)) {
    // The view is drawn. The host gets the error of its own handler, for example of a retry.
    return true;
  }
  hasFailed.value = true;
  console.error(error);
  return false;
});
</script>

<template>
  <component :is="view" v-if="view && !hasFailed" :health="health" />
  <slot v-else />
</template>
