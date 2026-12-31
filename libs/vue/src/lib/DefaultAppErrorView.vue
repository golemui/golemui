<script setup lang="ts">
import type { PageErrorContent, TextDirection } from '@golemui/apps/internals';

/** The error view of a page or dialog of a component with no `errorView`. */
defineProps<{
  content: PageErrorContent;
  /**
   * The text direction of the runtime. The view stands outside the form, so it needs its own one.
   * With none, it has the one of the web page.
   */
  dir?: TextDirection;
}>();
</script>

<template>
  <div class="gui-app-error" role="alert" :dir="dir">
    <p>{{ content.text }}</p>
    <pre v-if="content.detail !== undefined">{{ content.detail }}</pre>
  </div>
</template>
