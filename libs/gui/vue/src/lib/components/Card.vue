<script setup lang="ts">
import type { LayoutWidget, WithWidget } from '@golemui/core';
import { useLayoutWidget, WidgetRenderer } from '@golemui/vue';
import {
  cardClasses,
  cardHeadingTag,
  cardRegions,
  warnCardProblems,
  type CardProps,
} from '@golemui/gui-shared/internals';
import { computed, watchEffect } from 'vue';

// The card layout widget: the `.gui-card` classes, with the child each of `media`, `body` and
// `footer` names in its region, and the title and subtitle in the header.
const props = defineProps<WithWidget>();
const widget = props.widget as LayoutWidget;
const { uid, domId, templateData } = useLayoutWidget<CardProps>(widget);

const regions = computed(() =>
  cardRegions(widget.uid, templateData.value, widget.children, templateData.value.children),
);
watchEffect(() => warnCardProblems(widget.uid, regions.value.problems));
const titleTag = computed(() => cardHeadingTag(templateData.value.headingLevel));
const classes = computed(() => cardClasses(templateData.value.variant));
</script>

<template>
  <div class="gui-card-field gui-field">
    <div :id="domId" :class="classes">
      <div v-if="regions.media" class="gui-card__media" :data-cy="`${uid}_media`">
        <WidgetRenderer :widget="regions.media" />
      </div>
      <div v-if="templateData.title" class="gui-card__header">
        <component :is="titleTag" class="gui-card__title" :data-cy="`${uid}_title`">
          {{ templateData.title }}
        </component>
        <p v-if="templateData.subtitle" class="gui-card__subtitle" :data-cy="`${uid}_subtitle`">
          {{ templateData.subtitle }}
        </p>
      </div>
      <div v-if="regions.body" class="gui-card__body" :data-cy="`${uid}_body`">
        <WidgetRenderer :widget="regions.body" />
      </div>
      <div v-if="regions.footer" class="gui-card__footer" :data-cy="`${uid}_footer`">
        <WidgetRenderer :widget="regions.footer" />
      </div>
    </div>
  </div>
</template>
