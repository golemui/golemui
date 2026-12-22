import type { InputWidget, WithWidget } from '@golemui/core';
import { InputWidgetAdapter, type LitFormContext, formContext, inputContext } from '@golemui/lit';
import type { CompleteDateRange, RangeCalendarProps } from '@golemui/gui-shared/internals';
import '@golemui/gui-components/range-calendar';
import { consume, provide } from '@lit/context';
import { html, LitElement } from 'lit';
import { property } from 'lit/decorators.js';
import { safeDefine, unsubscribeAll } from '@golemui/lit/internals';
import { type Subscription } from 'rxjs';

export class RangeCalendarElement extends LitElement implements WithWidget {
  widget!: InputWidget<CompleteDateRange>;

  @consume({ context: formContext })
  @property({ attribute: false })
  formContext!: LitFormContext<any>;

  @provide({ context: inputContext })
  adapter = new InputWidgetAdapter<CompleteDateRange, RangeCalendarProps>();

  subscriptions: Subscription[] = [];

  override createRenderRoot() {
    return this;
  }

  override connectedCallback() {
    super.connectedCallback();
    this.classList.add('gui-range-calendar', 'gui-field');
    this.adapter.context = this.formContext;
    this.adapter.init(this.widget);

    this.subscriptions.push(
      this.adapter.templateDataChanged$.subscribe(() => this.requestUpdate()),
    );
  }

  override render() {
    super.render();

    return html`
      <gui-range-calendar
        .uid=${this.widget.uid}
        .idPrefix=${this.adapter.formName}
        .label=${this.adapter.templateData.label}
        .hint=${this.adapter.templateData.hint}
        .errors=${this.adapter.templateData.errors}
        .touched=${this.adapter.templateData.touched}
        ?required=${this.adapter.templateData.validator?.required}
        ?disabled=${this.adapter.templateData.disabled}
        ?readonly=${this.adapter.templateData.readonly}
        .value=${this.adapter.templateData.value}
        .prevMonthIcon=${this.adapter.templateData.prevMonthIcon}
        .nextMonthIcon=${this.adapter.templateData.nextMonthIcon}
        .prevMonthAriaLabel=${this.adapter.templateData.prevMonthAriaLabel}
        .nextMonthAriaLabel=${this.adapter.templateData.nextMonthAriaLabel}
        .selectYearAriaLabel=${this.adapter.templateData.selectYearAriaLabel}
        .yearGridAriaLabel=${this.adapter.templateData.yearGridAriaLabel}
        .dayFormat=${this.adapter.templateData.dayFormat}
        .weekdayFormat=${this.adapter.templateData.weekdayFormat}
        .monthFormat=${this.adapter.templateData.monthFormat}
        .minDate=${this.adapter.templateData.minDate}
        .maxDate=${this.adapter.templateData.maxDate}
        .disabledRanges=${this.adapter.templateData.disabledRanges}
        .disabledDateRangeMessage=${this.adapter.templateData.disabledDateRangeMessage as string}
        .numberOfMonths=${this.adapter.templateData.numberOfMonths}
        .localeId=${this.adapter.templateData.lang}
        @gui-input=${this.valueChanged}
        @gui-input-error=${this.onInputError}
        @gui-blur=${() => this.adapter.onBlur()}
      ></gui-range-calendar>
    `;
  }

  valueChanged(event: CustomEvent) {
    this.adapter.injectValidationIssues(null);
    this.adapter.onValueChanged(event.detail.value);
  }

  onInputError(event: CustomEvent) {
    this.adapter.injectValidationIssues([event.detail.message]);
    this.adapter.onBlur();
  }

  override disconnectedCallback() {
    super.disconnectedCallback();
    this.adapter.destroy();
    unsubscribeAll(this.subscriptions);
  }
}

safeDefine('gui-range-calendar-input', RangeCalendarElement);
