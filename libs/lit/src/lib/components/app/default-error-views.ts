import type { PageErrorContent, WidgetErrorContent } from '@golemui/apps/internals';
import { getDirectionFromLanguage } from '@golemui/core';
import { html, nothing } from 'lit';

const detailOf = (detail: string | undefined) =>
  detail === undefined ? nothing : html`<pre>${detail}</pre>`;

/**
 * The error view of a page or dialog of a component with no `errorView`. It stands outside the
 * form, so it needs its own text direction.
 *
 * @param content - What the view shows.
 * @param lang - The language of the runtime. With none, the box has the direction of the web page.
 * @returns The template of the box.
 */
export const defaultErrorView = ({ text, detail }: PageErrorContent, lang?: string) =>
  html`<div
    class="gui-app-error"
    role="alert"
    dir=${lang === undefined ? nothing : getDirectionFromLanguage(lang)}
  >
    <p>${text}</p>
    ${detailOf(detail)}
  </div>`;

/**
 * The error view of one widget of a component with no `widgetErrorView`. It is no live region: a
 * page with ten broken widgets would interrupt a screen reader ten times.
 *
 * @param content - What the view shows.
 * @returns The template of the box.
 */
export const defaultWidgetErrorView = ({ text, detail }: WidgetErrorContent) =>
  html`<div class="gui-app-widget-error">
    <p>${text}</p>
    ${detailOf(detail)}
  </div>`;
