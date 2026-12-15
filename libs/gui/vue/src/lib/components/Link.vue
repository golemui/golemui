<script setup lang="ts">
import type { ActionWidget, WithWidget } from '@golemui/core';
import { useActionWidget } from '@golemui/vue';
import { widgetTooltip, type LinkProps } from '@golemui/gui-shared/internals';
import { safeHref } from '@golemui/gui-components/internals';
import { computed } from 'vue';
import '@golemui/gui-components/link';
import '@golemui/gui-components/tooltip';

const props = defineProps<WithWidget>();
const widget = props.widget as ActionWidget;
const { uid, domId, formName, templateData, emitClick } = useActionWidget<LinkProps>(widget);

// Mirror the Lit element's class-field defaults so Vue never sends '' or undefined
// to an enum prop (which Lit's String converter would coerce to '', overriding the default).
const variant = computed(() => templateData.value.variant || 'inline');
const iconPosition = computed(() => templateData.value.iconPosition || 'left');
// A disabled link has no href, so it renders its label as text.
const href = computed(() =>
  templateData.value.disabled === true ? undefined : templateData.value.href,
);
const tooltip = computed(() =>
  widgetTooltip(
    domId,
    templateData.value.tooltip,
    templateData.value.label,
    templateData.value.ariaLabel,
  ),
);
const ariaLabel = computed(() =>
  tooltip.value?.type === 'label' ? tooltip.value.text : templateData.value.ariaLabel,
);

// The href the link follows, or none when it renders as text.
const onClick = () => {
  if (templateData.value.disabled === true) return;
  emitClick({ href: safeHref(templateData.value.href) });
};
</script>

<template>
  <div class="gui-link gui-field">
    <gui-link
      :uid="uid"
      :id-prefix="formName"
      :label="templateData.label"
      :href.prop="href"
      :target.prop="templateData.target"
      :variant.prop="variant"
      :icon="templateData.icon"
      :iconPosition.prop="iconPosition"
      :linkAriaLabel="ariaLabel"
      :aria-describedby="tooltip?.type === 'description' ? tooltip.id : undefined"
      @click="onClick"
    />
    <gui-tooltip
      v-if="tooltip"
      :id="tooltip.id"
      role="tooltip"
      popover="manual"
      :for="domId"
      :type.prop="tooltip.type"
    >
      {{ tooltip.text }}
    </gui-tooltip>
  </div>
</template>
