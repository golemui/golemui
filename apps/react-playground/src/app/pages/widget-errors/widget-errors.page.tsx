import { widgetErrorsDemo } from '@golemui/apps-shared';
import { type FormSubmitEvent, type WidgetErrors } from '@golemui/core';
import { GuiForm } from '@golemui/gui-react';
import type { GuiFormInitConfig } from '@golemui/gui-shared';
import type { WidgetErrorFallback } from '@golemui/react';
import { useCallback, useState } from 'react';
import { Link } from 'react-router';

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

const customFallback: WidgetErrorFallback = (error, widget) => (
  <div className="custom-widget-error" role="alert">
    The widget <strong>{widget.uid}</strong> is not available. Code: {codeOfCause(error)}
  </div>
);

const pageStyles = `
.we-page { display: grid; grid-template-columns: minmax(0, 1fr) minmax(0, 1fr); gap: 1.5rem; align-items: start; }
.we-panel { display: grid; gap: 1rem; font-size: 0.9rem; }
.we-panel h2 { font-size: 1rem; margin: 0 0 0.4rem 0; }
.we-panel label { display: block; margin: 0.15rem 0; }
.we-output { margin: 0; padding: 0.5rem; background: rgba(127, 127, 127, 0.12); border-radius: 4px; white-space: pre-wrap; word-break: break-word; font-family: ui-monospace, SFMono-Regular, Menlo, monospace; font-size: 0.8rem; }
.custom-widget-error { padding: 0.5rem 0.75rem; border-left: 4px solid #b45309; border-radius: 4px; background: #fffbeb; color: #92400e; }
@media (max-width: 900px) { .we-page { grid-template-columns: minmax(0, 1fr); } }
`;

/**
 * A form whose alert and whose amount input read values that the start data does not have. The
 * form shows a fallback in the place of each of them, and the amount input blocks the submit.
 * The panel shows the last report of the widget errors, the count of reports and the last
 * submitted data. It can switch to a custom fallback and render the page again.
 *
 * @returns The page `/json/widget-errors` of the playground.
 */
export function WidgetErrorsPage() {
  const [report, setReport] = useState<WidgetErrors | null>(null);
  const [reportCount, setReportCount] = useState(0);
  const [submittedData, setSubmittedData] = useState('');
  const [usesCustomFallback, setUsesCustomFallback] = useState(false);
  const [pageRenders, setPageRenders] = useState(1);

  // React StrictMode in development runs the effects two times, so the start can send the report
  // two times.
  const onWidgetErrors = useCallback((nextReport: WidgetErrors) => {
    setReport(nextReport);
    setReportCount((count) => count + 1);
  }, []);

  const onFormSubmit = useCallback((event: FormSubmitEvent) => {
    setSubmittedData(JSON.stringify(event.data, null, 2));
  }, []);

  // A new key starts the form again, so the form has the chosen fallback from its start.
  const formKey = usesCustomFallback ? 'custom-fallback' : 'default-fallback';

  return (
    <>
      <style>{pageStyles}</style>
      <p>
        <Link to="/">Back to the list</Link>
      </p>
      <div className="we-page">
        <GuiForm
          key={formKey}
          config={config}
          formSubmit={onFormSubmit}
          widgetErrors={onWidgetErrors}
          widgetErrorFallback={usesCustomFallback ? customFallback : undefined}
        />

        <div className="we-panel">
          <section>
            <h2>Widget errors</h2>
            <p>
              Reports: <span data-testid="report-count">{reportCount}</span>
            </p>
            <pre className="we-output" data-testid="widget-errors">
              {report === null ? 'No report yet' : JSON.stringify(report, null, 2)}
            </pre>
          </section>

          <section>
            <h2>Last submit</h2>
            <pre className="we-output" data-testid="submitted-data">
              {submittedData || 'No submit yet'}
            </pre>
          </section>

          <section>
            <h2>Fallback</h2>
            <label>
              <input
                type="checkbox"
                checked={usesCustomFallback}
                onChange={(event) => setUsesCustomFallback(event.target.checked)}
              />{' '}
              Custom fallback
            </label>
            <p>The form starts again with the other fallback.</p>
          </section>

          <section>
            <h2>The page</h2>
            <p>
              Renders of the page: <span data-testid="page-renders">{pageRenders}</span>
            </p>
            <button type="button" onClick={() => setPageRenders((count) => count + 1)}>
              Render the page again
            </button>
            <p>The form gets the same config, so it sends no report again.</p>
          </section>
        </div>
      </div>
    </>
  );
}

export default WidgetErrorsPage;
