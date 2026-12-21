<script setup lang="ts">
import type { InputWidget, Validator, WithWidget } from '@golemui/core';
import { useInputWidget } from '@golemui/vue';
import type { ToggleProps } from '@golemui/gui-shared/internals';
import { computed } from 'vue';
import '@golemui/gui-components/toggle';

const props = defineProps<WithWidget>();
const widget = props.widget as InputWidget<boolean>;
const { uid, formName, templateData, onValueChanged, onBlur } = useInputWidget<
  boolean,
  ToggleProps
>(widget);

const handleChange = (e: Event) => onValueChanged((e as CustomEvent).detail.value);
const required = computed(() => (templateData.value.validator as Validator)?.required);
// Mirror Lit class-field default to avoid Vue coercing undefined → '' on the enum prop.
const togglePosition = computed(() => templateData.value.togglePosition || 'left');
</script>

<template>
  <div class="gui-toggle gui-field">
    <gui-toggle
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
      :togglePosition.prop="togglePosition"
      @gui-input="handleChange"
      @gui-blur="onBlur"
    ></gui-toggle>
  </div>
</template>
