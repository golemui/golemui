import { describe, expect, it, vi } from 'vitest';
import type { AppRouter } from '../app-router.js';
import type { OpenForm } from '../surface/surface.js';
import { CATALOG } from '../testing/spec-catalog.js';
import { input, type Json } from '../testing/widgets.js';
import { MOST_KEPT_PAGES } from './kept-texts.js';
import { createMemoryRouter } from './routers.js';
import { type CustomersApp, openCustomers } from './routes.spec.utils.js';

/** The answer of a promise, and `waits` when all work of now gives it none. */
async function answerNow(promise: Promise<unknown>): Promise<unknown> {
  const waits = new Promise((resolve) => setTimeout(() => resolve('waits')));
  return Promise.race([promise, waits]);
}

const surfaceOf = ({ core }: CustomersApp) => core.surface(core.getState().page.key) as OpenForm;
const dataOf = (app: CustomersApp) => surfaceOf(app).data();

/** Opens the customer 1 and types a name. */
async function withTypedName(setup: Parameters<typeof openCustomers>[0] = {}) {
  const app = openCustomers(setup);
  await app.openCustomer(1);
  app.page.type('name', 'Grace');
  return app;
}

/** Adds the page `/record`. The query or `$app` names its record, and not a param. */
function withIdFrom(id: string): NonNullable<Parameters<typeof openCustomers>[0]>['change'] {
  return ({ pages, sources = {}, ...document }) => ({
    ...document,
    app: { id: '1' },
    sources: { customer: { ...sources['customer'], args: { id } } },
    pages: { ...pages, record: { ...pages['customer'], path: '/record', title: 'Record' } },
  });
}

/** A router that keeps the check of the closed tab. */
function tabRouter(address = '/customers') {
  const checks = new Set<() => boolean>();
  const router: AppRouter = {
    ...createMemoryRouter(address),
    onBeforeUnload(check) {
      checks.add(check);
      return () => checks.delete(check);
    },
  };
  /** What a closed tab does: `undefined` when the router has no check. */
  const closeTab = () => [...checks].map((check) => check())[0];
  return { router, closeTab, checks };
}

