import { describe, expect, it, vi } from 'vitest';
import { compileSurface } from '../compile/compile-surface.js';
import { agentDocument, agentRequests } from '../fixtures/agent-app.js';
import { createMemoryRouter } from '../routes/routers.js';
import type { OpenForm } from '../surface/surface.js';
import { lateAnswer } from '../testing/run-app.js';
import { CATALOG } from '../testing/spec-catalog.js';
import { MOST_WIDGETS } from '../runtime-limits.js';
import { button, input, type Json, repeater, text } from '../testing/widgets.js';
import { validateAppDocument } from '../../validate/validate-app-document.js';
import {
  add,
  type AgentApp,
  change,
  codesOf,
  dataOf,
  LISTS,
  openOrder,
  ORDER,
  ORDER_ANSWERS,
  put,
  remove,
  replace,
  runAgentApp,
  setApp,
  take,
} from './agent.spec.utils.js';

/** Counts the calls of the compiler. The code of it is the real one. */
vi.mock('../compile/compile-surface.js', { spy: true });

const callersOf = ({ calls }: AgentApp, id: string) =>
  calls.filter(({ request }) => request === id).map(({ context }) => context.caller);

describe('the page on the screen after a batch', () => {
  it('keeps the typed text, the marks and the form', async () => {
    const app = runAgentApp({ answers: ORDER_ANSWERS });
    await openOrder(app);
    const { page, runtime, send } = app;
    const { store, key } = page.view();
    page.type('customer', 'Grace');
    page.send('customer', 'blur');

    const result = await send(
      change('pages.order', 'customer', { label: 'Name' }),
      put('pages.order', input('note', { defaultValue: 'New' })),
    );

    expect(codesOf(result)).toBe('applied');
    expect(page.view().store).toBe(store);
    expect(page.view().key).toBe(key);
    expect(page.widget('customer').label).toBe('Name');
    expect(dataOf(runtime)).toMatchObject({ customer: 'Grace', note: 'New', status: 'open' });
    expect(store.getState().touchedControls).toMatchObject({ customer: true });
    // A `defaultValue` of the new input is no change of the user.
    page.type('customer', 'Ada');
    expect(app.core.surface(key)?.hasUnsavedChanges()).toBe(false);
  });

  it('uses the new expressions, the new sources and the new title', async () => {
    const app = runAgentApp({ answers: { ...LISTS, 'stock.list': [{ total: 7 }] } });
    await app.runtime.idle();

    await app.send(
      replace('/pages/orders/title', 'Orders and stock'),
      add('/pages/orders/uses/-', 'sources.stock'),
      add('/sources/stock/auto', true),
      put('pages.orders', text('stock', 'Stock {{ $sources.stock.data.total }}')),
    );
    await app.runtime.idle();

    expect(app.page.widget('stock').props.value).toBe('Stock 7');
    expect(app.page.widget('count').props.value).toBe('1 orders');
    expect(app.page.view().title).toBe('Orders and stock');
  });

  it.each<[string, Json]>([
    ['the document', replace('/pages/help/title', 'Questions')],
    ['a live value', setApp('app.filter', 'closed')],
  ])(
    'follows the document with the next change of %s after an unexpected error',
    async (_what, next) => {
      const { core, page, runtime, send } = runAgentApp();
      await runtime.idle();
      const surface = core.surface(page.view().key) as OpenForm;
      vi.spyOn(surface, 'replaceDefinition').mockImplementationOnce(() => {
        throw new Error('a fault of the library');
      });

      await send(
        put('pages.orders', text('count', 'All orders')),
        replace('/pages/orders/title', 'Sales'),
      );
      await send(next);

      expect(page.widget('count').props.value).toBe('All orders');
      expect(page.view().title).toBe('Sales');
    },
  );

  it('compiles only a page that changed', async () => {
    const compile = vi.mocked(compileSurface);
    const app = runAgentApp({ answers: ORDER_ANSWERS });
    await app.runtime.idle();
    compile.mockClear();

    await app.send(replace('/pages/help/title', 'Questions'));
    await app.send(replace('/sources/orders/auto', false));

    expect(compile).not.toHaveBeenCalled();

    await app.send(put('pages.orders', text('more', 'More')));

    expect(compile).toHaveBeenCalledTimes(1);
  });

  it('computes each link again when an address gets another page or none', async () => {
    const link = (uid: string, href: string) => ({ ...button(uid), type: 'link', props: { href } });
    const { page, send, runtime } = runAgentApp({
      document: {
        formatVersion: 1,
        start: 'pages.home',
        pages: {
          home: {
            path: '/',
            body: [
              input('id'),
              link('fixed', '/items/1'),
              link('computed', '/items/{{ $form.id }}'),
              link('later', '/later'),
            ],
          },
          item: { path: '/items/:id', body: [] },
        },
      },
      options: {
        catalog: {
          ...CATALOG,
          link: {
            kind: 'action',
            events: ['click'],
            props: { href: { type: 'string', format: 'link-url' } },
          },
        },
        router: { ...createMemoryRouter('/'), hrefOf: (address) => `/crm${address}` },
      },
    });
    const addresses = () =>
      ['fixed', 'computed', 'later'].map((uid) => page.widget(uid).props.href);
    page.type('id', '7');
    const { store } = page.view();

    expect(addresses()).toEqual(['/crm/items/1', '/crm/items/7', '/later']);

    await send(
      replace('/pages/item/path', '/things/:id'),
      add('/pages/later', { path: '/later', body: [] }),
    );

    expect(addresses()).toEqual(['/items/1', '/items/7', '/crm/later']);
    expect(page.view().store).toBe(store);
    expect(dataOf(runtime)).toMatchObject({ id: '7' });
  });

  it('opens the page of `start` when the batch removes the open one', async () => {
    const app = runAgentApp({ answers: ORDER_ANSWERS });
    await app.core.parts.routes.navigate('help', {});
    const { key } = app.page.view();

    expect(codesOf(await app.send(remove('/pages/help')))).toBe('applied');
    await app.runtime.idle();

    expect(app.core.getState().route.page).toBe('orders');
    expect(app.page.view().key).not.toBe(key);
    expect(app.page.widget('count')).toBeDefined();
  });

  it('opens the page that has the address now', async () => {
    const router = createMemoryRouter('/help');
    const app = runAgentApp({ options: { router } });

    await app.send(
      remove('/pages/help'),
      add('/pages/questions', { path: '/help', body: [text('hello', 'Hello')] }),
    );

    expect(app.core.getState().route.page).toBe('questions');
    expect(router.location()).toBe('/help');
  });

  it('reads the params with their new names from the address, also with another draft', async () => {
    const router = createMemoryRouter('/projects/3/tasks/9');
    const app = runAgentApp({
      document: {
        formatVersion: 1,
        start: 'pages.home',
        pages: {
          home: { path: '/', body: [] },
          task: { path: '/projects/:id/tasks/:taskId', body: [input('name')] },
        },
        sources: {
          task: { request: 'requests.orders.get', args: { id: '{{ $route.params.id }}' } },
        },
      },
      answers: { 'orders.get': [ORDER] },
      options: { router },
    });

    await app.send(
      replace('/pages/task/path', '/projects/:projectId/tasks/:id'),
      add('/pages/task/draft', { from: 'sources.task' }),
    );
    await app.runtime.idle();

    expect(app.calls.map(({ args }) => args)).toEqual([{ id: '9' }]);
    expect(app.core.getState().route.params).toEqual({ projectId: '3', id: '9' });
  });

  it('stays with its text at the old address after `stop()` and `start()`', async () => {
    const router = createMemoryRouter('/help');
    const app = runAgentApp({ options: { router } });
    await app.send(put('pages.help', input('note')));
    app.page.type('note', 'Milk');
    await app.send(replace('/pages/help/path', '/questions'));

    app.runtime.stop();
    app.runtime.start();

    expect(app.core.getState().route.page).toBe('help');
    expect(dataOf(app.runtime)).toMatchObject({ note: 'Milk' });

    router.push('/sign-in', { replace: false });
    router.push('/help', { replace: false });

    // The address belongs to no page any more, so the page of `start` opens.
    expect(app.core.getState().route.page).toBe('orders');
  });

  describe('at an address that another page has now', () => {
    const NEW_HELP = [
      replace('/pages/help/path', '/questions'),
      add('/pages/faq', { path: '/help', body: [text('hello', 'Hello')] }),
    ];
    const pageOf = ({ core }: AgentApp) => core.getState().route.page;

    it.each<[string, (app: AgentApp) => unknown]>([
      ['a step `navigate`', ({ core }) => core.parts.routes.navigate('faq', {})],
      ['a link', ({ runtime }) => runtime.view.openAddress('/help')],
    ])('opens the other page for %s', async (_what, open) => {
      const app = runAgentApp({ options: { router: createMemoryRouter('/help') } });
      await app.send(...NEW_HELP);
      expect(pageOf(app)).toBe('help');

      await open(app);
      await app.runtime.idle();

      expect(pageOf(app)).toBe('faq');
    });

    it('gives this address to the other page also with a router that needs time', async () => {
      const memory = createMemoryRouter('/help');
      const router = {
        ...memory,
        push: async (address: string, options: { replace: boolean }) => {
          await Promise.resolve();
          memory.push(address, options);
        },
      };
      const app = runAgentApp({ options: { router } });
      await app.send(...NEW_HELP);

      expect(await app.core.parts.routes.navigate('faq', {})).toBe(true);

      expect(app.core.getState().route.page).toBe('faq');
    });

    it('has the new names of its params after it gets the address back', async () => {
      const app = runAgentApp({
        document: {
          formatVersion: 1,
          start: 'pages.home',
          pages: {
            home: { path: '/', body: [] },
            thing: { path: '/things/:id', body: [input('note')] },
          },
        },
        options: { router: createMemoryRouter('/things/7') },
      });
      await app.send(replace('/pages/thing/path', '/goods/:id'));
      await app.send(replace('/pages/thing/path', '/things/:thing'));
      app.page.type('note', 'Milk');

      app.runtime.stop();
      app.runtime.start();

      expect(app.core.getState().route.params).toEqual({ thing: '7' });
      expect(dataOf(app.runtime)).toEqual({ note: 'Milk' });
    });

    it('gets its own query again when the user comes back', async () => {
      const router = createMemoryRouter('/help');
      const app = runAgentApp({ options: { router } });
      await app.send(replace('/pages/help/path', '/questions'));
      await app.core.parts.routes.navigate('help', { query: { tab: '2' } });
      expect(app.core.getState().route.query).toEqual({ tab: '2' });

      router.push('/help', { replace: false });

      expect(app.core.getState().route).toEqual({ page: 'help', params: {}, query: {} });
    });

    it.each<[string, string, Json]>([
      [
        'a page with a path that wins',
        '/things/new',
        add('/pages/newThing', { path: '/things/new', body: [] }),
      ],
      ['another page of `start`', '/nothing', replace('/start', 'pages.other')],
    ])('keeps the text after `stop()` and `start()` with %s', async (_what, address, operation) => {
      const app = runAgentApp({
        document: {
          formatVersion: 1,
          start: 'pages.home',
          pages: {
            home: { path: '/', body: [input('note')] },
            thing: { path: '/things/:id', body: [input('note')] },
            other: { path: '/other', body: [] },
          },
        },
        options: { router: createMemoryRouter(address) },
      });
      const page = pageOf(app);
      app.page.type('note', 'Milk');

      await app.send(operation);
      app.runtime.stop();
      app.runtime.start();

      expect(pageOf(app)).toBe(page);
      expect(dataOf(app.runtime)).toEqual({ note: 'Milk' });
    });
  });

  it('opens the page of `start` for an address that lost its page before the first `start()`', async () => {
    const app = runAgentApp({ options: { router: createMemoryRouter('/help') }, start: false });

    await app.send(replace('/pages/help/path', '/questions'));
    app.runtime.start();

    expect(app.core.getState().route.page).toBe('orders');
  });

  it.each([true, false])('says its address, also when the app runs: %s', async (isStarted) => {
    const router = createMemoryRouter('/help');
    const app = runAgentApp({ options: { router } });
    if (!isStarted) {
      app.runtime.stop();
    }
    // The router tells the app nothing about this change.
    const location = vi.spyOn(router, 'location').mockReturnValue('/sign-in');

    await app.send(remove('/pages/help'));

    expect(app.core.getState().route.page).toBe(isStarted ? 'signIn' : 'orders');
    location.mockRestore();
  });

  it('opens the new page of the last known address in a stopped app', async () => {
    const app = runAgentApp({ options: { router: createMemoryRouter('/sign-in') } });
    await app.core.parts.routes.navigate('help', {});
    app.runtime.stop();

    await app.send(
      remove('/pages/help'),
      add('/pages/questions', { path: '/help', body: [text('hello', 'Hello')] }),
    );

    expect(app.core.getState().route.page).toBe('questions');
  });

  it('stays at its address when the router throws', async () => {
    const router = createMemoryRouter('/help');
    const app = runAgentApp({ options: { router } });
    const location = vi.spyOn(router, 'location').mockImplementation(() => {
      throw new Error('a fault of the router');
    });

    await app.send(
      remove('/pages/help'),
      add('/pages/questions', { path: '/help', body: [text('hello', 'Hello')] }),
    );

    expect(app.core.getState().route.page).toBe('questions');
    location.mockRestore();
  });

  it('has the title of the new document, and gives an issue for each title with a fault', async () => {
    const fail = () => {
      throw new Error('a fault of the host');
    };
    const app = runAgentApp({
      options: { router: createMemoryRouter('/help'), functions: { fail } },
    });
    const titleNow = () => app.runtime.view.surfaces()[0].title;
    expect(titleNow()).toBe('Help');

    await app.send(replace('/pages/help/title', '{{ $fn.fail(1) }}'));
    await app.send(replace('/pages/help/title', '{{ $fn.fail(2) }}'));

    expect(app.issues.map(({ path }) => path)).toEqual(['/pages/help/title', '/pages/help/title']);

    await app.send(replace('/pages/help/title', 'Questions'));
    expect(titleNow()).toBe('Questions');

    await app.send(remove('/pages/help/title'));
    expect(titleNow()).toBeUndefined();
  });

  it('keeps the question about unsaved changes, and its answer opens the other page', async () => {
    const app = runAgentApp({ answers: ORDER_ANSWERS });
    await openOrder(app);
    app.page.type('customer', 'Grace');
    const navigation = app.core.parts.routes.navigate('help', {});
    await Promise.resolve();
    const { leaveQuestion } = app.core.getState();
    expect(leaveQuestion).not.toBeNull();

    await app.send(replace('/pages/orders/title', 'All orders'));

    expect(app.core.getState().leaveQuestion).toBe(leaveQuestion);

    app.core.parts.routes.answerLeave('leave');

    await expect(navigation).resolves.toBe(true);
    expect(app.core.getState().route.page).toBe('help');
  });

  it('stays when the batch gives the target of the open question another address', async () => {
    const router = createMemoryRouter('/orders/1');
    const app = runAgentApp({ options: { router }, answers: ORDER_ANSWERS });
    await app.runtime.idle();
    app.page.type('customer', 'Grace');
    const navigation = app.core.parts.routes.navigate('orders', {});
    await Promise.resolve();

    await app.send(replace('/pages/orders/path', '/list'));
    app.core.parts.routes.answerLeave('leave');

    await expect(navigation).resolves.toBe(false);
    expect(app.core.getState().route.page).toBe('order');
    expect(router.location()).toBe('/orders/1');
  });

  it('stays when the batch removes the target of the open question about unsaved changes', async () => {
    const app = runAgentApp({ answers: ORDER_ANSWERS });
    await openOrder(app);
    app.page.type('customer', 'Grace');
    const navigation = app.core.parts.routes.navigate('help', {});
    await Promise.resolve();

    await app.send(remove('/pages/help'));
    app.core.parts.routes.answerLeave('leave');

    await expect(navigation).resolves.toBe(false);
    expect(app.core.getState().route.page).toBe('order');
    expect(dataOf(app.runtime)).toMatchObject({ customer: 'Grace' });
  });

  it('gets the newest data of its source when it showed too many widgets before', async () => {
    const lines = Array.from({ length: MOST_WIDGETS / 4 }, () => ({ name: 'a' }));
    const row = (count: number) =>
      repeater('lines', [
        input('lines.items.name'),
        ...Array.from({ length: count }, (_item, index) => text(`more${index}`, 'more')),
      ]);
    const app = runAgentApp({
      document: {
        formatVersion: 1,
        start: 'pages.record',
        pages: {
          record: { path: '/', draft: { from: 'sources.record' }, body: [input('name'), row(0)] },
        },
        sources: { record: { request: 'requests.orders.get' } },
      },
      answers: {
        'orders.get': [
          { name: 'Ada', lines },
          { name: 'Grace', lines },
        ],
      },
    });
    await app.runtime.idle();
    await app.send(put('pages.record', row(4)));
    expect(app.page.view().health.status).toBe('errored');
    app.runtime.refresh(['orders.get']);
    await app.runtime.idle();

    await app.send(put('pages.record', row(0)));

    expect(app.page.view().health.status).toBe('ok');
    expect(dataOf(app.runtime)).toMatchObject({ name: 'Grace' });
  });

  it('gives no second issue for a refused record when a batch changes another page', async () => {
    const [few, many] = [1, MOST_WIDGETS].map((length) =>
      Array.from({ length }, () => ({ name: 'a' })),
    );
    const app = runAgentApp({
      document: {
        formatVersion: 1,
        start: 'pages.record',
        pages: {
          record: {
            path: '/',
            draft: { from: 'sources.record' },
            body: [repeater('lines', [input('lines.items.name'), text('more', 'More')])],
          },
          other: { path: '/other', title: 'Other', body: [] },
        },
        sources: { record: { request: 'requests.orders.get' } },
      },
      answers: { 'orders.get': [{ lines: few }, { lines: many }] },
    });
    await app.runtime.idle();
    app.runtime.refresh(['orders.get']);
    await app.runtime.idle();

    await app.send(replace('/pages/other/title', 'Another one'));

    expect(app.issues.map(({ code }) => code)).toEqual(['VALUE_TOO_LARGE']);
  });

  it('fills the page with the next change after an unexpected error', async () => {
    const late = lateAnswer();
    const app = runAgentApp({ answers: { ...ORDER_ANSWERS, 'orders.get': [late.answer] } });
    await app.core.parts.routes.navigate('order', { params: { id: '1' } });
    const surface = app.core.surface(app.page.view().key) as OpenForm;
    vi.spyOn(surface, 'fill').mockImplementationOnce(() => {
      throw new Error('a fault of the library');
    });
    late.give(ORDER);
    await app.runtime.idle();
    expect(dataOf(app.runtime)).not.toMatchObject({ customer: ORDER.customer });

    await app.send(replace('/pages/help/title', 'Questions'));

    expect(dataOf(app.runtime)).toMatchObject({ customer: ORDER.customer });
  });

  it('closes the dialog and ends the question of a removed page', async () => {
    const app = runAgentApp({ answers: ORDER_ANSWERS });
    await app.runtime.idle();
    app.page.send('about', 'click');

    expect(app.dialog.view()).toBeDefined();

    const result = await app.send(
      replace('/start', 'pages.help'),
      remove('/handlers/openOrder'),
      remove('/pages/orders'),
    );

    expect(codesOf(result)).not.toBe('applied');
    // The document names the page in other steps, so the batch has to change them too.
    const second = await app.send(
      replace('/start', 'pages.help'),
      replace('/handlers/saveOrder/3/page', 'pages.help'),
      replace('/handlers/deleteOrder/1/page', 'pages.help'),
      remove('/pages/orders'),
    );

    expect(codesOf(second)).toBe('applied');
    expect(app.dialog.view()).toBeUndefined();
    expect(app.core.getState().route.page).toBe('help');
    await app.runtime.idle();
    expect(app.issues).toEqual([]);
  });

  it('ends the question about unsaved changes with the page', async () => {
    const app = runAgentApp({ answers: ORDER_ANSWERS });
    await openOrder(app);
    app.page.type('customer', 'Grace');
    const navigation = app.core.parts.routes.navigate('help', {});
    await Promise.resolve();

    expect(app.core.getState().leaveQuestion).not.toBeNull();

    const result = await app.send(
      replace('/handlers/openOrder', [{ effect: 'closeDialog' }]),
      remove('/pages/order'),
    );

    expect(codesOf(result)).toBe('applied');
    expect(app.core.getState().leaveQuestion).toBeNull();
    await expect(navigation).resolves.toBe(false);
    expect(app.core.getState().route.page).toBe('orders');
  });
});

