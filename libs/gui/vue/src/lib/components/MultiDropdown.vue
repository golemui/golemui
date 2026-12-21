<script setup lang="ts">
import type { GuiVisibleItem } from '@golemui/gui-components';
import type { InputWidget, Validator, WithWidget } from '@golemui/core';
import { useDebounceCallback, useInputWidget, useItemRenderer } from '@golemui/vue';
import type {
  ListItem,
  ListProps,
  MultiDropdownProps,
  OptionValue,
} from '@golemui/gui-shared/internals';
import {
  searchItems,
  selectedPills,
  updateListItems,
  type ItemFields,
} from '@golemui/gui-components/internals';
import { computed, onMounted, onUnmounted, ref, watch, type Component } from 'vue';
import { useFloatingPanel } from './shared/use-floating-panel.js';
import DefaultMultiListItemRenderer from './item-renderers/DefaultMultiListItemRenderer.vue';
import type { GuiLabel } from '@golemui/gui-components/label';
import type { GuiMultiList } from '@golemui/gui-components/multi-list';
import type { GuiMultiSelectTrigger } from '@golemui/gui-components/multi-select-trigger';
import '@golemui/gui-components/label';
import '@golemui/gui-components/multi-list';
import '@golemui/gui-components/multi-select-trigger';
import '@golemui/gui-components/errors';

const props = defineProps<WithWidget>();
const widget = props.widget as InputWidget<OptionValue[]>;
const { uid, formName, domId, templateData, onFilter, onValueChanged, onBlur } = useInputWidget<
  OptionValue[],
  MultiDropdownProps<any>
>(widget);

// The options to render, as the list reports them.
const visibleItems = ref<GuiVisibleItem<any>[]>([]);
const listItems = ref<ListItem<any>[]>([]);
const filteredItems = ref<ListItem<any>[]>([]);
const isFiltering = ref(false);
const isListVisible = ref(false);

const listRef = ref<GuiMultiList | null>(null);
const panelRef = ref<HTMLDivElement | null>(null);
const triggerRef = ref<GuiMultiSelectTrigger | null>(null);
const labelRef = ref<GuiLabel | null>(null);
const widgetRef = ref<HTMLDivElement | null>(null);
// The panel shows in the top layer while the list is visible, under the field.
useFloatingPanel(panelRef, widgetRef, isListVisible);

const currentValues = computed(() =>
  Array.isArray(templateData.value.value) ? templateData.value.value : [],
);

const pillItems = computed(() => {
  const data = templateData.value;
  const source = updateListItems(
    (data.items ?? []) as ListItem<any>[],
    data as unknown as ListProps<any>,
  );
  return selectedPills(currentValues.value, source, data.labelField as string, listItems.value);
});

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

const openPanel = () => {
  triggerRef.value?.closePillsDropdown();
  isListVisible.value = true;
  setTimeout(() => listRef.value?.scrollToSelectedIndex(), 0);
};

const toggleValue = (val: OptionValue) => {
  if (templateData.value.disabled || templateData.value.readonly) return;

  const current = currentValues.value;
  if (current.includes(val)) {
    onValueChanged(current.filter((v) => v !== val));
    return;
  }
  onValueChanged([...current, val]);
};

const handleVisibleItemsChange = (e: Event) => {
  visibleItems.value = (e as CustomEvent<GuiVisibleItem<any>[]>).detail;
};

const handleUpdateItems = (e: Event) => {
  const items = (e as CustomEvent).detail;
  listItems.value = items ? [...items] : [];
};

const handleListChange = (e: Event) => {
  toggleValue((e as CustomEvent).detail.value);
};

const handlePanelMouseDown = (event: MouseEvent) => {
  const target = event.target as Node;
  if (listRef.value && listRef.value.contains(target)) return;
  event.preventDefault();
};

const handleDocumentClick = (event: MouseEvent) => {
  if (!isListVisible.value) return;
  const target = event.target as Node;
  const clickedTrigger = triggerRef.value && triggerRef.value.contains(target);
  const clickedPanel = panelRef.value && panelRef.value.contains(target);
  if (!clickedTrigger && !clickedPanel) closeList();
};

