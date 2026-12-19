<script setup lang="ts">
import type { FormWidget } from '@golemui/core';
import { onErrorCaptured, shallowRef } from 'vue';
import FallbackErrorRecorder from './FallbackErrorRecorder.vue';
import { useWidgetErrorFallback } from './widget-errors.js';

defineProps<{
  widget: FormWidget<string>;
}>();

const error = shallowRef<Error | null>(null);
const fallback = useWidgetErrorFallback();

// The error that the fallback threw, recorded just before the hook below gets the same error.
// The `instance` argument of the hook cannot show it, because Vue gives `null` for a functional
// fallback.
let errorOfFallback: { thrown: unknown } | null = null;
const recordErrorOfFallback = (thrown: unknown) => {
  errorOfFallback = { thrown };
};

onErrorCaptured((err) => {
  const comesFromFallback = errorOfFallback !== null && errorOfFallback.thrown === err;
  errorOfFallback = null;
  if (comesFromFallback) {
    // The fallback threw. A boundary above gets the error, so the fallback does not render again.
    return true;
  }
  // A later error of the slot stays here too, so the boundary above does not replace its whole
  // layout. It comes, for example, from a second child that throws in the same render, or from a
  // hook of the component that failed.
  error.value = err as Error;
  console.error('Uncaught error:', err);
  return false;
});
</script>

<template>
  <FallbackErrorRecorder v-if="error" :record-error="recordErrorOfFallback">
    <component :is="fallback()" :error="error" :widget="widget" />
  </FallbackErrorRecorder>
  <slot v-else />
</template>
