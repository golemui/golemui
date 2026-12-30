import type { AppCatalog, AppDocument, AppWidget } from '@golemui/apps';
import type { AppRequest, AppRuntimeIssue, AppToast } from '@golemui/apps/runtime';
import { createAppRuntime, createMemoryRouter } from '@golemui/apps/runtime';
import type { ValidateAppDocumentOptions } from '@golemui/apps/validator';
import { validateAppDocument } from '@golemui/apps/validator';
import { FormContext, type FormEvent, widgetViewModel } from '@golemui/core';
import { instancesByUid } from '@golemui/core/internals';
import { initValidators } from '@golemui/gui-validators';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { guiCatalog } from './gui-catalog.generated';
import { guiExampleApp } from './gui-example-app';
import { EXAMPLE_REQUESTS } from './gui-example-app.spec.utils';
import { guiValidatorTexts } from './gui-validator-texts';

type JsonObject = { [key: string]: unknown };

/**
 * The rules of an app that a validator cannot check. The example shows each one at a place, given
 * as a JSON Pointer with the value there, or it has a reason why it does not show the rule.
 */
const RULES_WITH_NO_CHECK: (
  | { rule: string; places: { [pointer: string]: unknown } }
  | { rule: string; reason: string }
)[] = [
  {
    rule: 'A page that edits a record has a draft.',
    places: { '/pages/order/draft': { from: 'sources.order' } },
  },
  {
    rule: 'Only `on.submit` of the page names the handler that saves.',
    places: {
      '/pages/order/on/submit': 'handlers.saveOrder',
      '/pages/order/body/7/children/1/actionType': 'submit',
      '/pages/order/body/7/children/1/on': undefined,
    },
  },
  {
    rule: 'A key of the `data` of a page is the path of an input.',
    places: {
      '/pages/orders/data/status': '{{ $app.status }}',
      '/pages/orders/body/1/path': 'status',
    },
  },
  {
    rule: 'A condition gives exactly `true`.',
    places: {
      '/pages/order/states/sent': "$form.status === 'sent'",
      '/pages/orders/body/2/include/when': "$sources.orders.status === 'error'",
    },
  },
  {
    rule: 'A source loads by itself only with `auto` or as a draft, on a page that lists it.',
    places: {
      '/sources/orders/auto': true,
      '/sources/order/auto': true,
      '/sources/customers/auto': true,
      '/pages/orders/uses': ['sources.orders'],
      '/pages/order/uses': ['sources.order', 'sources.customers'],
    },
  },
  {
    rule: 'An arg with no value is `undefined` and not `null`.',
    places: {
      '/sources/orders/args/status': "{{ $app.status === 'all' ? undefined : $app.status }}",
    },
  },
  {
    rule: 'One value of the form is `$event.data.<path>`.',
    places: { '/handlers/filterOrders/0/value': '{{ $event.data.status }}' },
  },
  {
    rule: 'A failed save shows the texts at the inputs, and also a toast.',
    places: {
      '/handlers/saveOrder/0/onError/0/effect': 'formErrors',
      '/handlers/saveOrder/0/onError/1/effect': 'toast',
    },
  },
  {
    rule: 'After a change of the data, a step loads each source that shows it.',
    places: {
      '/handlers/saveOrder/2/source': 'sources.orders',
      '/handlers/saveOrder/3/source': 'sources.order',
      '/handlers/deleteOrder/4/source': 'sources.order',
      '/handlers/deleteOrder/5/source': 'sources.orders',
    },
  },
  {
    rule: 'A step that fails ends the handler, so the message about a save or a delete comes first.',
    places: {
      '/handlers/saveOrder/1/level': 'success',
      '/handlers/deleteOrder/3/level': 'success',
    },
  },
  {
    rule: 'An input whose value comes after its choices shows its label.',
    places: { '/pages/order/body/3/type': 'select' },
  },
  {
    rule: 'A request that changes data starts from a click or a submit.',
    places: { '/dialogs/deleteOrder/body/1/children/1/on/click': 'handlers.deleteOrder' },
  },
  {
    rule: 'A row of a list has an `id`.',
    reason: 'The rows come from a request, and the document writes no row.',
  },
  {
    rule: 'A widget shows at most 200 rows.',
    reason: 'The request gives the number of the rows.',
  },
  {
    rule: 'A secret value has an input for secrets.',
    reason: 'The shop asks for no secret value.',
  },
  {
    rule: 'A handler reads an input of a row with the number of the row.',
    reason: 'No input of a row names a handler.',
  },
  {
    rule: 'A step after a closed dialog checks that the dialog has a result.',
    reason: 'The dialog has no result, because its own button starts the request.',
  },
  {
    rule: 'A step checks the inputs of a dialog before the dialog closes.',
    reason: 'The dialog has no input.',
  },
  {
    rule: 'An operation sends the complete widget, and removes the parts that nothing uses.',
    reason: 'The example is a new app, so no operation changes a widget.',
  },
];

