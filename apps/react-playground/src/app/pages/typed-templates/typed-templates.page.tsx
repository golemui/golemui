import { identityTranslator, type WidgetErrors } from '@golemui/core';
import { GuiForm } from '@golemui/gui-react';
import type { GuiFormInitConfig } from '@golemui/gui-shared';
import type { FormComponentHandle } from '@golemui/react';
import { useMemo, useRef, useState } from 'react';
import { Link } from 'react-router';

type ExpressionPolicy = NonNullable<GuiFormInitConfig['expressionPolicy']>;

const POLICIES: ExpressionPolicy[] = ['strict', 'warn'];

const CITIES_OF_COUNTRY: Record<string, string[]> = {
  Spain: ['Barcelona', 'Girona', 'Madrid'],
  France: ['Lyon', 'Paris'],
};

const citiesOf = (country: string): string[] => CITIES_OF_COUNTRY[country] ?? [];

type Order = { customer: string; price: number; quantity: number };

const FIRST_ORDERS: Order[] = [
  { customer: 'Ada', price: 40, quantity: 3 },
  { customer: 'Grace', price: 25, quantity: 2 },
];

/**
 * The rows of the orders table. Each call builds a new list with new rows. The first computation
 * of the form runs before the form has the meta, so it gets no orders.
 */
const rowsOf = (orders: Order[] = []) =>
  orders.map((order) => ({ customer: order.customer, total: order.price * order.quantity }));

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
      uid: 'maximum',
      kind: 'input',
      type: 'number',
      path: 'maximum',
      label: 'Maximum quantity',
    },
    {
      uid: 'quantity',
      kind: 'input',
      type: 'number',
      path: 'quantity',
      label: 'Quantity',
      validator: {
        type: 'number',
        minimum: 1,
        maximum: '{{ $form.maximum }}',
        messages: "{{ { maximum: 'At most ' + $form.maximum } }}",
      },
    },
    {
      uid: 'summary',
      kind: 'display',
      type: 'typography',
      props: { text: "Summary: {{ ({ city: $form.city ?? 'no city' }).city }}" },
    },
    { uid: 'last', kind: 'display', type: 'typography', props: { text: lastText } },
    {
      uid: 'orders',
      kind: 'display',
      type: 'table',
      props: {
        caption: 'Orders',
        columns: [
          { key: 'customer', label: 'Customer' },
          { key: 'total', label: 'Total', type: 'number' },
        ],
        rows: '{{ $fn.rowsOf($meta.orders) }}',
      },
    },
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
 * last text and the expression policy, and shows the form definition and the widget errors. With
 * the policy strict, the evaluation of the text with 28 levels stops: the text gets an error, and
 * the form shows a fallback in the place of the text.
 *
 * The validator of the quantity is an object. Two of its rules are each exactly one `{{ }}`: the
 * `maximum` and the `messages`. While the maximum quantity is empty, the quantity has no
 * `maximum` rule.
 *
 * The rows of the orders table are one `{{ }}` that reads only `$fn` and `$meta`. The form keeps
 * their result, and it calls `rowsOf` again only when the meta or the language changes. The panel
 * counts the calls.
 *
 * @returns The page `/json/typed-templates` of the playground.
 */
export function TypedTemplatesPage() {
  const formRef = useRef<FormComponentHandle>(null);
  const orders = useRef(FIRST_ORDERS);
  const [policy, setPolicy] = useState<ExpressionPolicy>('strict');
  const [lastText, setLastText] = useState(LAST_TEXTS[0]);
  const [widgetErrors, setWidgetErrors] = useState<WidgetErrors>({});
  const [rowsOfCalls, setRowsOfCalls] = useState(0);
  // Without an argument, the translator starts with the language of the browser, as a form
  // with no translator does.
  const translator = useMemo(() => identityTranslator(), []);
  const [language, setLanguage] = useState(translator.lang);

  const functions = useMemo(
    () => ({
      citiesOf,
      rowsOf: (ordersOfMeta?: Order[]) => {
        // The form calls the function while it computes its state, so the page counts later.
        queueMicrotask(() => setRowsOfCalls((calls) => calls + 1));
        return rowsOf(ordersOfMeta);
      },
    }),
    [],
  );

  // A new config object starts the form again.
  const config = useMemo<GuiFormInitConfig>(
    () => ({
      formDef: formDefOf(lastText.text),
      data: { country: 'Spain', minimum: 10 },
      meta: { orders: orders.current },
      functions,
      localization: translator,
      expressionPolicy: policy,
    }),
    [policy, lastText, functions, translator],
  );

  const addOrder = () => {
    const count = orders.current.length + 1;
    orders.current = [
      ...orders.current,
      { customer: `Customer ${count}`, price: 10, quantity: count },
    ];
    formRef.current?.setMeta({ orders: orders.current });
  };

  const changeLanguage = () => {
    const next = language === 'es-ES' ? 'en-US' : 'es-ES';
    translator.setLang(next);
    setLanguage(next);
  };

  return (
    <>
      <style>{pageStyles}</style>
      <p>
        <Link to="/">Back to the list</Link>
      </p>
      <div className="tt-page">
        <GuiForm ref={formRef} config={config} widgetErrors={setWidgetErrors} />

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
            <h2>The orders table</h2>
            <p>
              Calls of <code>rowsOf</code>: <span data-testid="rows-of-calls">{rowsOfCalls}</span>
            </p>
            <p>
              Each start of the form calls <code>rowsOf</code> two times: before the form has the
              meta and after it. In development, React StrictMode creates the form two times.
            </p>
            <button type="button" onClick={addOrder}>
              Add an order with setMeta
            </button>{' '}
            <button type="button" onClick={changeLanguage}>
              Change the language (now {language})
            </button>
          </section>

          <section>
            <h2>Widget errors</h2>
            <pre className="tt-output" data-testid="widget-errors">
              {JSON.stringify(widgetErrors, null, 2)}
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
