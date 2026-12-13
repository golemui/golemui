import { widgetErrorsDemo } from '@golemui/apps-shared';
import type { FormSubmitEvent, FormWidget, WidgetErrors } from '@golemui/core';
import '@golemui/gui-lit';
import { type GuiFormInitConfig } from '@golemui/gui-shared';
import { html, LitElement, type TemplateResult } from 'lit';
import { customElement } from 'lit/decorators.js';
import { keyed } from 'lit/directives/keyed.js';

/** The `widgetErrorFallback` property of `<gui-form>`: it renders in the place of a widget. */
type WidgetErrorFallback = (error: Error, widget: FormWidget<string>) => TemplateResult;

// One object for the life of the page, so a render of the page gives the form the same config.
const config: GuiFormInitConfig = {
  formDef: widgetErrorsDemo.form,
  data: widgetErrorsDemo.data,
};

/**
 * @param error - The error that a fallback gets.
 * @returns The `code` of the `WidgetError` in `error.cause`, or `none` for a widget that threw
 *   while it rendered.
 */
const codeOfCause = (error: Error): string => {
  const cause = (error as { cause?: unknown }).cause;
  if (typeof cause === 'object' && cause !== null && 'code' in cause) {
    return String(cause.code);
  }
  return 'none';
};

const customFallback: WidgetErrorFallback = (error, widget) => html`
  <div class="custom-widget-error" role="alert">
    The widget <strong>${widget.uid}</strong> is not available. Code: ${codeOfCause(error)}
  </div>
`;

/**
 * A form whose alert and whose amount input read values that the start data does not have. The
 * form shows a fallback in the place of each of them, and the amount input blocks the submit.
 * The panel shows the last report of the widget errors, the count of reports and the last
 * submitted data. It can switch to a custom fallback and render the page again.
 */
@customElement('lit-widget-errors')
export class WidgetErrorsElement extends LitElement {
  private report: WidgetErrors | null = null;
  private reportCount = 0;
  private submittedData = '';
  private usesCustomFallback = false;
  private pageRenders = 1;

  override createRenderRoot() {
    return this;
  }

  // The fields are plain fields, so Lit does not render again without `requestUpdate`.
  private onWidgetErrors(event: CustomEvent<WidgetErrors>) {
    this.report = event.detail;
    this.reportCount += 1;
    this.requestUpdate();
  }

  private onFormSubmit(event: CustomEvent<FormSubmitEvent>) {
    this.submittedData = JSON.stringify(event.detail.data, null, 2);
    this.requestUpdate();
  }

  private onFallbackChange(event: Event) {
    this.usesCustomFallback = (event.target as HTMLInputElement).checked;
    this.requestUpdate();
  }

  private renderPageAgain() {
    this.pageRenders += 1;
    this.requestUpdate();
  }

  override render() {
    // A new key starts the form again, so the form has the chosen fallback from its start.
    const form = keyed(
      this.usesCustomFallback,
      html`<gui-form
        .config=${config}
        .widgetErrorFallback=${this.usesCustomFallback ? customFallback : undefined}
        @formSubmit=${this.onFormSubmit}
        @widgetErrors=${this.onWidgetErrors}
      ></gui-form>`,
    );
    const shownReport =
      this.report === null ? 'No report yet' : JSON.stringify(this.report, null, 2);
    const shownSubmit = this.submittedData || 'No submit yet';
    return html`
      <style>
        .we-page {
          display: grid;
          grid-template-columns: minmax(0, 1fr) minmax(0, 1fr);
          gap: 1.5rem;
          align-items: start;
        }
        .we-panel {
          display: grid;
          gap: 1rem;
          font-size: 0.9rem;
        }
        .we-panel h2 {
          font-size: 1rem;
          margin: 0 0 0.4rem 0;
        }
        .we-panel label {
          display: block;
          margin: 0.15rem 0;
        }
        .we-output {
          margin: 0;
          padding: 0.5rem;
          background: rgba(127, 127, 127, 0.12);
          border-radius: 4px;
          white-space: pre-wrap;
          word-break: break-word;
          font-family: ui-monospace, SFMono-Regular, Menlo, monospace;
          font-size: 0.8rem;
        }
        .custom-widget-error {
          padding: 0.5rem 0.75rem;
          border-left: 4px solid #b45309;
          border-radius: 4px;
          background: #fffbeb;
          color: #92400e;
        }
        @media (max-width: 900px) {
          .we-page {
            grid-template-columns: minmax(0, 1fr);
          }
        }
      </style>
      <p><a href="#/">Back to the list</a></p>
      <div class="we-page">
        ${form}

        <div class="we-panel">
          <section>
            <h2>Widget errors</h2>
            <p>Reports: <span data-testid="report-count">${this.reportCount}</span></p>
            <pre class="we-output" data-testid="widget-errors">${shownReport}</pre>
          </section>

          <section>
            <h2>Last submit</h2>
            <pre class="we-output" data-testid="submitted-data">${shownSubmit}</pre>
          </section>

          <section>
            <h2>Fallback</h2>
            <label>
              <input
                type="checkbox"
                .checked=${this.usesCustomFallback}
                @change=${this.onFallbackChange}
              />
              Custom fallback
            </label>
            <p>The form starts again with the other fallback.</p>
          </section>

          <section>
            <h2>The page</h2>
            <p>Renders of the page: <span data-testid="page-renders">${this.pageRenders}</span></p>
            <button type="button" @click=${this.renderPageAgain}>Render the page again</button>
            <p>The form gets the same config, so it sends no report again.</p>
          </section>
        </div>
      </div>
    `;
  }
}
