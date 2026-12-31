import { describe, expect, it } from 'vitest';
import type { JsonObject, JsonValue } from '../../../format/json-value.js';
import type { Cause } from '../../runtime-core.js';
import { refusal } from '../../testing/run-app.js';
import type { ShownForm } from '../../testing/show-form.js';
import { button, input, type Json, repeater } from '../../testing/widgets.js';
import {
  appOf,
  failure,
  hostRequests,
  openPage,
  promisesDone,
  routesWith,
  runHandlers,
  show,
  stepsApp,
  toast,
} from '../handlers.spec.utils.js';

const CUSTOMER = { name: 'Ada', city: 'Berlin' };

describe('the step `request`', () => {
  it('gives the computed args and the cause to the sources part', async () => {
    const requests: [string, JsonObject, Cause][] = [];
    const { page, runtime, texts } = runHandlers(
      appOf(
        [
          input('name', { on: { change: 'handlers.save', blur: 'handlers.save' } }),
          button('go', { on: { click: 'handlers.none' } }),
        ],
        {
          save: [
            {
              effect: 'request',
              request: 'requests.a.b',
              id: 'one',
              args: { name: '{{ $event.data.name }}' },
            },
            show('$results'),
          ],
          none: [{ effect: 'request', request: 'requests.a.b' }],
        },
      ),
      {
        requests: { 'a.b': {} },
        parts: {
          sources: (core) => ({
            ...hostRequests(core),
            request(id, args, cause) {
              requests.push([id, args, cause]);
              return Promise.resolve<JsonValue | undefined>(undefined);
            },
          }),
        },
      },
    );

    page.type('name', 'Ada');
    await runtime.idle();
    page.send('name', 'blur');
    page.send('go', 'click');
    await runtime.idle();

    expect(requests).toEqual([
      ['a.b', { name: 'Ada' }, { caller: 'user', by: 'change' }],
      ['a.b', { name: 'Ada' }, { caller: 'user', by: 'blur' }],
      ['a.b', {}, { caller: 'user', by: 'click' }],
    ]);
    // A request with no answer has no result.
    expect(texts()).toEqual(['{}', '{}']);
  });

  it('tells the routes about each success, with the data of the event and what the run wrote', async () => {
    const saved: Json[] = [];
    const { page, runtime } = runHandlers(
      stepsApp(
        [
          { effect: 'request', request: 'requests.save' },
          { effect: 'formData', path: 'name', value: 'later' },
          { effect: 'request', request: 'requests.save' },
          { effect: 'request', request: 'requests.save' },
        ],
        { body: [input('name')] },
      ),
      {
        answers: { save: [1, 2, refusal({})] },
        parts: routesWith(() => ({
          requestSucceeded: ({ id }, requestId, data) => saved.push([id, requestId, data]),
        })),
      },
    );
    page.type('name', 'Ada');

    page.send('go', 'click');
    await runtime.idle();

    expect(saved).toEqual([
      ['home', 'save', { name: 'Ada' }],
      ['home', 'save', { name: 'later' }],
    ]);
  });

  it.each<[string, Json, Json, Json]>([
    ['one value', { note: '{{ $event.data.name }}' }, { note: 'Ada' }, { name: 'Ada' }],
    ['the complete data', { data: '{{ $event.data }}' }, { data: CUSTOMER }, CUSTOMER],
    ['no value of the form', { id: 7 }, { id: 7 }, {}],
  ])('names only %s as saved on a page with a draft', async (_name, args, sent, saved) => {
    const seen: Json[] = [];
    const { page, runtime, calls, core } = runHandlers(
      stepsApp(
        [{ effect: 'request', request: 'requests.save', args, when: '$event.data.city !== null' }],
        {
          body: [input('name'), input('city')],
          sources: { customer: { request: 'requests.get' } },
          page: { draft: { from: 'sources.customer', leave: 'discard' } },
        },
      ),
      {
        answers: { save: [1] },
        requests: { get: { readOnly: true } },
        parts: routesWith(() => ({ requestSucceeded: (_surface, _id, data) => seen.push(data) })),
      },
    );
    core.update((state) => ({
      ...state,
      sources: { customer: { status: 'ready', data: CUSTOMER } },
    }));

    page.send('go', 'click');
    await runtime.idle();

    expect(calls[0].args).toEqual(sent);
    expect(seen).toEqual([saved]);
  });
});