describe('the open dialog after a batch', () => {
  it('stays when only its text changed and an agent can change all of it', async () => {
    const app = runAgentApp();
    app.page.send('about', 'click');
    const { key } = app.dialog.view();

    await app.send(replace('/dialogs/about/title', 'About us'));

    expect(app.dialog.view().key).toBe(key);
    expect(app.runtime.view.surfaces()[1].title).toBe('About us');
  });

  it('gives its answer to the step after a batch that did not close it', async () => {
    const document: Json = structuredClone(agentDocument);
    document.handlers.openAbout = [
      { effect: 'openDialog', dialog: 'dialogs.about', id: 'answer' },
      { effect: 'emit', name: 'answered', context: { answer: '{{ $results.answer }}' } },
    ];
    document.handlers.closeAbout = [{ effect: 'closeDialog', result: 'read' }];
    const app = runAgentApp({ document });
    app.page.send('about', 'click');

    await app.send(replace('/pages/help/title', 'Questions'));
    app.dialog.send('close', 'click');
    await app.runtime.idle();

    expect(app.events).toMatchObject([{ name: 'answered', payload: { answer: 'read' } }]);
  });

  it('closes with `null` when a part that needs the host changed', async () => {
    const app = runAgentApp({ answers: ORDER_ANSWERS });
    await openOrder(app);
    app.page.send('delete', 'click');
    expect(app.dialog.widget('question').props.value).toBe('The order of Ada is deleted.');

    await app.send(replace('/dialogs/confirmDelete/title', 'Close this page?'));
    await app.runtime.idle();

    expect(app.dialog.view()).toBeUndefined();
    expect(app.calls.map(({ request }) => request)).not.toContain('orders.delete');
  });

  it('closes when the batch gives it a button that needs the host', async () => {
    const app = runAgentApp();
    app.page.send('about', 'click');
    expect(app.dialog.view()).toBeDefined();

    await app.send(
      put('dialogs.about', button('all', { on: { click: 'handlers.archiveOrders' } })),
    );

    expect(app.questions).toHaveLength(1);
    expect(app.dialog.view()).toBeUndefined();
  });

  it('closes when the batch removes it, and the step gets `null`', async () => {
    const document: Json = structuredClone(agentDocument);
    document.handlers.openAbout = [
      { effect: 'openDialog', dialog: 'dialogs.about', id: 'answer' },
      { effect: 'emit', name: 'answered', context: { answer: '{{ $results.answer }}' } },
    ];
    const app = runAgentApp({ document });
    app.page.send('about', 'click');
    await app.runtime.idle();

    const result = await app.send(
      replace('/handlers/openAbout', [{ effect: 'closeDialog' }]),
      remove('/dialogs/about'),
    );
    await app.runtime.idle();

    expect(codesOf(result)).toBe('applied');
    expect(app.dialog.view()).toBeUndefined();
    expect(app.events).toMatchObject([{ name: 'answered', payload: { answer: null } }]);
  });
});

