import type { AppDocument } from '../../format/app-document.js';
import { button, input, text } from '../testing/widgets.js';

/**
 * An app for the specs of the sources. The page `orders` loads a list with an arg from `app`. The
 * page `order` loads one record with a param of its address and keeps only two keys. `stock` has no
 * `auto`, so only a step loads it.
 *
 * @returns New objects for each call.
 */
export function sourcesApp(): AppDocument {
  return {
    formatVersion: 1,
    start: 'pages.orders',
    app: { filter: 'open' },
    sources: {
      orders: {
        request: 'requests.orders.list',
        auto: true,
        args: { status: '{{ $app.filter }}' },
      },
      order: {
        request: 'requests.orders.get',
        auto: true,
        args: { id: '{{ $route.params.id }}' },
        pick: ['id', 'title'],
      },
      stock: { request: 'requests.stock.list' },
    },
    handlers: {
      showAll: [{ effect: 'set', path: 'app.filter', value: 'all' }],
      loadStock: [{ effect: 'reload', source: 'sources.stock' }],
      addOrder: [{ effect: 'request', request: 'requests.orders.add', args: { title: 'New' } }],
    },
    pages: {
      orders: {
        path: '/orders',
        uses: ['sources.orders', 'sources.stock'],
        body: [
          text('status', '{{ $sources.orders.status }}'),
          text('rows', '{{ $sources.orders.data }}'),
          text('problem', '{{ $sources.orders.error.message }}'),
          text('stock', '{{ $sources.stock.data.length }}'),
          input('search'),
          button('all', { on: { click: 'handlers.showAll' } }),
          button('count', { on: { click: 'handlers.loadStock' } }),
          button('add', { on: { click: 'handlers.addOrder' } }),
        ],
      },
      order: {
        path: '/orders/:id',
        uses: ['sources.order'],
        body: [text('title', '{{ $sources.order.data.title }}')],
      },
    },
  };
}