describe('the question about unsaved changes', () => {
  it('is open with `confirm` until the user answers, and `leave` opens the page', async () => {
    const app = await withTypedName();
    const { runtime, router, shown } = app;
    const { key } = app.page.view();

    const isOpen = app.openList();

    expect(await answerNow(isOpen)).toBe('waits');
    expect(runtime.view.leaveQuestion()).toEqual({ page: 'customer' });
    expect(router.location()).toBe('/customers/1');
    expect(app.page.view().key).toBe(key);
    runtime.view.answerLeave('leave');
    expect(await isOpen).toBe(true);
    expect(runtime.view.leaveQuestion()).toBeNull();
    expect(shown()).toBe('customers');
    expect(router.location()).toBe('/customers');
  });

  it('keeps the page and the text for the answer `stay`', async () => {
    const app = await withTypedName();
    const isOpen = app.openList();

    app.runtime.view.answerLeave('stay');

    expect(await isOpen).toBe(false);
    expect(app.runtime.view.leaveQuestion()).toBeNull();
    expect(app.shown()).toBe('customer 1');
    expect(app.router.location()).toBe('/customers/1');
    expect(dataOf(app)).toMatchObject({ name: 'Grace' });
  });

  it('opens with a page of a draft that has no `leave`', async () => {
    const app = await withTypedName({
      change: (document) => ({
        ...document,
        pages: {
          ...document.pages,
          customer: { ...document.pages['customer'], draft: { from: 'sources.customer' } },
        },
      }),
    });

    void app.openList();

    expect(app.runtime.view.leaveQuestion()).toEqual({ page: 'customer' });
  });

  it('does not count for `idle()`, because it waits for a person', async () => {
    const app = await withTypedName();
    const isOpen = app.openList();

    await app.runtime.idle();

    expect(await answerNow(isOpen)).toBe('waits');
  });

  it.each(['keep', 'discard'] as const)('does not open with `%s`', async (leave) => {
    const app = await withTypedName({ leave });

    expect(await app.openList()).toBe(true);

    expect(app.runtime.view.leaveQuestion()).toBeNull();
    expect(app.shown()).toBe('customers');
  });

  it('does not open for a page with no draft', async () => {
    const app = openCustomers({ router: createMemoryRouter('/customers/new') });
    app.page.type('name', 'Grace');

    expect(await app.openList()).toBe(true);
  });

  it('does not open for an empty text in place of `null`', async () => {
    const app = openCustomers();
    await app.openCustomer(2);
    app.page.type('phone', '');

    expect(await app.openList()).toBe(true);
    expect(app.runtime.view.leaveQuestion()).toBeNull();
  });

  it('opens for other params, and not for another query', async () => {
    const app = await withTypedName();
    const query = { tab: 'orders' };

    expect(await app.core.parts.routes.navigate('customer', { params: { id: 1 }, query })).toBe(
      true,
    );
    const isOpen = app.openCustomer(2);

    expect(await answerNow(isOpen)).toBe('waits');
  });

  it('opens for another query when the source of the draft reads it', async () => {
    const app = openCustomers({
      change: withIdFrom('{{ $route.query.id }}'),
      router: createMemoryRouter('/record?id=1'),
    });
    const { key } = app.page.view();
    app.page.type('name', 'Grace');

    app.runtime.view.openAddress('/record?id=1&tab=orders');
    expect(app.runtime.view.leaveQuestion()).toBeNull();
    expect(app.page.view().key).toBe(key);
    app.runtime.view.openAddress('/record?id=2');

    expect(app.runtime.view.leaveQuestion()).toEqual({ page: 'record' });
    expect(dataOf(app)).toMatchObject({ name: 'Grace' });
    app.runtime.view.answerLeave('leave');
    await vi.waitFor(() => expect(dataOf(app)).toMatchObject({ name: 'Linus' }));
    expect(app.page.view().key).not.toBe(key);
  });

  it('does not open for another query when nobody can compute the args of the source', () => {
    const app = openCustomers({
      change: withIdFrom('{{ $route.query.id }}'),
      router: createMemoryRouter('/record?id=1'),
    });
    app.page.type('name', 'Grace');
    vi.spyOn(app.core, 'evaluate').mockImplementation(() => {
      throw new Error('No value.');
    });

    app.runtime.view.openAddress('/record?id=2');

    expect(app.runtime.view.leaveQuestion()).toBeNull();
    expect(app.shown()).toBe('record id=2');
  });

  it('opens for the click on a link, and the browser does not open the link', async () => {
    const app = await withTypedName();

    expect(app.runtime.view.openAddress('/customers/new')).toBe(true);

    expect(app.runtime.view.leaveQuestion()).toEqual({ page: 'customer' });
    expect(app.shown()).toBe('customer 1');
    app.runtime.view.answerLeave('leave');
    await vi.waitFor(() => expect(app.shown()).toBe('newCustomer'));
  });

  it('is one question for two navigations, and the answer is for the last one', async () => {
    const app = await withTypedName();
    const first = app.openList();
    const question = app.runtime.view.leaveQuestion();

    const second = app.openCustomer(2);

    expect(await first).toBe(false);
    expect(app.runtime.view.leaveQuestion()).toBe(question);
    app.runtime.view.answerLeave('leave');
    expect(await second).toBe(true);
    expect(app.shown()).toBe('customer 2');
  });

  it('ends when the page changes in another way, and the page that waited does not open', async () => {
    const app = await withTypedName();
    const isOpen = app.openCustomer(2);

    app.router.push('/customers/new');

    expect(app.runtime.view.leaveQuestion()).toBeNull();
    expect(await isOpen).toBe(false);
    expect(app.shown()).toBe('newCustomer');
  });

  it('gives the answer only to its own navigation when a listener starts another one', async () => {
    const app = await withTypedName();
    const isOpen = app.openList();
    let later: Promise<boolean> | undefined;
    app.runtime.view.subscribe(() => {
      later ??= app.openCustomer(2);
    });

    app.runtime.view.answerLeave('stay');

    expect(await isOpen).toBe(false);
    expect(await answerNow(later as Promise<boolean>)).toBe('waits');
    expect(app.runtime.view.leaveQuestion()).toEqual({ page: 'customer' });
  });

  it('does not open when the page changed in the same callback before it', async () => {
    const app = await withTypedName();
    const { router, runtime } = app;
    let isFirst = true;
    runtime.view.subscribe(() => {
      if (isFirst) {
        isFirst = false;
        router.push('/customers/new');
        runtime.view.openAddress('/customers');
      }
    });

    app.core.update((state) => ({
      ...state,
      messages: [{ id: '1', level: 'info', text: 'Hello' }],
    }));
    await answerNow(new Promise(() => undefined));

    expect(app.shown()).toBe('newCustomer');
    expect(runtime.view.leaveQuestion()).toBeNull();
  });

  it('opens no page when another page is there in the moment after the answer', async () => {
    const app = await withTypedName();
    const isOpen = app.openCustomer(2);

    app.runtime.view.answerLeave('leave');
    app.router.push('/customers/new');

    expect(await isOpen).toBe(false);
    expect(app.shown()).toBe('newCustomer');
  });

  it('gets the answer `stay` from `stop()`, also just after the answer `leave`', async () => {
    const app = await withTypedName();
    const first = app.openList();
    app.runtime.stop();
    expect(await first).toBe(false);
    expect(app.runtime.view.leaveQuestion()).toBeNull();

    app.runtime.start();
    const second = app.openList();
    app.runtime.view.answerLeave('leave');
    app.runtime.stop();

    expect(await second).toBe(false);
    expect(app.shown()).toBe('customer 1');
    expect(app.router.location()).toBe('/customers/1');
  });

  it('opens no page after `dispose()`, and the navigation ends', async () => {
    const app = await withTypedName();
    const isOpen = app.openList();

    app.runtime.dispose();

    expect(await isOpen).toBe(false);
    expect(app.router.location()).toBe('/customers/1');
  });

  it('ignores an answer with no question', () => {
    const app = openCustomers();
    const state = app.core.getState();

    app.runtime.view.answerLeave('leave');

    expect(app.core.getState()).toBe(state);
  });
});

