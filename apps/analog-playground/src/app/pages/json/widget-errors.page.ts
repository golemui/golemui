import { Component, signal } from '@angular/core';
import { widgetErrorsDemo } from '@golemui/apps-shared';
import type { WidgetErrors } from '@golemui/core';
import { FormComponent } from '@golemui/gui-angular';
import type { GuiFormInitConfig } from '@golemui/gui-shared';

/**
 * The page `/json/widget-errors`: the form of `widgetErrorsDemo`, and the reports of its
 * `widgetErrors` event. Rendered on every request, because the route is not in the prerender list
 * of `vite.config.ts`. The server sends a fallback in the place of the alert and of the amount
 * input, and no report.
 */
@Component({
  imports: [FormComponent],
  selector: 'app-widget-errors-page',
  template: `
    <div>
      <gui-form [config]="config" (widgetErrors)="onWidgetErrors($event)"></gui-form>
      <section>
        <h2>Widget errors</h2>
        <p>
          Reports: <span data-testid="report-count">{{ reportCount() }}</span>
        </p>
        <pre class="we-output" data-testid="widget-errors">{{ shownReport() }}</pre>
      </section>
    </div>
  `,
  styles: [
    `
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
    `,
  ],
})
export default class WidgetErrorsPage {
  protected readonly config: GuiFormInitConfig = {
    // Stable id: with SSR the server and client must agree on the form id.
    formName: 'analog-json-widget-errors',
    formDef: widgetErrorsDemo.form,
    data: widgetErrorsDemo.data,
  };
  protected readonly report = signal<WidgetErrors | null>(null);
  protected readonly reportCount = signal(0);

  protected shownReport(): string {
    const report = this.report();
    return report === null ? 'No report yet' : JSON.stringify(report, null, 2);
  }

  protected onWidgetErrors(report: WidgetErrors) {
    this.report.set(report);
    this.reportCount.update((count) => count + 1);
  }
}
