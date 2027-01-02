<script setup lang="ts">
import type { FormWidget, InputWidget, WithWidget } from '@golemui/core';
import {
  findRepeaterRowFocus,
  focusAfterRowRemoval,
  repeaterButtonAriaLabel,
  type RepeaterProps,
  type RepeaterRowFocus,
} from '@golemui/gui-shared/internals';
import { useInputWidget, WidgetRenderer } from '@golemui/vue';
import { computed, onBeforeUpdate, onUpdated, ref, toRaw } from 'vue';
import '@golemui/gui-components/label';
import '@golemui/gui-components/errors';

const props = defineProps<WithWidget>();
const widget = props.widget as InputWidget<Record<string, unknown>[]>;
const { uid, formName, domId, onValueChanged, onRowRemoved, templateData, onBlur } = useInputWidget<
  Record<string, unknown>[],
  RepeaterProps<FormWidget<string>>
>(widget);

const required = computed(() => templateData.value.validator?.required);
const showErrors = computed(
  () => templateData.value.touched && templateData.value.errors.length > 0,
);
const isFocused = ref(false);
const repeaterRef = ref<HTMLDivElement | null>(null);

const readonly = computed(() => !!templateData.value.readonly);
const disabled = computed(() => !!templateData.value.disabled);
// Read only and disabled freeze the number of rows: adding and removing do nothing, whoever calls them.
const locked = computed(() => readonly.value || disabled.value);

const addItem = () => {
  if (locked.value) return;
  onValueChanged([...(templateData.value.value ?? []), {}]);
};

const removeItem = (index: number) => {
  if (locked.value) return;
  const items = (templateData.value.value ?? []).filter((_, i) => i !== index);
  // structuredClone throws on Vue proxies, so it gets the raw objects. A JSON copy would change
  // Date, undefined and NaN values of the rows that stay.
  const rawItems = items.map((item) => toRaw(item));
  onRowRemoved(structuredClone(rawItems), index);
};

const onFocusIn = (event: FocusEvent) => {
  event.stopPropagation();
  isFocused.value = true;
};
const onFocusOut = (event: FocusEvent) => {
  event.stopPropagation();
  onBlur();
  isFocused.value = false;
};

let rowFocus: RepeaterRowFocus | null = null;
onBeforeUpdate(() => {
  // In Chromium the `focusout` of the removed input updates the component again before
  // `onUpdated`. That update finds no focus, so a place whose element is removed is kept.
  if (rowFocus === null || rowFocus.focusedElement.isConnected) {
    rowFocus = findRepeaterRowFocus(repeaterRef.value, templateData.value.rows?.length ?? 0);
  }
});
onUpdated(() => {
  focusAfterRowRemoval(repeaterRef.value, rowFocus);
  rowFocus = null;
});

const cardClass = computed(() => {
  let cls = 'gui-repeater__main-card gui-repeater__card';
  if (isFocused.value) cls += ' gui-repeater__card--focused';
  return cls;
});

const hostClass = computed(() => ({
  'gui-repeater--readonly': readonly.value,
  'gui-repeater--disabled': disabled.value,
}));
</script>

<template>
  <div class="gui-repeater gui-field" :class="hostClass">
    <div
      ref="repeaterRef"
      :id="domId"
      :class="cardClass"
      @focusin="onFocusIn"
      @focusout="onFocusOut"
    >
      <gui-label
        :targetElement="repeaterRef ?? undefined"
        :uid="uid"
        :id-prefix="formName"
        :label="templateData.label"
        :errors="templateData.errors"
        :touched="templateData.touched"
        :required="required"
        :native="false"
      ></gui-label>

      <div
        v-for="(row, index) in templateData.rows ?? []"
        :key="row.uid"
        class="gui-repeater__card"
      >
        <div class="gui-repeater__card-header">
          <span v-if="templateData.title" class="gui-repeater__card-title"
            >{{ templateData.title }} {{ index + 1 }}</span
          >
          <button
            v-if="!readonly"
            type="button"
            tabindex="0"
            class="gui-button gui-button--sm gui-repeater__remove-btn"
            :disabled="disabled"
            :aria-label="repeaterButtonAriaLabel(templateData.removeLabel, 'remove')"
            @click="removeItem(index)"
          >
            <span
              v-if="templateData.removeButtonIcon"
              :class="`gui-widget-icon gui-button-icon ${templateData.removeButtonIcon}`"
              :data-icon="templateData.removeButtonIcon"
              aria-hidden="true"
            ></span>
            {{ templateData.removeLabel ?? 'Remove' }}
          </button>
        </div>
        <WidgetRenderer :widget="row" />
      </div>

      <button
        v-if="!readonly"
        type="button"
        tabindex="0"
        class="gui-button gui-repeater__add-btn"
        :disabled="disabled"
        :aria-label="repeaterButtonAriaLabel(templateData.addLabel, 'add')"
        @click="addItem"
      >
        <span
          v-if="templateData.addButtonIcon"
          :class="`gui-widget-icon gui-button-icon ${templateData.addButtonIcon}`"
          :data-icon="templateData.addButtonIcon"
          aria-hidden="true"
        ></span>
        {{ templateData.addLabel ?? 'Add' }}
      </button>
    </div>

    <gui-errors
      v-if="showErrors"
      :uid="uid"
      :id-prefix="formName"
      :errors="templateData.errors"
      :touched="templateData.touched"
    ></gui-errors>
  </div>
</template>
