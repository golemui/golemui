import { html, LitElement } from 'lit';
import { property } from 'lit/decorators.js';
import { safeDefine, unsubscribeAll } from '@golemui/lit/internals';
import type { DisplayWidget, WithWidget } from '@golemui/core';
import { consume, provide } from '@lit/context';
import {
  DisplayWidgetAdapter,
  type LitFormContext,
  displayWidgetContext,
  formContext,
} from '@golemui/lit';
import type { ChartSelectDetail } from '@golemui/gui-components';
import type { ChartProps } from '@golemui/gui-shared/internals';
import { type Subscription } from 'rxjs';
import '@golemui/gui-components/chart';

export class ChartElement extends LitElement implements WithWidget {
  widget!: DisplayWidget;

  @consume({ context: formContext })
  @property({ attribute: false })
  formContext!: LitFormContext<any>;

  @provide({ context: displayWidgetContext })
  adapter = new DisplayWidgetAdapter<ChartProps>();

  subscriptions: Subscription[] = [];

  override createRenderRoot() {
    return this;
  }

  override connectedCallback() {
    super.connectedCallback();
    this.classList.add('gui-chart-field', 'gui-field');
    this.adapter.context = this.formContext;
    this.adapter.init(this.widget);

    this.subscriptions.push(
      this.adapter.templateDataChanged$.subscribe(() => this.requestUpdate()),
    );
  }

  override render() {
    const { chartType, caption, rows, x, series, ratio, lang, deps } = this.adapter.templateData;
    return html`<gui-chart
      .uid=${this.widget.uid}
      .idPrefix=${this.adapter.formName}
      .chartType=${chartType}
      .caption=${caption as string}
      .rows=${rows}
      .x=${x}
      .series=${series}
      .ratio=${ratio ?? '16/9'}
      .localeId=${lang}
      .dependencies=${deps}
      @gui-select=${this.onSelect}
    ></gui-chart>`;
  }

  /** Emits `click` with the point that the user picked. */
  private onSelect = (event: CustomEvent<ChartSelectDetail>) => {
    this.adapter.emitClick(event.detail);
  };

  override disconnectedCallback() {
    super.disconnectedCallback();
    this.adapter.destroy();
    unsubscribeAll(this.subscriptions);
  }
}

safeDefine('gui-chart-display', ChartElement);
