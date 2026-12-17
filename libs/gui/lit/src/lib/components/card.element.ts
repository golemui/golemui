import type { LayoutWidget, WithWidget } from '@golemui/core';
import { LayoutWidgetAdapter, type LitFormContext, formContext, layoutContext } from '@golemui/lit';
import { safeDefine, unsubscribeAll } from '@golemui/lit/internals';
import {
  cardClasses,
  cardHeadingTag,
  cardRegions,
  warnCardProblems,
  type CardProps,
} from '@golemui/gui-shared/internals';
import { consume, provide } from '@lit/context';
import { LitElement, nothing } from 'lit';
import { property } from 'lit/decorators.js';
import { html, unsafeStatic } from 'lit/static-html.js';
import { type Subscription } from 'rxjs';

/**
 * The card layout widget: the `.gui-card` classes, with the child each of `media`, `body` and
 * `footer` names in its region, and the title and subtitle in the header.
 */
export class CardElement extends LitElement implements WithWidget {
  widget!: LayoutWidget;

  @consume({ context: formContext })
  @property({ attribute: false })
  formContext!: LitFormContext<any>;

  @provide({ context: layoutContext })
  adapter = new LayoutWidgetAdapter<CardProps>();

  subscriptions: Subscription[] = [];

  override createRenderRoot() {
    return this;
  }

  override connectedCallback() {
    super.connectedCallback();
    this.classList.add('gui-card-field', 'gui-field');
    this.adapter.context = this.formContext;
    this.adapter.init(this.widget);

    this.subscriptions.push(
      this.adapter.templateDataChanged$.subscribe(() => this.requestUpdate()),
    );
  }

  override render() {
    const { title, subtitle, headingLevel, variant } = this.adapter.templateData;
    const { media, body, footer, problems } = cardRegions(
      this.widget.uid,
      this.adapter.templateData,
      this.widget.children,
      this.adapter.templateData.children || [],
    );
    warnCardProblems(this.widget.uid, problems);
    const uid = this.widget.uid;
    // A tag from a fixed list: `cardHeadingTag` returns `h3` for anything else.
    const tag = unsafeStatic(cardHeadingTag(headingLevel));

    return html`<div id=${this.adapter.domId} class=${cardClasses(variant)}>
      ${media
        ? html`<div class="gui-card__media" data-cy=${`${uid}_media`}>
            <gui-widget .widget=${media}></gui-widget>
          </div>`
        : nothing}
      ${title
        ? html`<div class="gui-card__header">
            <${tag} class="gui-card__title" data-cy=${`${uid}_title`}>${title}</${tag}>
            ${
              subtitle
                ? html`<p class="gui-card__subtitle" data-cy=${`${uid}_subtitle`}>${subtitle}</p>`
                : nothing
            }
          </div>`
        : nothing}
      ${body
        ? html`<div class="gui-card__body" data-cy=${`${uid}_body`}>
            <gui-widget .widget=${body}></gui-widget>
          </div>`
        : nothing}
      ${footer
        ? html`<div class="gui-card__footer" data-cy=${`${uid}_footer`}>
            <gui-widget .widget=${footer}></gui-widget>
          </div>`
        : nothing}
    </div>`;
  }

  override disconnectedCallback() {
    super.disconnectedCallback();
    this.adapter.destroy();
    unsubscribeAll(this.subscriptions);
  }
}

safeDefine('gui-card-layout', CardElement);
