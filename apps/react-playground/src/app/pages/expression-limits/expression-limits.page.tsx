import { type WidgetErrors } from '@golemui/core';
import { GuiForm } from '@golemui/gui-react';
import type { GuiFormInitConfig } from '@golemui/gui-shared';
import { useMemo, useState } from 'react';
import { Link } from 'react-router';

type ExpressionPolicy = NonNullable<GuiFormInitConfig['expressionPolicy']>;

const POLICIES: ExpressionPolicy[] = ['strict', 'warn'];
const ROW_COUNTS = [20, 200, 2000];

type ExpressionChoice = {
  label: string;
  text: string;
  /** Where the form uses the expression: in a text with `{{ }}`, or as the rule of `include`. */
  use: 'text' | 'rule';
};

const EXPRESSIONS: ExpressionChoice[] = [
  {
    label: 'The names of the rows in one text',
    text: "$form.rows.map(row => row.name).join(', ').length",
    use: 'text',
  },
  {
    label: 'Two loops, one inside the other',
    text: '$form.rows.map(a => $form.rows.map(b => a.id + b.id)).length',
    use: 'text',
  },
  {
    label: 'A reduce that adds each name to one text',
    text: "$form.rows.reduce((text, row) => text + row.name, '').length",
    use: 'text',
  },
  {
    label: 'A rule with a destructured parameter',
    text: "$form.rows.map(({ name }) => name).includes('Customer number 0001')",
    use: 'rule',
  },
];

const resultWidget = ({ text, use }: ExpressionChoice) =>
  use === 'text'
    ? {
        uid: 'result',
        kind: 'display',
        type: 'typography',
        props: { text: `Result: {{ ${text} }}` },
      }
    : {
        uid: 'result',
        kind: 'display',
        type: 'typography',
        props: { text: 'The rule is true.' },
        include: { when: text },
      };

// Each name has 20 characters.
const rowsOf = (count: number) =>
  Array.from({ length: count }, (_unused, id) => ({
    id,
    name: `Customer number ${String(id).padStart(4, '0')}`,
  }));

const pageStyles = `
.el-page { display: grid; grid-template-columns: minmax(0, 1fr) minmax(0, 1fr); gap: 1.5rem; align-items: start; }
.el-panel { display: grid; gap: 1rem; font-size: 0.9rem; }
.el-panel h2 { font-size: 1rem; margin: 0 0 0.4rem 0; }
.el-panel label { display: block; margin: 0.15rem 0; }
.el-output { margin: 0; padding: 0.5rem; background: rgba(127, 127, 127, 0.12); border-radius: 4px; white-space: pre-wrap; word-break: break-word; font-family: ui-monospace, SFMono-Regular, Menlo, monospace; font-size: 0.8rem; }
@media (max-width: 900px) { .el-page { grid-template-columns: minmax(0, 1fr); } }
`;

/**
 * A form with one text. The text shows the result of an expression, or an expression is the rule
 * that shows the text. The panel chooses the expression, the count of rows in the data and the
 * expression policy, and shows the widget definition and the widget errors. An expression that
 * fails gives the text an error, and the form shows a fallback in the place of the text.
 *
 * @returns The page `/json/expression-limits` of the playground.
 */
export function ExpressionLimitsPage() {
  const [policy, setPolicy] = useState<ExpressionPolicy>('strict');
  const [rowCount, setRowCount] = useState(ROW_COUNTS[0]);
  const [choice, setChoice] = useState(EXPRESSIONS[0]);
  const [widgetErrors, setWidgetErrors] = useState<WidgetErrors>({});

  // A new config object starts the form again.
  const config = useMemo<GuiFormInitConfig>(
    () => ({
      formDef: { form: [resultWidget(choice)] },
      data: { rows: rowsOf(rowCount) },
      expressionPolicy: policy,
    }),
    [policy, rowCount, choice],
  );

  return (
    <>
      <style>{pageStyles}</style>
      <p>
        <Link to="/">Back to the list</Link>
      </p>
      <div className="el-page">
        <GuiForm config={config} widgetErrors={setWidgetErrors} />

        <div className="el-panel">
          <section>
            <h2>Expression</h2>
            {EXPRESSIONS.map((candidate) => (
              <label key={candidate.text}>
                <input
                  type="radio"
                  name="expression"
                  checked={choice === candidate}
                  onChange={() => setChoice(candidate)}
                />{' '}
                {candidate.label}
              </label>
            ))}
            <pre className="el-output" data-testid="definition">
              {JSON.stringify(resultWidget(choice), null, 2)}
            </pre>
          </section>

          <section>
            <h2>Rows in the data</h2>
            {ROW_COUNTS.map((count) => (
              <label key={count}>
                <input
                  type="radio"
                  name="rowCount"
                  checked={rowCount === count}
                  onChange={() => setRowCount(count)}
                />{' '}
                {count}
              </label>
            ))}
          </section>

          <section>
            <h2>expressionPolicy</h2>
            {POLICIES.map((name) => (
              <label key={name}>
                <input
                  type="radio"
                  name="policy"
                  checked={policy === name}
                  onChange={() => setPolicy(name)}
                />{' '}
                {name}
              </label>
            ))}
          </section>

          <section>
            <h2>Widget errors</h2>
            <pre className="el-output" data-testid="widget-errors">
              {JSON.stringify(widgetErrors, null, 2)}
            </pre>
          </section>
        </div>
      </div>
    </>
  );
}

export default ExpressionLimitsPage;
