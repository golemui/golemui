import type { AppRequest } from '@golemui/apps/runtime';
import type { WidgetJson } from './page-tools';

/** A page or a dialog as an app document has it in JSON. */
type SurfaceJson = { body: WidgetJson[]; title?: string; [key: string]: unknown };

/** An app document in JSON. A suite changes its copy before the runtime reads it. */
export type AppJson = {
  formatVersion: 1;
  start: string;
  app: Record<string, unknown>;
  sources: Record<string, unknown>;
  handlers: Record<string, Record<string, unknown>[]>;
  pages: { customers: SurfaceJson; customer: SurfaceJson };
  dialogs: { confirmDelete: SurfaceJson; [id: string]: SurfaceJson };
};

/** The name of the app, which is the start of each DOM id. */
export const APP_NAME = 'crm';

/**
 * Makes a button that runs a handler.
 *
 * @param uid - The uid of the button.
 * @param handler - The id of the handler. With none, it has the uid as its name.
 * @returns The widget.
 */
export const buttonOf = (uid: string, handler = uid): WidgetJson => ({
  uid,
  kind: 'action',
  type: 'button',
  label: uid,
  on: { click: `handlers.${handler}` },
});

/**
 * Makes a text field with no validation rule.
 *
 * @param path - The path of its value, which is also the uid and the label.
 * @returns The widget.
 */
export const inputOf = (path: string): WidgetJson => ({
  uid: path,
  kind: 'input',
  type: 'textinput',
  path,
  label: path,
});

/**
 * Makes the main heading of a page.
 *
 * @param text - The text. It can have expressions.
 * @returns The widget.
 */
export const headingOf = (text: string): WidgetJson => ({
  uid: 'heading',
  kind: 'display',
  type: 'typography',
  props: { text, variant: 'h1' },
});

/**
 * Makes the app of the suites: a list of customers, the page of one customer with a form, and a
 * dialog that asks before it deletes the customer.
 *
 * @returns New objects for each call, so that a test can change them.
 */
export const customersApp = (): AppJson => ({
  formatVersion: 1,
  start: 'pages.customers',
  app: { canDelete: true },
  sources: {
    customers: { request: 'requests.customers.list', auto: true },
    customer: {
      request: 'requests.customers.get',
      auto: true,
      args: { id: '{{ $route.params.id }}' },
    },
  },
  handlers: {
    openCustomer: [
      { effect: 'navigate', page: 'pages.customer', params: { id: '{{ $event.detail.row.id }}' } },
    ],
    back: [{ effect: 'navigate', page: 'pages.customers' }],
    save: [
      {
        effect: 'request',
        request: 'requests.customers.update',
        args: { id: '{{ $route.params.id }}', customer: '{{ $event.data }}' },
        onError: [
          { effect: 'formErrors', issues: '{{ $error.fields ?? {} }}' },
          { effect: 'toast', level: 'error', text: 'Save failed: {{ $error.message }}' },
        ],
      },
      { effect: 'toast', level: 'success', text: 'Saved {{ $event.data.name }}' },
    ],
    delete: [
      {
        effect: 'openDialog',
        dialog: 'dialogs.confirmDelete',
        context: { id: '{{ $route.params.id }}', name: '{{ $event.data.name }}' },
      },
    ],
    confirm: [
      { effect: 'request', request: 'requests.customers.delete', args: { id: '{{ $dialog.id }}' } },
      { effect: 'closeDialog' },
      { effect: 'toast', level: 'success', text: 'Deleted {{ $dialog.name }}' },
      { effect: 'navigate', page: 'pages.customers' },
    ],
    cancel: [{ effect: 'closeDialog' }],
  },
  pages: {
    customers: {
      path: '/customers',
      title: 'Customers',
      uses: ['sources.customers'],
      body: [
        headingOf('Customers'),
        inputOf('search'),
        {
          uid: 'loading',
          kind: 'display',
          type: 'alert',
          include: { when: "$sources.customers.status === 'loading'" },
          props: { level: 'info', text: 'Loading customers' },
        },
        {
          uid: 'list',
          kind: 'display',
          type: 'table',
          on: { click: 'handlers.openCustomer' },
          props: {
            caption: 'All customers',
            columns: [
              { key: 'name', label: 'Name' },
              { key: 'email', label: 'Email' },
            ],
            rows: '{{ $sources.customers.data ?? [] }}',
          },
        },
      ],
    },
    customer: {
      path: '/customers/:id',
      title: 'Customer {{ $sources.customer.data?.name }}',
      uses: ['sources.customer'],
      draft: { from: 'sources.customer' },
      on: { submit: 'handlers.save' },
      body: [
        headingOf('Customer {{ $sources.customer.data?.name }}'),
        { ...inputOf('name'), validator: { type: 'string', required: true } },
        { ...inputOf('email'), validator: { type: 'string', format: 'email' } },
        buttonOf('back'),
        { ...buttonOf('delete'), include: { when: '$app.canDelete' } },
        { uid: 'save', kind: 'action', type: 'button', label: 'save', actionType: 'submit' },
      ],
    },
  },
  dialogs: {
    confirmDelete: {
      title: 'Delete customer',
      body: [
        {
          uid: 'question',
          kind: 'display',
          type: 'typography',
          props: { text: 'Delete {{ $dialog.name }}?' },
        },
        inputOf('reason'),
        buttonOf('cancel'),
        buttonOf('confirm'),
      ],
    },
  },
});

