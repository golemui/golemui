<script setup lang="ts">
import type { InputWidget, WithWidget } from '@golemui/core';
import { useInputWidget } from '@golemui/vue';
import type { OptionValue, RadiogroupProps } from '@golemui/gui-shared/internals';
import { computed } from 'vue';
import { vExactValue } from './shared/exact-value.js';
import '@golemui/gui-components/radiogroup';

const props = defineProps<WithWidget>();
const widget = props.widget as InputWidget<string>;
const { uid, formName, templateData, onValueChanged, onBlur } = useInputWidget<
  OptionValue,
  RadiogroupProps
>(widget);

const handleChange = (e: Event) => onValueChanged((e as CustomEvent).detail.value);
const required = computed(() => templateData.value.validator?.required);
// Mirror Lit class-field default to avoid Vue coercing undefined → '' on the enum prop.
const direction = computed(() => templateData.value.direction || 'column');
const appearance = computed(() => templateData.value.appearance || 'default');
</script>

<template>
  <div class="gui-radiogroup gui-field">
    <gui-radiogroup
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
      :options="templateData.options"
      :labelField="templateData.labelField"
      :valueField="templateData.valueField"
      :direction.prop="direction"
      :appearance.prop="appearance"
      @gui-input="handleChange"
      @gui-blur="onBlur"
    ></gui-radiogroup>
  </div>
</template>
