import type { AppDocument } from '../../format/app-document.js';
import type { AppRequest } from '../app-request.js';
import { button, input, repeater, text } from '../testing/widgets.js';

/**
 * The requests of the host of `agentDocument`, with no `run`. An agent can start `orders.list`,
 * `orders.get` and `statuses.list`. Each other request needs the user, and `orders.delete` needs a
 * click.
 */
export const agentRequests: { readonly [id: string]: Omit<AppRequest, 'run'> } = {
  'orders.list': { callers: ['user', 'agent'], readOnly: true },
  'orders.get': { callers: ['user', 'agent'], readOnly: true },
  'statuses.list': { callers: ['user', 'agent'], readOnly: true },
  'stock.list': { readOnly: true },
  'customers.list': { readOnly: true },
  'orders.update': { invalidates: ['orders.get', 'orders.list'] },
  'orders.archive': { invalidates: ['orders.list'] },
  'orders.delete': {
    callers: ['user', 'agent'],
    userGesture: true,
    invalidates: ['orders.list'],
  },
};

/** The keys of `app` that an agent can change. `lastSaved` and `tip` are not in the list. */
export const agentWritableKeys: readonly string[] = [
  'filter',
  'warehouse',
  'defaultWarehouse',
  'currency',
  'region',
];

/**
 * An app with orders, for the specs of the changes of an agent. These pages and dialogs need the
 * host for a change of what they send:
 *
 * - `order` saves the order, loads the stock and opens the dialog `confirmDelete`.
 * - `confirmDelete` deletes the order.
 * - `signIn` has an input for a password.
 *
 * The page `orders`, the page `help` and the dialog `about` do not need it. No page and no dialog
 * uses the source `customers` and the handler `archiveOrders`.
 */
