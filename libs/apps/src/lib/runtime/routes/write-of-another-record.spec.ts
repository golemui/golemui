import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { AppDraftLeave } from '../../format/app-document.js';
import type { HandlerStep } from '../../format/handler-steps.js';
import type { JsonObject } from '../../format/json-value.js';
import { runApp } from '../testing/run-app.js';
import { button, input, type Json, repeater } from '../testing/widgets.js';
import { createMemoryRouter } from './routers.js';

// The user types into an order. Then a request makes this order out of date, and it loads again. The
// request can be the save of the order, or it can write another record.

/** The requests of the page. Each one of the writes makes the order on the screen out of date. */
type RequestName =
  | 'orders.get'
  | 'orders.update'
  | 'customers.update'
  | 'lines.create'
  | 'lines.update';

const request = (name: RequestName, args: Json): HandlerStep => ({
  effect: 'request',
  request: `requests.${name}`,
  args,
});

const NOTES = '{{ $event.data.notes }}';
const SAVE = request('orders.update', { id: 'r_1', order: '{{ $event.data }}' });
const COPY_TO_OTHER = request('orders.update', { id: 'r_2', order: { notes: NOTES } });
const COPY_ALL_TO_OTHER = request('orders.update', { id: 'r_2', order: '{{ $event.data }}' });
const RENAME_CUSTOMER = request('customers.update', { id: 'c_1', name: NOTES });
const SAVE_CUSTOMER = request('customers.update', {
  id: 'c_1',
  name: '{{ $event.data.customer.name }}',
});
const TO_LIST: HandlerStep = { effect: 'navigate', page: 'pages.list' };

const BODY = [input('notes'), input('code'), input('customer.name', { uid: 'customer' })];

/** Rows with a price and a button of their own. */
const linesWith = (name: string): Json =>
  repeater('lines', [
    input('lines.items.price', { uid: 'price', type: 'numberinput' }),
    button(name, { on: { click: `handlers.${name}` } }),
  ]);

type Setup = {
  steps: { [button: string]: readonly HandlerStep[] };
  leave?: AppDraftLeave;
  body?: Json[];
  /** A step in this list runs for a button in each row of `lines`. */
  rowButton?: string;
  order?: JsonObject;
  /** The args of the source of the order. */
  sourceArgs?: Json;
  /** The address of the order. */
  address?: string;
  /** What the server makes of the values that it stores. */
  store?: (values: Json) => Json;
  /** Other keys of the document. */
  more?: Json;
};

/** Opens an order with a server that keeps two orders and one customer. */
async function openOrder(setup: Setup) {
  const { steps, leave, body = BODY, address = '/orders/r_1', store = (sent) => sent } = setup;
  const { sourceArgs = { id: '{{ $route.params.id }}' }, rowButton } = setup;
  const customer = { id: 'c_1', name: 'Ada' };
  const orders: { [id: string]: Json } = {
    r_1: { id: 'r_1', notes: 'old', code: 'A', customer, ...setup.order },
    r_2: { id: 'r_2', notes: null },
  };
  const failing = new Set<RequestName>();
  const waits = new Map<RequestName, Promise<void>>();
  const answerOf = async (name: RequestName, work: () => Json) => {
    await waits.get(name);
    if (failing.has(name)) {
      throw new Error('The server cannot be reached.');
    }
    return structuredClone(work());
  };
  const document = {
    formatVersion: 1,
    start: 'pages.list',
    sources: {
      order: { request: 'requests.orders.get', auto: true, args: sourceArgs },
    },
    pages: {
      list: { path: '/orders', body: [] },
      order: {
        path: '/orders/:id',
        draft: { from: 'sources.order', ...(leave && { leave }) },
        body: [
          ...body,
          ...Object.keys(steps)
            .filter((name) => name !== rowButton)
            .map((name) => button(name, { on: { click: `handlers.${name}` } })),
          ...(rowButton === undefined ? [] : [linesWith(rowButton)]),
        ],
      },
    },
    ...setup.more,
    handlers: { ...steps, ...setup.more?.handlers },
  };
  const app = runApp(document, {
    requests: {
      'orders.get': {
        readOnly: true,
        run: () => answerOf('orders.get', () => orders['r_1']),
      },
      'orders.update': {
        invalidates: ['orders.get'],
        run: ({ id: sentId, order }: Json) =>
          answerOf('orders.update', () => {
            const id = sentId ?? order.id ?? 'r_1';
            orders[id] = { ...orders[id], ...store(order), id };
          }),
      },
      'customers.update': {
        invalidates: ['orders.get'],
        run: (values) =>
          answerOf('customers.update', () => {
            Object.assign(customer, store(values), { id: 'c_1' });
          }),
      },
      'lines.create': {
        invalidates: ['orders.get'],
        run: ({ id, orderId, name }: Json) =>
          answerOf('lines.create', () => {
            const order = orders[orderId];
            order.lines = [...(order.lines ?? []), { id, name }];
          }),
      },
      'lines.update': {
        invalidates: ['orders.get'],
        run: ({ id, price }: Json) =>
          answerOf('lines.update', () => {
            const line = orders['r_1'].lines.find((each: Json) => each.id === id);
            line.price = Math.round(price);
          }),
      },
    },
    options: { router: createMemoryRouter(address) },
  });
  await app.runtime.idle();
  return {
    ...app,
    orders,
    failing,
    /** Lets the next calls of a request wait. The result ends this wait. */
    hold(name: RequestName) {
      let release!: () => void;
      waits.set(name, new Promise((resolve) => (release = resolve)));
      return async () => {
        waits.delete(name);
        release();
        await new Promise((resolve) => setTimeout(resolve));
      };
    },
    async click(name: string) {
      app.page.send(name, 'click');
      await app.runtime.idle();
    },
    /** What the open form has. */
    shown: () => app.runtime.getData(),
    pageId: () => app.core.getState().page.id,
    /** Leaves the page and says if the app asks the user. The user stays. */
    async asksToLeave() {
      app.runtime.view.openAddress('/orders');
      await app.runtime.idle();
      const isAsked = app.runtime.view.leaveQuestion() !== null;
      app.runtime.view.answerLeave('stay');
      await app.runtime.idle();
      return isAsked;
    },
  };
}

