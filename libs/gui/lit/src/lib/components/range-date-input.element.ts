import type { InputWidget, WithWidget } from '@golemui/core';
import { InputWidgetAdapter, type LitFormContext, formContext, inputContext } from '@golemui/lit';
import type { CompleteDateRange, RangeDateInputProps } from '@golemui/gui-shared/internals';
import '@golemui/gui-components/range-date-input';
import { consume, provide } from '@lit/context';
import { html, LitElement } from 'lit';
import { property } from 'lit/decorators.js';
import { safeDefine, unsubscribeAll } from '@golemui/lit/internals';
import { type Subscription } from 'rxjs';

export class RangeDateInputElement extends LitElement implements WithWidget {
  widget!: InputWidget<CompleteDateRange>;

  @consume({ context: formContext })
  @property({ attribute: false })
  formContext!: LitFormContext<any>;

  @provide({ context: inputContext })
  adapter = new InputWidgetAdapter<CompleteDateRange, RangeDateInputProps>();

  subscriptions: Subscription[] = [];

  override createRenderRoot() {
    return this;
  }

  override connectedCallback() {
    super.connectedCallback();
    this.classList.add('gui-range-date', 'gui-field');
    this.adapter.context = this.formContext;
    this.adapter.init(this.widget);

    this.subscriptions.push(
      this.adapter.templateDataChanged$.subscribe(() => this.requestUpdate()),
    );
  }

  override render() {
    super.render();

    return html`
      <gui-range-date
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
        .invalidDateMessage=${this.adapter.templateData.invalidDateMessage as string}
        .incompleteMessage=${this.adapter.templateData.incompleteMessage as string}
        .separator=${this.adapter.templateData.separator}
        .startDateAriaLabel=${this.adapter.templateData.startDateAriaLabel}
        .endDateAriaLabel=${this.adapter.templateData.endDateAriaLabel}
        @gui-input=${this.valueChanged}
        @gui-input-error=${this.onInputError}
        @gui-blur=${() => this.adapter.onBlur()}
      ></gui-range-date>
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

safeDefine('gui-range-date-input', RangeDateInputElement);