describe('the check of a router before it changes the address', () => {
  function guardedRouter() {
    const memory = createMemoryRouter('/customers');
    let check: ((next: string) => boolean | Promise<boolean>) | undefined;
    const router: AppRouter = {
      ...memory,
      // As the router of a framework, it also asks for the pushes of the app.
      push(address) {
        const answer = check?.(address) ?? true;
        if (answer === true) {
          memory.push(address);
          return;
        }
        void Promise.resolve(answer).then((mayLeave) => {
          if (mayLeave) {
            memory.push(address);
          }
        });
      },
      onBeforeLeave(next) {
        check = next;
        return () => {
          check = undefined;
        };
      },
    };
    return { router, goTo: memory.push, ask: (next: string) => check?.(next) };
  }

  it('waits for the answer, and the router changes the page', async () => {
    const { router, goTo, ask } = guardedRouter();
    const app = await withTypedName({ router });

    const answer = ask('/customers') as Promise<boolean>;

    expect(app.runtime.view.leaveQuestion()).toEqual({ page: 'customer' });
    app.runtime.view.answerLeave('leave');
    expect(await answer).toBe(true);
    expect(app.shown()).toBe('customer 1');
    goTo('/customers');
    expect(app.shown()).toBe('customers');
    expect(app.runtime.view.leaveQuestion()).toBeNull();
  });

  it('gives `true` with no question when no text is lost', async () => {
    const { router, ask } = guardedRouter();
    const app = await withTypedName({ router });

    expect(ask('/customers/1?tab=orders')).toBe(true);
    app.save();
    expect(ask('/customers')).toBe(true);
    const kept = guardedRouter();
    await withTypedName({ router: kept.router, leave: 'keep' });
    expect(kept.ask('/customers')).toBe(true);
    expect(app.runtime.view.leaveQuestion()).toBeNull();
  });

  it('asks for an address with no page, because it can be a page of the host', () => {
    const { router, goTo, ask } = guardedRouter();
    const settings = {
      path: '/settings',
      draft: { from: 'sources.customer' as const },
      body: [input('name')],
    };
    const app = openCustomers({
      router,
      records: { none: { name: 'Ada' } },
      change: ({ pages, ...document }) => ({
        ...document,
        start: 'pages.settings',
        pages: { ...pages, settings },
      }),
    });
    goTo('/settings');
    app.page.type('name', 'Grace');

    expect(ask('/settings')).toBe(true);
    expect(app.runtime.view.leaveQuestion()).toBeNull();
    // The app would show the page `start` for these addresses, and this page is open.
    for (const address of ['/home', '/%', 'https://example.com/settings']) {
      expect(ask(address)).toBeInstanceOf(Promise);
      expect(app.runtime.view.leaveQuestion()).toEqual({ page: 'settings' });
      app.runtime.view.answerLeave('stay');
    }
  });

  it('gives `true` after `stop()` and after `dispose()`, also for a check that the host kept', async () => {
    let check: ((next: string) => unknown) | undefined;
    const router: AppRouter = {
      ...createMemoryRouter('/customers'),
      onBeforeLeave(next) {
        check = next;
        return () => undefined;
      },
    };
    const app = await withTypedName({ router });

    app.runtime.stop();
    expect(check?.('/customers')).toBe(true);
    app.runtime.start();
    expect(app.runtime.view.leaveQuestion()).toBeNull();
    expect(check?.('/customers')).toBeInstanceOf(Promise);
    app.runtime.dispose();
    expect(check?.('/customers')).toBe(true);
  });

  it('ends its question when another query opens, and a question of the app stays', async () => {
    const { router, ask } = guardedRouter();
    const app = await withTypedName({ router });
    const { navigate } = app.core.parts.routes;
    const openTab = (tab: string) =>
      navigate('customer', { params: { id: 1 }, query: { tab }, replace: true });
    const answer = ask('/customers');

    await openTab('orders');

    expect(await answer).toBe(false);
    expect(app.runtime.view.leaveQuestion()).toBeNull();
    const isOpen = app.openList();
    await openTab('notes');
    expect(app.runtime.view.leaveQuestion()).toEqual({ page: 'customer' });
    app.runtime.view.answerLeave('leave');
    expect(await isOpen).toBe(true);
    expect(app.shown()).toBe('customers');
  });

  it('does not ask one more time for the push of the app after the answer', async () => {
    const { router } = guardedRouter();
    const app = await withTypedName({ router });
    const isOpen = app.openList();

    app.runtime.view.answerLeave('leave');

    expect(await isOpen).toBe(true);
    expect(app.runtime.view.leaveQuestion()).toBeNull();
    expect(app.shown()).toBe('customers');
    expect(router.location()).toBe('/customers');
  });

  it('gets the answer `leave` from `dispose()`, and `stay` from `stop()`', async () => {
    const first = guardedRouter();
    const app = await withTypedName({ router: first.router });
    const stopped = first.ask('/customers');
    app.runtime.stop();
    expect(await stopped).toBe(false);
    app.runtime.start();
    const disposed = first.ask('/customers');

    app.runtime.dispose();

    expect(await disposed).toBe(true);
  });
});

