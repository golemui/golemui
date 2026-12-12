<script setup lang="ts">
import { widgetErrorsDemo } from '@golemui/apps-shared';
import type { WidgetErrors } from '@golemui/core';
import { GuiForm } from '@golemui/gui-vue';
import type { GuiFormInitConfig } from '@golemui/gui-shared';
import { computed, ref, shallowRef } from 'vue';

// The server sends a fallback in the place of the alert and of the amount input, and no report.
// The panel shows the reports that the form sends in the browser.
const config: GuiFormInitConfig = {
  formName: 'json-widget-errors',
  formDef: widgetErrorsDemo.form,
  data: widgetErrorsDemo.data,
};

const report = shallowRef<WidgetErrors | null>(null);
const reportCount = ref(0);

const shownReport = computed(() =>
  report.value === null ? 'No report yet' : JSON.stringify(report.value, null, 2),
);

const onWidgetErrors = (nextReport: WidgetErrors) => {
  report.value = nextReport;
  reportCount.value += 1;
};
</script>

<template>
  <div>
    <GuiForm :config="config" @widget-errors="onWidgetErrors" />
    <section>
      <h2>Widget errors</h2>
      <p>
        Reports: <span data-testid="report-count">{{ reportCount }}</span>
      </p>
      <pre class="we-output" data-testid="widget-errors">{{ shownReport }}</pre>
    </section>
  </div>
</template>

<style scoped>
.we-output {
  margin: 0;
  padding: 0.5rem;
  background: rgba(127, 127, 127, 0.12);
  border-radius: 4px;
  white-space: pre-wrap;
  word-break: break-word;
  font-family: ui-monospace, SFMono-Regular, Menlo, monospace;
  font-size: 0.8rem;
}
</style>
