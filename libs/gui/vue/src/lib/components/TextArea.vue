<script setup lang="ts">
import type { InputWidget, WithWidget } from '@golemui/core';
import type { StringValidator } from '@golemui/gui-validators';
import { useInputWidget } from '@golemui/vue';
import type { TextareaProps } from '@golemui/gui-shared/internals';
import { computed } from 'vue';
import '@golemui/gui-components/textarea';

const props = defineProps<WithWidget>();
const widget = props.widget as InputWidget<string>;
const { uid, formName, templateData, onValueChanged, onBlur } = useInputWidget<
  string,
  TextareaProps,
  StringValidator
>(widget);

const handleInput = (e: Event) => onValueChanged((e as CustomEvent).detail.value);
const required = computed(() => templateData.value.validator?.required);
const maxLength = computed(() => templateData.value.validator?.maxLength);
// Mirror Lit element's internal `?? 'remaining'` / `?? 120` fallbacks so an
// empty string from Vue→Lit attribute coercion can't slip past the `??` operator.
const counterMode = computed(() => templateData.value.counterMode || 'remaining');
const minimumHeight = computed(() => templateData.value.minimumHeight ?? 120);
</script>

<template>
  <div class="gui-textarea gui-field">
    <gui-textarea
      :uid="uid"
      :id-prefix="formName"
      :label="templateData.label"
      :errors="templateData.errors"
      :touched="templateData.touched"
      :required="required"
      :disabled="templateData.disabled"
      :readOnly="templateData.readonly"
      :value="templateData.value"
      :hint="templateData.hint"
      :placeholder="templateData.placeholder"
      :autocomplete="templateData.autocomplete ?? undefined"
      :counterMode.prop="counterMode"
      :minimumHeight.prop="minimumHeight"
      :autoGrow="templateData.autoGrow"
      :maxLength="maxLength"
      @gui-input="handleInput"
      @gui-blur="onBlur"
    ></gui-textarea>
  </div>
</template>