describe('a save', () => {
  it('makes the sent data the start values, so a navigation asks nothing', async () => {
    const app = await withTypedName();

    app.save();

    expect(await app.openList()).toBe(true);
    expect(app.runtime.view.leaveQuestion()).toBeNull();
  });

  it('leaves the text of an input that it did not send as an unsaved change', async () => {
    const app = await withTypedName();
    app.page.type('phone', '2');

    app.save({ name: 'Grace' });
    app.records[1] = { name: 'Grace of the server', phone: '1' };
    app.runtime.refresh(['customers.get']);

    expect(dataOf(app)).toMatchObject({ name: 'Grace of the server', phone: '2' });
    void app.openList();
    expect(app.runtime.view.leaveQuestion()).toEqual({ page: 'customer' });
  });

  it('leaves a text that the user typed after the click as an unsaved change', async () => {
    const app = await withTypedName();
    const sent = dataOf(app);
    app.page.type('phone', '2');

    app.save(sent);

    const isOpen = app.openList();
    expect(await answerNow(isOpen)).toBe('waits');
    app.runtime.view.answerLeave('stay');
    app.page.type('phone', '1');
    expect(await app.openList()).toBe(true);
  });

  it.each([
    ['its `invalidates` does not name the request of the draft', 'customers.sendEmail'],
    ['it has no `invalidates`', 'customers.list'],
    ['it is unknown', 'constructor'],
  ])('is no request when %s', async (_name, requestId) => {
    const app = await withTypedName();

    app.save(undefined, requestId);

    expect(await answerNow(app.openList())).toBe('waits');
  });

  it('does not come from a dialog, and not from a page with no draft', async () => {
    const app = await withTypedName();
    const page = surfaceOf(app);
    const markSaved = vi.fn();
    const { routes } = app.core.parts;

    for (const change of [{ kind: 'dialog' }, { id: 'newCustomer' }, { id: 'gone' }] as const) {
      routes.requestSucceeded({ ...page, ...change, markSaved }, 'customers.update', {});
    }

    expect(markSaved).not.toHaveBeenCalled();
  });
});

