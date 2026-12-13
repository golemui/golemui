<script setup lang="ts">
import { widgetErrorsDemo } from '@golemui/apps-shared';
import type { FormSubmitEvent, WidgetErrors } from '@golemui/core';
import { GuiForm } from '@golemui/gui-vue';
import type { GuiFormInitConfig } from '@golemui/gui-shared';
import { computed, ref, shallowRef } from 'vue';
import { RouterLink } from 'vue-router';
import CustomWidgetErrorFallback from './CustomWidgetErrorFallback.vue';

// A plain object for the life of the page, so a render of the page gives the form the same
// config.
const config: GuiFormInitConfig = {
  formDef: widgetErrorsDemo.form,
  data: widgetErrorsDemo.data,
};

const report = shallowRef<WidgetErrors | null>(null);
const reportCount = ref(0);
const submittedData = ref('');
const usesCustomFallback = ref(false);
const pageRenders = ref(1);

const shownReport = computed(() =>
  report.value === null ? 'No report yet' : JSON.stringify(report.value, null, 2),
);

// A new key starts the form again, so the form has the chosen fallback from its start.
const formKey = computed(() => (usesCustomFallback.value ? 'custom-fallback' : 'default-fallback'));

const onWidgetErrors = (nextReport: WidgetErrors) => {
  report.value = nextReport;
  reportCount.value += 1;
};

const onFormSubmit = (event: FormSubmitEvent) => {
  submittedData.value = JSON.stringify(event.data, null, 2);
};
</script>

<template>
  <p>
    <RouterLink to="/">Back to the list</RouterLink>
  </p>
  <div class="we-page">
    <GuiForm
      :key="formKey"
      :config="config"
      :widget-error-fallback="usesCustomFallback ? CustomWidgetErrorFallback : undefined"
      @form-submit="onFormSubmit"
      @widget-errors="onWidgetErrors"
    />

    <div class="we-panel">
      <section>
        <h2>Widget errors</h2>
        <p>
          Reports: <span data-testid="report-count">{{ reportCount }}</span>
        </p>
        <pre class="we-output" data-testid="widget-errors">{{ shownReport }}</pre>
      </section>

      <section>
        <h2>Last submit</h2>
        <pre class="we-output" data-testid="submitted-data">{{
          submittedData || 'No submit yet'
        }}</pre>
      </section>

      <section>
        <h2>Fallback</h2>
        <label>
          <input v-model="usesCustomFallback" type="checkbox" />
          Custom fallback
        </label>
        <p>The form starts again with the other fallback.</p>
      </section>

      <section>
        <h2>The page</h2>
        <p>
          Renders of the page: <span data-testid="page-renders">{{ pageRenders }}</span>
        </p>
        <button type="button" @click="pageRenders += 1">Render the page again</button>
        <p>The form gets the same config, so it sends no report again.</p>
      </section>
    </div>
  </div>
</template>

<style scoped>
.we-page {
  display: grid;
  grid-template-columns: minmax(0, 1fr) minmax(0, 1fr);
  gap: 1.5rem;
  align-items: start;
}
.we-panel {
  display: grid;
  gap: 1rem;
  font-size: 0.9rem;
}
.we-panel h2 {
  font-size: 1rem;
  margin: 0 0 0.4rem 0;
}
.we-panel label {
  display: block;
  margin: 0.15rem 0;
}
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
@media (max-width: 900px) {
  .we-page {
    grid-template-columns: minmax(0, 1fr);
  }
}
</style>