describe('the step `request` on a page with a draft', () => {
  it.each([{}, { page: { draft: { from: 'sources.list', leave: 'discard' } } }])(
    'fails for args with too many values, also with no draft (%j)',
    async (more) => {
      const { page, runtime, calls, issues } = runHandlers(
        stepsApp(
          [
            {
              effect: 'request',
              request: 'requests.save',
              args: { data: '{{ $event.data }}' },
            },
          ],
          {
            body: [repeater('lines', [input('lines.items.price')])],
            sources: { list: { request: 'requests.get' } },
            ...more,
          },
        ),
        {
          answers: { save: [1] },
          requests: { get: { readOnly: true } },
          options: { limits: { valuePlaces: 10 } },
        },
      );
      page.type('lines', [{ price: '1' }]);
      page.send('go', 'click');
      await runtime.idle();
      expect(calls).toHaveLength(1);

      page.type(
        'lines',
        Array.from({ length: 20 }, () => ({ price: '1' })),
      );
      page.send('go', 'click');
      await runtime.idle();

      expect(calls).toHaveLength(1);
      expect(issues.map(({ code }) => code)).toEqual(['VALUE_TOO_LARGE']);
    },
  );

  const ORDER = {
    note: 'old',
    lines: [
      { id: 1, price: '5' },
      { id: 2, price: '6' },
    ],
  };

  /** Saves with the args after a change of the user, and gives what the routes got as saved. */
  async function saveOrder(
    args: Json,
    change: (page: ShownForm) => void,
    { before = [], send }: { before?: Json[]; send: (page: ShownForm) => void },
  ) {
    const saved: Json[] = [];
    const steps = [...before, { effect: 'request', request: 'requests.save', args }];
    const { page, runtime, core } = runHandlers(
      stepsApp(steps, {
        body: [
          input('note'),
          input('by'),
          repeater('lines', [
            input('lines.items.price'),
            button('save', { on: { click: 'handlers.go' } }),
          ]),
        ],
        sources: { order: { request: 'requests.get' } },
        page: { draft: { from: 'sources.order', leave: 'discard' } },
      }),
      {
        answers: { save: [1] },
        requests: { get: { readOnly: true } },
        parts: routesWith(() => ({
          requestSucceeded(surface, _id, data) {
            saved.push(data);
            surface.markSaved(data);
            hasUnsavedChanges = surface.hasUnsavedChanges();
          },
        })),
      },
    );
    let hasUnsavedChanges: boolean | undefined;
    core.update((state) => ({ ...state, sources: { order: { status: 'ready', data: ORDER } } }));
    change(page);
    send(page);
    await runtime.idle();
    return { saved, hasUnsavedChanges };
  }
  const ROW = '{{ $event.data.lines[$event.row.index] }}';
  const PRICE = '{{ $event.data.lines[$event.row.index].price }}';
  const LINES = '{{ $event.data.lines }}';
  const removeRow = (page: ShownForm) => page.removeRow('lines', 0);

  it.each<[string, Json, Json, boolean]>([
    ['the row', { line: ROW }, { id: 2, price: '6' }, true],
    ['one value of it', { price: PRICE }, { price: '6' }, true],
    ['the complete list', { lines: LINES }, { id: 2, price: '6' }, false],
  ])(
    'knows for the only row of the event that %s was sent, after the user removed another row',
    async (_name, args, row, hasUnsavedChanges) => {
      const send = (page: ShownForm) => page.send('save[0]', 'click');
      expect(await saveOrder(args, removeRow, { send })).toEqual({
        saved: [{ lines: [row] }],
        hasUnsavedChanges,
      });
    },
  );

  it('keeps a change in a row that a `filter` left out', async () => {
    const change = (page: ShownForm) => page.type('lines.items.price[0]', '3');
    const args = { lines: '{{ $event.data.lines.filter((line) => line.price > 5) }}' };
    expect(
      await saveOrder(args, change, { send: (page) => page.send('go', 'click') }),
    ).toMatchObject({ hasUnsavedChanges: true });
  });

  it('counts the values that the steps of the run wrote before the request as saved', async () => {
    const before = [
      { effect: 'formData', path: 'note', value: 'sent' },
      { effect: 'formData', path: 'by', value: 'Ada' },
    ];
    const { saved } = await saveOrder({ id: 7 }, () => undefined, {
      before,
      send: (page) => page.send('go', 'click'),
    });
    expect(saved).toEqual([{ note: 'sent', by: 'Ada' }]);
  });

  it('saves the value that a step `formData` wrote into a row, after the user removed another row', async () => {
    let answer!: () => void;
    const saved: Json[] = [];
    const steps = [
      { effect: 'request', request: 'requests.wait' },
      { effect: 'formData', path: 'lines.0.price', value: '9' },
      { effect: 'request', request: 'requests.save', args: { id: 2, price: '9' } },
    ];
    const { page, runtime, core } = runHandlers(
      stepsApp(steps, {
        body: [repeater('lines', [input('lines.items.price')])],
        sources: { order: { request: 'requests.get', args: { id: 'r_1' } } },
        page: { draft: { from: 'sources.order', leave: 'discard' } },
      }),
      {
        requests: {
          get: { readOnly: true },
          wait: { run: () => new Promise<void>((resolve) => (answer = resolve)) },
          save: { run: () => undefined },
        },
        parts: routesWith(() => ({
          requestSucceeded(_surface, requestId, data) {
            if (requestId === 'save') {
              saved.push(data);
            }
          },
        })),
      },
    );
    const data = { id: 'r_1', ...ORDER };
    core.update((state) => ({ ...state, sources: { order: { status: 'ready', data } } }));
    page.send('go', 'click');
    page.removeRow('lines', 0);

    answer();
    await runtime.idle();

    expect(saved).toEqual([{ lines: [{ price: '9' }] }]);
  });
});