/** The value at a JSON Pointer. No key of the example needs an escape. */
function valueAt(document: unknown, pointer: string): unknown {
  return pointer
    .split('/')
    .slice(1)
    .reduce<unknown>((value, key) => (value as JsonObject | undefined)?.[key], document);
}

/**
 * What the host of the example app declares. It has no function, no event and no image server, so
 * the example uses none of them.
 */
const HOST: Omit<ValidateAppDocumentOptions, 'catalog'> = {
  requests: EXAMPLE_REQUESTS,
  validators: Object.fromEntries(Object.keys(guiValidatorTexts).map((type) => [type, {}])),
  functions: {},
  hostEvents: {},
  imageOrigins: [],
};

/** Each widget of a value, at each depth, also the ones in the template of a repeater. */
function widgetsIn(value: unknown): AppWidget[] {
  if (typeof value !== 'object' || value === null) {
    return [];
  }
  const inside = Object.values(value).flatMap(widgetsIn);
  return 'kind' in value && 'type' in value ? [value as AppWidget, ...inside] : inside;
}

/** Does what the form component of a framework does, with no DOM. `index` 1 is the dialog. */
function shownForm({ view }: Pick<ReturnType<typeof createAppRuntime>, 'view'>, index = 0) {
  const surface = () => view.surfaces()[index];
  const viewModel = (uid: string) => widgetViewModel(surface().store.getState(), uid);
  const widget = (uid: string) =>
    viewModel(uid).widget as unknown as { path: string; props: JsonObject; disabled?: boolean };
  const withContext = (act: (context: FormContext<never>) => void) => {
    const context = new FormContext<never>();
    context.store = surface().store;
    const { key } = surface();
    const events = context.events$.subscribe((event: FormEvent) =>
      view.handleFormEvent(key, event),
    );
    const submits = context.submit$.subscribe(() => view.handleFormSubmit(key));
    act(context);
    events.unsubscribe();
    submits.unsubscribe();
  };
  const send = (uid: string, event: string, detail?: unknown) => {
    const source = instancesByUid(surface().store.getState().instances).get(uid)?.source;
    withContext((context) => context.emitEvent(event as never, source as never, detail));
  };
  return {
    isOpen: () => surface() !== undefined,
    isShown: (uid: string) => {
      const instance = instancesByUid(surface().store.getState().instances).get(uid);
      return instance !== undefined && viewModel(uid).hidden === false;
    },
    isDisabled: (uid: string) => widget(uid).disabled === true,
    errors: (uid: string) => viewModel(uid).errors,
    widget,
    send,
    /** An input of a row has another uid than its path. */
    type(path: string, value: unknown, uid = path) {
      surface().store.dispatch({ type: 'SET_WIDGET_DATA', payload: { path, data: value } });
      send(uid, 'change');
    },
    submit: () => withContext((context) => context.emitSubmitEvent()),
  };
}

type ShopOptions = {
  /** The error of a save and of a delete. */
  failure?: Error;
  /** A request that fails each time. `failing` of the result changes it later. */
  failingRequest?: string;
};

