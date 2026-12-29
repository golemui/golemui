import { describe, expect, it } from 'vitest';
import { agentDocument } from '../fixtures/agent-app.js';
import { lateAnswer } from '../testing/run-app.js';
import { button, type Json } from '../testing/widgets.js';
import { LISTS, openOrder, ORDER_ANSWERS, runAgentApp } from './agent.spec.utils.js';

const missing = (app: ReturnType<typeof runAgentApp>, ...places: string[]) =>
  app.core.update((state) => ({ ...state, missing: places }));

describe('a part that comes later', () => {
  it.each([
    ['the page', '/pages/order/body/2'],
    ['the states of the page', '/pages/order/states/closed'],
    ['another handler of the page', '/handlers/loadStock/0/source'],
    ['the handler itself', '/handlers/saveOrder/3/page'],
  ])('stops a handler that sends data while %s is not complete', async (_what, place) => {
    const app = runAgentApp({
      answers: { ...ORDER_ANSWERS, 'orders.update': [{ id: '1' }] },
    });
    await openOrder(app);
    missing(app, place);

    app.page.submit();
    await app.runtime.idle();

    expect(app.calls.map(({ request }) => request)).not.toContain('orders.update');
    expect(app.issues).toEqual([
      {
        code: 'PART_MISSING',
        severity: 'warning',
        message:
          'The handler "saveOrder" did not run, because the document names a part that it does ' +
          'not have yet.',
        path: place,
        page: 'pages.order',
      },
    ]);

    missing(app);
    app.page.submit();
    await app.runtime.idle();

    expect(app.calls.map(({ request }) => request)).toContain('orders.update');
  });

  it('stops only the handler with the missing part on a page that needs no answer', async () => {
    const app = runAgentApp();
    await app.runtime.idle();
    missing(app, '/handlers/openAbout/0/dialog', '/pages/orders/body/3');

    app.page.send('about', 'click');
    app.page.send('reset', 'click');
    await app.runtime.idle();

    expect(app.dialog.view()).toBeUndefined();
    expect(app.issues.map(({ code, path }) => [code, path])).toEqual([
      ['PART_MISSING', '/handlers/openAbout/0/dialog'],
    ]);
    expect(app.toasts).toHaveLength(1);
    expect(app.page.widget('count').props.value).toBe('1 orders');
  });

  it('does not count a missing part of another page', async () => {
    const app = runAgentApp({
      answers: { ...ORDER_ANSWERS, 'orders.update': [{ id: '1' }] },
    });
    await openOrder(app);
    missing(app, '/pages/help/body/0', '/pages/orderList/body', '/handlers/saveOrders/0');

    app.page.submit();
    await app.runtime.idle();

    expect(app.calls.map(({ request }) => request)).toContain('orders.update');
  });

  it('stops a load whose source has a missing part from now on, and ends the step', async () => {
    const answer = lateAnswer();
    const document: Json = structuredClone(agentDocument);
    document.pages.orders.body.push(button('again', { on: { click: 'handlers.again' } }));
    document.handlers.again = [{ effect: 'reload', source: 'sources.orders' }];
    const app = runAgentApp({
      document,
      answers: { ...LISTS, 'orders.list': [[{ id: '1' }], answer.answer, [{ id: '2' }]] },
    });
    await app.runtime.idle();
    app.page.send('again', 'click');
    await Promise.resolve();
    expect(app.core.getState().sources['orders'].status).toBe('loading');
    const { signal } = app.calls.filter(({ request }) => request === 'orders.list')[1].context;

    missing(app, '/sources/orders/args/status');
    await app.runtime.idle();

    expect(signal.aborted).toBe(true);
    expect(app.core.getState().sources['orders']).toMatchObject({
      status: 'idle',
      data: [{ id: '1' }],
    });
    expect(app.core.getState().handlers['again'].status).toBe('failed');
    expect(app.issues).toMatchObject([
      { code: 'PART_MISSING', path: '/sources/orders' },
      {
        code: 'PART_MISSING',
        path: '/handlers/again/0',
        message:
          'The step "reload" with the source "orders" of the handler "again" failed. ' +
          'The source names a part that the document does not have yet.',
      },
    ]);

    app.page.send('again', 'click');
    await app.runtime.idle();
    expect(app.calls.filter(({ request }) => request === 'orders.list')).toHaveLength(2);

    missing(app);
    await app.runtime.idle();
    expect(app.core.getState().sources['orders'].data).toEqual([{ id: '2' }]);
  });

  it('does not load a source that names a missing part, and loads it later', async () => {
    const app = runAgentApp({ start: false, answers: { ...LISTS, 'orders.list': [[]] } });
    missing(app, '/sources/orders/args/status');
    app.runtime.start();
    await app.runtime.idle();

    expect(app.calls.map(({ request }) => request)).toEqual(['statuses.list']);
    const issue = {
      code: 'PART_MISSING',
      severity: 'warning',
      message:
        'The source "orders" did not load, because it names a part that the document does not ' +
        'have yet.',
      path: '/sources/orders',
    };
    expect(app.issues).toEqual([issue]);

    missing(app);
    await app.runtime.idle();

    expect(app.calls.map(({ request }) => request)).toContain('orders.list');
    expect(app.issues).toHaveLength(1);

    missing(app, '/sources/orders/args');
    expect(app.issues).toEqual([issue, issue]);
  });

  it('ends a step for a source that the page does not use', async () => {
    const document: Json = structuredClone(agentDocument);
    document.pages.orders.body.push(button('again', { on: { click: 'handlers.again' } }));
    document.handlers.again = [{ effect: 'reload', source: 'sources.stock' }];
    const app = runAgentApp({ document });
    await app.runtime.idle();
    missing(app, '/sources/stock/args');

    app.page.send('again', 'click');
    await app.runtime.idle();

    expect(app.core.getState().handlers['again'].status).toBe('failed');
  });
});
