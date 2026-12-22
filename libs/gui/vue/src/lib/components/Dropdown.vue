<script setup lang="ts">
import type { GuiVisibleItem } from '@golemui/gui-components';
import type { InputWidget, Validator, WithWidget } from '@golemui/core';
import { useDebounceCallback, useInputWidget, useItemRenderer } from '@golemui/vue';
import type { DropdownProps, ListItem, OptionValue } from '@golemui/gui-shared/internals';
import { searchItems, type ItemFields } from '@golemui/gui-components/internals';
import { computed, onMounted, onUnmounted, ref, watch, type Component } from 'vue';
import { useFloatingPanel } from './shared/use-floating-panel.js';
import DefaultListItemRenderer from './item-renderers/DefaultListItemRenderer.vue';
import '@golemui/gui-components/label';
import '@golemui/gui-components/list';
import '@golemui/gui-components/errors';

interface GuiListElement extends HTMLElement {
  focusItemAtIndex(index: number): void;
  scrollToSelectedIndex(): void;
}
interface GuiLabelElement extends HTMLElement {
  targetElement?: HTMLElement | HTMLElement[];
}

const props = defineProps<WithWidget>();
const widget = props.widget as InputWidget<string | null>;
const { uid, formName, domId, templateData, onFilter, onValueChanged, onBlur } = useInputWidget<
  string | number | null,
  DropdownProps<never>
>(widget);

// The options to render, as the list reports them.
const visibleItems = ref<GuiVisibleItem<any>[]>([]);
const listItems = ref<ListItem<never>[]>([]);
const filteredItems = ref<ListItem<never>[]>([]);
const isFiltering = ref(false);
const isListVisible = ref(false);
const selectedItem = ref<ListItem<never> | undefined>(undefined);

const listRef = ref<GuiListElement | null>(null);
const panelRef = ref<HTMLDivElement | null>(null);
const inputRef = ref<HTMLInputElement | null>(null);
const labelRef = ref<GuiLabelElement | null>(null);
const widgetRef = ref<HTMLDivElement | null>(null);
// The panel shows in the top layer while the list is visible, under the field.
useFloatingPanel(panelRef, widgetRef, isListVisible);

const required = computed(() => (templateData.value.validator as Validator)?.required);
const isDisabled = computed(() => templateData.value.disabled as boolean);
const isReadOnly = computed(() => templateData.value.readonly as boolean);
const asyncFiltering = computed(() => !!(props.widget as InputWidget<unknown>).on?.filter);
const showErrors = computed(
  () => templateData.value.touched && templateData.value.errors.length > 0,
);

const closeList = () => {
  onBlur();
  isListVisible.value = false;
  isFiltering.value = false;
};

const handleValueChange = (newValue: OptionValue | null) => {
  onValueChanged(newValue);
  if (inputRef.value) {
    const items = templateData.value.items || [];
    const match = items.find((item: any) =>
      templateData.value.valueField
        ? item[templateData.value.valueField] === newValue
        : item === newValue,
    );
    if (match) {
      const displayValue = templateData.value.valueField
        ? (match as any)[templateData.value.valueField]
        : match;
      inputRef.value.value = String(displayValue);
    } else if (!newValue) {
      inputRef.value.value = '';
    }
  }
  isListVisible.value = false;
  isFiltering.value = false;
};

const handleVisibleItemsChange = (e: Event) => {
  visibleItems.value = (e as CustomEvent<GuiVisibleItem<any>[]>).detail;
};

const handleUpdateItems = (e: Event) => {
  const items = (e as CustomEvent).detail;
  listItems.value = items ? [...items] : [];
  if (!selectedItem.value && templateData.value.value != null && items) {
    const match = items.find((item: ListItem<never>) => item.value === templateData.value.value);
    if (match) selectedItem.value = match;
  }
};

const handleListChange = (e: Event) => {
  const val = (e as CustomEvent).detail.value;
  handleValueChange(val);
  onFilter('' as never);
  selectedItem.value = listItems.value.find((item) => item.value === val);
  isFiltering.value = false;
  isListVisible.value = false;
};

const handlePanelMouseDown = (event: MouseEvent) => {
  const target = event.target as Node;
  if (listRef.value && listRef.value.contains(target)) return;
  event.preventDefault();
};

const handleDocumentClick = (event: MouseEvent) => {
  if (!isListVisible.value) return;
  const target = event.target as Node;
  const clickedInput = inputRef.value && inputRef.value.contains(target);
  const clickedPanel = panelRef.value && panelRef.value.contains(target);
  if (!clickedInput && !clickedPanel) closeList();
};

onMounted(() => {
  document.addEventListener('click', handleDocumentClick);
  if (labelRef.value && inputRef.value && listRef.value) {
    labelRef.value.targetElement = [inputRef.value, listRef.value];
  }
  if (inputRef.value) {
    inputRef.value.value = String(templateData.value.value ?? '');
  }
});

onUnmounted(() => {
  document.removeEventListener('click', handleDocumentClick);
});

watch([selectedItem, () => templateData.value.labelField], () => {
  const item = selectedItem.value;
  const isObject = item?.template !== null && typeof item?.template === 'object';
  const referenceField = isObject ? (templateData.value.labelField ?? 'label') : null;
  const val = referenceField ? (item?.template as any)[referenceField] : item?.template;
  if (inputRef.value) inputRef.value.value = (val ?? '') as string;
});

const handleInputKeyDown = (event: KeyboardEvent) => {
  switch (event.key) {
    case 'ArrowDown':
      event.preventDefault();
      isListVisible.value = true;
      setTimeout(() => {
        listRef.value?.focus();
        listRef.value?.scrollToSelectedIndex();
      }, 0);
      break;
    case 'Enter':
      if (!inputRef.value?.value) handleValueChange(null);
      break;
  }
};

