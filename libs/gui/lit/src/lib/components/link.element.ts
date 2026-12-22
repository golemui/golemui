import type { ActionWidget, WithWidget } from '@golemui/core';
import { ActionWidgetAdapter, type LitFormContext, actionContext, formContext } from '@golemui/lit';
import { consume, provide } from '@lit/context';
import { html, LitElement, nothing } from 'lit';
import { property } from 'lit/decorators.js';
import { safeDefine, unsubscribeAll } from '@golemui/lit/internals';
import { type Subscription } from 'rxjs';
import { widgetTooltip, type LinkProps } from '@golemui/gui-shared/internals';
import { safeHref } from '@golemui/gui-components/internals';
import '@golemui/gui-components/link';
import '@golemui/gui-components/tooltip';

export class LinkElement extends LitElement implements WithWidget {
  widget!: ActionWidget;

  @consume({ context: formContext })
  @property({ attribute: false })
  formContext!: LitFormContext<any>;

  @provide({ context: actionContext })
  adapter = new ActionWidgetAdapter<LinkProps>();

  subscriptions: Subscription[] = [];

  override createRenderRoot() {
    return this;
  }

  override connectedCallback() {
    super.connectedCallback();
    this.classList.add('gui-link', 'gui-field');
    this.adapter.context = this.formContext;
    this.adapter.init(this.widget);

    this.subscriptions.push(
      this.adapter.templateDataChanged$.subscribe(() => this.requestUpdate()),
    );
  }

  override render() {
    const { domId } = this.adapter;
    const { label, ariaLabel, tooltip: text, disabled, href } = this.adapter.templateData;
    const tooltip = widgetTooltip(domId, text, label, ariaLabel);
    return html`
      <gui-link
        .uid=${this.widget.uid}
        .idPrefix=${this.adapter.formName}
        .label=${label}
        .href=${disabled === true ? undefined : href}
        .target=${this.adapter.templateData.target}
        .variant=${this.adapter.templateData.variant}
        .icon=${this.adapter.templateData.icon}
        .iconPosition=${this.adapter.templateData.iconPosition}
        .linkAriaLabel=${(tooltip?.type === 'label' ? tooltip.text : ariaLabel) as string}
        aria-describedby=${tooltip?.type === 'description' ? tooltip.id : nothing}
        @click=${this.onClick}
      ></gui-link>
      ${tooltip
        ? html`<gui-tooltip
            id=${tooltip.id}
            role="tooltip"
            popover="manual"
            for=${domId}
            type=${tooltip.type}
            >${tooltip.text}</gui-tooltip
          >`
        : nothing}
    `;
  }

  /** Emits `click` with the href the link follows, or none when it renders as text. */
  private onClick = () => {
    const { disabled, href } = this.adapter.templateData;
    if (disabled === true) return;
    this.adapter.emitClick({ href: safeHref(href) });
  };

  override disconnectedCallback() {
    super.disconnectedCallback();
    this.adapter.destroy();
    unsubscribeAll(this.subscriptions);
  }
}

safeDefine('gui-link-interactive', LinkElement);
