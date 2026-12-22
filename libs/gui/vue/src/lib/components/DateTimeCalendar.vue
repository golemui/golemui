<script setup lang="ts">
import type { InputWidget, WithWidget } from '@golemui/core';
import { useInputWidget } from '@golemui/vue';
import type { DateTimeCalendarProps } from '@golemui/gui-shared/internals';
import { computed, onUnmounted, ref, watch } from 'vue';
import '@golemui/gui-components/date-time-calendar';

const props = defineProps<WithWidget>();
const widget = props.widget as InputWidget<string>;
const { uid, formName, templateData, onValueChanged, onBlur, injectValidationIssues } =
  useInputWidget<string, DateTimeCalendarProps>(widget);

const required = computed(() => templateData.value.validator?.required);

// Vue coerces absent props to falsy DOM values (undefined numbers become 0,
// undefined strings ''), which would break Intl formats and render 0 panels
const dayFormat = computed(() => templateData.value.dayFormat || 'numeric');
const weekdayFormat = computed(() => templateData.value.weekdayFormat || 'narrow');
const monthFormat = computed(() => templateData.value.monthFormat || 'long');
const numberOfMonths = computed(() => templateData.value.numberOfMonths ?? 1);

const calendarRef = ref<HTMLElement | null>(null);
const changeHandler = (e: Event) => {
  injectValidationIssues(null);
  onValueChanged((e as CustomEvent).detail.value);
};
const errorHandler = (e: Event) => {
  // An empty message withdraws the error.
  const message = (e as CustomEvent).detail.message as string;
  injectValidationIssues(message ? [message] : null);
};

let currentEl: HTMLElement | null = null;
watch(calendarRef, (el) => {
  if (currentEl) {
    currentEl.removeEventListener('gui-input', changeHandler);
    currentEl.removeEventListener('gui-input-error', errorHandler);
    currentEl.removeEventListener('gui-blur', onBlur);
  }
  currentEl = el;
  if (el) {
    el.addEventListener('gui-input', changeHandler);
    el.addEventListener('gui-input-error', errorHandler);
    el.addEventListener('gui-blur', onBlur);
  }
});

onUnmounted(() => {
  currentEl?.removeEventListener('gui-input', changeHandler);
  currentEl?.removeEventListener('gui-input-error', errorHandler);
  currentEl?.removeEventListener('gui-blur', onBlur);
});
</script>

<template>
  <div class="gui-date-time-calendar gui-field">
    <gui-date-time-calendar
      ref="calendarRef"
      :uid="uid"
      :id-prefix="formName"
      :label="templateData.label"
      :hint="templateData.hint"
      :errors="templateData.errors"
      :touched="templateData.touched"
      :required="required"
      :disabled="templateData.disabled"
      :readOnly="templateData.readonly"
      :value="templateData.value"
      :prevMonthIcon="templateData.prevMonthIcon"
      :nextMonthIcon="templateData.nextMonthIcon"
      :prevMonthAriaLabel="templateData.prevMonthAriaLabel"
      :nextMonthAriaLabel="templateData.nextMonthAriaLabel"
      :selectYearAriaLabel="templateData.selectYearAriaLabel"
      :yearGridAriaLabel="templateData.yearGridAriaLabel"
      :dayFormat.prop="dayFormat"
      :weekdayFormat.prop="weekdayFormat"
      :monthFormat.prop="monthFormat"
      :minDate="templateData.minDate"
      :maxDate="templateData.maxDate"
      :disabledRanges.prop="templateData.disabledRanges"
      :numberOfMonths.prop="numberOfMonths"
      :localeId="templateData.lang"
      :hourFormat="templateData.hourFormat"
      :minuteStep="templateData.minuteStep"
      :minTime="templateData.minTime"
      :maxTime="templateData.maxTime"
      :disabledTimeRanges.prop="templateData.disabledTimeRanges"
      :allowCustomTime="templateData.allowCustomTime"
      :timeLabel="templateData.timeLabel"
      :minTimeMessage="templateData.minTimeMessage"
      :maxTimeMessage="templateData.maxTimeMessage"
      :disabledTimeRangeMessage="templateData.disabledTimeRangeMessage"
      :noAvailableTimesMessage="templateData.noAvailableTimesMessage"
      :incompleteMessage="templateData.incompleteMessage"
    />
  </div>
</template>
