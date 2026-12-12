import type { FormWidget } from '@golemui/core';
import { cspStyleMap } from '@golemui/lit-utils';
import { html } from 'lit';

/**
 * Renders the content in the place of a widget that has an error and no computed values. Set it
 * with the `widgetErrorFallback` property of `gui-core-form` or `gui-form`. Without it the form
 * renders a red box with the type, the uid and the error message of the widget.
 *
 * @param error - An `Error` with the message of the error of the widget. Its `cause` is the
 *   `WidgetError` of the form. The same `WidgetError` gives the same `Error` object.
 * @param widget - The widget. Its uid is the key of the error in the `widgetErrors` event.
 * @returns What Lit renders in the place of the widget, for example a template.
 *
 * @example
 * const myFallback: WidgetErrorFallback = (error, widget) => html`
 *   <my-error-card .title=${widget.uid} .message=${error.message}></my-error-card>
 * `;
 */
export type WidgetErrorFallback = (error: Error, widget: FormWidget<string>) => unknown;

/** The fallback of a form without a `widgetErrorFallback`. The styles pass a strict `style-src` policy. */
export const defaultWidgetErrorFallback: WidgetErrorFallback = (error, widget) => html`
  <div
    class="gui-widget-error"
    role="alert"
    style=${cspStyleMap({ border: '1px solid red', padding: '4px' })}
  >
    Component
    <code style=${cspStyleMap({ 'font-weight': 'bold' })}>${widget.type}[${widget.uid}]</code>
    failed with:
    <p style=${cspStyleMap({ color: 'red', 'margin-top': '4px' })}>
      <code>${error.message}</code>
    </p>
  </div>
`;
