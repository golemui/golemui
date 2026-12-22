<script setup lang="ts">
import type { InputWidget, Validator, WithWidget } from '@golemui/core';
import { useInputWidget } from '@golemui/vue';
import type { TextinputProps } from '@golemui/gui-shared/internals';
import { computed } from 'vue';
import '@golemui/gui-components/textinput';

const props = defineProps<WithWidget>();
const widget = props.widget as InputWidget<string>;
const { uid, formName, templateData, onValueChanged, onBlur } = useInputWidget<
  string,
  TextinputProps
>(widget);

const handleInput = (e: Event) => onValueChanged((e as CustomEvent).detail.value);

const required = computed(() => (templateData.value.validator as Validator)?.required);
</script>

<template>
  <div class="gui-textinput gui-field">
    <gui-textinput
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
      :icon="templateData.icon"
      :placeholder="templateData.placeholder ?? undefined"
      :autocomplete="templateData.autocomplete ?? undefined"
      @gui-input="handleInput"
      @gui-blur="onBlur"
    ></gui-textinput>
  </div>
</template>