function startShop({ failure, failingRequest }: ShopOptions = {}) {
  const orders: JsonObject[] = [
    {
      id: 'o1',
      customerId: 'c1',
      customer: 'Ada',
      date: '2027-03-01',
      total: 24,
      status: 'open',
      tracking: null,
      lines: [{ id: 'l1', product: 'Hammer', quantity: 2 }],
    },
    {
      id: 'o2',
      customerId: 'c2',
      customer: 'Bob',
      date: '2027-03-02',
      total: 20,
      status: 'sent',
      tracking: 'T-1',
      lines: [],
    },
  ];
  const calls: [request: string, args: unknown][] = [];
  const failing = new Set(failingRequest === undefined ? [] : [failingRequest]);
  const recorded = (id: string, request: AppRequest): AppRequest => ({
    ...request,
    run: (args, context) => {
      calls.push([id, args]);
      if (failing.has(id)) {
        throw new Error('The server is busy.');
      }
      return request.run(args, context);
    },
  });
  const find = (id: unknown) => orders.find((order) => order['id'] === id);
  const requests: { [id: string]: AppRequest } = {
    'orders.list': {
      readOnly: true,
      run: ({ status }) =>
        orders
          .filter((order) => status === undefined || order['status'] === status)
          .map(({ id, customer, date, total }) => ({ id, customer, date, total })),
    },
    'orders.get': {
      readOnly: true,
      run({ id }) {
        const found = find(id);
        if (found === undefined) {
          throw new Error('There is no such order.');
        }
        const { customer: _customer, date: _date, total: _total, ...order } = found;
        return structuredClone(order);
      },
    },
    'orders.save': {
      run({ id, order }) {
        if (failure !== undefined) {
          throw failure;
        }
        Object.assign(find(id) ?? {}, order);
      },
    },
    'orders.delete': {
      run({ id }) {
        if (failure !== undefined) {
          throw failure;
        }
        orders.splice(
          orders.findIndex((order) => order['id'] === id),
          1,
        );
      },
    },
    'customers.list': {
      readOnly: true,
      run: () => [
        { id: 'c1', name: 'Ada', email: 'ada@example.com' },
        { id: 'c2', name: 'Bob', email: 'bob@example.com' },
      ],
    },
  };
  const issues: AppRuntimeIssue[] = [];
  const toasts: AppToast[] = [];
  const router = createMemoryRouter('/');
  const runtime = createAppRuntime(guiExampleApp, {
    catalog: guiCatalog,
    validator: initValidators(),
    requests: Object.fromEntries(
      Object.entries(requests).map(([id, request]) => [id, recorded(id, request)]),
    ),
    router,
    onIssue: (issue) => issues.push(issue),
    onToast: (toast) => toasts.push(toast),
  });
  runtime.start();
  return {
    runtime,
    orders,
    page: shownForm(runtime),
    dialog: shownForm(runtime, 1),
    issues,
    calls,
    failing,
    toasts: () => toasts.map(({ level, text }) => [level, text]),
    address: () => router.location(),
    async open(address: string) {
      runtime.view.openAddress(address);
      await runtime.idle();
    },
  };
}

