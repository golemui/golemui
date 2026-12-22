<script setup lang="ts">
import type { InputWidget, Validator, WithWidget } from '@golemui/core';
import { useInputWidget } from '@golemui/vue';
import type { CurrencyProps } from '@golemui/gui-shared/internals';
import { computed } from 'vue';
import '@golemui/gui-components/currency';

const props = defineProps<WithWidget>();
const widget = props.widget as InputWidget<number>;
const { uid, formName, templateData, onValueChanged, onBlur } = useInputWidget<
  number,
  CurrencyProps
>(widget);

const handleInput = (e: Event) => onValueChanged((e as CustomEvent).detail.value);
const required = computed(() => (templateData.value.validator as Validator)?.required);
// Vue writes 0 into a custom element property that currently holds a number when the bound
// value is undefined. gui-currency reads NaN as "no value", so pass that instead.
const elementValue = computed(() => templateData.value.value ?? Number.NaN);
</script>

<template>
  <div class="gui-currency gui-field">
    <gui-currency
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
      :currency="templateData.currency"
      :step="templateData.step"
      :maximumFractionDigits="templateData.maximumFractionDigits"
      :minimumFractionDigits="templateData.minimumFractionDigits"
      :icon="templateData.icon"
      :autocomplete="templateData.autocomplete ?? undefined"
      :placeholder="templateData.placeholder ?? undefined"
      :localeId="templateData.lang"
      @gui-input="handleInput"
      @gui-blur="onBlur"
    ></gui-currency>
  </div>
</template>
