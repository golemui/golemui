<script setup lang="ts">
import type { WidgetErrorFallbackProps } from '@golemui/vue';
import { computed } from 'vue';

const props = defineProps<WidgetErrorFallbackProps>();

// The `code` of the `WidgetError` in `error.cause`, or `none` for a widget that threw while it
// rendered.
const code = computed(() => {
  const cause = (props.error as { cause?: unknown }).cause;
  if (typeof cause === 'object' && cause !== null && 'code' in cause) {
    return String(cause.code);
  }
  return 'none';
});
</script>

<template>
  <div class="custom-widget-error" role="alert">
    The widget <strong>{{ widget.uid }}</strong> is not available. Code: {{ code }}
  </div>
</template>

<style scoped>
.custom-widget-error {
  padding: 0.5rem 0.75rem;
  border-left: 4px solid #b45309;
  border-radius: 4px;
  background: #fffbeb;
  color: #92400e;
}
</style>
