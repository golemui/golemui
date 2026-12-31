<script setup lang="ts">
import type { AppDialogEmits, AppDialogProps } from '@golemui/vue';
import { onMounted } from 'vue';

/** The dialog of a running app. */
defineProps<
  AppDialogProps & {
    /** The DOM id of the text of an alert dialog. With none, the dialog is no alert dialog. */
    alertTextId?: string;
  }
>();
const emit = defineEmits<AppDialogEmits>();

// Loaded at the first dialog, so a page with no dialog does not load the code of the elements.
onMounted(() => {
  import('./app-dialog-elements.js').catch((error: unknown) => {
    // The user never sees the dialog, and the runtime would wait for its end.
    console.error(error);
    emit('close');
  });
});

const onToggle = (event: CustomEvent<{ open: boolean }>) => {
  // A widget in the dialog, such as an accordion, sends the same event.
  if (event.target === event.currentTarget) {
    event.stopPropagation();
    if (!event.detail.open) {
      emit('close');
    }
  }
};
</script>

<!-- `:open="true"` and not `open`: Vue gives the property of the element an empty text for `open`, and the
  dialog then stays closed. -->
<template>
  <gui-dialog :open="true" :alert="alertTextId !== undefined" @gui-toggle="onToggle">
    <dialog class="gui-app-dialog" :aria-labelledby="titleId" :aria-describedby="alertTextId">
      <h2 :id="titleId">{{ title }}</h2>
      <slot />
    </dialog>
  </gui-dialog>
</template>