beforeEach(() => {
  vi.spyOn(console, 'error').mockImplementation(() => undefined);
});
afterEach(() => {
  vi.restoreAllMocks();
});

describe('a write of another record', () => {
  it.each([
    ['of a record that the page shows a part of', RENAME_CUSTOMER],
    [
      'with the id from the data of the page',
      request('customers.update', { id: '{{ $event.data.customer.id }}', name: NOTES }),
    ],
    ['of another record of the same collection', COPY_TO_OTHER],
    ['that sends the complete form', COPY_ALL_TO_OTHER],
    [
      'with the id in the sent object',
      request('orders.update', { order: { id: 'r_2', notes: NOTES } }),
    ],
  ])('%s keeps the typed text as an unsaved change', async (_name, step) => {
    const app = await openOrder({ steps: { go: [step], save: [SAVE] } });
    app.page.type('notes', 'typed text');

    await app.click('go');

    expect(app.shown()).toMatchObject({ notes: 'typed text' });
    expect(app.orders['r_1'].notes).toBe('old');
    expect(await app.asksToLeave()).toBe(true);
    await app.click('save');
    expect(app.orders['r_1'].notes).toBe('typed text');
    expect(await app.asksToLeave()).toBe(false);
  });

  it('shows the new part of the other record beside the typed text', async () => {
    const app = await openOrder({ steps: { go: [RENAME_CUSTOMER] } });
    app.page.type('notes', 'Grace');

    await app.click('go');

    expect(app.shown()).toMatchObject({ notes: 'Grace', customer: { name: 'Grace' } });
  });

  it('asks in a step `navigate` directly after it', async () => {
    const app = await openOrder({ steps: { go: [COPY_TO_OTHER, TO_LIST] } });
    app.page.type('notes', 'typed text');

    app.page.send('go', 'click');
    await vi.waitFor(() => expect(app.runtime.view.leaveQuestion()).not.toBeNull());

    expect(app.shown()).toMatchObject({ notes: 'typed text' });
  });

  it('leaves the text for the next visit of a page with `keep`', async () => {
    const app = await openOrder({ steps: { go: [COPY_TO_OTHER, TO_LIST] }, leave: 'keep' });
    app.page.type('notes', 'typed text');
    await app.click('go');
    expect(app.pageId()).toBe('list');

    app.runtime.view.openAddress('/orders/r_1');
    await app.runtime.idle();

    expect(app.shown()).toMatchObject({ notes: 'typed text' });
  });

  it('leaves the text also when the user comes back before the write ends', async () => {
    const app = await openOrder({ steps: { go: [COPY_TO_OTHER] }, leave: 'keep' });
    const release = app.hold('orders.update');
    app.page.type('notes', 'typed text');
    app.page.send('go', 'click');
    app.runtime.view.openAddress('/orders');
    app.runtime.view.openAddress('/orders/r_1');

    await release();
    await app.runtime.idle();

    expect(app.orders['r_2'].notes).toBe('typed text');
    expect(app.shown()).toMatchObject({ notes: 'typed text' });
    expect(app.core.surface(app.core.getState().page.key)?.hasUnsavedChanges()).toBe(true);
  });

  it('keeps the text after a stop and a start of the app', async () => {
    const app = await openOrder({ steps: { go: [COPY_TO_OTHER] } });
    app.page.type('notes', 'typed text');
    app.page.send('go', 'click');
    app.runtime.stop();
    await new Promise((resolve) => setTimeout(resolve));

    app.runtime.start();
    await app.runtime.idle();

    expect(app.shown()).toMatchObject({ notes: 'typed text' });
    expect(await app.asksToLeave()).toBe(true);
  });

  it.each<[string, RequestName, RequestName]>([
    ['the save', 'orders.update', 'customers.update'],
    ['the other write', 'customers.update', 'orders.update'],
  ])('at the same time as a save changes nothing when %s ends first', async (_name, ...names) => {
    const app = await openOrder({
      steps: {
        save: [request('orders.update', { id: 'r_1', order: { notes: NOTES } })],
        go: [RENAME_CUSTOMER],
      },
      store: (sent) => ({ ...sent, ...(sent.notes && { notes: sent.notes.toUpperCase() }) }),
    });
    const [releaseFirst, releaseSecond] = names.map((name) => app.hold(name));
    app.page.type('notes', 'typed text');
    app.page.send('save', 'click');
    app.page.send('go', 'click');

    await releaseFirst();
    await releaseSecond();
    await app.runtime.idle();

    expect(app.shown()).toMatchObject({ notes: 'TYPED TEXT', customer: { name: 'typed text' } });
    expect(await app.asksToLeave()).toBe(false);
  });

  it('keeps the text also when another person changed the value', async () => {
    const app = await openOrder({ steps: { go: [COPY_TO_OTHER] } });
    app.orders['r_1'].notes = 'text of another person';
    app.page.type('notes', 'typed text');

    await app.click('go');

    expect(app.shown()).toMatchObject({ notes: 'typed text' });
    expect(await app.asksToLeave()).toBe(true);
  });

  it('never keeps a typed password for the next visit', async () => {
    const body = [input('notes'), input('pin', { props: { autocomplete: 'new-password' } })];
    const app = await openOrder({
      steps: { go: [COPY_ALL_TO_OTHER, TO_LIST] },
      leave: 'keep',
      body,
    });
    app.page.type('notes', 'typed text');
    app.page.type('pin', 'secret');
    await app.click('go');

    app.runtime.view.openAddress('/orders/r_1');
    await app.runtime.idle();

    expect(app.shown()).toMatchObject({ notes: 'typed text', pin: null });
  });

  it('keeps the text when the load after it fails', async () => {
    const app = await openOrder({ steps: { go: [COPY_TO_OTHER] } });
    app.page.type('notes', 'typed text');
    app.failing.add('orders.get');

    await app.click('go');

    expect(app.shown()).toMatchObject({ notes: 'typed text' });
    expect(await app.asksToLeave()).toBe(true);
  });

  it.each<[string, Json]>([
    ['the complete form', '{{ $event.data }}'],
    ['one value of each row', { names: '{{ $event.data.lines.map((line) => line.name) }}' }],
  ])('that sends %s keeps typed, added and removed rows', async (_name, sent) => {
    const lines = ['pen', 'ink', 'cap'].map((name, index) => ({ id: index + 1, name }));
    const body = [repeater('lines', [input('lines.items.name', { uid: 'name' })])];
    const copy = request('orders.update', { id: 'r_2', order: sent });
    const app = await openOrder({ steps: { go: [copy] }, body, order: { lines } });
    app.page.type('name[0]', 'red pen');
    app.page.removeRow('lines', 1);
    app.page.addRow('lines');
    app.page.type('name[2]', 'new line');

    await app.click('go');

    expect(app.shown()['lines']).toEqual([
      { id: 1, name: 'red pen' },
      { id: 3, name: 'cap' },
      { name: 'new line' },
    ]);
    expect(await app.asksToLeave()).toBe(true);
  });

  it('that sends one value of each row leaves a removed row out', async () => {
    const names = '{{ $event.data.lines.map((line) => line.name) }}';
    const app = await openOrder({
      steps: { go: [request('orders.update', { id: 'r_2', order: { names } })] },
      body: [repeater('lines', [input('lines.items.name', { uid: 'name' })])],
      order: {
        lines: [
          { id: 1, name: 'pen' },
          { id: 2, name: 'ink' },
        ],
      },
    });
    app.page.removeRow('lines', 0);

    await app.click('go');

    expect(app.shown()['lines']).toEqual([{ id: 2, name: 'ink' }]);
    expect(await app.asksToLeave()).toBe(true);
  });

  it('that sends the complete form also keeps a row with the same number', async () => {
    const copy = request('orders.update', { id: 2, order: '{{ $event.data }}' });
    const app = await openOrder({
      steps: { go: [copy] },
      body: [repeater('lines', [input('lines.items.name', { uid: 'name' })])],
      order: { lines: [{ id: 2, name: 'ink' }] },
    });
    app.page.type('name[0]', 'blue ink');

    await app.click('go');

    expect(app.shown()).toMatchObject({ lines: [{ name: 'blue ink' }] });
    expect(await app.asksToLeave()).toBe(true);
  });

  it('keeps a value that a step `formData` set', async () => {
    const setNotes: HandlerStep = { effect: 'formData', path: 'notes', value: 'text of a step' };
    const app = await openOrder({ steps: { go: [setNotes, COPY_ALL_TO_OTHER] } });

    await app.click('go');

    expect(app.shown()).toMatchObject({ notes: 'text of a step' });
    expect(await app.asksToLeave()).toBe(true);
  });

  it('from a dialog keeps the text of the page and of the dialog', async () => {
    const app = await openOrder({
      steps: { ask: [{ effect: 'openDialog', dialog: 'dialogs.rename' }] },
      more: {
        dialogs: {
          rename: { body: [input('name'), button('send', { on: { click: 'handlers.send' } })] },
        },
        handlers: {
          send: [request('customers.update', { id: 'c_1', name: '{{ $event.data.name }}' })],
        },
      },
    });
    app.page.type('notes', 'typed text');
    await app.click('ask');
    app.dialog.type('name', 'Grace');

    app.dialog.send('send', 'click');
    await app.runtime.idle();

    expect(app.shown()).toMatchObject({ notes: 'typed text', customer: { name: 'Grace' } });
    expect(app.dialog.view().store.getState().data).toMatchObject({ name: 'Grace' });
    app.runtime.view.closeDialog();
    expect(await app.asksToLeave()).toBe(true);
  });
});