describe('a load that a batch causes', () => {
  it('has the caller `agent`, and a later one has the caller `user`', async () => {
    const app = runAgentApp({ answers: { ...LISTS, 'orders.list': [[], [], []] } });
    await app.runtime.idle();

    await app.send(setApp('app.filter', 'closed'), replace('/pages/orders/title', 'All'));
    await app.runtime.idle();
    // A handler of the page writes the key that the source reads.
    app.page.type('status', 'late');
    await app.runtime.idle();

    expect(callersOf(app, 'orders.list')).toEqual(['user', 'agent', 'user']);
  });

  it('has the caller `agent` after `setApp`', async () => {
    const app = runAgentApp({ answers: { ...LISTS, 'orders.list': [[], []] } });
    await app.runtime.idle();

    await app.send(setApp('app.filter', 'closed'));
    await app.runtime.idle();

    expect(callersOf(app, 'orders.list')).toEqual(['user', 'agent']);
    expect(app.calls.at(-1)?.args).toEqual({ status: 'closed' });
  });

  it('runs an approved source also when `callers` has no `agent`', async () => {
    const app = runAgentApp({ answers: { ...LISTS, 'stock.list': [{ total: 7 }] } });
    await app.runtime.idle();

    await app.send(add('/pages/orders/uses/-', 'sources.stock'), add('/sources/stock/auto', true));
    await app.runtime.idle();

    expect(app.questions).toHaveLength(1);
    expect(callersOf(app, 'stock.list')).toEqual(['agent']);
    expect(app.core.getState().sources['stock']).toMatchObject({ status: 'ready' });
  });

  it('counts the sources of a batch before `start()`, and no other one', async () => {
    const changed = runAgentApp({ start: false });
    await changed.send(replace('/sources/orders/args/status', 'closed'));
    changed.runtime.start();
    await changed.runtime.idle();

    expect(callersOf(changed, 'orders.list')).toEqual(['agent']);
    expect(callersOf(changed, 'statuses.list')).toEqual(['user']);

    const other = runAgentApp({ start: false });
    await other.send(replace('/pages/help/title', 'Questions'));
    other.runtime.start();
    await other.runtime.idle();

    expect(callersOf(other, 'orders.list')).toEqual(['user']);
  });

  it('counts the sources that read a live value of a batch before `start()`', async () => {
    const app = runAgentApp({ start: false });

    await app.send(setApp('app.filter', 'closed'));
    app.runtime.start();
    await app.runtime.idle();

    expect(callersOf(app, 'orders.list')).toEqual(['agent']);
    expect(callersOf(app, 'statuses.list')).toEqual(['user']);
  });

  it('counts a source that only the page did not use before `start()`', async () => {
    const document: Json = structuredClone(agentDocument);
    document.start = 'pages.help';
    document.pages.help.uses = ['sources.orders'];
    const app = runAgentApp({ document, start: false });

    await app.send(add('/pages/help/uses/-', 'sources.statuses'));
    app.runtime.start();
    await app.runtime.idle();

    expect(callersOf(app, 'statuses.list')).toEqual(['agent']);
    expect(callersOf(app, 'orders.list')).toEqual(['user']);
  });

  it('counts each source of a page that opens because of a batch before `start()`', async () => {
    const document = { ...agentDocument, start: 'pages.help' };
    const app = runAgentApp({ document, start: false });

    await app.send(replace('/start', 'pages.orders'));
    app.runtime.start();
    await app.runtime.idle();

    expect(app.core.getState().route.page).toBe('orders');
    expect(callersOf(app, 'orders.list')).toEqual(['agent']);
  });

  it('has the caller `user` when only `start` changes and the address has another page', async () => {
    const app = runAgentApp({ options: { router: createMemoryRouter('/orders') }, start: false });

    await app.send(replace('/start', 'pages.help'));
    app.runtime.start();
    await app.runtime.idle();

    expect(app.core.getState().route.page).toBe('orders');
    expect(callersOf(app, 'orders.list')).toEqual(['user']);
  });

  it('has the caller `agent` when a batch gives the address of now to a page', async () => {
    const document = { ...agentDocument, start: 'pages.help' };
    const options = { router: createMemoryRouter('/list') };
    const app = runAgentApp({ document, options, start: false });

    await app.send(replace('/pages/orders/path', '/list'));
    app.runtime.start();
    await app.runtime.idle();

    expect(app.core.getState().route.page).toBe('orders');
    expect(callersOf(app, 'orders.list')).toEqual(['agent']);
  });

  it('has the caller `agent` when a batch removes the open page of a stopped app', async () => {
    const app = runAgentApp({ options: { router: createMemoryRouter('/help') } });
    // The address belongs to the page `orders` of `start` from now on, and the visit stays.
    await app.send(replace('/pages/help/path', '/info'));
    app.runtime.stop();

    await app.send(remove('/pages/help'));
    app.runtime.start();
    await app.runtime.idle();

    expect(app.core.getState().route.page).toBe('orders');
    expect(callersOf(app, 'orders.list')).toEqual(['agent']);
  });

  it('has the caller `user` for the page that the user opens after a batch in a stopped app', async () => {
    const router = createMemoryRouter('/help');
    const app = runAgentApp({ options: { router } });
    app.runtime.stop();
    // The address belongs to the page `orders` of `start` from now on, and the visit stays.
    await app.send(replace('/pages/help/path', '/info'));

    router.push('/orders', { replace: false });
    app.runtime.start();
    await app.runtime.idle();

    expect(app.core.getState().route.page).toBe('orders');
    expect(callersOf(app, 'orders.list')).toEqual(['user']);
  });

  it('keeps the caller `agent` when the host asks for another load before `start()`', async () => {
    const app = runAgentApp({ start: false });

    await app.send(replace('/sources/orders/args/status', 'closed'));
    app.runtime.refresh(['statuses.list']);
    await Promise.resolve();
    app.runtime.start();
    await app.runtime.idle();

    expect(callersOf(app, 'orders.list')).toEqual(['agent']);
  });

  it('refuses a source with a request that can change data, with the number of the operation', async () => {
    const { send, runtime, questions } = runAgentApp({
      requests: { ...agentRequests, 'orders.touch': { callers: ['user', 'agent'] } },
    });

    const result = await send(
      setApp('app.filter', 'closed'),
      replace('/pages/help/title', 'Questions'),
      add('/sources/touch', { request: 'requests.orders.touch', auto: true }),
    );

    expect(result).toMatchObject({
      ok: false,
      issues: [{ code: 'REQUEST_NOT_READ_ONLY', operation: 2, path: '/sources/touch/request' }],
    });
    expect(questions).toEqual([]);
    expect(runtime.document).toEqual(agentDocument);
    expect(runtime.getAppValues()).toMatchObject({ filter: 'open' });
  });

  it('starts with a read that an answer does not declare, and refuses a batch until it is right', async () => {
    const document: Json = structuredClone(agentDocument);
    document.pages.help.uses = ['sources.stock'];
    document.pages.help.title = '{{ $sources.stock.data.totl }}';
    const result = { type: 'object', properties: { total: { type: 'number' } } };
    const stock = { ...agentRequests['stock.list'], result };
    const requests = { ...agentRequests, 'stock.list': stock };
    const { send, runtime, issues } = runAgentApp({ document, requests });
    const wrongRead = { code: 'UNKNOWN_ANSWER_KEY', path: '/pages/help/title' };
    await runtime.idle();

    expect(issues).toMatchObject([{ ...wrongRead, severity: 'warning' }]);
    expect(issues[0].message).toContain('Did you mean "total"?');

    const other = replace('/pages/order/title', 'An order');
    expect(await send(other)).toMatchObject({
      ok: false,
      issues: [{ ...wrongRead, severity: 'error' }],
    });
    expect(runtime.document).toEqual(document);

    const correction = replace('/pages/help/title', '{{ $sources.stock.data.total }}');
    expect(await send(other, correction)).toMatchObject({ ok: true, issues: [] });
    expect(validateAppDocument(document, { catalog: CATALOG, requests })).toMatchObject({
      ok: false,
      issues: [{ ...wrongRead, severity: 'error' }],
    });
  });

  it('starts with a rule that is no regular expression, and refuses a batch until it is right', async () => {
    const document: Json = structuredClone(agentDocument);
    const code = (pattern: string) => input('code', { validator: { type: 'string', pattern } });
    document.pages.help.body = [code('[a-')];
    const { send, runtime, issues } = runAgentApp({
      document,
      options: { validators: { string: { regularExpressions: ['pattern'] } } },
    });
    const wrongRule = { code: 'INVALID_VALUE', path: '/pages/help/body/0/validator/pattern' };
    await runtime.idle();

    expect(issues).toMatchObject([{ ...wrongRule, severity: 'warning' }]);

    const other = replace('/pages/order/title', 'An order');
    expect(await send(other)).toMatchObject({
      ok: false,
      issues: [{ ...wrongRule, severity: 'error' }],
    });
    const correction = put('pages.help', code('[a-z]'));
    expect(await send(other, correction)).toMatchObject({ ok: true, issues: [] });
  });

  it('gives the warnings of the document with the error', async () => {
    const document: Json = structuredClone(agentDocument);
    delete document.pages.order.on;
    const { send } = runAgentApp({ document });

    const result = await send(replace('/pages/help/title', 'Questions'), replace('/app/tip', 'x'));

    expect(result).toMatchObject({
      ok: false,
      issues: [
        { code: 'APP_KEY_NOT_WRITABLE', severity: 'error' },
        { code: 'SUBMIT_NOT_HANDLED', severity: 'warning' },
      ],
    });
  });

  it('refuses the first validator of an app with no validator', async () => {
    const { send } = runAgentApp({
      document: {
        formatVersion: 1,
        start: 'pages.home',
        pages: { home: { path: '/', body: [input('name')] } },
      },
      options: { validator: undefined },
    });

    const result = await send(
      replace('/pages/home/path', '/home'),
      put('pages.home', input('vat', { validator: { type: 'string', required: true } })),
    );

    expect(result).toEqual({
      ok: false,
      issues: [
        {
          code: 'VALIDATOR_MISSING',
          severity: 'error',
          message:
            'The new document has a validation rule at /pages/home/body/1/validator, and the ' +
            'option "validator" is missing. For the rules of GolemUI, write `validator: ' +
            'initValidators()` with the import from "@golemui/gui-validators". A batch cannot ' +
            'give this option, so leave the rule out of the batch.',
          operation: 1,
          path: '/pages/home/body/1/validator',
          pathIn: 'document',
          page: 'pages.home',
          uid: 'vat',
        },
      ],
    });
  });
});

