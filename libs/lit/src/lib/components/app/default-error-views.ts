import type { PageErrorContent, TextDirection, WidgetErrorContent } from '@golemui/apps/internals';
import { html, nothing } from 'lit';

const detailOf = (detail: string | undefined) =>
  detail === undefined ? nothing : html`<pre>${detail}</pre>`;

/**
 * The error view of a page or dialog of a component with no `errorView`. It stands outside the
 * form, so it needs its own text direction.
 *
 * @param content - What the view shows.
 * @param dir - The text direction of the runtime. With none, the box has the one of the web page.
 * @returns The template of the box.
 */
export const defaultErrorView = ({ text, detail }: PageErrorContent, dir?: TextDirection) =>
  html`<div class="gui-app-error" role="alert" dir=${dir ?? nothing}>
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
