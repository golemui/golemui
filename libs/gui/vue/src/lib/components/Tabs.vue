<script setup lang="ts">
import type { LayoutWidget, WithWidget } from '@golemui/core';
import { useLayoutWidget, WidgetRenderer } from '@golemui/vue';
import type { GuiTabChangeEventDetail } from '@golemui/gui-components';
import {
  addTabsParts,
  repeaterIndexSuffix,
  tabButtonCy,
  tabButtonId,
  tabPanelCy,
  tabPanelId,
  type TabsProps,
} from '@golemui/gui-shared/internals';
import { computed, ref, watch } from 'vue';
import { useLayoutParts } from './shared/use-layout-parts.js';
import '@golemui/gui-components/tabs';

const props = defineProps<WithWidget>();
const widget = props.widget as LayoutWidget;
const { domId, templateData, onChange } = useLayoutWidget<TabsProps>(widget);
const layoutRef = useLayoutParts((host) => addTabsParts(host, domId));

const activeTab = ref<string | undefined>(templateData.value.defaultOpen);
// Tab uids come from the props without row indexes, the panel children come from the store with
// them, so the lookup adds this layout's own suffix.
const rowIndexSuffix = repeaterIndexSuffix(widget.uid);

watch(
  () => templateData.value.defaultOpen,
  (value) => {
    if (value) activeTab.value = value;
  },
);

// Panels are built from the tab list, not from the children, so a tab and its panel always carry
// the same uid. A tab whose child is hidden by a `when` keeps its header and gets no panel.
const panels = computed(() => {
  const tabs = templateData.value.tabs ?? [];
  const active = activeTab.value ?? tabs[0]?.uid;
  const sections = templateData.value.children;

  return tabs
    .map((tab) => ({
      tab,
      child: sections.find((section) => section.uid === `${tab.uid}${rowIndexSuffix}`),
      isActive: tab.uid === active,
    }))
    .filter(
      ({ child, isActive }) =>
        child !== undefined && (isActive || templateData.value.renderMode !== 'activeOnly'),
    );
});

const onTabChange = (event: CustomEvent<GuiTabChangeEventDetail>) => {
  // A tab set nested in a panel fires its own.
  if (event.target !== event.currentTarget) return;
  activeTab.value = event.detail.value;
  onChange(event.detail.value);
};
</script>

<template>
  <div ref="layoutRef" class="gui-tabs gui-field">
    <gui-tabs :id="domId" :active.prop="activeTab" @gui-tab-change="onTabChange">
      <gui-tab-list>
        <gui-tab
          v-for="tab in templateData.tabs"
          :key="tab.uid"
          :panel="tab.uid"
          :id="tabButtonId(domId, tab.uid)"
          :data-cy="tabButtonCy(widget.uid, tab.uid)"
        >
          {{ tab.label }}
        </gui-tab>
      </gui-tab-list>
      <gui-tab-panel
        v-for="panel in panels"
        :key="panel.tab.uid"
        :name="panel.tab.uid"
        :id="tabPanelId(domId, panel.tab.uid)"
        :data-cy="tabPanelCy(widget.uid, panel.tab.uid)"
        :hidden="!panel.isActive"
      >
        <WidgetRenderer :widget="panel.child!" />
      </gui-tab-panel>
    </gui-tabs>
  </div>
</template>
