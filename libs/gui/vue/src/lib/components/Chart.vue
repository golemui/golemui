<script setup lang="ts">
import type { DisplayWidget, WithWidget } from '@golemui/core';
import { useDisplayWidget } from '@golemui/vue';
import type { ChartSelectDetail } from '@golemui/gui-components';
import type { ChartProps } from '@golemui/gui-shared/internals';
import '@golemui/gui-components/chart';

const props = defineProps<WithWidget>();
const widget = props.widget as DisplayWidget;
const { uid, formName, templateData, emitClick } = useDisplayWidget<ChartProps>(widget);

// Emits `click` with the point that the user picked.
const onSelect = (event: Event) => emitClick((event as CustomEvent<ChartSelectDetail>).detail);
</script>

<template>
  <div class="gui-chart-field gui-field">
    <gui-chart
      :uid="uid"
      :id-prefix="formName"
      :chartType.prop="templateData.chartType"
      :caption.prop="templateData.caption"
      :rows.prop="templateData.rows"
      :x.prop="templateData.x"
      :series.prop="templateData.series"
      :ratio.prop="templateData.ratio || '16/9'"
      :localeId.prop="templateData.lang"
      :dependencies.prop="templateData.deps"
      @gui-select="onSelect"
    />
  </div>
</template>