onMounted(() => {
  document.addEventListener('click', handleDocumentClick);
});

watch(listRef, (el) => {
  if (!labelRef.value) return;
  const targets = [triggerRef.value?.input, el].filter(Boolean) as HTMLElement[];
  if (targets.length) {
    labelRef.value.targetElement = targets;
  }
});

onUnmounted(() => {
  document.removeEventListener('click', handleDocumentClick);
});

const handleTriggerKeyDown = (event: KeyboardEvent) => {
  if (event.key === 'ArrowDown') {
    event.preventDefault();
    openPanel();
    setTimeout(() => listRef.value?.focus(), 0);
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

// A click on the search field opens the list, not one on a pill. Focus alone does not (APG
// combobox).
const handleTriggerClick = (e: MouseEvent) => {
  if (isListVisible.value) return;
  if (e.target !== triggerRef.value?.input) return;
  openPanel();
};

// Escape and Alt+ArrowUp close the list and return focus to the field (APG combobox).
const handleWidgetKeyDown = (event: KeyboardEvent) => {
  const closing = event.key === 'Escape' || (event.altKey && event.key === 'ArrowUp');
  if (!closing || !isListVisible.value) return;
  event.preventDefault();
  event.stopPropagation();
  isListVisible.value = false;
  isFiltering.value = false;
  triggerRef.value?.focusInput();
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
    triggerRef.value?.focusInput();
  } else {
    triggerRef.value?.focusInput();
    openPanel();
  }
};

const handlePillRemove = (e: Event) => {
  const key = (e as CustomEvent).detail?.key;
  const val = currentValues.value.find((v) => String(v) === key);
  if (val === undefined) return;
  toggleValue(val);
};

const handlePillsDropdownToggle = (e: Event) => {
  if ((e as CustomEvent).detail?.open && isListVisible.value) {
    isListVisible.value = false;
  }
};

const ItemRenderer = useItemRenderer(
  () => templateData.value.itemRenderer as string | undefined,
  DefaultMultiListItemRenderer as Component,
);
</script>

<template>
  <div class="gui-multi-dropdown gui-field">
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
      <gui-multi-select-trigger
        ref="triggerRef"
        :uid="uid"
        :id-prefix="formName"
        :pills="pillItems"
        :errors="templateData.errors"
        :touched="templateData.touched"
        :required="required"
        :disabled="isDisabled"
        :readOnly="isReadOnly"
        :placeholder="templateData.placeholder ?? ''"
        :icon="templateData.icon"
        :autocomplete="templateData.autocomplete"
        :hasLabel="!!templateData.label"
        :hasHint="!!templateData.hint"
        :panelOpen="isListVisible"
        :panelId="`${domId}-list`"
        :removeAriaLabel="templateData.removeAriaLabel"
        :removeIcon="templateData.removeIcon"
        :compactAriaLabel="`${pillItems.length} selected`"
        @keydown="handleTriggerKeyDown"
        @input="handleInputFilter"
        @click="handleTriggerClick"
        @gui-pill-remove="handlePillRemove"
        @gui-dropdown-toggle="handlePillsDropdownToggle"
      ></gui-multi-select-trigger>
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
        <gui-multi-list
          ref="listRef"
          :id="`${domId}-list`"
          :uid="uid"
          :id-prefix="formName"
          :values="currentValues"
          :valueField="templateData.valueField"
          :items="isFiltering && !asyncFiltering ? filteredItems : templateData.items"
          :itemHeight="templateData.itemHeight"
          :height="templateData.height"
          :required="required"
          :touched="templateData.touched"
          :disabled="isDisabled || isReadOnly"
          :readOnly="isReadOnly"
          :hidden="!isListVisible"
          @gui-item-toggle="handleListChange"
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
                  return isObject && labelField && ItemRenderer === DefaultMultiListItemRenderer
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
        </gui-multi-list>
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
