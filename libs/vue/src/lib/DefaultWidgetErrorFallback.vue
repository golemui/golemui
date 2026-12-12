<script setup lang="ts">
import type { WidgetErrorFallbackProps } from './FormComponent.types';

/** Default fallback: a red box with the type and the uid of the widget, and the message of the error. Override via the `widgetErrorFallback` prop. */
defineProps<WidgetErrorFallbackProps>();
</script>

<template>
  <div class="gui-widget-error" role="alert" style="border: 1px solid red; padding: 4px">
    Component
    <code style="font-weight: bold">{{ widget.type }}[{{ widget.uid }}]</code>
    failed with:
    <p style="color: red; margin-top: 4px">
      <code>{{ error.message }}</code>
    </p>
  </div>
</template>
