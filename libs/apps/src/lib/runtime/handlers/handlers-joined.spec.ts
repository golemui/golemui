import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createMemoryRouter } from '../routes/routers.js';
import { createSources } from '../sources/create-sources.js';
import { lateAnswer } from '../testing/run-app.js';
import { button, input, type Json, text } from '../testing/widgets.js';
import { promisesDone, runHandlers, show, toast } from './handlers.spec.utils.js';

/** An app with the draft of a customer. The button `go` starts the steps. */
function customerApp(steps: Json[]): Json {
  return {
    formatVersion: 1,
    start: 'pages.list',
    app: { filter: 'a' },
    sources: {
      customer: { request: 'requests.get', auto: true, args: { id: '{{ $route.params.id }}' } },
      orders: { request: 'requests.orders', auto: true, args: { filter: '{{ $app.filter }}' } },
    },
    handlers: { go: steps },
    pages: {
      list: { path: '/list', body: [text('title', 'Customers')] },
      customer: {
        path: '/customers/:id',
        draft: { from: 'sources.customer', leave: 'confirm' },
        uses: ['sources.orders'],
        body: [input('name'), button('go', { on: { click: 'handlers.go' } })],
      },
      other: { path: '/other', uses: ['sources.orders'], body: [input('name')] },
    },
  };
}

const TO_LIST: Json = { effect: 'navigate', page: 'pages.list' };
const WAIT: Json = { effect: 'request', request: 'requests.wait' };

/** Opens the customer 1 and waits for its data. */
async function openCustomer(steps: Json[], answers: Json = {}) {
  const app = runHandlers(customerApp(steps), {
    parts: { sources: createSources },
    answers: {
      get: [{ name: 'Ada' }, { name: 'Ada 2' }, { name: 'Ada 3' }],
      orders: [['o1'], ['o2'], ['o3'], ['o4']],
      ...answers,
    },
    requests: {
      get: { readOnly: true },
      orders: { readOnly: true },
      save: { invalidates: ['get'] },
      wait: {},
    },
    options: { router: createMemoryRouter('/customers/1') },
  });
  await app.runtime.idle();
  return {
    ...app,
    pageId: () => app.core.getState().page.id,
    status: () => app.core.getState().handlers['go'].status,
    names: () => app.calls.map(({ request }) => request),
  };
}

describe('a run with the sources and the addresses of the package', () => {
  beforeEach(() => {
    vi.spyOn(console, 'error').mockImplementation(() => undefined);
  });
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it.each<['stay' | 'leave', string, string[]]>([
    ['stay', 'customer', []],
    ['leave', 'list', ['left']],
  ])('waits for the question, and the answer `%s` decides', async (answer, pageId, texts) => {
    const app = await openCustomer([TO_LIST, toast('left')]);
    app.page.type('name', 'Eve');

    app.page.send('go', 'click');
    await app.runtime.idle();
    expect(app.core.getState().leaveQuestion).toEqual({ page: 'customer' });
    app.runtime.view.answerLeave(answer);
    await app.runtime.idle();

    expect([app.pageId(), app.texts(), app.status()]).toEqual([pageId, texts, 'idle']);
    expect(app.issues).toEqual([]);
  });

  it('ends at `stop()` while the user is asked, so `idle()` ends too', async () => {
    const app = await openCustomer([TO_LIST, toast('never')]);
    app.page.type('name', 'Eve');
    app.page.send('go', 'click');
    await app.runtime.idle();

    app.runtime.stop();
    await app.runtime.idle();

    expect([app.texts(), app.status()]).toEqual([[], 'idle']);
  });

  it('asks nothing after it saved the draft', async () => {
    const app = await openCustomer(
      [
        { effect: 'request', request: 'requests.save', args: { data: '{{ $event.data }}' } },
        TO_LIST,
      ],
      { save: [1] },
    );
    app.page.type('name', 'Eve');

    app.page.send('go', 'click');
    await app.runtime.idle();

    expect(app.core.getState().leaveQuestion).toBeNull();
    expect(app.pageId()).toBe('list');
  });

  it('reads and changes nothing of the page that the user opened, which has the same names', async () => {
    const late = lateAnswer();
    const app = await openCustomer(
      [
        WAIT,
        show('[$route, $sources.orders, $sources.customer]'),
        { effect: 'formData', path: 'name', value: 'Wrong' },
        TO_LIST,
      ],
      { wait: [late.answer] },
    );

    app.page.send('go', 'click');
    app.runtime.view.openAddress('/other');
    await promisesDone();
    late.give(1);
    await app.runtime.idle();

    expect(app.pageId()).toBe('other');
    expect(app.runtime.getData()).toEqual({ name: null });
    expect(JSON.parse(app.texts()[0])).toEqual([
      { page: 'customer', params: { id: '1' }, query: {} },
      { status: 'ready', data: ['o1'] },
      { status: 'ready', data: { name: 'Ada' } },
    ]);
    expect(app.issues.map(({ code }) => code)).toEqual(['STEP_SKIPPED', 'STEP_SKIPPED']);
  });

  it('shows no message at another record of the same page', async () => {
    const late = lateAnswer();
    const app = await openCustomer(
      [
        WAIT,
        { effect: 'formErrors', issues: { name: 'Wrong' } },
        show('[$route.params.id, $sources.customer.data]'),
      ],
      { wait: [late.answer] },
    );

    app.page.send('go', 'click');
    app.runtime.view.openAddress('/customers/2');
    await promisesDone();
    late.give(1);
    await app.runtime.idle();

    expect(app.texts()).toEqual(['["1",{"name":"Ada"}]']);
    expect(app.page.messages('name')).toEqual([]);
  });

  it('goes on when the user leaves during a step `reload`', async () => {
    const late = lateAnswer();
    const app = await openCustomer(
      [{ effect: 'reload', source: 'sources.customer' }, toast('after')],
      { get: [{ name: 'Ada' }, late.answer] },
    );

    app.page.send('go', 'click');
    app.runtime.view.openAddress('/list');
    await app.runtime.idle();

    expect([app.texts(), app.status(), app.issues]).toEqual([['after'], 'idle', []]);
  });

  it('sends one request for each step `reload`, and one for a new value of its args', async () => {
    const app = await openCustomer([
      { effect: 'set', path: 'app.filter', value: 'b' },
      show('$sources.orders'),
      { effect: 'reload', source: 'sources.orders' },
      show('$sources.orders'),
    ]);

    app.page.send('go', 'click');
    await app.runtime.idle();

    expect(app.names().filter((name) => name === 'orders')).toHaveLength(3);
    expect(app.texts()).toEqual(['{"status":"loading"}', '{"status":"ready","data":["o3"]}']);
  });

  it('goes on for the address of the open page, and fails for a wrong param', async () => {
    const app = await openCustomer([
      { effect: 'navigate', page: 'pages.customer', params: { id: '1' } },
      toast('same'),
      { effect: 'navigate', page: 'pages.customer', params: { id: '..' } },
      toast('never'),
    ]);
    const { key } = app.core.getState().page;

    app.page.send('go', 'click');
    await app.runtime.idle();

    expect(app.core.getState().page.key).toBe(key);
    expect(app.texts()).not.toContain('never');
    expect(app.issues).toMatchObject([{ code: 'STEP_FAILED', path: '/handlers/go/2' }]);
  });
});
