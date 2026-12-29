<script setup lang="ts">
import type { GuiVisibleItem } from '@golemui/gui-components';
import type { InputWidget, WithWidget } from '@golemui/core';
import { useInputWidget, useItemRenderer } from '@golemui/vue';
import type { ListProps, OptionValue } from '@golemui/gui-shared/internals';
import { computed, ref, watch, type Component } from 'vue';
import { vExactValue } from './shared/exact-value.js';
import DefaultListItemRenderer from './item-renderers/DefaultListItemRenderer.vue';
import type { GuiLabel } from '@golemui/gui-components/label';
import '@golemui/gui-components/label';
import '@golemui/gui-components/list';
import '@golemui/gui-components/errors';

interface GuiListElement extends HTMLElement {
  focusItemAtIndex(index: number): void;
}

const props = defineProps<WithWidget>();
const widget = props.widget as InputWidget<OptionValue>;
const { uid, formName, domId, templateData, onValueChanged, onBlur } = useInputWidget<
  OptionValue,
  ListProps<unknown>
>(widget);

// The options to render, as the list reports them.
const visibleItems = ref<GuiVisibleItem<any>[]>([]);
const listRef = ref<GuiListElement | null>(null);
const labelRef = ref<GuiLabel | null>(null);

const required = computed(() => templateData.value.validator?.required);
const isDisabled = computed(() => templateData.value.disabled as boolean);
const isReadOnly = computed(() => templateData.value.readonly as boolean);
const listValue = computed(() =>
  templateData.value.value === undefined ? '' : templateData.value.value,
);
const showErrors = computed(
  () => templateData.value.touched && templateData.value.errors.length > 0,
);

const handleVisibleItemsChange = (e: Event) => {
  visibleItems.value = (e as CustomEvent<GuiVisibleItem<any>[]>).detail;
};
const handleChange = (e: Event) => {
  onValueChanged((e as CustomEvent).detail.value);
};

watch(listRef, (el) => {
  if (labelRef.value) {
    labelRef.value.targetElement = el ?? undefined;
  }
});

const handleBlur = (e: FocusEvent) => {
  if (listRef.value && e.relatedTarget && listRef.value.contains(e.relatedTarget as Node)) return;
  onBlur();
};

const ItemRenderer = useItemRenderer(
  () => templateData.value.itemRenderer as string | undefined,
  DefaultListItemRenderer as Component,
);
</script>

<template>
  <div class="gui-list gui-field">
    <gui-label
      ref="labelRef"
      :uid="uid"
      :id-prefix="formName"
      :label="templateData.label"
      :hint="templateData.hint"
      :errors="templateData.errors"
      :touched="templateData.touched"
      :required="required"
      :disabled="isDisabled"
      :readOnly="isReadOnly"
      :native="false"
    ></gui-label>

    <div class="gui-widget">
      <gui-list
        ref="listRef"
        :id="domId"
        :uid="uid"
        :id-prefix="formName"
        :value="listValue"
        v-exact-value="listValue"
        :valueField="templateData.valueField"
        :items="templateData.items"
        :itemHeight="templateData.itemHeight"
        :height="templateData.height"
        :required="required"
        :touched="templateData.touched"
        :disabled="isDisabled"
        :readOnly="isReadOnly"
        @gui-blur="handleBlur"
        @gui-input="handleChange"
        @gui-visible-items-change="handleVisibleItemsChange"
      >
        <div
          v-for="item in visibleItems"
          :key="item.index"
          role="option"
          tabindex="-1"
          :id="item.id"
          class="gui-list__item-wrapper"
          :style="{ height: `${templateData.itemHeight || 40}px` }"
          :aria-selected="item.selected"
          :aria-disabled="item.disabled ? 'true' : 'false'"
        >
          <component
            :is="ItemRenderer"
            :template="
              (() => {
                const labelField = templateData.labelField ?? 'label';
                const isObject = item.template !== null && typeof item.template === 'object';
                return isObject && labelField && ItemRenderer === DefaultListItemRenderer
                  ? (item.template as any)[labelField]
                  : item.template;
              })()
            "
            :value="item.value"
            :index="item.index"
            :selected="item.selected"
            :disabled="item.disabled"
            :focused="item.focused"
          />
        </div>
      </gui-list>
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
