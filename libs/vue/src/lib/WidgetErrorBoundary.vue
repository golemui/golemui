<script setup lang="ts">
import type { FormWidget } from '@golemui/core';
import { onErrorCaptured, shallowRef } from 'vue';
import { useWidgetErrorFallback } from './widget-errors';

defineProps<{
  widget: FormWidget<string>;
}>();

const error = shallowRef<Error | null>(null);
const fallback = useWidgetErrorFallback();

onErrorCaptured((err) => {
  if (error.value !== null) {
    // The fallback threw. A boundary above gets the error, so the fallback does not render again.
    return true;
  }
  error.value = err as Error;
  console.error('Uncaught error:', err);
  return false;
});
</script>

<template>
  <component :is="fallback()" v-if="error" :error="error" :widget="widget" />
  <slot v-else />
</template>