describe('the typed text of a page with `keep`', () => {
  it('is in the form again at the next visit, and it is an unsaved change there', async () => {
    const app = await withTypedName({ leave: 'keep' });

    await app.openList();
    expect(app.core.getState().page).not.toHaveProperty('typedText');
    await app.openCustomer(1);

    expect(dataOf(app)).toMatchObject({ name: 'Grace', phone: '1' });
    expect(surfaceOf(app).hasUnsavedChanges()).toBe(true);
  });

  it('belongs to one address, and another query is the same address', async () => {
    const app = await withTypedName({ leave: 'keep' });
    await app.core.parts.routes.navigate('customer', { params: { id: 1 }, query: { tab: 'a' } });

    await app.openCustomer(2);
    expect(dataOf(app)).toMatchObject({ name: 'Linus' });
    app.router.push('/customers/1?tab=b');

    expect(dataOf(app)).toMatchObject({ name: 'Grace' });
  });

  it('belongs to one page and its params, also when all of them show one record', async () => {
    const app = openCustomers({
      leave: 'keep',
      change: (document) => {
        const { pages, ...rest } = withIdFrom('1')?.(document) ?? document;
        return { ...rest, pages: { ...pages, copy: { ...pages['record'], path: '/copy' } } };
      },
      router: createMemoryRouter('/record'),
    });
    app.page.type('name', 'Grace');

    app.router.push('/copy');
    expect(dataOf(app)).toMatchObject({ name: 'Ada' });
    app.router.push('/customers/1');
    app.page.type('name', 'Mary');
    app.router.push('/customers/2');
    expect(dataOf(app)).toMatchObject({ name: 'Linus' });
    app.router.push('/record');

    expect(dataOf(app)).toMatchObject({ name: 'Grace' });
  });

  it('belongs to one record, also when the query names the record', async () => {
    const app = openCustomers({
      leave: 'keep',
      change: withIdFrom('{{ $route.query.id }}'),
      router: createMemoryRouter('/record?id=1'),
    });
    app.page.type('name', 'Grace');

    app.router.push('/record?id=2');
    expect(dataOf(app)).toMatchObject({ name: 'Linus' });
    app.router.push('/customers');
    app.router.push('/record?id=2');
    expect(dataOf(app)).toMatchObject({ name: 'Linus' });
    app.router.push('/record?id=1');

    expect(dataOf(app)).toMatchObject({ name: 'Grace' });
  });

  it('belongs to one record, also when `$app` names the record', () => {
    const app = openCustomers({
      leave: 'keep',
      change: withIdFrom('{{ $app.id }}'),
      router: createMemoryRouter('/record'),
    });
    const openCustomer = (id: string) => {
      app.router.push('/customers');
      app.core.update((state) => ({ ...state, app: { id } }));
      app.router.push('/record');
    };
    app.page.type('name', 'Grace');

    openCustomer('2');
    expect(dataOf(app)).toMatchObject({ name: 'Linus' });
    openCustomer('1');

    expect(dataOf(app)).toMatchObject({ name: 'Grace' });
  });

  it('is gone after the visit when the user removed it', async () => {
    const app = await withTypedName({ leave: 'keep' });
    await app.openList();
    await app.openCustomer(1);
    app.page.type('name', 'Ada');
    app.records[1] = { name: 'Ada B.', phone: '1' };

    await app.openList();
    await app.openCustomer(1);

    expect(dataOf(app)).toMatchObject({ name: 'Ada B.' });
  });

  it('stays when the user leaves before the source gave the record', async () => {
    const app = await withTypedName({ leave: 'keep' });
    const record = app.records[1];
    await app.openList();
    delete app.records[1];
    await app.openCustomer(1);
    await app.openList();
    app.records[1] = record;

    await app.openCustomer(1);

    expect(dataOf(app)).toMatchObject({ name: 'Grace' });
  });

  it.each(['confirm', 'discard'] as const)('is lost with `%s`', async (leave) => {
    const app = await withTypedName({ leave });
    const isOpen = app.openList();
    app.runtime.view.answerLeave('leave');
    await isOpen;

    await app.openCustomer(1);

    expect(dataOf(app)).toMatchObject({ name: 'Ada' });
  });

  it('is gone after a save of the page, also when the save ends after the user left', async () => {
    const app = await withTypedName({ leave: 'keep' });
    const visit = surfaceOf(app);
    const sent = visit.data();
    app.page.type('phone', '2');
    await app.openList();

    app.core.parts.routes.requestSucceeded(visit, 'customers.update', sent);
    app.records[1] = { name: 'Grace of the server', phone: '1' };
    await app.openCustomer(1);

    // Only the text of after the click is still the one of the user.
    expect(dataOf(app)).toMatchObject({ name: 'Grace of the server', phone: '2' });

    await app.openList();
    app.core.parts.routes.requestSucceeded(visit, 'customers.update', { ...sent, phone: '2' });
    await app.openCustomer(1);
    expect(dataOf(app)).toMatchObject({ phone: '2' });
  });

  it('stays for the inputs that a save did not send', async () => {
    const app = await withTypedName({ leave: 'keep' });
    app.page.type('phone', '2');
    const visit = surfaceOf(app);
    await app.openList();

    app.core.parts.routes.requestSucceeded(visit, 'customers.update', { name: 'Grace' });
    app.records[1] = { name: 'Grace of the server', phone: '1' };
    await app.openCustomer(1);

    expect(dataOf(app)).toMatchObject({ name: 'Grace of the server', phone: '2' });
  });

  it('is gone completely after a save of all of it', async () => {
    const app = await withTypedName({ leave: 'keep' });
    const visit = surfaceOf(app);
    await app.openList();

    app.core.parts.routes.requestSucceeded(visit, 'customers.update', visit.data());
    app.records[1] = { name: 'Grace of the server' };
    await app.openCustomer(1);

    expect(dataOf(app)).toMatchObject({ name: 'Grace of the server' });
  });

  it('counts as saved when the user is on the page again before the save ends', async () => {
    const app = await withTypedName({ leave: 'keep' });
    const visit = surfaceOf(app);
    const sent = visit.data();
    await app.openList();
    await app.openCustomer(1);
    app.page.type('phone', '2');

    app.core.parts.routes.requestSucceeded(visit, 'customers.update', sent);
    app.records[1] = { name: 'GRACE', phone: '1' };
    app.runtime.refresh(['customers.get']);

    // The server changed the sent name. The text from after the save stays.
    expect(dataOf(app)).toMatchObject({ name: 'GRACE', phone: '2' });
  });

  it('is not saved by an older visit of another page', async () => {
    const app = await withTypedName({ leave: 'keep' });
    const visit = surfaceOf(app);
    const sent = visit.data();
    await app.openList();
    await app.openCustomer(2);
    app.page.type('name', 'Grace');

    app.core.parts.routes.requestSucceeded(visit, 'customers.update', sent);

    expect(surfaceOf(app).hasUnsavedChanges()).toBe(true);
  });

  it('waits for the record when a save of the visit before ends first', async () => {
    const app = await withTypedName({ leave: 'keep' });
    const visit = surfaceOf(app);
    const sent = visit.data();
    await app.openList();
    delete app.records[1];
    await app.openCustomer(1);

    app.core.parts.routes.requestSucceeded(visit, 'customers.update', sent);
    app.records[1] = { name: 'Ada', phone: '7' };
    app.runtime.refresh(['customers.get']);

    expect(dataOf(app)).toMatchObject({ name: 'Grace', phone: '7' });
  });

  it('is there for the last 100 pages, and the oldest one gives an issue', async () => {
    const ids = Array.from({ length: MOST_KEPT_PAGES + 1 }, (_, index) => `c${index}`);
    const records = Object.fromEntries(ids.map((id) => [id, { name: 'Ada' }]));
    const app = openCustomers({ leave: 'keep', records });
    // The visit of a page that was there already makes it the newest one.
    for (const id of [...ids.slice(0, -1), 'c0', ids[MOST_KEPT_PAGES]]) {
      await app.openCustomer(id);
      app.page.type('name', `typed ${id}`);
    }
    expect(app.issues).toEqual([]);

    await app.openList();

    expect(app.issues).toEqual([
      {
        code: 'KEPT_DATA_DROPPED',
        severity: 'warning',
        message:
          'The typed text of the page "customer" is gone. The app keeps the text of the last 100 ' +
          'pages that the user left.',
        page: 'pages.customer',
      },
    ]);
    const names: Json = {};
    for (const id of ['c0', 'c1', 'c2', 'c100']) {
      await app.openCustomer(id);
      names[id] = dataOf(app)['name'];
    }
    expect(names).toEqual({ c0: 'typed c0', c1: 'Ada', c2: 'typed c2', c100: 'typed c100' });
  });

  it('never has a secret value, by its `autocomplete` and by the mark of its widget type', async () => {
    const catalog = {
      ...CATALOG,
      pinInput: { kind: 'input', events: ['change'], props: {}, sensitive: true } as const,
    };
    const app = openCustomers({
      leave: 'keep',
      options: { catalog },
      change: ({ pages, ...document }) => {
        const customer = pages['customer'];
        const body = [...customer.body, input('pin', { type: 'pinInput' })];
        return { ...document, pages: { ...pages, customer: { ...customer, body } } };
      },
    });
    await app.openCustomer(1);
    app.page.type('name', 'Grace');
    app.page.type('password', 'secret 1');
    app.page.type('pin', 'secret 2');

    await app.openList();
    const states: string[] = [];
    app.runtime.view.subscribe(() => states.push(JSON.stringify(app.core.getState())));
    await app.openCustomer(1);

    expect(dataOf(app)).toMatchObject({ name: 'Grace', password: null, pin: null });
    expect(states.join()).toContain('Grace');
    expect(states.join()).not.toContain('secret');
  });
});

