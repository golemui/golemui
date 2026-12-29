<script setup lang="ts">
import type { InputWidget, WithWidget } from '@golemui/core';
import { useInputWidget } from '@golemui/vue';
import type { OptionValue, SelectProps } from '@golemui/gui-shared/internals';
import { computed, onUnmounted, ref, watch } from 'vue';
import { vExactValue } from './shared/exact-value.js';
import '@golemui/gui-components/select';

const props = defineProps<WithWidget>();
const widget = props.widget as InputWidget<string>;
const { uid, formName, templateData, onValueChanged, onBlur, injectValidationIssues } =
  useInputWidget<OptionValue, SelectProps>(widget);

const handleChange = (e: Event) => {
  injectValidationIssues(null);
  onValueChanged((e as CustomEvent).detail.value);
};
const required = computed(() => templateData.value.validator?.required);

const selectRef = ref<HTMLElement | null>(null);
let currentEl: HTMLElement | null = null;

const errorHandler = (e: Event) => {
  // An empty message withdraws the error.
  const message = (e as CustomEvent).detail.message as string;
  injectValidationIssues(message ? [message] : null);
};

watch(selectRef, (el) => {
  if (currentEl) currentEl.removeEventListener('gui-input-error', errorHandler);
  currentEl = el;
  if (el) el.addEventListener('gui-input-error', errorHandler);
});

onUnmounted(() => {
  currentEl?.removeEventListener('gui-input-error', errorHandler);
});
</script>

<template>
  <div class="gui-select gui-field">
    <gui-select
      ref="selectRef"
      :uid="uid"
      :id-prefix="formName"
      :label="templateData.label"
      :errors="templateData.errors"
      :touched="templateData.touched"
      :required="required"
      :disabled="templateData.disabled"
      :readOnly="templateData.readonly"
      :value="templateData.value"
      v-exact-value="templateData.value"
      :hint="templateData.hint"
      :placeholder="templateData.placeholder"
      :autocomplete="templateData.autocomplete ?? undefined"
      :icon="templateData.icon"
      :options="templateData.options"
      :labelField="templateData.labelField"
      :valueField="templateData.valueField"
      :invalidOptionMessage="templateData.invalidOptionMessage"
      @gui-input="handleChange"
      @gui-blur="onBlur"
    ></gui-select>
  </div>
</template>