const filterItems = (filterValue: string) => {
  const async = !!(props.widget as InputWidget<unknown>).on?.filter;
  onFilter(filterValue as never);

  if (filterValue && !async) {
    isFiltering.value = true;
    isListVisible.value = true;

    const filtered = searchItems(
      templateData.value.items || [],
      filterValue,
      templateData.value as ItemFields,
    );
    filteredItems.value = filtered;
  } else {
    isFiltering.value = false;
    filteredItems.value = [...(templateData.value.items || [])];
  }
};

const debouncedFilter = useDebounceCallback(filterItems, templateData.value.inputDebounce ?? 500);

const handleInputFilter = (event: Event) => {
  const target = event.target as HTMLInputElement;
  if (!isListVisible.value) isListVisible.value = true;
  debouncedFilter(target.value);
};

// Opens the list: from a click on the field or the toggle. Focus alone does not (APG combobox).
const showList = () => {
  if (isListVisible.value) return;
  isListVisible.value = true;
  setTimeout(() => listRef.value?.scrollToSelectedIndex(), 0);
};

// Escape and Alt+ArrowUp close the list and return focus to the field (APG combobox).
const handleWidgetKeyDown = (event: KeyboardEvent) => {
  const closing = event.key === 'Escape' || (event.altKey && event.key === 'ArrowUp');
  if (!closing || !isListVisible.value) return;
  event.preventDefault();
  event.stopPropagation();
  isListVisible.value = false;
  isFiltering.value = false;
  inputRef.value?.focus();
};

const handleFocusOut = (e: FocusEvent) => {
  const newFocus = e.relatedTarget as Node;
  if (newFocus && widgetRef.value?.contains(newFocus)) return;
  closeList();
};

const handleToggleMouseDown = (event: MouseEvent) => {
  event.preventDefault();
};

const handleToggleClick = (event: MouseEvent) => {
  event.stopPropagation();
  if (isListVisible.value) {
    isListVisible.value = false;
    isFiltering.value = false;
    inputRef.value?.focus();
  } else {
    inputRef.value?.focus();
    showList();
  }
};

const ItemRenderer = useItemRenderer(
  () => templateData.value.itemRenderer as string | undefined,
  DefaultListItemRenderer as Component,
);
</script>

<template>
  <div class="gui-dropdown gui-field">
    <gui-label
      ref="labelRef"
      :uid="uid"
      :id-prefix="formName"
      :label="templateData.label"
      :hint="templateData.hint"
      :errors="templateData.errors"
      :touched="templateData.touched"
      :required="required"
      :native="false"
    ></gui-label>

    <div
      ref="widgetRef"
      class="gui-widget"
      @keydown="handleWidgetKeyDown"
      @focusout="handleFocusOut"
    >
      <span
        v-if="templateData.icon"
        class="gui-widget-icon"
        :class="templateData.icon"
        :data-icon="templateData.icon"
        aria-hidden="true"
      ></span>
      <input
        ref="inputRef"
        type="text"
        role="combobox"
        :id="domId"
        :data-cy="`${uid}_textinput`"
        class="gui-widget-input"
        :class="{ 'gui-dropdown--icon': !!templateData.icon }"
        :required="required"
        :disabled="isDisabled"
        :readonly="isReadOnly"
        :placeholder="templateData.placeholder ?? ''"
        :autocomplete="templateData.autocomplete ?? undefined"
        :aria-expanded="isListVisible ? 'true' : 'false'"
        :aria-controls="`${domId}-list`"
        aria-autocomplete="list"
        :aria-labelledby="templateData.label ? `${domId}_label` : undefined"
        :aria-describedby="templateData.hint ? `${domId}_hint` : undefined"
        @keydown="handleInputKeyDown"
        @input="handleInputFilter"
        @click="showList"
      />
      <button
        type="button"
        class="gui-dropdown__arrow"
        :aria-label="templateData.toggleAriaLabel ?? 'Show options'"
        aria-haspopup="listbox"
        :aria-expanded="isListVisible ? 'true' : 'false'"
        :aria-controls="`${domId}-list`"
        :disabled="isDisabled"
        @mousedown="handleToggleMouseDown"
        @click="handleToggleClick"
      >
        <span class="gui-caret" aria-hidden="true"></span>
      </button>

      <div
        class="gui-picker__panel"
        popover="manual"
        :hidden="!isListVisible"
        ref="panelRef"
        @mousedown="handlePanelMouseDown"
      >
        <gui-list
          ref="listRef"
          :id="`${domId}-list`"
          :uid="uid"
          :id-prefix="formName"
          :value="templateData.value ?? ''"
          :valueField="templateData.valueField"
          :items="isFiltering && !asyncFiltering ? filteredItems : templateData.items"
          :itemHeight="templateData.itemHeight"
          :height="templateData.height"
          :required="required"
          :touched="templateData.touched"
          :disabled="isDisabled || isReadOnly"
          :readOnly="isReadOnly"
          :hidden="!isListVisible"
          @gui-input="handleListChange"
          @gui-update-items="handleUpdateItems"
          @gui-visible-items-change="handleVisibleItemsChange"
        >
          <div
            v-for="item in visibleItems"
            :key="item.index"
            role="option"
            tabindex="-1"
            class="gui-list__item-wrapper"
            :id="item.id"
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
        <gui-errors
          v-if="showErrors"
          :panel.prop="true"
          :uid="uid"
          :id-prefix="formName"
          :errors="templateData.errors"
          :touched="templateData.touched"
        ></gui-errors>
      </div>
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
