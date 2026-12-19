import { html, nothing, type PropertyValues } from 'lit';
import { property } from 'lit/decorators.js';
import { classMap } from 'lit/directives/class-map.js';
import { safeDefine } from '@golemui/lit-utils';
import { GuiElement } from '../gui-element.js';
import { warnInDevelopment } from '../utils/dev.js';
import { safeHref } from '../utils/url.js';

/** Where a link may open: this page or a new one. */
export type GuiLinkTarget = '_self' | '_blank';

/** How a link looks: a link in text, or a button. */
export type GuiLinkVariant = 'inline' | 'button' | 'outlined';

/**
 * A link, with an optional icon. It renders a native `<a href>` in the page, which follows the
 * `href` on a click and on Enter, as any link does.
 *
 * ```html
 * <gui-link label="Read the guide" href="/docs/guide"></gui-link>
 * <gui-link label="Book a demo" href="https://example.com/demo" variant="button"></gui-link>
 * ```
 *
 * It only follows an `href` whose protocol is `http:`, `https:`, `mailto:` or `tel:`, or a
 * relative URL. Any other `href`, such as `javascript:` or `data:`, renders the label as plain
 * text, and so does a link with no `href`. It has no disabled state, because a link that can't be
 * followed is text.
 *
 * With `target="_blank"` the link always has `rel="noopener noreferrer"`, added to its `rel`.
 *
 * The `aria-describedby` set on the element, such as the description a `gui-tooltip` adds, goes on
 * to its inner link, where assistive technology reads it.
 *
 * @fires click - The native click of the link. It follows the `href` unless a listener calls
 * `preventDefault()`.
 */
export class GuiLink extends GuiElement {
  /**
   * The URL the link goes to. Only `http:`, `https:`, `mailto:`, `tel:` and relative URLs render a
   * link; any other renders the label as text.
   */
  @property({ type: String }) href: string | undefined = undefined;
  /**
   * Where the link opens: `_self`, this page, or `_blank`, a new one. Any other value renders no
   * `target`.
   */
  @property({ type: String }) target: GuiLinkTarget | undefined = undefined;
  /**
   * The link's relationship to the page it goes to, such as `ugc nofollow`. With
   * `target="_blank"` the link has `noopener noreferrer` as well.
   */
  @property({ type: String }) rel: string | undefined = undefined;
  /** Visible text of the link. */
  @property({ type: String }) label: string | undefined = undefined;
  /**
   * The link's accessible name when it shows no label, such as an icon-only link. Screen readers
   * announce it; with a label, the label is the name and this is ignored.
   */
  @property({ type: String, attribute: 'link-aria-label' }) linkAriaLabel: string | undefined =
    undefined;
  /** How the link looks: `inline`, a link in text, or `button` and `outlined`, a button. */
  @property({ type: String }) variant: GuiLinkVariant | undefined = 'inline';
  /** Height of a link that looks like a button. An inline link takes the size of its text. */
  @property({ type: String }) size: 'sm' | 'md' | 'lg' | undefined = 'md';
  /** Icon class name shown next to the text. */
  @property({ type: String }) icon: string | undefined = undefined;
  /** Side of the text the icon is on. */
  @property({ type: String, attribute: 'icon-position' }) iconPosition:
    | 'left'
    | 'right'
    | undefined = 'left';
  /** The element's `aria-describedby`, for its inner link. @internal */
  @property({ type: String, attribute: 'aria-describedby' }) describedBy: string | undefined =
    undefined;

  override createRenderRoot() {
    return this;
  }

  override render() {
    const href = safeHref(this.href);
    const iconPosition = this.iconPosition === 'right' ? 'right' : 'left';
    const variant =
      this.variant === 'button' || this.variant === 'outlined' ? this.variant : 'inline';
    const icon = this.icon
      ? html`<span
          class="gui-widget-icon gui-link__icon ${this.icon}"
          data-icon=${this.icon}
          aria-hidden="true"
        ></span>`
      : nothing;
    // No white space around the parts: inside an underlined link it would show as underline.
    const label = this.label ? html`<span>${this.label}</span>` : nothing;
    const start = iconPosition === 'left' ? icon : nothing;
    const end = iconPosition === 'right' ? icon : nothing;

    if (!href) {
      // Text, with no link look: an icon-only link keeps its name for screen readers.
      const name =
        !this.label && this.linkAriaLabel
          ? html`<span class="gui-visually-hidden">${this.linkAriaLabel}</span>`
          : nothing;
      return html`<span
        id=${this.domId}
        class="gui-link gui-link--inert"
        data-cy=${`${this.uid}_link`}
        >${start}${label}${end}${name}</span
      >`;
    }

    const looksLikeButton = variant !== 'inline';
    const classes = classMap({
      'gui-link': true,
      [`gui-link--${variant}`]: true,
      'gui-link--sm': looksLikeButton && this.size === 'sm',
      'gui-link--lg': looksLikeButton && this.size === 'lg',
      [`gui-link--icon-${iconPosition}`]: !!this.icon,
    });
    const target = this.target === '_self' || this.target === '_blank' ? this.target : undefined;
    // A visible label is always the name (WCAG 2.5.3): the aria-label is only for no label.
    const ariaLabel = !this.label && this.linkAriaLabel ? this.linkAriaLabel : nothing;

    return html`<a
      id=${this.domId}
      class=${classes}
      data-cy=${`${this.uid}_link`}
      href=${href}
      target=${target ?? nothing}
      rel=${relTokens(this.rel, target) || nothing}
      aria-label=${ariaLabel}
      aria-describedby=${this.describedBy || nothing}
      >${start}${label}${end}</a
    >`;
  }

  protected override updated(changed: PropertyValues<this>) {
    super.updated(changed);
    if (!this.label && !this.linkAriaLabel) {
      warnInDevelopment(
        this,
        'has no label or link-aria-label, so it has no accessible name. Set one of them.',
      );
    }
    // No href is no mistake: a disabled link, or one whose href is still to be computed.
    if (this.href && !safeHref(this.href)) {
      warnInDevelopment(
        this,
        `renders its label as text: its href ${JSON.stringify(this.href)} is not an http, https, mailto, tel or relative URL.`,
      );
    }
  }
}

/** The tokens of `rel`, with `noopener noreferrer` for a link that opens a new page. */
function relTokens(rel: string | undefined, target: GuiLinkTarget | undefined): string {
  const tokens = new Set((rel ?? '').split(/\s+/).filter(Boolean));
  if (target === '_blank') {
    tokens.add('noopener');
    tokens.add('noreferrer');
  }
  return [...tokens].join(' ');
}

declare global {
  interface HTMLElementTagNameMap {
    'gui-link': GuiLink;
  }
}

safeDefine('gui-link', GuiLink);
