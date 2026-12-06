import { type FormHealth } from '@golemui/core';
import { GuiForm } from '@golemui/gui-react';
import type { GuiFormInitConfig } from '@golemui/gui-shared';
import { useMemo, useState } from 'react';
import { Link } from 'react-router';

type ExpressionPolicy = NonNullable<GuiFormInitConfig['expressionPolicy']>;

const POLICIES: ExpressionPolicy[] = ['strict', 'warn'];

const CITIES_OF_COUNTRY: Record<string, string[]> = {
  Spain: ['Barcelona', 'Girona', 'Madrid'],
  France: ['Lyon', 'Paris'],
};

const functions = {
  citiesOf: (country: string): string[] => CITIES_OF_COUNTRY[country] ?? [],
};

/** A list in a list, `levels` times. Each list holds the list below it two times. */
const listThatDoubles = (levels: number): string => {
  const zeros = Array.from({ length: levels }, () => 0).join(',');
  return `[${zeros}].reduce((list, zero) => [list, list], [])`;
};

type LastText = {
  label: string;
  text: string;
  /** With `warn` the form writes the whole text, and the tab does not answer for minutes. */
  onlyWithStrict?: boolean;
};

const LAST_TEXTS: LastText[] = [
  {
    label: 'A text with the count of the cities',
    text: 'Cities: {{ $fn.citiesOf($form.country).length }}',
  },
  {
    label: 'A text with a list of 12 levels, which has 4095 commas',
    text: `Commas: {{ ${listThatDoubles(12)} }}`,
  },
  {
    label: 'A text with a list of 16 levels, which has 65535 commas',
    text: `Commas: {{ ${listThatDoubles(16)} }}`,
  },
  {
    label: 'A text with a list of 28 levels, which has 268435455 commas',
    text: `Commas: {{ ${listThatDoubles(28)} }}`,
    onlyWithStrict: true,
  },
];

const formDefOf = (lastText: string) => ({
  form: [
    {
      uid: 'country',
      kind: 'input',
      type: 'dropdown',
      path: 'country',
      label: 'Country',
      props: { items: Object.keys(CITIES_OF_COUNTRY) },
    },
    {
      uid: 'city',
      kind: 'input',
      type: 'dropdown',
      path: 'city',
      label: 'City',
      props: { items: '{{ $fn.citiesOf($form.country) }}' },
    },
    { uid: 'minimum', kind: 'input', type: 'number', path: 'minimum', label: 'Minimum amount' },
    {
      uid: 'amount',
      kind: 'input',
      type: 'number',
      path: 'amount',
      label: 'Amount',
      validator: "{{ { type: 'number', minimum: $form.minimum ?? 0 } }}",
    },
    {
      uid: 'summary',
      kind: 'display',
      type: 'typography',
      props: { text: "Summary: {{ ({ city: $form.city ?? 'no city' }).city }}" },
    },
    { uid: 'last', kind: 'display', type: 'typography', props: { text: lastText } },
  ],
});

const pageStyles = `
.tt-page { display: grid; grid-template-columns: minmax(0, 1fr) minmax(0, 1fr); gap: 1.5rem; align-items: start; }
.tt-panel { display: grid; gap: 1rem; font-size: 0.9rem; }
.tt-panel h2 { font-size: 1rem; margin: 0 0 0.4rem 0; }
.tt-panel label { display: block; margin: 0.15rem 0; }
.tt-output { margin: 0; padding: 0.5rem; background: rgba(127, 127, 127, 0.12); border-radius: 4px; white-space: pre-wrap; word-break: break-word; font-family: ui-monospace, SFMono-Regular, Menlo, monospace; font-size: 0.8rem; }
@media (max-width: 900px) { .tt-page { grid-template-columns: minmax(0, 1fr); } }
`;

/**
 * A form whose values are texts with `{{ }}`. The items of the city dropdown and the validator
 * of the amount are each exactly one `{{ }}`, so they keep the type of their result. The two
 * texts at the end have other text around the `{{ }}`, so they are texts. The panel chooses the
 * last text and the expression policy, and shows the form definition and the form health.
 *
 * @returns The page `/json/typed-templates` of the playground.
 */
export function TypedTemplatesPage() {
  const [policy, setPolicy] = useState<ExpressionPolicy>('strict');
  const [lastText, setLastText] = useState(LAST_TEXTS[0]);
  const [health, setHealth] = useState<FormHealth>({ status: 'ok' });

  // A new config object starts the form again.
  const config = useMemo<GuiFormInitConfig>(
    () => ({
      formDef: formDefOf(lastText.text),
      data: { country: 'Spain', minimum: 10 },
      functions,
      expressionPolicy: policy,
    }),
    [policy, lastText],
  );

  return (
    <>
      <style>{pageStyles}</style>
      <p>
        <Link to="/">Back to the list</Link>
      </p>
      <div className="tt-page">
        <GuiForm config={config} formHealth={setHealth} />

        <div className="tt-panel">
          <section>
            <h2>The last text of the form</h2>
            {LAST_TEXTS.map((candidate) => (
              <label key={candidate.text}>
                <input
                  type="radio"
                  name="lastText"
                  checked={lastText === candidate}
                  disabled={candidate.onlyWithStrict === true && policy !== 'strict'}
                  onChange={() => setLastText(candidate)}
                />{' '}
                {candidate.label}
              </label>
            ))}
            <p>The text with 28 levels needs the policy strict.</p>
          </section>

          <section>
            <h2>expressionPolicy</h2>
            {POLICIES.map((name) => (
              <label key={name}>
                <input
                  type="radio"
                  name="policy"
                  checked={policy === name}
                  disabled={name !== 'strict' && lastText.onlyWithStrict === true}
                  onChange={() => setPolicy(name)}
                />{' '}
                {name}
              </label>
            ))}
          </section>

          <section>
            <h2>Form health</h2>
            <pre className="tt-output" data-testid="health">
              {JSON.stringify(health, null, 2)}
            </pre>
          </section>

          <section>
            <h2>Form definition</h2>
            <pre className="tt-output" data-testid="definition">
              {JSON.stringify(formDefOf(lastText.text), null, 2)}
            </pre>
          </section>
        </div>
      </div>
    </>
  );
}

export default TypedTemplatesPage;
