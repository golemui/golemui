<script setup lang="ts">
import type { InputWidget, Validator, WithWidget } from '@golemui/core';
import { useInputWidget } from '@golemui/vue';
import type { TagsProps } from '@golemui/gui-shared/internals';
import { computed } from 'vue';
import '@golemui/gui-components/tags';

const props = defineProps<WithWidget>();
const widget = props.widget as InputWidget<string[]>;
const { uid, formName, templateData, onValueChanged, onBlur } = useInputWidget<string[], TagsProps>(
  widget,
);

const handleChange = (e: Event) => onValueChanged((e as CustomEvent).detail.value as string[]);

const required = computed(() => (templateData.value.validator as Validator)?.required);
</script>

<template>
  <div class="gui-tags gui-field">
    <gui-tags
      :uid="uid"
      :id-prefix="formName"
      :label="templateData.label"
      :hint="templateData.hint"
      :errors="templateData.errors"
      :touched="templateData.touched"
      :required="required"
      :disabled="templateData.disabled"
      :readOnly="templateData.readonly"
      :value="templateData.value"
      :placeholder="templateData.placeholder ?? undefined"
      :icon="templateData.icon"
      :separators="templateData.separators"
      :allowDuplicates="templateData.allowDuplicates ?? false"
      :trim="templateData.trim ?? true"
      :removeAriaLabel="templateData.removeAriaLabel"
      :removeIcon="templateData.removeIcon"
      @gui-input="handleChange"
      @gui-blur="onBlur"
    ></gui-tags>
  </div>
</template>
