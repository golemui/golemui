<script setup lang="ts">
import type { InputWidget, Validator, WithWidget } from '@golemui/core';
import { useInputWidget } from '@golemui/vue';
import type { PasswordProps } from '@golemui/gui-shared/internals';
import { computed } from 'vue';
import '@golemui/gui-components/password';

const props = defineProps<WithWidget>();
const widget = props.widget as InputWidget<string>;
const { uid, formName, templateData, onValueChanged, onBlur } = useInputWidget<
  string,
  PasswordProps
>(widget);

const handleInput = (e: Event) => onValueChanged((e as CustomEvent).detail.value);
const required = computed(() => (templateData.value.validator as Validator)?.required);
</script>

<template>
  <div class="gui-password gui-field">
    <gui-password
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
      :showPasswordIcon="templateData.showPasswordIcon"
      :hidePasswordIcon="templateData.hidePasswordIcon"
      :showPasswordLabel="templateData.showPasswordLabel"
      :hidePasswordLabel="templateData.hidePasswordLabel"
      @gui-input="handleInput"
      @gui-blur="onBlur"
    ></gui-password>
  </div>
</template>
