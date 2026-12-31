<script setup lang="ts">
import type { GuiButton } from '@golemui/gui-components/button';
import type { AppLeaveDialogEmits, AppLeaveDialogProps } from '@golemui/vue';
import { computed, onMounted, shallowRef } from 'vue';
import AppDialog from './AppDialog.vue';

/** The question about unsaved changes of a running app. */
const props = defineProps<AppLeaveDialogProps>();
const emit = defineEmits<AppLeaveDialogEmits>();

const textId = computed(() => `${props.titleId}-text`);
const stayButton = shallowRef<GuiButton | null>(null);

onMounted(() => {
  import('./app-dialog-elements.js').then(
    ({ focusFirstButton }) => stayButton.value && focusFirstButton(stayButton.value),
    // `AppDialog` closes the dialog after this error.
    () => undefined,
  );
});
</script>

<template>
  <AppDialog
    :title-id="titleId"
    :title="texts.leaveTitle"
    :alert-text-id="textId"
    @close="emit('answer', 'stay')"
  >
    <p :id="textId">{{ texts.leaveText }}</p>
    <div class="gui-app-dialog-actions">
      <gui-button
        ref="stayButton"
        variant="outlined"
        :label="texts.stay"
        @click="emit('answer', 'stay')"
      />
      <gui-button :label="texts.leave" @click="emit('answer', 'leave')" />
    </div>
  </AppDialog>
</template>
