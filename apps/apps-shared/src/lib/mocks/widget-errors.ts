import { type Form } from '@golemui/core';
import { type Example } from './types';

const formDef = {
  form: [
    { uid: 'price', kind: 'input', type: 'number', path: 'price', label: 'Price' },
    {
      uid: 'total',
      kind: 'display',
      type: 'alert',
      // Fails while the price is empty.
      props: { text: 'Total: {{ $form.price.toFixed(2) }}' },
    },
    {
      uid: 'currency',
      kind: 'input',
      type: 'dropdown',
      path: 'currency',
      label: 'Currency',
      props: { items: ['eur', 'usd'] },
    },
    {
      uid: 'amount',
      kind: 'input',
      type: 'number',
      path: 'amount',
      // Fails while no currency is chosen.
      label: 'Amount in {{ $form.currency.toUpperCase() }}',
    },
    { uid: 'submit', kind: 'action', type: 'button', label: 'Submit', actionType: 'submit' },
  ],
};

/**
 * A form with two widgets whose expressions fail with the start data. The alert `total` reads the
 * price, and the label of the input `amount` reads the currency. While a widget has no computed
 * values, the form shows a fallback in its place, and the input `amount` blocks the submit.
 *
 * The definition is not in a `.form.json` file: specs of the libraries read every JSON mock, and
 * this form is only for the playgrounds.
 */
export const widgetErrorsDemo: Example = {
  data: {},
  form: formDef as unknown as Form<string>,
  resources: {},
};