describe('guiExampleApp', () => {
  it('passes the validator of apps with no issue and no warning', () => {
    const result = validateAppDocument(guiExampleApp, { catalog: guiCatalog, ...HOST });

    expect(result).toEqual({ ok: true, value: guiExampleApp, issues: [] });
  });

  // The validator compares the reads with the answers that the host declares, so it finds a key that
  // no answer has.
  it.each([
    {
      place: 'a text of a page',
      change: (app: AppDocument) => {
        app.pages['order'].title = '{{ $sources.order.data.name }}';
      },
    },
    {
      place: 'a condition of a page',
      change: (app: AppDocument) => {
        app.pages['order'].states = { sent: "$sources.customers.data[0].phone === 'sent'" };
      },
    },
  ])('has no wrong key of an answer, because the validator finds one in $place', ({ change }) => {
    const wrongApp = structuredClone(guiExampleApp);
    change(wrongApp);

    const { issues } = validateAppDocument(wrongApp, { catalog: guiCatalog, ...HOST });

    expect(issues).toHaveLength(1);
  });

  it('is plain JSON', () => {
    expect(JSON.parse(JSON.stringify(guiExampleApp))).toEqual(guiExampleApp);
  });

  it('shows the main parts of an app one time or more', () => {
    const { app, sources = {}, handlers = {}, pages, dialogs = {} } = guiExampleApp;
    const steps = Object.values(handlers).flat();
    const widgets = widgetsIn(guiExampleApp);

    expect(app).toBeDefined();
    expect(Object.values(sources).some(({ args }) => /\$app\./.test(JSON.stringify(args)))).toBe(
      true,
    );
    expect(Object.values(pages).some(({ draft }) => draft !== undefined)).toBe(true);
    expect(Object.values(pages).some(({ data }) => data !== undefined)).toBe(true);
    expect(Object.values(pages).some(({ states }) => states !== undefined)).toBe(true);
    expect(Object.keys(dialogs)).not.toEqual([]);
    expect(widgets.map(({ type }) => type)).toContain('repeater');
    expect(new Set(steps.map(({ effect }) => effect))).toEqual(
      new Set(['closeDialog', 'navigate', 'openDialog', 'reload', 'request', 'set', 'toast']),
    );
  });

  it.each(RULES_WITH_NO_CHECK)('follows: $rule', (entry) => {
    if ('reason' in entry) {
      expect(entry.reason).not.toBe('');
      return;
    }
    for (const [pointer, value] of Object.entries(entry.places)) {
      expect(valueAt(guiExampleApp, pointer), pointer).toEqual(value);
    }
  });

  it('writes no row, no secret input, no input in a dialog and no result of a dialog', () => {
    const inputs = widgetsIn(guiExampleApp).filter(({ kind }) => kind === 'input');
    const steps = Object.values(guiExampleApp.handlers ?? {}).flat();

    expect(inputs.filter((input) => 'defaultValue' in input)).toEqual([]);
    expect(inputs.filter(({ type }) => (guiCatalog as AppCatalog)[type]?.sensitive)).toEqual([]);
    expect(widgetsIn(guiExampleApp.dialogs).filter(({ kind }) => kind === 'input')).toEqual([]);
    expect(steps.filter((step) => step.effect === 'openDialog' && step.id !== undefined)).toEqual(
      [],
    );
  });

  // A model copies `$event.detail` from the click of a table to an input, where it is empty.
  it('reads the value of an input from the data of the form in the handler of its change', () => {
    const inputs = widgetsIn(guiExampleApp).flatMap((widget) =>
      widget.kind === 'input' && widget.on?.['change'] !== undefined ? [widget] : [],
    );

    expect(inputs.length).toBeGreaterThan(0);
    for (const { path, on } of inputs) {
      const handler = String(on?.['change']).replace('handlers.', '');
      const text = JSON.stringify(guiExampleApp.handlers?.[handler]);
      expect(text).toContain(`$event.data.${path}`);
      expect(text).not.toContain('$event.detail');
    }
  });

  it('uses each handler, each source and each dialog, and has no empty page', () => {
    const { handlers = {}, sources = {}, dialogs = {} } = guiExampleApp;
    const text = JSON.stringify(guiExampleApp);

    for (const id of Object.keys(handlers)) {
      expect(text).toContain(`"handlers.${id}"`);
    }
    for (const id of Object.keys(sources)) {
      const lists = Object.values(guiExampleApp.pages).flatMap(({ uses = [] }) => uses);
      expect(lists).toContain(`sources.${id}`);
    }
    for (const id of Object.keys(dialogs)) {
      expect(text).toContain(`"dialogs.${id}"`);
    }
    for (const { body } of Object.values(guiExampleApp.pages)) {
      expect(body.length).toBeGreaterThan(0);
    }
  });

  // An input with no value is also empty, so a handler cannot see if the user picked such an option.
  it('has no option with an empty value', () => {
    const options = widgetsIn(guiExampleApp).flatMap(({ props }) => {
      const list = (props as JsonObject | undefined)?.['options'];
      return Array.isArray(list) ? (list as { value: unknown }[]) : [];
    });

    expect(options.length).toBeGreaterThan(0);
    expect(options.filter(({ value }) => typeof value !== 'string' || value === '')).toEqual([]);
  });
});