describe('a write of a part of the record', () => {
  const upperCase = ({ name }: Json) => ({ name: name.toUpperCase() });

  it('saves the values of this part, and the other typed text stays', async () => {
    const app = await openOrder({ steps: { go: [SAVE_CUSTOMER] }, store: upperCase });
    app.page.type('customer', 'Grace');
    app.page.type('notes', 'typed text');

    await app.click('go');

    expect(app.shown()).toMatchObject({ notes: 'typed text', customer: { name: 'GRACE' } });
    app.page.type('notes', 'old');
    expect(await app.asksToLeave()).toBe(false);
  });

  it('asks nothing in a step `navigate` directly after it', async () => {
    const app = await openOrder({ steps: { go: [SAVE_CUSTOMER, TO_LIST] } });
    app.page.type('customer', 'Grace');

    await app.click('go');

    expect(app.pageId()).toBe('list');
  });

  it('keeps the text that the user typed after the click', async () => {
    const app = await openOrder({ steps: { go: [SAVE_CUSTOMER] }, store: upperCase });
    app.page.type('customer', 'Grace');

    app.page.send('go', 'click');
    app.page.type('customer', 'Grace Hopper');
    await app.runtime.idle();

    expect(app.shown()).toMatchObject({ customer: { name: 'Grace Hopper' } });
    expect(await app.asksToLeave()).toBe(true);
  });

  it('saves the only row of a list, also when the request reads each value of it', async () => {
    const app = await openOrder({
      steps: {
        go: [
          request('lines.update', {
            id: '{{ $event.data.lines[0].id }}',
            price: '{{ $event.data.lines[0].price }}',
          }),
        ],
      },
      body: [
        repeater('lines', [input('lines.items.price', { uid: 'price', type: 'numberinput' })]),
      ],
      order: { lines: [{ id: 1, price: 5 }] },
    });
    app.page.type('price[0]', 7.004);

    await app.click('go');

    expect(app.shown()).toMatchObject({ lines: [{ price: 7 }] });
    expect(await app.asksToLeave()).toBe(false);
  });

  const [firstLine, secondLine] = [
    { id: 1, price: 5 },
    { id: 2, price: 6 },
  ];
  const priceOf = (more: Json[] = []) =>
    repeater('lines', [input('lines.items.price', { uid: 'price', type: 'numberinput' }), ...more]);

  it('can be a write of a row whose `id` is in a hidden input', async () => {
    const save = request('lines.update', {
      id: '{{ $sources.order.data.lines[1].id }}',
      price: '{{ $event.data.lines[1].price }}',
    });
    const app = await openOrder({
      steps: { go: [save, TO_LIST] },
      body: [priceOf([input('lines.items.id', { uid: 'id', include: { when: 'false' } })])],
      order: { lines: [firstLine, secondLine] },
    });
    app.page.type('price[1]', 8);

    await app.click('go');

    expect(app.pageId()).toBe('list');
  });

  it('can come after a step `formData` that wrote the complete list', async () => {
    const rounded =
      '{{ $event.data.lines.map((line) => ({ id: line.id, price: line.price - 1 })) }}';
    const app = await openOrder({
      steps: {
        go: [
          { effect: 'formData', path: 'lines', value: rounded },
          request('lines.update', { id: 1, price: '{{ $event.data.lines[0].price - 1 }}' }),
          TO_LIST,
        ],
      },
      body: [priceOf()],
      order: { lines: [firstLine] },
    });
    app.page.type('price[0]', 8);

    await app.click('go');

    expect(app.orders['r_1'].lines[0].price).toBe(7);
    expect(app.pageId()).toBe('list');
  });

  it('can be a write of one row, which has an `id` of its own', async () => {
    const rowOf = '$event.data.lines[$event.row.index]';
    const app = await openOrder({
      steps: {
        go: [request('lines.update', { id: `{{ ${rowOf}.id }}`, price: `{{ ${rowOf}.price }}` })],
      },
      rowButton: 'go',
      order: {
        lines: [
          { id: 1, price: 5 },
          { id: 2, price: 6 },
        ],
      },
    });
    app.page.type('notes', 'typed text');
    app.page.type('price[0]', 7);
    app.page.type('price[1]', 8.004);

    await app.click('go[1]');

    // The server rounds a price.
    expect(app.orders['r_1'].lines[1].price).toBe(8);
    expect(app.shown()).toMatchObject({ notes: 'typed text', lines: [{ price: 7 }, { price: 8 }] });
    app.page.type('notes', 'old');
    app.page.type('price[0]', 5);
    expect(await app.asksToLeave()).toBe(false);
  });
});

