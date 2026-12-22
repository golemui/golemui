import type { InputWidget, WithWidget } from '@golemui/core';
import { InputWidgetAdapter, type LitFormContext, formContext, inputContext } from '@golemui/lit';
import type { DateTimeRange, MultiRangeDateTimePickerProps } from '@golemui/gui-shared/internals';
import '@golemui/gui-components/multi-range-date-time-picker';
import { consume, provide } from '@lit/context';
import { html, LitElement } from 'lit';
import { property } from 'lit/decorators.js';
import { safeDefine, unsubscribeAll } from '@golemui/lit/internals';
import { type Subscription } from 'rxjs';

export class MultiRangeDateTimePickerElement extends LitElement implements WithWidget {
  widget!: InputWidget<DateTimeRange[]>;

  @consume({ context: formContext })
  @property({ attribute: false })
  formContext!: LitFormContext<any>;

  @provide({ context: inputContext })
  adapter = new InputWidgetAdapter<DateTimeRange[], MultiRangeDateTimePickerProps>();

  subscriptions: Subscription[] = [];

  override createRenderRoot() {
    return this;
  }

  override connectedCallback() {
    super.connectedCallback();
    this.classList.add('gui-multi-range-date-time-picker', 'gui-field');
    this.adapter.context = this.formContext;
    this.adapter.init(this.widget);

    this.subscriptions.push(
      this.adapter.templateDataChanged$.subscribe(() => this.requestUpdate()),
    );
  }

  override render() {
    super.render();

    const templateData = this.adapter.templateData;

    return html`
      <gui-multi-range-date-time-picker
        .uid=${this.widget.uid}
        .idPrefix=${this.adapter.formName}
        .label=${templateData.label}
        .hint=${templateData.hint}
        .icon=${templateData.icon}
        .errors=${templateData.errors}
        .touched=${templateData.touched}
        ?required=${templateData.validator?.required}
        ?disabled=${templateData.disabled}
        ?readonly=${templateData.readonly}
        .value=${templateData.value}
        .separator=${templateData.separator as string}
        .removePillAriaLabel=${templateData.removePillAriaLabel}
        .startDateTimeAriaLabel=${templateData.startDateTimeAriaLabel as string}
        .endDateTimeAriaLabel=${templateData.endDateTimeAriaLabel as string}
        .invalidDateMessage=${templateData.invalidDateMessage as string}
        .prevMonthIcon=${templateData.prevMonthIcon}
        .nextMonthIcon=${templateData.nextMonthIcon}
        .prevMonthAriaLabel=${templateData.prevMonthAriaLabel}
        .nextMonthAriaLabel=${templateData.nextMonthAriaLabel}
        .selectYearAriaLabel=${templateData.selectYearAriaLabel}
        .yearGridAriaLabel=${templateData.yearGridAriaLabel}
        .dayFormat=${templateData.dayFormat}
        .weekdayFormat=${templateData.weekdayFormat}
        .monthFormat=${templateData.monthFormat}
        .numberOfMonths=${templateData.numberOfMonths}
        .localeId=${templateData.lang}
        .toggleAriaLabel=${templateData.toggleAriaLabel}
        .dayAriaLabel=${templateData.dayAriaLabel}
        .monthAriaLabel=${templateData.monthAriaLabel}
        .yearAriaLabel=${templateData.yearAriaLabel}
        .hourAriaLabel=${templateData.hourAriaLabel}
        .minuteAriaLabel=${templateData.minuteAriaLabel}
        .dayPeriodAriaLabel=${templateData.dayPeriodAriaLabel}
        .hourFormat=${templateData.hourFormat}
        .minuteStep=${templateData.minuteStep}
        ?allow-custom-time=${templateData.allowCustomTime}
        .startTimeLabel=${templateData.startTimeLabel as string}
        .endTimeLabel=${templateData.endTimeLabel as string}
        .minDateTime=${templateData.minDateTime}
        .maxDateTime=${templateData.maxDateTime}
        .disabledRanges=${templateData.disabledRanges}
        .minDateTimeMessage=${templateData.minDateTimeMessage as string}
        .maxDateTimeMessage=${templateData.maxDateTimeMessage as string}
        .disabledRangeMessage=${templateData.disabledRangeMessage as string}
        .noAvailableTimesMessage=${templateData.noAvailableTimesMessage as string}
        .incompleteMessage=${templateData.incompleteMessage as string}
        ?allow-edit=${templateData.allowEdit}
        .editLabel=${templateData.editLabel as string}
        .editAriaLabel=${templateData.editAriaLabel as string}
        .confirmEditLabel=${templateData.confirmEditLabel as string}
        .cancelEditLabel=${templateData.cancelEditLabel as string}
        .editStartedMessage=${templateData.editStartedMessage as string}
        .editCommittedMessage=${templateData.editCommittedMessage as string}
        .editCancelledMessage=${templateData.editCancelledMessage as string}
        .dayCountAriaLabel=${templateData.dayCountAriaLabel as string}
        .disabledDayCountAriaLabel=${templateData.disabledDayCountAriaLabel as string}
        @gui-input=${this.valueChanged}
        @gui-input-error=${this.onInputError}
        @gui-blur=${() => this.adapter.onBlur()}
      ></gui-multi-range-date-time-picker>
    `;
  }

  valueChanged(event: CustomEvent) {
    this.adapter.injectValidationIssues(null);
    this.adapter.onValueChanged(event.detail.value);
  }

  onInputError(event: CustomEvent) {
    // An empty message withdraws the error.
    const message = event.detail.message as string;
    this.adapter.injectValidationIssues(message ? [message] : null);
    // Surface the error immediately on a completed selection, without waiting
    // for a click-outside blur.
    this.adapter.onBlur();
  }

  override disconnectedCallback() {
    super.disconnectedCallback();
    this.adapter.destroy();
    unsubscribeAll(this.subscriptions);
  }
}

safeDefine('gui-multi-range-date-time-picker-input', MultiRangeDateTimePickerElement);