describe('guiExampleApp in the runtime', () => {
  afterEach(() => vi.restoreAllMocks());

  it('filters the orders with an arg of the source, and leaves the arg out for all of them', async () => {
    const { runtime, page, calls, issues } = startShop();
    await runtime.idle();
    expect(calls).toEqual([['orders.list', {}]]);
    expect(page.widget('orderList').props['rows']).toHaveLength(2);

    page.type('status', 'sent');
    await runtime.idle();

    expect(calls.slice(1)).toEqual([['orders.list', { status: 'sent' }]]);
    expect(page.widget('orderList').props['rows']).toEqual([
      { id: 'o2', customer: 'Bob', date: '2027-03-02', total: 20 },
    ]);
    expect(issues).toEqual([]);
  });

  it('keeps the filter when the user comes back to the list', async () => {
    const { runtime, page, open } = startShop();
    await runtime.idle();
    page.type('status', 'sent');
    await runtime.idle();

    await open('/orders/o2');
    await open('/orders');

    expect(runtime.getData()).toEqual({ status: 'sent' });
    expect(page.widget('orderList').props['rows']).toHaveLength(1);
  });

  it('names only keys that the rows and the customers have', async () => {
    const { runtime, page, open } = startShop();
    await runtime.idle();
    const { columns, rows } = page.widget('orderList').props as {
      columns: { key: string }[];
      rows: JsonObject[];
    };
    expect(Object.keys(rows[0] ?? {})).toEqual(
      expect.arrayContaining(columns.map(({ key }) => key)),
    );

    await open('/orders/o1');
    const { options, labelField, valueField } = page.widget('customerId').props;
    const [customer] = options as JsonObject[];
    expect(Object.keys(customer ?? {})).toEqual(expect.arrayContaining([labelField, valueField]));
  });

  it('opens an order from its row, and sends the changed record on save', async () => {
    const { runtime, page, calls, orders, toasts, address, issues, open } = startShop();
    await runtime.idle();
    const rows = page.widget('orderList').props['rows'] as JsonObject[];

    page.send('orderList', 'click', { row: rows[0], index: 0 });
    await runtime.idle();
    expect(address()).toBe('/orders/o1');
    expect(page.isShown('tracking')).toBe(false);
    expect(page.isShown('failed')).toBe(false);
    expect(page.isDisabled('save')).toBe(false);

    page.type('status', 'sent');
    expect(page.isShown('tracking')).toBe(true);
    page.type('tracking', 'T-2');
    page.type('lines.0.quantity', 3, 'lines.items.quantity[0]');
    calls.length = 0;
    page.submit();
    await runtime.idle();

    const saved = {
      id: 'o1',
      customerId: 'c1',
      status: 'sent',
      tracking: 'T-2',
      lines: [{ id: 'l1', product: 'Hammer', quantity: 3 }],
    };
    expect(calls[0]).toEqual(['orders.save', { id: 'o1', order: saved }]);
    expect(calls.slice(1)).toEqual([['orders.get', { id: 'o1' }]]);
    expect(orders[0]).toMatchObject(saved);
    expect(toasts()).toEqual([['success', 'The order is saved.']]);

    // The typed text is saved, so the app asks nothing when the user leaves the page. The step
    // `reload` of the list has its effect when the list opens.
    calls.length = 0;
    await open('/orders');
    expect(address()).toBe('/orders');
    expect(calls).toEqual([['orders.list', {}]]);
    expect(issues).toEqual([]);
  });

  it('does not save an order with a wrong row, and shows the text of the app', async () => {
    const { runtime, page, calls, open } = startShop();
    await open('/orders/o1');
    page.type('lines', [{ id: 'l1', product: 'Hammer', quantity: 0 }, {}]);
    page.type('customerId', null);
    calls.length = 0;

    page.submit();
    await runtime.idle();

    expect(calls).toEqual([]);
    expect(page.errors('customerId')).toEqual(['Pick a customer.']);
    expect(page.errors('lines.items.quantity[0]')).toEqual(['Enter 1 or more.']);
    expect(page.errors('lines.items.quantity[1]')).toEqual(['Enter a number.']);
    expect(page.errors('lines.items.product[0]')).toEqual([]);
    expect(page.errors('lines.items.product[1]')).toEqual(['Enter a product.']);
  });

  it('shows the text of the app for a quantity with decimals', async () => {
    const { runtime, page, open } = startShop();
    await open('/orders/o1');
    page.type('lines', [{ id: 'l1', product: 'Hammer', quantity: 1.5 }]);

    page.submit();
    await runtime.idle();

    expect(page.errors('lines.items.quantity[0]')).toEqual(['Enter a whole number.']);
  });

  it('does not save a sent order with no tracking number', async () => {
    const { runtime, page, calls, open } = startShop();
    await open('/orders/o1');
    page.type('status', 'sent');
    calls.length = 0;

    page.submit();
    await runtime.idle();

    expect(calls).toEqual([]);
    expect(page.errors('tracking')).toEqual(['Enter the tracking number.']);
  });

  it('shows a failed save as a toast and at the input that the server names', async () => {
    // The runtime writes the error of a request to the console.
    vi.spyOn(console, 'error').mockImplementation(() => undefined);
    const failure = Object.assign(new Error('The server is busy.'), {
      fields: { status: ['Not possible now.'] },
    });
    const { runtime, page, toasts, address, open } = startShop({ failure });
    await open('/orders/o1');
    page.type('status', 'open');

    page.submit();
    await runtime.idle();

    expect(toasts()).toEqual([['error', 'Not saved: The server is busy.']]);
    expect(page.errors('status')).toEqual(['Not possible now.']);
    expect(address()).toBe('/orders/o1');
  });

  // Without this order, a user reads only that something did not work, and saves again.
  it('says that the order is saved, and loads the list again, also when the order does not load', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => undefined);
    const { runtime, page, calls, failing, toasts, open } = startShop();
    await runtime.idle();
    await open('/orders/o1');
    page.type('status', 'sent');
    page.type('tracking', 'T-2');
    failing.add('orders.get');

    page.submit();
    await runtime.idle();

    expect(toasts()).toEqual([
      ['success', 'The order is saved.'],
      ['error', 'Not loaded: The server is busy.'],
    ]);
    expect(page.isShown('failed')).toBe(true);
    calls.length = 0;
    await open('/orders');
    // The new order did not come, so the app still sees a change that is not saved.
    runtime.view.answerLeave('leave');
    await runtime.idle();
    expect(calls).toEqual([['orders.list', {}]]);
  });

  it('says that the order is deleted, also when the list does not load', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => undefined);
    const { runtime, page, dialog, failing, toasts, open } = startShop();
    await open('/orders/o1');
    page.send('delete', 'click');
    await runtime.idle();
    failing.add('orders.list');

    dialog.send('confirm', 'click');
    await runtime.idle();

    expect(toasts()).toEqual([
      ['success', 'The order is deleted.'],
      ['error', 'Not loaded: The server is busy.'],
    ]);
    expect(page.isShown('failed')).toBe(true);
  });

  it('sends one save for two quick clicks', async () => {
    const { runtime, page, calls, toasts, open } = startShop();
    await open('/orders/o1');
    calls.length = 0;

    page.submit();
    expect(page.isDisabled('save')).toBe(true);
    expect(page.isDisabled('delete')).toBe(true);
    await runtime.idle();

    expect(calls.filter(([id]) => id === 'orders.save')).toHaveLength(1);
    expect(toasts()).toEqual([['success', 'The order is saved.']]);
    expect(page.isDisabled('save')).toBe(false);
    expect(page.isDisabled('delete')).toBe(false);
  });

  it('asks before it deletes an order', async () => {
    const { runtime, page, dialog, calls, orders, toasts, address, issues, open } = startShop();
    await open('/orders/o1');
    calls.length = 0;

    page.send('delete', 'click');
    await runtime.idle();
    expect(dialog.widget('question').props['text']).toBe('Delete order o1? You cannot undo this.');
    dialog.send('keep', 'click');
    await runtime.idle();
    expect(dialog.isOpen()).toBe(false);
    expect(calls).toEqual([]);

    page.send('delete', 'click');
    await runtime.idle();
    dialog.send('confirm', 'click');
    await runtime.idle();

    const changes = calls.filter(([id]) => id !== 'orders.list');
    expect(changes).toEqual([['orders.delete', { id: 'o1' }]]);
    expect(orders.map(({ id }) => id)).toEqual(['o2']);
    expect(toasts()).toEqual([['success', 'The order is deleted.']]);
    expect(address()).toBe('/orders');
    expect(page.widget('orderList').props['rows']).toHaveLength(1);
    expect(issues).toEqual([]);
  });

  // The question about typed text comes before the request, so it never names a deleted order.
  it.each([
    { answer: 'leave', deleted: true, place: '/orders' },
    { answer: 'stay', deleted: false, place: '/orders/o1' },
  ] as const)(
    'asks about typed text before a delete, and "$answer" gives deleted: $deleted',
    async ({ answer, deleted, place }) => {
      const { runtime, page, dialog, calls, address, issues, open } = startShop();
      await open('/orders/o1');
      page.type('status', 'sent');
      calls.length = 0;

      page.send('delete', 'click');
      await runtime.idle();
      dialog.send('confirm', 'click');
      await runtime.idle();
      expect(runtime.view.leaveQuestion()).toBeDefined();
      expect(calls).toEqual([]);

      runtime.view.answerLeave(answer);
      await runtime.idle();

      expect(calls.some(([id]) => id === 'orders.delete')).toBe(deleted);
      expect(address()).toBe(place);
      expect(issues).toEqual([]);
    },
  );

  it('does not show a deleted order again when the user goes back to its page', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => undefined);
    const { runtime, page, dialog, calls, open } = startShop();
    await open('/orders/o1');
    page.send('delete', 'click');
    await runtime.idle();
    dialog.send('confirm', 'click');
    await runtime.idle();
    calls.length = 0;

    await open('/orders/o1');

    expect(calls).toContainEqual(['orders.get', { id: 'o1' }]);
    expect(page.isShown('failed')).toBe(true);
    expect(page.isDisabled('delete')).toBe(true);
    expect(page.isDisabled('save')).toBe(true);
  });

  it('shows a failed delete as a toast, and the list still has the order', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => undefined);
    const failure = new Error('The server is busy.');
    const { runtime, page, dialog, toasts, address, open } = startShop({ failure });
    await open('/orders/o1');

    page.send('delete', 'click');
    await runtime.idle();
    dialog.send('confirm', 'click');
    await runtime.idle();

    expect(toasts()).toEqual([['error', 'Not deleted: The server is busy.']]);
    expect(address()).toBe('/orders');
    expect(page.widget('orderList').props['rows']).toHaveLength(2);
  });

  it('shows orders that do not load as an alert, with no empty table', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => undefined);
    const { runtime, page } = startShop({ failingRequest: 'orders.list' });
    await runtime.idle();

    expect(page.isShown('failed')).toBe(true);
    expect(page.isShown('orderList')).toBe(false);
  });

  it('shows an order that does not load as an alert, with no button to save or to delete', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => undefined);
    const { page, open } = startShop({ failingRequest: 'orders.get' });
    await open('/orders/o1');

    expect(page.isShown('failed')).toBe(true);
    expect(page.widget('failed').props['text']).toBe('Not loaded: The server is busy.');
    expect(page.isDisabled('delete')).toBe(true);
    expect(page.isDisabled('save')).toBe(true);
  });

  it('shows the alert also when only the customers do not load', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => undefined);
    const { page, open } = startShop({ failingRequest: 'customers.list' });
    await open('/orders/o1');

    expect(page.isShown('failed')).toBe(true);
    expect(page.widget('failed').props['text']).toBe('Not loaded: The server is busy.');
    expect(page.isDisabled('delete')).toBe(false);
  });
});
