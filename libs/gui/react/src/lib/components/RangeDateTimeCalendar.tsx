import type { InputWidget, WithWidget } from '@golemui/core';
import { useInputWidget } from '@golemui/react';
import type { DateTimeRange, RangeDateTimeCalendarProps } from '@golemui/gui-shared/internals';
import { useCallback } from 'react';
import { GuiRangeDateTimeCalendarReact } from '../web-components.js';
import '../styles.scss';

export function RangeDateTimeCalendar(widgetInstance: WithWidget) {
  const widget = widgetInstance.widget as InputWidget<DateTimeRange>;
  const { uid, formName, templateData, onBlur, onValueChanged, injectValidationIssues } =
    useInputWidget<DateTimeRange, RangeDateTimeCalendarProps>(widget);
  const { value, errors, touched } = templateData;

  const handleChange = useCallback(
    (e: Event) => {
      injectValidationIssues(null);
      onValueChanged((e as CustomEvent).detail.value);
    },
    [injectValidationIssues, onValueChanged],
  );

  // An empty message withdraws the error.
  const handleInputError = useCallback(
    (e: Event) => {
      const message = (e as CustomEvent).detail.message as string;
      injectValidationIssues(message ? [message] : null);
      // Surface the error immediately on a completed selection.
      onBlur();
    },
    [injectValidationIssues, onBlur],
  );

  const isRequired = templateData.validator?.required;

  return (
    <div className="gui-range-date-time-calendar gui-field">
      <GuiRangeDateTimeCalendarReact
        uid={uid}
        idPrefix={formName}
        label={templateData.label as string}
        hint={templateData.hint}
        errors={errors}
        touched={touched}
        required={isRequired}
        disabled={templateData.disabled as boolean}
        readOnly={templateData.readonly as boolean}
        value={value}
        prevMonthIcon={templateData.prevMonthIcon}
        nextMonthIcon={templateData.nextMonthIcon}
        prevMonthAriaLabel={templateData.prevMonthAriaLabel}
        nextMonthAriaLabel={templateData.nextMonthAriaLabel}
        selectYearAriaLabel={templateData.selectYearAriaLabel}
        yearGridAriaLabel={templateData.yearGridAriaLabel}
        dayFormat={templateData.dayFormat}
        weekdayFormat={templateData.weekdayFormat}
        monthFormat={templateData.monthFormat}
        numberOfMonths={templateData.numberOfMonths}
        localeId={templateData.lang}
        hourFormat={templateData.hourFormat}
        minuteStep={templateData.minuteStep}
        allowCustomTime={templateData.allowCustomTime}
        startTimeLabel={templateData.startTimeLabel as string}
        endTimeLabel={templateData.endTimeLabel as string}
        minDateTime={templateData.minDateTime}
        maxDateTime={templateData.maxDateTime}
        disabledRanges={templateData.disabledRanges}
        minDateTimeMessage={templateData.minDateTimeMessage as string}
        maxDateTimeMessage={templateData.maxDateTimeMessage as string}
        disabledRangeMessage={templateData.disabledRangeMessage as string}
        noAvailableTimesMessage={templateData.noAvailableTimesMessage as string}
        incompleteMessage={templateData.incompleteMessage as string}
        disabledDayCountAriaLabel={templateData.disabledDayCountAriaLabel as string}
        onGuiInput={handleChange}
        onGuiBlur={onBlur}
        onGuiInputError={handleInputError}
      />
    </div>
  );
}