export const agentDocument: AppDocument = {
  formatVersion: 1,
  start: 'pages.orders',
  app: {
    // Only the list of the orders reads it.
    filter: 'open',
    // The step that saves the order sends it.
    warehouse: 'north',
    // Only a step that writes `warehouse` reads it.
    defaultWarehouse: 'north',
    // The source of the order reads it, and the step that saves the order reads that source.
    currency: 'EUR',
    // The source of the stock reads it.
    region: 'spain',
    // The handler that saves the order writes it and reads it.
    lastSaved: null,
    // Only the help page reads it.
    tip: 'Press Enter to save.',
  },
  sources: {
    orders: {
      request: 'requests.orders.list',
      auto: true,
      pick: ['id', 'customer'],
      args: { status: '{{ $app.filter }}' },
    },
    statuses: { request: 'requests.statuses.list', auto: true },
    order: {
      request: 'requests.orders.get',
      pick: ['customer', 'status', 'lines', 'version'],
      args: { id: '{{ $route.params.id }}', currency: '{{ $app.currency }}' },
    },
    stock: { request: 'requests.stock.list', args: { region: '{{ $app.region }}' } },
    customers: { request: 'requests.customers.list', args: { country: 'es' } },
  },
  handlers: {
    chooseFilter: [{ effect: 'set', path: 'app.filter', value: '{{ $event.data.status }}' }],
    openOrder: [
      {
        effect: 'navigate',
        page: 'pages.order',
        params: { id: '{{ $sources.orders.data[0].id }}' },
      },
    ],
    openAbout: [{ effect: 'openDialog', dialog: 'dialogs.about' }],
    closeAbout: [{ effect: 'closeDialog' }],
    resetWarehouse: [
      { effect: 'set', path: 'app.warehouse', value: '{{ $app.defaultWarehouse }}' },
      { effect: 'toast', level: 'info', text: 'The default warehouse is selected.' },
    ],
    saveOrder: [
      {
        effect: 'request',
        id: 'saved',
        request: 'requests.orders.update',
        when: "$event.data.status !== 'locked'",
        args: {
          order: '{{ $event.data }}',
          warehouse: '{{ $app.warehouse }}',
          version: '{{ $sources.order.data.version }}',
        },
        onError: [{ effect: 'formErrors', issues: '{{ $error.fields }}' }],
      },
      { effect: 'set', path: 'app.lastSaved', value: '{{ $results.saved.id }}' },
      { effect: 'toast', level: 'success', text: 'Order {{ $app.lastSaved }} is saved.' },
      { effect: 'navigate', page: 'pages.orders' },
    ],
    loadStock: [{ effect: 'reload', source: 'sources.stock' }],
    askDelete: [
      {
        effect: 'openDialog',
        dialog: 'dialogs.confirmDelete',
        context: { id: '{{ $route.params.id }}', customer: '{{ $event.data.customer }}' },
      },
    ],
    keepOrder: [{ effect: 'closeDialog' }],
    deleteOrder: [
      { effect: 'request', request: 'requests.orders.delete', args: { id: '{{ $dialog.id }}' } },
      { effect: 'navigate', page: 'pages.orders' },
    ],
    sendSignIn: [
      { effect: 'emit', name: 'signInAsked', context: { user: '{{ $event.data.user }}' } },
    ],
    archiveOrders: [
      { effect: 'request', request: 'requests.orders.archive', args: { status: 'closed' } },
    ],
  },
  pages: {
    orders: {
      path: '/orders',
      title: 'Orders',
      uses: ['sources.orders', 'sources.statuses'],
      body: [
        text('count', '{{ $sources.orders.data.length }} orders'),
        input('status', {
          type: 'dropdown',
          label: 'Status',
          defaultValue: 'open',
          props: { items: '{{ $sources.statuses.data }}' },
          on: { change: 'handlers.chooseFilter' },
        }),
        text('newest', '{{ $sources.orders.data[0].customer }}', {
          on: { click: 'handlers.openOrder' },
        }),
        button('reset', { label: 'Default warehouse', on: { click: 'handlers.resetWarehouse' } }),
        button('about', { label: 'About', on: { click: 'handlers.openAbout' } }),
      ],
    },
    order: {
      path: '/orders/:id',
      title: 'Order {{ $route.params.id }}',
      uses: ['sources.stock', 'sources.statuses'],
      draft: { from: 'sources.order' },
      on: { submit: 'handlers.saveOrder' },
      states: { closed: "$form.status === 'closed'", large: '$form.lines.length > 10' },
      body: [
        text('summary', '{{ $form.lines.length }} lines'),
        text('stock', 'Stock: {{ $sources.stock.data.total }}', {
          on: { click: 'handlers.loadStock' },
        }),
        input('customer', {
          label: 'Customer',
          defaultValue: 'New customer',
          validator: { type: 'string', required: true },
          props: { autocomplete: 'organization' },
        }),
        input('status', {
          type: 'dropdown',
          label: 'Status',
          props: { items: '{{ $sources.statuses.data }}' },
        }),
        {
          kind: 'layout',
          type: 'stack',
          uid: 'closedPart',
          include: { in: ['closed'] },
          children: [input('reason', { label: 'Reason' })],
        },
        repeater('lines', [
          input('lines.items.product', { label: 'Product' }),
          input('lines.items.amount', { type: 'numberinput', label: 'Amount' }),
          button('checkStock', { label: 'Check the stock', on: { click: 'handlers.loadStock' } }),
        ]),
        {
          kind: 'layout',
          type: 'stack',
          uid: 'actions',
          children: [
            button('save', {
              label: 'Save',
              actionType: 'submit',
              disabled: { when: "$handlers.saveOrder.status === 'running'" },
            }),
            text('warning', 'A deleted order does not come back.'),
            button('delete', { label: 'Delete', on: { click: 'handlers.askDelete' } }),
          ],
        },
      ],
    },
    signIn: {
      path: '/sign-in',
      title: 'Sign in',
      body: [
        input('user', { label: 'User' }),
        input('password', { label: 'Password', props: { autocomplete: 'current-password' } }),
        button('send', { label: 'Sign in', on: { click: 'handlers.sendSignIn' } }),
      ],
    },
    help: { path: '/help', title: 'Help', body: [text('tip', '{{ $app.tip }}')] },
  },
  dialogs: {
    confirmDelete: {
      title: 'Delete this order?',
      body: [
        text('question', 'The order of {{ $dialog.customer }} is deleted.'),
        text('advice', 'It does not come back.'),
        button('keep', { label: 'Keep the order', on: { click: 'handlers.keepOrder' } }),
        button('confirm', { label: 'Delete', on: { click: 'handlers.deleteOrder' } }),
      ],
    },
    about: {
      title: 'About',
      body: [
        text('release', 'Orders 3'),
        button('close', { label: 'Close', on: { click: 'handlers.closeAbout' } }),
      ],
    },
  },
};
