import type { InputWidget, WithWidget } from '@golemui/core';
import { InputWidgetAdapter, type LitFormContext, formContext, inputContext } from '@golemui/lit';
import type { DateTimeRange, MultiRangeDateTimeInputProps } from '@golemui/gui-shared/internals';
import '@golemui/gui-components/multi-range-date-time-input';
import { consume, provide } from '@lit/context';
import { html, LitElement } from 'lit';
import { property } from 'lit/decorators.js';
import { safeDefine, unsubscribeAll } from '@golemui/lit/internals';
import { type Subscription } from 'rxjs';

export class MultiRangeDateTimeInputElement extends LitElement implements WithWidget {
  widget!: InputWidget<DateTimeRange[]>;

  @consume({ context: formContext })
  @property({ attribute: false })
  formContext!: LitFormContext<any>;

  @provide({ context: inputContext })
  adapter = new InputWidgetAdapter<DateTimeRange[], MultiRangeDateTimeInputProps>();

  subscriptions: Subscription[] = [];

  override createRenderRoot() {
    return this;
  }

  override connectedCallback() {
    super.connectedCallback();
    this.classList.add('gui-multi-range-date-time', 'gui-field');
    this.adapter.context = this.formContext;
    this.adapter.init(this.widget);

    this.subscriptions.push(
      this.adapter.templateDataChanged$.subscribe(() => this.requestUpdate()),
    );
  }

  override render() {
    super.render();

    return html`
      <gui-multi-range-date-time
        .uid=${this.widget.uid}
        .idPrefix=${this.adapter.formName}
        .label=${this.adapter.templateData.label}
        .hint=${this.adapter.templateData.hint}
        .icon=${this.adapter.templateData.icon}
        .errors=${this.adapter.templateData.errors}
        .touched=${this.adapter.templateData.touched}
        ?required=${this.adapter.templateData.validator?.required}
        ?disabled=${this.adapter.templateData.disabled}
        ?readonly=${this.adapter.templateData.readonly}
        .value=${this.adapter.templateData.value}
        .localeId=${this.adapter.templateData.lang}
        .dayAriaLabel=${this.adapter.templateData.dayAriaLabel}
        .monthAriaLabel=${this.adapter.templateData.monthAriaLabel}
        .yearAriaLabel=${this.adapter.templateData.yearAriaLabel}
        .hourAriaLabel=${this.adapter.templateData.hourAriaLabel}
        .minuteAriaLabel=${this.adapter.templateData.minuteAriaLabel}
        .dayPeriodAriaLabel=${this.adapter.templateData.dayPeriodAriaLabel}
        .separator=${this.adapter.templateData.separator}
        .removePillAriaLabel=${this.adapter.templateData.removePillAriaLabel}
        .startDateTimeAriaLabel=${this.adapter.templateData.startDateTimeAriaLabel}
        .endDateTimeAriaLabel=${this.adapter.templateData.endDateTimeAriaLabel}
        .hourFormat=${this.adapter.templateData.hourFormat}
        .minuteStep=${this.adapter.templateData.minuteStep}
        .minDateTime=${this.adapter.templateData.minDateTime}
        .maxDateTime=${this.adapter.templateData.maxDateTime}
        .invalidDateMessage=${this.adapter.templateData.invalidDateMessage as string}
        .minDateTimeMessage=${this.adapter.templateData.minDateTimeMessage as string}
        .maxDateTimeMessage=${this.adapter.templateData.maxDateTimeMessage as string}
        .incompleteMessage=${this.adapter.templateData.incompleteMessage as string}
        ?allow-edit=${this.adapter.templateData.allowEdit}
        .editLabel=${this.adapter.templateData.editLabel as string}
        .editAriaLabel=${this.adapter.templateData.editAriaLabel as string}
        .confirmEditLabel=${this.adapter.templateData.confirmEditLabel as string}
        .cancelEditLabel=${this.adapter.templateData.cancelEditLabel as string}
        .editStartedMessage=${this.adapter.templateData.editStartedMessage as string}
        .editCommittedMessage=${this.adapter.templateData.editCommittedMessage as string}
        .editCancelledMessage=${this.adapter.templateData.editCancelledMessage as string}
        @gui-input=${this.valueChanged}
        @gui-input-error=${this.onInputError}
        @gui-blur=${() => this.adapter.onBlur()}
      ></gui-multi-range-date-time>
    `;
  }

  valueChanged(event: CustomEvent) {
    this.adapter.injectValidationIssues(null);
    this.adapter.onValueChanged(event.detail.value);
  }

  onInputError(event: CustomEvent) {
    this.adapter.injectValidationIssues([event.detail.message]);
  }

  override disconnectedCallback() {
    super.disconnectedCallback();
    this.adapter.destroy();
    unsubscribeAll(this.subscriptions);
  }
}

safeDefine('gui-multi-range-date-time-input', MultiRangeDateTimeInputElement);
