import type { DisplayWidget, WithWidget } from '@golemui/core';
import { DisplayWidgetAdapter, formContext, type LitFormContext } from '@golemui/lit';
import { BADGE_CLASS } from '@golemui/ui-testing/app-features';
import { consume } from '@lit/context';
import { html, LitElement } from 'lit';
import { customElement, property } from 'lit/decorators.js';
import { type Subscription } from 'rxjs';

/** The own widget of a host in the tests of a running app: a text in a `span`. */
@customElement('app-own-badge')
export class OwnBadgeElement extends LitElement implements WithWidget {
  widget!: DisplayWidget;

  @consume({ context: formContext })
  @property({ attribute: false })
  formContext!: LitFormContext<any>;

  private readonly adapter = new DisplayWidgetAdapter<{ text: string }>();
  private subscription?: Subscription;

  override createRenderRoot() {
    return this;
  }

  override connectedCallback() {
    super.connectedCallback();
    this.adapter.context = this.formContext;
    this.adapter.init(this.widget);
    this.subscription = this.adapter.templateDataChanged$.subscribe(() => this.requestUpdate());
  }

  override render() {
    return html`<span class=${BADGE_CLASS}>${this.adapter.templateData.text}</span>`;
  }

  override disconnectedCallback() {
    super.disconnectedCallback();
    this.adapter.destroy();
    this.subscription?.unsubscribe();
  }
}