describe('a run during a batch', () => {
  it('keeps its old steps, and a step whose page is gone fails', async () => {
    const late = lateAnswer();
    const app = runAgentApp({
      answers: { ...ORDER_ANSWERS, 'orders.update': [late.answer] },
    });
    await openOrder(app);
    app.page.submit();
    await Promise.resolve();

    await app.send(replace('/handlers/saveOrder/2/text', 'Changed'));
    late.give({ id: '1' });
    await app.runtime.idle();

    expect(app.toasts.map(({ text: shown }) => shown)).toEqual(['Order 1 is saved.']);
  });

  it.each([false, true])(
    'leaves no failure for a later handler with the same id, during a run: %s',
    async (isOpen) => {
      const late = lateAnswer();
      const app = runAgentApp({
        answers: { ...LISTS, 'orders.archive': [late.answer] },
      });
      const archive = button('archive', { on: { click: 'handlers.archiveOrders' } });
      await app.send(put('pages.orders', archive));
      app.page.send('archive', 'click');
      if (!isOpen) {
        late.refuse(new Error('No'));
        await app.runtime.idle();
        expect(app.core.getState().handlers).toEqual({ archiveOrders: { status: 'failed' } });
      }

      await app.send(take('pages.orders', 'archive'), remove('/handlers/archiveOrders'));
      late.refuse(new Error('No'));
      await app.runtime.idle();
      await app.send(
        add('/handlers/archiveOrders', agentDocument.handlers?.['archiveOrders']),
        put('pages.orders', archive),
      );

      expect(app.core.getState().handlers).toEqual({});
    },
  );

  it('gives a later handler no status of an open run of a removed one', async () => {
    const late = lateAnswer();
    const app = runAgentApp({ answers: { ...LISTS, 'orders.archive': [late.answer] } });
    const archive = button('archive', { on: { click: 'handlers.archiveOrders' } });
    await app.send(put('pages.orders', archive));
    app.page.send('archive', 'click');
    await app.send(take('pages.orders', 'archive'), remove('/handlers/archiveOrders'));

    await app.send(
      add('/handlers/archiveOrders', agentDocument.handlers?.['archiveOrders']),
      put('pages.orders', archive),
    );
    expect(app.core.getState().handlers).toEqual({});
    late.refuse(new Error('No'));
    await app.runtime.idle();

    expect(app.core.getState().handlers).toEqual({});
  });

  it('keeps the status of the other handlers when one goes away', async () => {
    const late = lateAnswer();
    const app = runAgentApp({ answers: { ...LISTS, 'orders.archive': [late.answer] } });
    await app.send(
      put('pages.orders', button('archive', { on: { click: 'handlers.archiveOrders' } })),
    );
    app.page.send('archive', 'click');
    app.page.send('about', 'click');
    const { archiveOrders, ...others } = app.core.getState().handlers;
    expect([archiveOrders, Object.keys(others)]).toEqual([{ status: 'running' }, ['openAbout']]);

    await app.send(take('pages.orders', 'archive'), remove('/handlers/archiveOrders'));

    expect(app.core.getState().handlers).toEqual(others);
  });

  it.each([
    ['its name', '$handlers.deleteOrder'],
    ['a computed name', "$handlers['delete' + 'Order']"],
  ])('shows the state of a handler that only a dialog starts, by %s', async (_what, handler) => {
    const late = lateAnswer();
    const app = runAgentApp({ answers: { ...ORDER_ANSWERS, 'orders.delete': [late.answer] } });
    await app.send(
      put('pages.order', button('wait', { disabled: { when: `${handler}.status === 'running'` } })),
    );
    await openOrder(app);

    expect(app.page.widget('wait').disabled).toBe(false);

    app.page.send('delete', 'click');
    app.dialog.send('confirm', 'click');
    await Promise.resolve();

    expect(app.page.widget('wait').disabled).toBe(true);
    late.give({});
    await app.runtime.idle();
  });

  it('removes a widget with its event', async () => {
    const app = runAgentApp();
    const { key } = app.page.view();
    // A component can still send the event that it had on the screen before the batch.
    const clickOnReset = () =>
      app.runtime.view.handleFormEvent(key, {
        name: 'click:handlers.resetWarehouse',
        data: {},
        detail: undefined,
        widget: { uid: 'reset', type: 'button' },
        callback: () => undefined,
      } as never);
    clickOnReset();
    await app.runtime.idle();
    expect(app.toasts).toHaveLength(1);

    await app.send(take('pages.orders', 'reset'));
    clickOnReset();
    await app.runtime.idle();

    expect(app.page.widget('reset')).toBeUndefined();
    expect(app.toasts).toHaveLength(1);
  });
});
