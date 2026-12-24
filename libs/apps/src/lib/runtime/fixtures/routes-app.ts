import type { AppDocument, AppDraftLeave } from '../../format/app-document.js';
import { button, input, text } from '../testing/widgets.js';

/**
 * An app for the specs of the routes. The page `customer` has a draft, and `newCustomer` fits the
 * same address `/customers/new`.
 *
 * @param leave - What the page `customer` does with unsaved changes.
 * @returns New objects for each call.
 */
export function routesApp(leave: AppDraftLeave = 'confirm'): AppDocument {
  return {
    formatVersion: 1,
    start: 'pages.customers',
    sources: {
      customer: {
        request: 'requests.customers.get',
        auto: true,
        args: { id: '{{ $route.params.id }}' },
      },
    },
    handlers: {
      openFirst: [{ effect: 'navigate', page: 'pages.customer', params: { id: '1' } }],
      openList: [{ effect: 'navigate', page: 'pages.customers', query: { sort: 'name' } }],
      save: [
        {
          effect: 'request',
          request: 'requests.customers.update',
          args: { customer: '{{ $event.data }}' },
        },
        { effect: 'navigate', page: 'pages.customers' },
      ],
    },
    pages: {
      customers: {
        path: '/customers',
        title: 'Customers',
        body: [
          text('sort', '{{ $route.query.sort }}'),
          button('open', { on: { click: 'handlers.openFirst' } }),
        ],
      },
      customer: {
        path: '/customers/:id',
        title: 'Customer {{ $route.params.id }}',
        draft: { from: 'sources.customer', leave },
        on: { submit: 'handlers.save' },
        body: [
          input('name'),
          input('phone'),
          input('password', { props: { autocomplete: 'current-password' } }),
          button('list', { on: { click: 'handlers.openList' } }),
          button('save', { actionType: 'submit' }),
        ],
      },
      newCustomer: { path: '/customers/new', title: 'New customer', body: [input('name')] },
      report: { path: '/:kind/report', body: [text('kind', '{{ $route.params.kind }}')] },
    },
  };
}
