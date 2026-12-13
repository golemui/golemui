import { Component, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import { widgetErrorsDemo } from '@golemui/apps-shared';
import type { FormSubmitEvent, WidgetErrors } from '@golemui/core';
import { FormComponent } from '@golemui/gui-angular';
import type { GuiFormInitConfig } from '@golemui/gui-shared';
import { CustomWidgetErrorFallbackComponent } from './custom-widget-error-fallback.component';

/**
 * A form whose alert and whose amount input read values that the start data does not have. The
 * form shows a fallback in the place of each of them, and the amount input blocks the submit.
 * The panel shows the last report of the widget errors, the count of reports and the last
 * submitted data. It can switch to a custom fallback and render the page again.
 */
@Component({
  imports: [FormComponent, RouterLink],
  selector: 'app-widget-errors-page',
  templateUrl: './widget-errors.component.html',
  styles: [
    `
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
      @media (max-width: 900px) {
        .we-page {
          grid-template-columns: minmax(0, 1fr);
        }
      }
    `,
  ],
})
export class WidgetErrorsPage {
  // One object for the life of the page, so a render of the page gives the form the same config.
  protected readonly config: GuiFormInitConfig = {
    formDef: widgetErrorsDemo.form,
    data: widgetErrorsDemo.data,
  };
  protected readonly customFallback = CustomWidgetErrorFallbackComponent;

  protected readonly report = signal<WidgetErrors | null>(null);
  protected readonly reportCount = signal(0);
  protected readonly submittedData = signal('');
  protected readonly usesCustomFallback = signal(false);
  protected readonly pageRenders = signal(1);

  protected shownReport(): string {
    const report = this.report();
    return report === null ? 'No report yet' : JSON.stringify(report, null, 2);
  }

  protected onWidgetErrors(report: WidgetErrors) {
    this.report.set(report);
    this.reportCount.update((count) => count + 1);
  }

  protected onFormSubmit(event: FormSubmitEvent) {
    this.submittedData.set(JSON.stringify(event.data, null, 2));
  }

  protected onFallbackChange(event: Event) {
    this.usesCustomFallback.set((event.target as HTMLInputElement).checked);
  }

  protected renderPageAgain() {
    this.pageRenders.update((count) => count + 1);
  }
}
