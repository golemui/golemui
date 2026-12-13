'use client';

import { widgetErrorsDemo } from '@golemui/apps-shared';
import type { WidgetErrors } from '@golemui/core';
import { GuiForm } from '@golemui/gui-react';
import type { GuiFormInitConfig } from '@golemui/gui-shared';
import { useCallback, useState } from 'react';

const config: GuiFormInitConfig = {
  // Stable id: with SSR the server and client must agree on the form id.
  formName: 'nextjs-json-widget-errors',
  formDef: widgetErrorsDemo.form,
  data: widgetErrorsDemo.data,
};

const pageStyles = `
.we-output { margin: 0; padding: 0.5rem; background: rgba(127, 127, 127, 0.12); border-radius: 4px; white-space: pre-wrap; word-break: break-word; font-family: ui-monospace, SFMono-Regular, Menlo, monospace; font-size: 0.8rem; }
`;

/**
 * A form whose alert and whose amount input read values that the start data does not have. The
 * server sends a fallback in the place of each of them and no report. The panel shows the
 * reports that the form sends in the browser.
 *
 * @returns The page `/json/widget-errors` of the playground.
 */
export default function WidgetErrorsPage() {
  const [report, setReport] = useState<WidgetErrors | null>(null);
  const [reportCount, setReportCount] = useState(0);

  // React StrictMode in development runs the effects two times, so the start can send the report
  // two times.
  const onWidgetErrors = useCallback((nextReport: WidgetErrors) => {
    setReport(nextReport);
    setReportCount((count) => count + 1);
  }, []);

  return (
    <div>
      <style>{pageStyles}</style>
      <GuiForm config={config} widgetErrors={onWidgetErrors} />
      <section>
        <h2>Widget errors</h2>
        <p>
          Reports: <span data-testid="report-count">{reportCount}</span>
        </p>
        <pre className="we-output" data-testid="widget-errors">
          {report === null ? 'No report yet' : JSON.stringify(report, null, 2)}
        </pre>
      </section>
    </div>
  );
}
