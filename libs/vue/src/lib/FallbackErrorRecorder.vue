<script setup lang="ts">
import { onErrorCaptured } from 'vue';

/**
 * Renders the fallback of a `WidgetErrorBoundary` and gives the boundary each error that the
 * fallback or a component inside it throws. Vue calls the error hooks from the nearest ancestor
 * up, so the hook of the boundary runs just after this one for the same error.
 */
const props = defineProps<{
  /** Gets each error that the content of the slot throws. */
  recordError: (thrown: unknown) => void;
}>();

// Returns nothing, so Vue also gives the error to the boundary, which decides what happens with it.
onErrorCaptured((thrown) => {
  props.recordError(thrown);
});
</script>

<template>
  <slot />
</template>