describe('a save of the record', () => {
  it('can be the first save of a new record, for which the app makes the `id`', async () => {
    const app = await openOrder({
      steps: { save: [request('orders.update', { id: 'r_9', order: { notes: NOTES } }), TO_LIST] },
      order: { id: null, notes: null },
      address: '/orders/new',
    });
    app.page.type('notes', 'new');

    await app.click('save');

    expect(app.orders['r_9'].notes).toBe('new');
    expect(app.pageId()).toBe('list');
  });

  it('can store the page as a new order, after a step removed the `id`', async () => {
    const save = request('orders.update', { id: 'r_9', order: { notes: NOTES } });
    const app = await openOrder({
      steps: { save: [{ effect: 'formData', path: 'id', value: null }, save, TO_LIST] },
      body: [input('id'), input('notes')],
    });
    app.page.type('notes', 'new');

    await app.click('save');

    expect(app.orders['r_9'].notes).toBe('new');
    expect(app.pageId()).toBe('list');
  });

  it('can add a line that has an `id` of its own and the id of the order', async () => {
    const line = request('lines.create', { id: 'l_9', orderId: 'r_1', name: NOTES });
    const app = await openOrder({ steps: { go: [line] } });
    app.page.type('notes', 'pen');

    await app.click('go');

    expect(app.shown()).toMatchObject({ notes: 'old', lines: [{ id: 'l_9', name: 'pen' }] });
    expect(await app.asksToLeave()).toBe(false);
  });

  it('can have the name that the source uses for the order of the user', async () => {
    const save = request('orders.update', { id: 'mine', order: { notes: NOTES } });
    const app = await openOrder({ steps: { save: [save, TO_LIST] }, sourceArgs: { id: 'mine' } });
    app.page.type('notes', 'new');

    await app.click('save');

    expect(app.pageId()).toBe('list');
  });

  it('can have another id than the one that the user typed', async () => {
    const save = request('orders.update', {
      id: '{{ $event.data.id.toUpperCase() }}',
      order: { notes: NOTES },
    });
    const app = await openOrder({
      steps: { save: [save, TO_LIST] },
      body: [input('id'), input('notes')],
    });
    app.page.type('id', 'r_3');
    app.page.type('notes', 'new');

    await app.click('save');

    expect(app.pageId()).toBe('list');
  });

  it('can come after a step `navigate`, and then `keep` keeps nothing', async () => {
    const save = request('orders.update', {
      id: '{{ $route.params.id }}',
      order: { notes: NOTES },
    });
    const app = await openOrder({
      steps: { save: [TO_LIST, save] },
      address: '/orders/first-order',
      leave: 'keep',
    });
    app.page.type('notes', 'new');
    await app.click('save');
    expect(app.pageId()).toBe('list');

    app.runtime.view.openAddress('/orders/first-order');
    await app.runtime.idle();

    // This server does not know the name of the order, so it still has the text of before.
    expect(app.shown()).toMatchObject({ notes: 'old' });
  });

  const lines = [{ id: 1, name: 'pen' }];
  const body = [...BODY, repeater('lines', [input('lines.items.name', { uid: 'name' })])];

  // The user must get no question after a good save, whatever the server makes of the values.
  it.each<[string, { [uid: string]: Json }, (order: Json) => Json]>([
    ['cuts the spaces at the end', { notes: 'old ' }, ({ notes }) => ({ notes: notes.trim() })],
    ['changes the text back to the one of before', { notes: 'OLD' }, () => ({ notes: 'old' })],
    ['rounds a number to the one of before', { code: 10.004 }, () => ({ code: 'A' })],
    ['writes a default for an empty value', { code: '' }, () => ({ code: 'A' })],
    ['ignores a value', { notes: 'new', code: 'B' }, ({ notes }) => ({ notes })],
    ['never gives a comment back', { comment: 'a comment' }, () => ({})],
    ['has `null` for a comment', { comment: 'a comment' }, () => ({ comment: null })],
    [
      'gives new ids to the rows',
      { 'name[0]': 'ink' },
      (order) => ({ lines: order.lines.map(({ name }: Json) => ({ id: 9, name })) }),
    ],
    [
      'gives the keys in another order',
      { notes: 'new' },
      (order) => Object.fromEntries(Object.entries(order).reverse()),
    ],
  ])('asks nothing when the server %s', async (_name, typed, store) => {
    const app = await openOrder({
      steps: { save: [SAVE] },
      body: [...body, input('comment')],
      order: { lines },
      store,
    });
    Object.entries(typed).forEach(([uid, value]) => app.page.type(uid, value));

    await app.click('save');

    expect(app.shown()).toMatchObject(app.orders['r_1']);
    expect(await app.asksToLeave()).toBe(false);
  });

  it.each<[string, Json, string]>([
    [
      'the id of the data, and the address has a name',
      '{{ $event.data.id }}',
      '/orders/first-order',
    ],
    ['no id', undefined, '/orders/r_1'],
  ])('is also a request with %s', async (_name, id, address) => {
    const customer = '{{ $event.data.customer }}';
    const save = request('orders.update', {
      ...(id && { id }),
      order: { notes: NOTES },
      customer,
    });
    const app = await openOrder({ steps: { save: [save, TO_LIST] }, address });
    app.page.type('notes', 'new');

    await app.click('save');

    expect(app.orders['r_1'].notes).toBe('new');
    // A step `navigate` directly after a save asks nothing.
    expect(app.pageId()).toBe('list');
  });

  it('is also a request that changes the id, when the user types another id during it', async () => {
    const app = await openOrder({
      steps: { save: [request('orders.update', { order: '{{ $event.data }}' })] },
      sourceArgs: { code: '{{ $route.params.id }}' },
      address: '/orders/A',
    });
    app.page.type('code', 'B');
    app.page.type('notes', 'new');

    app.page.send('save', 'click');
    app.page.type('code', 'C');
    await app.runtime.idle();

    expect(app.shown()).toMatchObject({ notes: 'new', code: 'C' });
    app.page.type('code', 'B');
    expect(await app.asksToLeave()).toBe(false);
  });
});