describe('a reload of the source', () => {
  it('keeps the input with typed text, and each other value is the new one', async () => {
    const app = await withTypedName({ records: { 1: { name: 'Ada', phone: '1', version: 1 } } });
    const { key } = app.page.view();
    app.records[1] = { name: 'Ada B.', phone: '2', version: 2 };

    app.runtime.refresh(['customers.get']);

    expect(app.page.view().key).toBe(key);
    expect(dataOf(app)).toMatchObject({ name: 'Grace', phone: '2', version: 2 });
    expect(await answerNow(app.openList())).toBe('waits');
  });
});

describe('a closed tab', () => {
  it('asks only while there are unsaved changes', async () => {
    const { router, closeTab } = tabRouter();
    const app = openCustomers({ router });
    expect(closeTab()).toBeUndefined();
    await app.openCustomer(1);
    expect(closeTab()).toBeUndefined();

    app.page.type('name', 'Grace');
    expect(closeTab()).toBe(true);
    app.page.type('name', 'Ada');
    expect(closeTab()).toBe(false);
    app.page.type('name', 'Grace');
    app.save();
    expect(closeTab()).toBeUndefined();

    app.page.type('name', 'Mary');
    expect(closeTab()).toBe(true);
    const isOpen = app.openList();
    app.runtime.view.answerLeave('leave');
    await isOpen;
    expect(closeTab()).toBeUndefined();
  });

  it('has no check when a reload brings the text that the user typed', async () => {
    const { router, closeTab } = tabRouter();
    const app = await withTypedName({ router });
    expect(closeTab()).toBe(true);
    app.records[1] = { name: 'Grace', phone: '1' };

    app.runtime.refresh(['customers.get']);

    expect(closeTab()).toBeUndefined();
  });

  it('asks nothing for a page with `discard`, and for one with no draft', async () => {
    const { router, closeTab } = tabRouter();
    const app = await withTypedName({ router, leave: 'discard' });
    expect(closeTab()).toBeUndefined();

    await app.core.parts.routes.navigate('newCustomer', {});
    app.page.type('name', 'Grace');

    expect(closeTab()).toBeUndefined();
  });

  it('asks while the app keeps the text of a page that the user left', async () => {
    const { router, closeTab } = tabRouter();
    const app = await withTypedName({ router, leave: 'keep' });
    const visit = surfaceOf(app);
    expect(closeTab()).toBe(true);

    await app.openList();
    expect(closeTab()).toBe(true);
    app.core.parts.routes.requestSucceeded(visit, 'customers.update', visit.data());

    expect(closeTab()).toBeUndefined();
  });

  it('asks while a page with `keep` waits for its record, because the text is not in the form', async () => {
    const { router, closeTab } = tabRouter();
    const app = await withTypedName({ router, leave: 'keep' });
    await app.openList();
    delete app.records[1];

    await app.openCustomer(1);

    expect(closeTab()).toBe(true);
    app.records[1] = { name: 'Ada', phone: '1' };
    app.runtime.refresh(['customers.get']);
    expect(closeTab()).toBe(true);
    app.save();
    expect(closeTab()).toBeUndefined();
  });

  it('asks nothing after a save in a later visit of a page with `keep`', async () => {
    const { router, closeTab } = tabRouter();
    const app = await withTypedName({ router, leave: 'keep' });
    await app.openList();
    await app.openCustomer(1);
    expect(closeTab()).toBe(true);

    app.save();

    expect(closeTab()).toBeUndefined();
  });

  it('has no check after `stop()`, and has it again after `start()`', async () => {
    const { router, closeTab, checks } = tabRouter();
    const app = await withTypedName({ router });

    app.runtime.stop();
    app.page.type('phone', '2');
    // A save of before can end now.
    app.save({ name: 'Grace' });
    expect(closeTab()).toBeUndefined();
    app.runtime.start();
    expect(closeTab()).toBe(true);
    app.runtime.dispose();

    expect(checks.size).toBe(0);
  });

  it('has one check, also after a reload while there is typed text', async () => {
    const { router } = tabRouter();
    const onBeforeUnload = vi.fn(router.onBeforeUnload);
    const app = await withTypedName({ router: { ...router, onBeforeUnload } });

    app.records[1] = { name: 'Ada', phone: '9' };
    app.runtime.refresh(['customers.get']);
    app.page.type('phone', '2');

    expect(dataOf(app)).toMatchObject({ name: 'Grace', phone: '2' });
    expect(onBeforeUnload).toHaveBeenCalledTimes(1);
  });

  it('compares the form one time for the first change, and not for each later key press', async () => {
    const { router, closeTab } = tabRouter();
    const app = openCustomers({ router });
    await app.openCustomer(1);
    const compare = vi.spyOn(surfaceOf(app), 'hasUnsavedChanges');

    for (let press = 0; press < 100; press += 1) {
      app.page.type('name', `Grace ${press}`);
    }

    expect(compare).toHaveBeenCalledTimes(1);
    expect(closeTab()).toBe(true);
    expect(compare).toHaveBeenCalledTimes(2);
  });

  it('does not compare the form of the page for a key press in a dialog', async () => {
    const { router } = tabRouter();
    const app = openCustomers({
      router,
      change: (document) => ({
        ...document,
        dialogs: { note: { title: 'Note', body: [input('text')] } },
      }),
    });
    await app.openCustomer(1);
    const compare = vi.spyOn(surfaceOf(app), 'hasUnsavedChanges');
    app.core.update((state) => ({
      ...state,
      dialog: { key: 'note-1', id: 'note', context: {}, opener: state.page },
    }));

    app.dialog.type('text', 'a');
    app.dialog.type('text', 'ab');

    expect(app.dialog.view()?.id).toBe('note');
    expect(compare).not.toHaveBeenCalled();
  });

  it('has its check again after `stop()` and `start()` with an open dialog', async () => {
    const { router, closeTab } = tabRouter();
    const app = await withTypedName({
      router,
      change: (document) => ({
        ...document,
        dialogs: { note: { title: 'Note', body: [input('text')] } },
      }),
    });
    app.core.update((state) => ({
      ...state,
      dialog: { key: 'note-1', id: 'note', context: {}, opener: state.page },
    }));

    app.runtime.stop();
    app.runtime.start();
    app.dialog.type('text', 'a');

    expect(closeTab()).toBe(true);
  });

  it('gives one issue when the end of the check throws, and the app still opens its pages', async () => {
    const consoleError = vi.spyOn(console, 'error').mockReturnValue(undefined);
    const onBeforeUnload = () => () => {
      throw new Error('No end.');
    };
    const router = { ...createMemoryRouter('/customers'), onBeforeUnload };
    const app = await withTypedName({ router });
    const isOpen = app.openList();

    app.runtime.view.answerLeave('leave');

    expect(await isOpen).toBe(true);
    expect(app.shown()).toBe('customers');
    expect(await app.openCustomer(2)).toBe(true);
    expect(app.issues).toMatchObject([{ code: 'CALLBACK_FAILED' }]);
    consoleError.mockRestore();
  });

  it('gives one issue when the router throws', async () => {
    const consoleError = vi.spyOn(console, 'error').mockReturnValue(undefined);
    const onBeforeUnload = vi.fn(() => {
      throw new Error('No check.');
    });
    const router = { ...createMemoryRouter('/customers'), onBeforeUnload };

    const app = await withTypedName({ router });
    app.page.type('phone', '2');

    expect(onBeforeUnload).toHaveBeenCalledTimes(1);
    expect(app.issues).toMatchObject([{ code: 'CALLBACK_FAILED' }]);
    consoleError.mockRestore();
  });
});