type Customer = { id: string; name: string; email: string };
type RequestName = 'list' | 'get' | 'update' | 'delete';

/** A server in memory for the requests of {@link customersApp}. */
export type CustomersServer = {
  /** The option `requests` of the runtime. */
  requests: { [id: string]: AppRequest };
  /** Each call, such as `get 42`. */
  calls: string[];
  /**
   * Lets each next call of a request wait.
   *
   * @param name - The request.
   * @returns A function that ends the wait of these calls.
   */
  hold(name: RequestName): () => void;
  /** Rejects the next call of a request. */
  failNext(name: RequestName, error: { message: string; fields?: Record<string, string> }): void;
};

/**
 * Creates a server with three customers. Their ids are 7, 42 and 99.
 *
 * @returns The server.
 */
export const createCustomersServer = (): CustomersServer => {
  let customers: Customer[] = [
    { id: '7', name: 'Ada Lovelace', email: 'ada@example.com' },
    { id: '42', name: 'Grace Hopper', email: 'grace@example.com' },
    { id: '99', name: 'Alan Turing', email: 'alan@example.com' },
  ];
  const calls: string[] = [];
  const waits = new Map<RequestName, Promise<void>>();
  const failures = new Map<RequestName, object>();

  const answer = async <Answer>(name: RequestName, id: unknown, work: () => Answer) => {
    calls.push(id === undefined ? name : `${name} ${id}`);
    await waits.get(name);
    const failure = failures.get(name);
    if (failure !== undefined) {
      failures.delete(name);
      throw failure;
    }
    return work();
  };

  return {
    calls,
    requests: {
      'customers.list': {
        readOnly: true,
        run: () => answer('list', undefined, () => customers),
      },
      'customers.get': {
        readOnly: true,
        run: ({ id }) => answer('get', id, () => customers.find((customer) => customer.id === id)),
      },
      'customers.update': {
        invalidates: ['customers.get', 'customers.list'],
        run: ({ id, customer }) =>
          answer('update', id, () => {
            customers = customers.map((old) =>
              old.id === id ? { ...old, ...(customer as Partial<Customer>) } : old,
            );
          }),
      },
      'customers.delete': {
        invalidates: ['customers.list'],
        run: ({ id }) =>
          answer('delete', id, () => {
            customers = customers.filter((customer) => customer.id !== id);
          }),
      },
    },
    hold(name) {
      let release!: () => void;
      waits.set(name, new Promise((resolve) => (release = resolve)));
      return () => {
        waits.delete(name);
        release();
      };
    },
    failNext: (name, error) => failures.set(name, error),
  };
};
