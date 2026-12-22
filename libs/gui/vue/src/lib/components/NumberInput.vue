<script setup lang="ts">
import type { InputWidget, Validator, WithWidget } from '@golemui/core';
import { useInputWidget } from '@golemui/vue';
import type { NumberinputProps } from '@golemui/gui-shared/internals';
import { computed } from 'vue';
import '@golemui/gui-components/number';

const props = defineProps<WithWidget>();
const widget = props.widget as InputWidget<number>;
const { uid, formName, templateData, onValueChanged, onBlur } = useInputWidget<
  number,
  NumberinputProps
>(widget);

const handleInput = (e: Event) => onValueChanged((e as CustomEvent).detail.value);
const required = computed(() => (templateData.value.validator as Validator)?.required);
// Vue writes 0 into a custom element property that currently holds a number when the bound
// value is undefined. gui-number reads NaN as "no value", so pass that instead.
const elementValue = computed(() => templateData.value.value ?? Number.NaN);
</script>

<template>
  <div class="gui-number gui-field">
    <gui-number
      :uid="uid"
      :id-prefix="formName"
      :label="templateData.label"
      :hint="templateData.hint"
      :errors="templateData.errors"
      :touched="templateData.touched"
      :required="required"
      :disabled="templateData.disabled"
      :readOnly="templateData.readonly"
      :value="elementValue"
      :step="templateData.step"
      :minimum="templateData.minimum"
      :maximum="templateData.maximum"
      :autoGrow="templateData.autoGrow"
      :autocomplete="templateData.autocomplete ?? undefined"
      :placeholder="templateData.placeholder ?? undefined"
      @gui-input="handleInput"
      @gui-blur="onBlur"
    ></gui-number>
  </div>
</template>
