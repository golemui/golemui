import type { AppDocument } from '@golemui/apps';

/**
 * The app of a small shop, as an example for a language model. A model copies its parts, so each
 * part is the recommended way to write it. It has a list with a filter, a page that edits an order
 * and its rows, an input that shows in one state, and a dialog that asks before a delete.
 */
export const guiExampleApp: AppDocument = {
  formatVersion: 1,
  start: 'pages.orders',
  app: { status: 'all' },
  sources: {
    orders: {
      request: 'requests.orders.list',
      auto: true,
      args: { status: "{{ $app.status === 'all' ? undefined : $app.status }}" },
    },
    order: {
      request: 'requests.orders.get',
      auto: true,
      args: { id: '{{ $route.params.id }}' },
    },
    customers: { request: 'requests.customers.list', auto: true },
  },
  handlers: {
    filterOrders: [{ effect: 'set', path: 'app.status', value: '{{ $event.data.status }}' }],
    openOrder: [
      {
        effect: 'navigate',
        page: 'pages.order',
        params: { id: '{{ $event.detail.row.id }}' },
      },
    ],
    saveOrder: [
      {
        effect: 'request',
        request: 'requests.orders.save',
        args: { id: '{{ $route.params.id }}', order: '{{ $event.data }}' },
        onError: [
          { effect: 'formErrors', issues: '{{ $error.fields ?? {} }}' },
          { effect: 'toast', level: 'error', text: 'Not saved: {{ $error.message }}' },
        ],
      },
      { effect: 'toast', level: 'success', text: 'The order is saved.' },
      { effect: 'reload', source: 'sources.orders' },
      {
        effect: 'reload',
        source: 'sources.order',
        onError: [{ effect: 'toast', level: 'error', text: 'Not loaded: {{ $error.message }}' }],
      },
    ],
    askDelete: [
      {
        effect: 'openDialog',
        dialog: 'dialogs.deleteOrder',
        context: { id: '{{ $route.params.id }}' },
      },
    ],
    deleteOrder: [
      { effect: 'closeDialog' },
      { effect: 'navigate', page: 'pages.orders' },
      {
        effect: 'request',
        request: 'requests.orders.delete',
        args: { id: '{{ $dialog.id }}' },
        onError: [{ effect: 'toast', level: 'error', text: 'Not deleted: {{ $error.message }}' }],
      },
      { effect: 'toast', level: 'success', text: 'The order is deleted.' },
      { effect: 'reload', source: 'sources.order' },
      {
        effect: 'reload',
        source: 'sources.orders',
        onError: [{ effect: 'toast', level: 'error', text: 'Not loaded: {{ $error.message }}' }],
      },
    ],
    keepOrder: [{ effect: 'closeDialog' }],
  },
  pages: {
    orders: {
      path: '/orders',
      title: 'Orders',
      uses: ['sources.orders'],
      data: { status: '{{ $app.status }}' },
      body: [
        {
          kind: 'display',
          type: 'typography',
          uid: 'title',
          props: { text: 'Orders', variant: 'h1' },
        },
        {
          kind: 'input',
          type: 'select',
          path: 'status',
          label: 'Status',
          props: {
            options: [
              { label: 'All', value: 'all' },
              { label: 'Open', value: 'open' },
              { label: 'Sent', value: 'sent' },
            ],
          },
          on: { change: 'handlers.filterOrders' },
        },
        {
          kind: 'display',
          type: 'alert',
          uid: 'failed',
          include: { when: "$sources.orders.status === 'error'" },
          props: { level: 'error', text: 'Not loaded: {{ $sources.orders.error.message }}' },
        },
        {
          kind: 'display',
          type: 'table',
          uid: 'orderList',
          exclude: { when: "$sources.orders.status === 'error'" },
          props: {
            caption: 'Orders',
            columns: [
              { key: 'customer', label: 'Customer' },
              { key: 'date', label: 'Date', type: 'date' },
              { key: 'total', label: 'Total (EUR)', type: 'number' },
            ],
            rows: '{{ $sources.orders.data ?? [] }}',
            emptyMessage: "{{ $sources.orders.status === 'ready' ? 'No orders.' : 'Loading...' }}",
          },
          on: { click: 'handlers.openOrder' },
        },
      ],
    },
    order: {
      path: '/orders/:id',
      title: 'Order {{ $route.params.id }}',
      uses: ['sources.order', 'sources.customers'],
      draft: { from: 'sources.order' },
      on: { submit: 'handlers.saveOrder' },
      states: { sent: "$form.status === 'sent'" },
      body: [
        {
          kind: 'action',
          type: 'link',
          uid: 'allOrders',
          label: 'All orders',
          props: { href: '/orders' },
        },
        {
          kind: 'display',
          type: 'typography',
          uid: 'title',
          props: { text: 'Order {{ $route.params.id }}', variant: 'h1' },
        },
        {
          kind: 'display',
          type: 'alert',
          uid: 'failed',
          include: {
            when: "$sources.order.status === 'error' || $sources.customers.status === 'error'",
          },
          props: {
            level: 'error',
            text: 'Not loaded: {{ $sources.order.error.message ?? $sources.customers.error.message }}',
          },
        },
        {
          kind: 'input',
          type: 'select',
          path: 'customerId',
          label: 'Customer',
          props: {
            options: '{{ $sources.customers.data ?? [] }}',
            labelField: 'name',
            valueField: 'id',
          },
          validator: {
            type: 'string',
            required: true,
            messages: { required: 'Pick a customer.' },
          },
        },
        {
          kind: 'input',
          type: 'select',
          path: 'status',
          label: 'Status',
          props: {
            options: [
              { label: 'Open', value: 'open' },
              { label: 'Sent', value: 'sent' },
            ],
          },
        },
        {
          kind: 'input',
          type: 'textinput',
          path: 'tracking',
          label: 'Tracking number',
          include: { in: ['sent'] },
          validator: {
            type: 'string',
            required: true,
            messages: { required: 'Enter the tracking number.' },
          },
        },
        {
          kind: 'input',
          type: 'repeater',
          path: 'lines',
          label: 'Lines',
          props: {
            addLabel: 'Add line',
            removeLabel: 'Remove line',
            template: {
              kind: 'layout',
              type: 'grid',
              uid: 'line',
              props: { direction: 'row' },
              children: [
                {
                  kind: 'input',
                  type: 'textinput',
                  path: 'lines.items.product',
                  label: 'Product',
                  size: 8,
                  validator: {
                    type: 'string',
                    required: true,
                    messages: { required: 'Enter a product.' },
                  },
                },
                {
                  kind: 'input',
                  type: 'number',
                  path: 'lines.items.quantity',
                  label: 'Quantity',
                  size: 4,
                  validator: {
                    type: 'number',
                    required: true,
                    minimum: 1,
                    multipleOf: 1,
                    messages: {
                      required: 'Enter a number.',
                      minimum: 'Enter 1 or more.',
                      multipleOf: 'Enter a whole number.',
                    },
                  },
                },
              ],
            },
          },
        },
        {
          kind: 'layout',
          type: 'grid',
          uid: 'buttons',
          props: { direction: 'row', justify: 'end' },
          children: [
            {
              kind: 'action',
              type: 'button',
              uid: 'delete',
              label: 'Delete',
              props: { variant: 'outlined' },
              on: { click: 'handlers.askDelete' },
              disabled: {
                when: "$sources.order.status !== 'ready' || $handlers.saveOrder.status === 'running'",
              },
            },
            {
              kind: 'action',
              type: 'button',
              uid: 'save',
              label: 'Save',
              actionType: 'submit',
              disabled: {
                when: "$sources.order.status !== 'ready' || $handlers.saveOrder.status === 'running'",
              },
            },
          ],
        },
      ],
    },
  },
  dialogs: {
    deleteOrder: {
      title: 'Delete order',
      body: [
        {
          kind: 'display',
          type: 'typography',
          uid: 'question',
          props: { text: 'Delete order {{ $dialog.id }}? You cannot undo this.' },
        },
        {
          kind: 'layout',
          type: 'grid',
          uid: 'buttons',
          props: { direction: 'row', justify: 'end' },
          children: [
            {
              kind: 'action',
              type: 'button',
              uid: 'keep',
              label: 'Keep order',
              props: { variant: 'outlined' },
              on: { click: 'handlers.keepOrder' },
            },
            {
              kind: 'action',
              type: 'button',
              uid: 'confirm',
              label: 'Delete order',
              on: { click: 'handlers.deleteOrder' },
            },
          ],
        },
      ],
    },
  },
};
