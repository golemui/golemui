import { createAppRuntime, createMemoryRouter } from '@golemui/apps/runtime';
import { appTestHost } from '../../support/mount-app';

// Lit-local: only Lit has the component that shows a running app. The rules are the ones of a form.

type Order = { id: string; customer: string; city?: string };

const orders: Order[] = [
  { id: '1', customer: 'c1', city: 'Rome' },
  { id: '2', customer: 'c3' },
];

const editPage = {
  formatVersion: 1,
  start: 'pages.home',
  sources: {
    order: {
      request: 'requests.orders.get',
      auto: true,
      args: { id: '{{ $route.params.id }}' },
    },
    customers: { request: 'requests.customers.list', auto: true },
  },
  handlers: {
    save: [
      {
        effect: 'request',
        request: 'requests.orders.save',
        args: { order: '{{ $event.data }}' },
      },
    ],
  },
  pages: {
    home: { path: '/', body: [] },
    order: {
      path: '/orders/:id',
      uses: ['sources.order', 'sources.customers'],
      draft: { from: 'sources.order' },
      on: { submit: 'handlers.save' },
      body: [
        {
          uid: 'customer',
          kind: 'input',
          type: 'dropdown',
          path: 'customer',
          label: 'Customer',
          props: { items: '{{ $sources.customers.data ?? [] }}' },
        },
        {
          uid: 'parts',
          kind: 'layout',
          type: 'tabs',
          props: {
            tabs: [
              { uid: 'note', label: 'Note' },
              { uid: 'city', label: 'Address' },
            ],
          },
          children: [
            { uid: 'note', kind: 'input', type: 'textinput', path: 'note', label: 'Note' },
            {
              uid: 'city',
              kind: 'input',
              type: 'textinput',
              path: 'city',
              label: 'City',
              validator: { type: 'string', required: true },
            },
          ],
        },
        { uid: 'save', kind: 'action', type: 'button', label: 'Save', actionType: 'submit' },
      ],
    },
  },
};

describe('the edit page of a running app', () => {
  it('shows the label of the customer of each record, and the tab of the wrong input', () => {
    const saved: unknown[] = [];
    const router = createMemoryRouter('/orders/1');
    const runtime = createAppRuntime(editPage, {
      name: 'orders',
      catalog: appTestHost.catalog,
      validator: appTestHost.validator,
      router,
      requests: {
        'orders.get': {
          readOnly: true,
          run: async ({ id }) => orders.find((order) => order.id === id),
        },
        'customers.list': {
          readOnly: true,
          run: async () => [
            { label: 'Ada', value: 'c1' },
            { label: 'Cid', value: 'c3' },
          ],
        },
        'orders.save': { run: async ({ order }) => saved.push(order) },
      },
    });
    appTestHost.mount({ runtime });
    cy.get('[data-cy="customer_textinput"]').should('have.value', 'Ada');

    cy.then(() => router.push('/orders/2'));
    cy.get('[data-cy="customer_textinput"]').should('have.value', 'Cid');

    cy.get('[data-cy="tab_parts_city"]').should('have.attr', 'aria-selected', 'false');
    cy.get('[data-cy="save_button"]').click();
    cy.get('[data-cy="tab_parts_city"]').should('have.attr', 'aria-selected', 'true');
    cy.get('[data-cy="city_textinput"]').should('be.visible').type('Oslo');

    cy.get('[data-cy="save_button"]').click();
    cy.wrap(saved).should('have.length', 1);
    cy.then(() => {
      expect(saved[0]).to.deep.include({ customer: 'c3', city: 'Oslo' });
      runtime.dispose();
    });
  });
});