it('compares a request with the record that the user left during the run', async () => {
  let answer!: () => void;
  const saved: Json[] = [];
  const steps = [
    { effect: 'request', request: 'requests.wait' },
    {
      effect: 'request',
      request: 'requests.save',
      args: { id: 2, note: '{{ $event.data.note }}' },
    },
  ];
  const { page, runtime, core } = runHandlers(
    stepsApp(steps, {
      body: [input('note')],
      app: { orderId: 1 },
      sources: { order: { request: 'requests.get', args: { id: '{{ $app.orderId }}' } } },
      page: { draft: { from: 'sources.order', leave: 'keep' } },
      pages: { other: { path: '/other', body: [] } },
    }),
    {
      requests: {
        get: { readOnly: true },
        wait: { run: () => new Promise<void>((resolve) => (answer = resolve)) },
        save: { run: () => undefined },
      },
      parts: routesWith(() => ({
        requestSucceeded(_surface, requestId, data) {
          if (requestId === 'save') {
            saved.push(data);
          }
        },
      })),
    },
  );
  const order = { status: 'ready' as const, data: { id: 1 } };
  core.update((state) => ({ ...state, app: { orderId: 1 }, sources: { order } }));
  page.type('note', 'typed');
  page.send('go', 'click');

  // The user opens the order 2 on another page.
  core.update((state) => ({ ...state, app: { orderId: 2 } }));
  openPage(core, 'other');
  answer();
  await runtime.idle();

  expect(saved).toEqual([{}]);
});

describe('the step `reload`', () => {
  const RELOAD: Json = {
    effect: 'reload',
    source: 'sources.orders',
    onError: [show('$error.message')],
  };
  const reloads = (answer: () => Promise<void>) => {
    const seen: Json[] = [];
    const app = runHandlers(
      stepsApp([RELOAD, toast('loaded')], { sources: { orders: { request: 'requests.list' } } }),
      {
        requests: { list: { readOnly: true } },
        parts: {
          sources: (core) => ({
            ...hostRequests(core),
            reload(id, cause) {
              seen.push([id, cause]);
              return answer();
            },
          }),
        },
      },
    );
    return { ...app, seen };
  };

  it('waits for the load', async () => {
    let endLoad: () => void = () => undefined;
    const { page, runtime, texts, seen } = reloads(
      () =>
        new Promise((resolve) => {
          endLoad = resolve;
        }),
    );

    page.send('go', 'click');
    expect(seen).toEqual([['orders', { caller: 'user', by: 'click' }]]);
    // The next step would run in a microtask.
    await promisesDone();
    expect(texts()).toEqual([]);
    endLoad();
    await runtime.idle();

    expect(texts()).toEqual(['loaded']);
  });

  it('names the source in the issue of a wrong answer', async () => {
    const { page, runtime, issues } = reloads(() =>
      Promise.reject(failure('INVALID_REQUEST_RESULT', { message: 'It is no list.' })),
    );

    page.send('go', 'click');
    await runtime.idle();

    expect(issues.map(({ message }) => message)).toEqual([
      'The step "reload" with the source "orders" of the handler "go" failed. It is no list.',
    ]);
  });

  it('fails when the load fails', async () => {
    const { page, runtime, texts } = reloads(() => Promise.reject(failure('REQUEST_FAILED')));

    page.send('go', 'click');
    await runtime.idle();

    expect(texts()).toEqual(['"It failed."']);
  });
});
