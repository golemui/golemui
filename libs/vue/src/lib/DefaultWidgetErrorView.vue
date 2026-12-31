<script setup lang="ts">
import type { WidgetErrorContent } from '@golemui/apps/internals';

/**
 * The error view of one widget of a component with no `widgetErrorView`. It is no live region: a
 * page with ten broken widgets would interrupt a screen reader ten times.
 */
defineProps<{ content: WidgetErrorContent }>();
</script>

<template>
  <div class="gui-app-widget-error">
    <p>{{ content.text }}</p>
    <pre v-if="content.detail !== undefined">{{ content.detail }}</pre>
  </div>
</template>
