import type { AppDocument } from '../../format/app-document.js';
import { button, input, repeater, text } from '../testing/widgets.js';

/**
 * An app for the specs of the handlers. The page `order` saves a form with rows. The handlers have
 * each effect that works with no other page and no dialog.
 *
 * @returns New objects for each call.
 */
export function handlersApp(): AppDocument {
  return {
    formatVersion: 1,
    start: 'pages.order',
    app: { lastSaved: null, currency: 'EUR' },
    handlers: {
      save: [
        {
          effect: 'request',
          id: 'saved',
          request: 'requests.orders.save',
          args: { order: '{{ $event.data }}' },
          onError: [{ effect: 'formErrors', issues: '{{ $error.fields }}' }],
        },
        { effect: 'set', path: 'app.lastSaved', value: '{{ $results.saved.id }}' },
        { effect: 'toast', level: 'success', text: 'Order {{ $results.saved.id }} is saved' },
      ],
      findPrice: [
        {
          effect: 'request',
          id: 'price',
          request: 'requests.prices.get',
          args: { product: '{{ $event.data.lines[$event.row.index].product }}' },
        },
        { effect: 'formProp', uid: 'found', prop: 'note', value: '{{ $results.price }}' },
      ],
      useDefaults: [
        { effect: 'formData', path: 'title', value: 'New order' },
        { effect: 'emit', name: 'defaultsUsed', context: { currency: '{{ $app.currency }}' } },
      ],
      openCustomer: [
        {
          effect: 'request',
          request: 'requests.customers.open',
          args: { row: '{{ $event.detail.row }}' },
        },
      ],
    },
    pages: {
      order: {
        path: '/order',
        on: { submit: 'handlers.save' },
        body: [
          input('title', { validator: { type: 'string', required: true } }),
          repeater('lines', [
            input('lines.items.product', { on: { change: 'handlers.findPrice' } }),
            text('found', '{{ $item.product }}', { on: { click: 'handlers.openCustomer' } }),
          ]),
          button('defaults', { on: { click: 'handlers.useDefaults' } }),
          button('save', {
            actionType: 'submit',
            disabled: { when: "$handlers.save.status === 'running'" },
          }),
          text('saved', '{{ $app.lastSaved }}'),
        ],
      },
    },
  };
}
