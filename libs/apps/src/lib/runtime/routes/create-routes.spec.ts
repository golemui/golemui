import { describe, expect, it, vi } from 'vitest';
import type { AppRouter } from '../app-router.js';
import { createDialogs } from '../dialogs/create-dialogs.js';
import type { RuntimeCore } from '../runtime-core.js';
import { MOST_WIDGETS } from '../runtime-limits.js';
import { fakeTranslator } from '../testing/fake-translator.js';
import { runApp } from '../testing/run-app.js';
import { CATALOG } from '../testing/spec-catalog.js';
import { input, type Json, text } from '../testing/widgets.js';
import { createMemoryRouter } from './routers.js';
import { openCustomers } from './routes.spec.utils.js';

/** A router of a host that writes down each call, and lets the spec change the address. */
function hostRouter(first = '/customers', more: Partial<AppRouter> = {}) {
  const memory = createMemoryRouter(first);
  const pushed: unknown[][] = [];
  let open = 0;
  const counted = (end: () => void) => {
    open += 1;
    return () => {
      open -= 1;
      end();
    };
  };
  const checks: ((next: string) => boolean | Promise<boolean>)[] = [];
  const router: AppRouter = {
    location: () => memory.location(),
    push(address, options) {
      pushed.push([address, options]);
      memory.push(address);
    },
    subscribe: (listener) => counted(memory.subscribe(listener)),
    onBeforeLeave(check) {
      checks.push(check);
      return counted(() => checks.splice(checks.indexOf(check), 1));
    },
    ...more,
  };
  return {
    router,
    pushed,
    checks,
    /** The host itself changes the address. */
    goTo: (address: string) => memory.push(address),
    openListeners: () => open,
  };
}

const LINK_URL = { type: 'string', format: 'link-url' } as const;
const CALLBACK_FAILED = expect.objectContaining({ code: 'CALLBACK_FAILED' });

describe('the first address', () => {
  it('opens its page with the params and the query, and changes no address', () => {
    const { router, pushed } = hostRouter('/customers/2?tab=orders');

    const { shown, page } = openCustomers({ router, start: false });

    expect(shown()).toBe('customer 2 tab=orders');
    expect(page.view().title).toBe('Customer 2');
    expect(pushed).toEqual([]);
  });

  it('reads the address again at the start', () => {
    const { router, goTo } = hostRouter('/customers/2');
    const { shown, runtime, page } = openCustomers({ router, start: false });
    goTo('/customers/new');
    expect(shown()).toBe('customer 2');

    runtime.start();

    expect(shown()).toBe('newCustomer');
    expect(page.view().id).toBe('newCustomer');
  });

  it('keeps the page and its form when the address is the same at the start', () => {
    const { core, runtime, page } = openCustomers({
      router: createMemoryRouter('/customers/1?a=1'),
      start: false,
    });
    const { key } = page.view();
    page.type('name', 'Grace');

    runtime.start();

    expect(page.view().key).toBe(key);
    expect(core.surface(key)?.data()).toMatchObject({ name: 'Grace' });
  });

  it('changes nothing when the router gives the open address again', () => {
    const { router, goTo } = hostRouter('/customers/2?a=1');
    const { core } = openCustomers({ router });
    const state = core.getState();

    goTo('/customers/2?a=1');

    expect(core.getState()).toBe(state);
  });

  it('gives one issue for an address that cannot be decoded, with no part of the address', () => {
    const { router, goTo } = hostRouter('/customers/secret%E0%A4%A');
    const { issues, shown, runtime } = openCustomers({ router, start: false });

    runtime.start();

    expect(shown()).toBe('customers');
    expect(issues).toEqual([
      {
        code: 'INVALID_ADDRESS',
        severity: 'warning',
        message:
          'The address of the router has a "%" that cannot be decoded, so the app shows the page "customers".',
      },
    ]);
    goTo('/customers/1');
    goTo('/customers/secret%E0%A4%A');
    expect(shown()).toBe('customers');
    expect(issues).toHaveLength(2);
  });

  it('gives no issue for an address with no page', () => {
    const { issues, shown } = openCustomers({ router: createMemoryRouter('/nothing') });

    expect(shown()).toBe('customers');
    expect(issues).toEqual([]);
  });

  it('is `/` with no router of the host', async () => {
    const { core } = runApp({
      formatVersion: 1,
      start: 'pages.other',
      pages: {
        other: { path: '/other', body: [] },
        home: { path: '/', body: [] },
        item: { path: '/items/:id', body: [] },
      },
    });
    expect(core.getState().route.page).toBe('home');

    await core.parts.routes.navigate('item', { params: { id: 'a/b' } });

    expect(core.getState().route).toEqual({ page: 'item', params: { id: 'a/b' }, query: {} });
  });
});

describe('the step `navigate`', () => {
  it('gives the encoded address to the router, and shows the page', async () => {
    const { router, pushed } = hostRouter();
    const { core, shown, page } = openCustomers({ router });
    const { navigate } = core.parts.routes;

    expect(await navigate('customer', { params: { id: 'a b' }, query: { tab: 2 } })).toBe(true);
    expect(await navigate('customers', { replace: true })).toBe(true);

    expect(pushed).toEqual([
      ['/customers/a%20b?tab=2', { replace: false }],
      ['/customers', { replace: true }],
    ]);
    expect(shown()).toBe('customers');
    expect(page.view()).toMatchObject({ id: 'customers', focusHeading: true });
  });

  it('opens a new form for other params, and keeps the form for another query', async () => {
    const { core, page, openCustomer, shown, router } = openCustomers();
    await openCustomer(1);
    const { key } = page.view();
    page.type('phone', '2');

    await core.parts.routes.navigate('customer', { params: { id: 1 }, query: { tab: 'a' } });
    expect(page.view().key).toBe(key);
    expect(core.surface(key)?.data()).toMatchObject({ phone: '2' });
    expect(shown()).toBe('customer 1 tab=a');
    expect(router.location()).toBe('/customers/1?tab=a');

    core.surface(key)?.markSaved(core.surface(key)?.data() ?? {});
    await openCustomer(2);
    expect(page.view().key).not.toBe(key);
    expect(core.surface(page.view().key)?.data()).toMatchObject({ name: 'Linus' });
  });

  it('does nothing for the address that is open', async () => {
    const { router, pushed } = hostRouter('/customers/1?a=1&b=2');
    const { core, page } = openCustomers({ router });
    const state = core.getState();
    page.type('name', 'Grace');

    const isOpen = await core.parts.routes.navigate('customer', {
      params: { id: '1' },
      query: { b: 2, a: '1' },
    });

    expect(isOpen).toBe(true);
    expect(pushed).toEqual([]);
    expect(core.getState()).toBe(state);
  });

  it('gives its address to the router when the page is open for an address with no page', async () => {
    const { router, pushed } = hostRouter('/nothing');
    const { openList, page } = openCustomers({ router });
    const { key } = page.view();

    expect(await openList()).toBe(true);

    expect(pushed).toEqual([['/customers', { replace: false }]]);
    expect(page.view().key).toBe(key);
  });

  it.each([
    ['a param that an address cannot have', 'customer', { id: '..' }],
    ['a missing param', 'customer', {}],
    ['a page that is gone', 'nothing', {}],
    ['a page with the name of a member of an object', 'constructor', {}],
    ['the address of another page', 'customer', { id: 'new' }],
  ])('is a failure of the step for %s, and nothing changes', async (_name, id, params) => {
    const { router, pushed } = hostRouter();
    const { core } = openCustomers({ router });
    const state = core.getState();

    await expect(core.parts.routes.navigate(id, { params })).rejects.toMatchObject({
      kind: 'stepFailure',
      code: 'STEP_FAILED',
    });

    expect(pushed).toEqual([]);
    expect(core.getState()).toBe(state);
  });

  it('says in the failure which page has the address, or which page is gone', async () => {
    const { openCustomer, core } = openCustomers();

    await expect(openCustomer('new')).rejects.toMatchObject({
      error: {
        message: 'The params of the page "customer" make the address of the page "newCustomer".',
      },
    });
    await expect(core.parts.routes.navigate('nothing', {})).rejects.toMatchObject({
      error: { message: 'The app has no page "nothing".' },
    });
  });

  it('closes the open dialog before the page changes, and not for another query', async () => {
    const closed: string[] = [];
    let part: RuntimeCore | undefined;
    const { core, openCustomer } = openCustomers({
      parts: {
        dialogs(own) {
          part = own;
          return {
            ...createDialogs(own),
            close: () => closed.push(part?.getState().route.page ?? ''),
          };
        },
      },
    });

    await core.parts.routes.navigate('customers', { query: { sort: 'name' } });
    expect(closed).toEqual([]);
    await openCustomer(1);

    expect(closed).toEqual(['customers']);
  });

  it('does nothing before `start()`, after `stop()` and after `dispose()`', async () => {
    const { router, pushed } = hostRouter();
    const { runtime, openCustomer, shown } = openCustomers({ router, start: false });

    expect(await openCustomer(1)).toBe(false);
    runtime.start();
    runtime.stop();
    expect(await openCustomer(1)).toBe(false);
    expect(runtime.view.openAddress('/customers/1')).toBe(false);
    runtime.start();
    expect(await openCustomer(1)).toBe(true);
    runtime.dispose();
    expect(await openCustomer(2)).toBe(false);

    expect(pushed).toHaveLength(1);
    expect(shown()).toBe('customer 1');
  });

  it('opens each page one time when a listener of the host opens two of them', () => {
    const { core, runtime, router } = openCustomers();
    const keys: string[] = [];
    runtime.view.subscribe(() => {
      keys.push(core.getState().page.key);
      if (keys.length === 1) {
        // The change of the first page is still open here.
        runtime.view.openAddress('/customers/1');
        runtime.view.openAddress('/customers/new');
      }
    });

    router.push('/customers/2');

    expect(keys).toEqual(['customer:2', 'customer:3', 'newCustomer:4']);
  });
});

describe('the router of the host', () => {
  it('changes the page with no question of the app', () => {
    const { router, goTo, pushed } = hostRouter();
    const { shown, page } = openCustomers({ router });

    goTo('/customers/2?tab=orders');

    expect(shown()).toBe('customer 2 tab=orders');
    expect(page.view().id).toBe('customer');
    expect(pushed).toEqual([]);
  });

  it('has no listener after `stop()` and after `dispose()`, and the app follows it again', () => {
    const { router, goTo, openListeners } = hostRouter();
    const { runtime, shown } = openCustomers({ router });
    expect(openListeners()).toBe(2);

    runtime.stop();
    expect(openListeners()).toBe(0);
    goTo('/customers/1');
    expect(shown()).toBe('customers');

    runtime.start();
    expect(shown()).toBe('customer 1');
    expect(openListeners()).toBe(2);
    runtime.dispose();
    expect(openListeners()).toBe(0);
  });

  it('can change its address later, and the page is there at once', async () => {
    const memory = createMemoryRouter('/customers');
    const later: (() => void)[] = [];
    const push = (address: string) => void later.push(() => memory.push(address));
    const { openCustomer, shown, page } = openCustomers({ router: { ...memory, push } });

    expect(await openCustomer(1)).toBe(true);
    expect(shown()).toBe('customer 1');
    const { key } = page.view();
    later.forEach((change) => change());

    expect(page.view().key).toBe(key);
    expect(shown()).toBe('customer 1');
  });

  it('gets the address again for another click when its navigation came to nothing', async () => {
    const memory = createMemoryRouter('/customers');
    const push = vi.fn();
    const { openCustomer, shown, page } = openCustomers({ router: { ...memory, push } });
    await openCustomer(1);
    const { key } = page.view();

    push.mockImplementation(memory.push);
    expect(await openCustomer(1)).toBe(true);

    expect(memory.location()).toBe('/customers/1');
    expect(page.view().key).toBe(key);
    expect(await openCustomer(1)).toBe(true);
    expect(push).toHaveBeenCalledTimes(2);
    expect(shown()).toBe('customer 1');
  });

  it('gets the last address when one callback opens two pages', () => {
    const router = createMemoryRouter('/customers/1');
    const { core, runtime, shown } = openCustomers({ router });
    const addresses: string[] = [];
    runtime.view.subscribe(() => {
      addresses.push(router.location());
      if (addresses.length === 1) {
        runtime.view.openAddress('/customers/2');
        runtime.view.openAddress('/customers/1');
      }
    });

    core.update((state) => ({ ...state, messages: [{ id: '1', level: 'info', text: 'Hello' }] }));

    expect(addresses.length).toBeGreaterThan(1);
    expect(router.location()).toBe('/customers/1');
    expect(shown()).toBe('customer 1');
  });

  it('can send the user back at once, and the page is the one of the address', async () => {
    const { router, goTo } = hostRouter('/customers/2');
    const { openCustomer, shown, issues } = openCustomers({ router });
    router.subscribe(() => {
      if (router.location() === '/customers/1') {
        goTo('/customers/2');
      }
    });

    expect(await openCustomer(1)).toBe(false);

    expect(router.location()).toBe('/customers/2');
    expect(shown()).toBe('customer 2');
    expect(issues).toEqual([]);
  });

  it('can open another address than the one of the step', async () => {
    const memory = createMemoryRouter('/customers');
    // This router tells nobody about its own change.
    let address = '/customers';
    const router = {
      ...memory,
      location: () => address,
      push: () => {
        address = '/customers/new';
      },
    };
    const { openCustomer, shown } = openCustomers({ router });

    expect(await openCustomer(1)).toBe(true);

    expect(shown()).toBe('newCustomer');
  });

  it('keeps the page and gives one issue when `push` throws', async () => {
    const consoleError = vi.spyOn(console, 'error').mockReturnValue(undefined);
    const push = () => {
      throw new Error('secret');
    };
    const { openCustomer, shown, issues } = openCustomers({
      router: { ...createMemoryRouter('/customers'), push },
    });

    expect(await openCustomer(1)).toBe(false);

    expect(shown()).toBe('customers');
    expect(issues).toEqual([CALLBACK_FAILED]);
    expect(JSON.stringify(issues)).not.toContain('secret');
    consoleError.mockRestore();
  });

  it('gives one issue and keeps the page when `location` throws', async () => {
    const consoleError = vi.spyOn(console, 'error').mockReturnValue(undefined);
    const { router, goTo, openListeners } = hostRouter('/customers/1');
    let location: () => string = router.location;
    const { runtime, shown, issues } = openCustomers({
      router: { ...router, location: () => location() },
      start: false,
    });
    location = () => {
      throw new Error('secret');
    };

    runtime.start();
    expect(shown()).toBe('customer 1');
    expect(issues).toEqual([CALLBACK_FAILED]);
    expect(JSON.stringify(issues)).not.toContain('secret');
    goTo('/customers');
    expect(shown()).toBe('customer 1');
    runtime.stop();

    expect(openListeners()).toBe(0);
    consoleError.mockRestore();
  });

  it('ends each other listener when one of them throws', () => {
    const consoleError = vi.spyOn(console, 'error').mockReturnValue(undefined);
    const { router, openListeners } = hostRouter();
    const broken: AppRouter = {
      ...router,
      subscribe(listener) {
        router.subscribe(listener);
        return () => {
          throw new Error('It has no end.');
        };
      },
    };
    const { runtime, issues } = openCustomers({ router: broken });

    runtime.stop();

    // The broken end leaves its own listener open.
    expect(openListeners()).toBe(1);
    expect(consoleError).toHaveBeenCalledWith(new Error('It has no end.'));
    expect(issues).toEqual([CALLBACK_FAILED]);
    consoleError.mockRestore();
  });

  it.each(['subscribe', 'onBeforeLeave'] as const)(
    'still follows the first address when `%s` throws',
    (name) => {
      const consoleError = vi.spyOn(console, 'error').mockReturnValue(undefined);
      const { router, goTo, openListeners } = hostRouter();
      const broken = {
        ...router,
        [name]: () => {
          throw new Error('No listener.');
        },
      };
      const { runtime, shown, issues } = openCustomers({ router: broken, start: false });
      goTo('/customers/1');

      runtime.start();

      expect(shown()).toBe('customer 1');
      expect(openListeners()).toBe(1);
      expect(issues).toEqual([CALLBACK_FAILED]);
      consoleError.mockRestore();
    },
  );
});

describe('a change of the address', () => {
  /** The app, with the number of actions of the user that the handlers know. */
  function openWithActions(router: AppRouter) {
    const noteUserAction = vi.fn();
    const app = openCustomers({
      router,
      start: false,
      parts: {
        handlers: () => ({
          startFromEvent: () => undefined,
          startFromSubmit: () => undefined,
          noteUserAction,
          openRuns: () => [],
        }),
      },
    });
    return { ...app, noteUserAction };
  }

  it('is an action of the user when the app did not ask for it', () => {
    const { router, goTo } = hostRouter();
    const { runtime, shown, noteUserAction } = openWithActions(router);
    runtime.start();

    goTo('/customers/1');
    expect(shown()).toBe('customer 1');
    expect(noteUserAction).toHaveBeenCalledTimes(1);

    goTo('/customers/1');
    expect(noteUserAction).toHaveBeenCalledTimes(1);
  });

  it('is no action of the user at the start of the app', () => {
    const { router, goTo } = hostRouter();
    const { runtime, shown, noteUserAction } = openWithActions(router);
    goTo('/customers/1');

    runtime.start();

    expect(shown()).toBe('customer 1');
    expect(noteUserAction).not.toHaveBeenCalled();
  });

  const slow = (router: AppRouter): AppRouter => ({
    ...router,
    async push(...args) {
      await Promise.resolve();
      router.push(...args);
    },
  });
  const silent = (router: AppRouter): AppRouter => ({
    ...router,
    subscribe: () => () => undefined,
  });

  it.each<[string, (router: AppRouter) => AppRouter]>([
    ['ends at once', (router) => router],
    ['needs some time', slow],
    ['ends at once and calls no listener', silent],
    ['needs some time and calls no listener', (router) => silent(slow(router))],
  ])('is no action of the user for a step, with a router that %s', async (_name, change) => {
    const app = openWithActions(change(hostRouter().router));
    app.runtime.start();

    await app.openCustomer(1);

    expect(app.shown()).toBe('customer 1');
    expect(app.noteUserAction).not.toHaveBeenCalled();
  });
});

describe('a router that gives a promise', () => {
  /** A router that ends its navigations only when the spec says so. */
  function slowRouter(first = '/customers') {
    const memory = createMemoryRouter(first);
    const navigations: { finish(): void; refuse(): void; fail(): void }[] = [];
    let check: ((next: string) => boolean | Promise<boolean>) | undefined;
    const push = vi.fn(
      (address: string) =>
        new Promise<void>((resolve, reject) => {
          navigations.push({
            finish() {
              memory.push(address);
              resolve();
            },
            refuse: resolve,
            fail: () => reject(new Error('secret')),
          });
        }),
    );
    const router: AppRouter = {
      ...memory,
      push,
      onBeforeLeave(next) {
        check = next;
        return () => undefined;
      },
    };
    return { router, push, navigations, ask: (next: string) => check?.(next) };
  }

  it('keeps the page until the router has the address', async () => {
    const { router, navigations } = slowRouter();
    const { openCustomer, shown } = openCustomers({ router });

    const isOpen = openCustomer(1);
    expect(shown()).toBe('customers');
    navigations[0].finish();

    expect(shown()).toBe('customer 1');
    expect(await isOpen).toBe(true);
  });

  it.each(['refuse', 'fail'] as const)(
    'keeps the page and its text when the router ends with `%s`',
    async (end) => {
      const consoleError = vi.spyOn(console, 'error').mockReturnValue(undefined);
      const { router, navigations } = slowRouter('/customers/1');
      const { openList, shown, page, core, runtime, issues } = openCustomers({ router });
      page.type('name', 'Grace');
      const { key } = page.view();
      const isOpen = openList();
      runtime.view.answerLeave('leave');
      await Promise.resolve();

      navigations[0][end]();

      expect(await isOpen).toBe(false);
      expect(shown()).toBe('customer 1');
      expect(core.surface(key)?.data()).toMatchObject({ name: 'Grace' });
      expect(issues).toEqual(end === 'fail' ? [CALLBACK_FAILED] : []);
      expect(JSON.stringify(issues)).not.toContain('secret');
      consoleError.mockRestore();
    },
  );

  it('gets one address for two clicks on one link, and a second try after a refusal', async () => {
    const { router, push, navigations } = slowRouter();
    const { openCustomer, shown } = openCustomers({ router });

    const results = [openCustomer(1), openCustomer(1)];
    expect(push).toHaveBeenCalledTimes(1);
    navigations[0].refuse();
    expect(await Promise.all(results)).toEqual([false, false]);
    const isOpen = openCustomer(1);
    navigations[1].finish();

    expect(await isOpen).toBe(true);
    expect(shown()).toBe('customer 1');
  });

  it('gets the address of the open page when the user goes back to it before the end', async () => {
    const { router, push, navigations } = slowRouter();
    const { openCustomer, openList, shown } = openCustomers({ router });
    const isCustomerOpen = openCustomer(1);

    const isListOpen = openList();

    expect(push.mock.calls.map(([address]) => address)).toEqual(['/customers/1', '/customers']);
    navigations.forEach(({ refuse }) => refuse());
    expect(await Promise.all([isCustomerOpen, isListOpen])).toEqual([false, false]);
    expect(shown()).toBe('customers');
  });

  it('gets the address again after the user left the page in another way', async () => {
    const { router, push, navigations } = slowRouter();
    const { openCustomer, shown } = openCustomers({ router });
    void openCustomer(1);
    navigations[0].finish();
    router.push('/customers');
    navigations[1].finish();
    expect(shown()).toBe('customers');
    push.mockClear();

    void openCustomer(1);

    expect(push).toHaveBeenCalledTimes(1);
  });

  it('asks nothing for the address that the app opens, and asks for another one', async () => {
    const { router, ask, navigations } = slowRouter('/customers/1');
    const { openList, runtime, page } = openCustomers({ router });
    page.type('name', 'Grace');
    const isOpen = openList();
    runtime.view.answerLeave('leave');
    await Promise.resolve();

    expect(ask('/customers')).toBe(true);
    expect(ask('/customers/2')).toBeInstanceOf(Promise);
    navigations[0].refuse();
    await isOpen;
    expect(ask('/customers')).toBeInstanceOf(Promise);
  });

  it('asks when the user typed after the click, because no question came before', async () => {
    const { router, ask, navigations } = slowRouter('/customers/1');
    const { openList, page, runtime } = openCustomers({ router });
    const isOpen = openList();
    page.type('name', 'Grace');

    const answer = ask('/customers');

    expect(runtime.view.leaveQuestion()).toEqual({ page: 'customer' });
    runtime.view.answerLeave('leave');
    expect(await answer).toBe(true);
    navigations[0].finish();
    expect(await isOpen).toBe(true);
  });

  it('gives `false` for a navigation that a later one replaced', async () => {
    const { router, navigations } = slowRouter();
    const { openCustomer, shown } = openCustomers({ router });

    const results = [openCustomer(1), openCustomer(2)];
    expect(await results[0]).toBe(false);
    results.push(openCustomer(2));
    navigations[1].finish();
    navigations[0].refuse();

    expect(await Promise.all(results)).toEqual([false, true, true]);
    expect(shown()).toBe('customer 2');
    expect(navigations).toHaveLength(2);
  });

  it.each(['resolve', 'reject'] as const)(
    'shows the new address after `%s`, also when the router calls no listener',
    async (end) => {
      const consoleError = vi.spyOn(console, 'error').mockReturnValue(undefined);
      let address = '/customers';
      const push = (next: string) => {
        address = next;
        return Promise[end](new Error('Late.'));
      };
      const { openCustomer, shown } = openCustomers({
        router: { location: () => address, push, subscribe: () => () => undefined },
      });

      expect(await openCustomer(1)).toBe(true);

      expect(shown()).toBe('customer 1');
      consoleError.mockRestore();
    },
  );

  it('gets the answer `stay` when another page opens during its question', async () => {
    const { router, ask, navigations } = slowRouter('/customers/1');
    const { page, runtime } = openCustomers({ router });
    page.type('name', 'Grace');
    const answer = ask('/customers');
    expect(runtime.view.leaveQuestion()).not.toBeNull();

    void router.push('/customers/new');
    navigations[0].finish();

    expect(await answer).toBe(false);
  });

  it.each(['stop', 'dispose'] as const)('ends its navigation at `%s()`', async (end) => {
    const { router } = slowRouter();
    const { openCustomer, runtime } = openCustomers({ router });
    const isOpen = openCustomer(1);

    runtime[end]();

    expect(await isOpen).toBe(false);
  });

  it.each(['stop', 'dispose'] as const)(
    'opens nothing when it ends after `%s()`, also when it told the app its address before',
    async (end) => {
      const { router, navigations } = slowRouter();
      let endPush = (): void => undefined;
      const lateRouter: AppRouter = {
        ...router,
        push(address) {
          void router.push(address);
          return new Promise<void>((resolve) => {
            endPush = resolve;
          });
        },
      };
      const { openCustomer, shown, runtime } = openCustomers({ router: lateRouter });
      const isOpen = openCustomer(1);
      navigations[0].finish();
      expect(shown()).toBe('customer 1');

      runtime[end]();
      void router.push('/customers/2');
      navigations[1].finish();
      endPush();

      expect(await isOpen).toBe(false);
      expect(shown()).toBe('customer 1');
    },
  );

  it('gets the address again, and asks again, after `stop()` and `start()`', async () => {
    const { router, push, ask } = slowRouter('/customers/1');
    const { openList, runtime, page } = openCustomers({ router });
    void openList();
    runtime.stop();
    runtime.start();
    push.mockClear();

    page.type('name', 'Grace');
    expect(ask('/customers')).toBeInstanceOf(Promise);
    runtime.view.answerLeave('stay');
    void openList();
    runtime.view.answerLeave('leave');
    await Promise.resolve();

    expect(push).toHaveBeenCalledTimes(1);
  });

  it('counts as open work for `idle()` after a click on a link', async () => {
    const { router, navigations } = slowRouter('/customers/1');
    const { runtime, shown, page } = openCustomers({ router });
    page.type('name', 'Grace');
    runtime.view.openAddress('/customers');
    // The user is asked, and `idle()` does not wait for a person.
    await runtime.idle();
    runtime.view.answerLeave('leave');
    const order: string[] = [];
    const idle = runtime.idle().then(() => order.push(shown()));
    await Promise.resolve();
    order.push('the router is ready');

    navigations[0].finish();
    await idle;

    expect(order).toEqual(['the router is ready', 'customers']);
  });

  it('opens nothing when the app stopped before the end', async () => {
    const { router, navigations } = slowRouter();
    const { openCustomer, shown, runtime } = openCustomers({ router });
    const isOpen = openCustomer(1);

    runtime.stop();
    navigations[0].finish();

    expect(await isOpen).toBe(false);
    expect(shown()).toBe('customers');
  });
});

describe('the address of a link', () => {
  const crmRouter = (first?: string) =>
    hostRouter(first, { hrefOf: (address) => `/crm${address}` });

  it.each([
    ['/customers/1', true],
    ['/customers/1?tab=orders', true],
    ['/customers/', true],
    ['/nothing', false],
    ['/crm/customers/1', false],
    ['//example.com/customers', false],
    ['/\\example.com/report', false],
    ['https://example.com/customers', false],
    ['javascript:alert(1)', false],
    ['mailto:a@example.com', false],
    ['customers', false],
    ['?tab=orders', false],
    ['#top', false],
    ['/customers#top', false],
    ['/customers/1#top', false],
    ['/customers/%E0%A4%A', false],
    ['', false],
  ])('%j opens a page of the app: %s', (address, isOpen) => {
    const { router, pushed } = hostRouter('/customers/new');
    const { runtime, shown, issues } = openCustomers({ router });

    expect(runtime.view.openAddress(address)).toBe(isOpen);

    expect(pushed).toEqual(isOpen ? [[address, { replace: false }]] : []);
    expect(shown() === 'newCustomer').toBe(!isOpen);
    expect(issues).toEqual([]);
  });

  it.each([
    ['the text of the document', '/customers/1?tab=a'],
    ['the text of `hrefOf`', '/crm/customers/1?tab=a'],
  ])('opens the page for %s', (_name, address) => {
    const { router, pushed } = crmRouter();
    const { runtime, shown } = openCustomers({ router });

    expect(runtime.view.openAddress(address)).toBe(true);

    expect(shown()).toBe('customer 1 tab=a');
    expect(pushed).toEqual([['/customers/1?tab=a', { replace: false }]]);
  });

  it.each(['/crmcustomers', '/crm', '/crm/nothing', '/other/customers', '/crm/crm/customers'])(
    'opens no page for %s',
    (address) => {
      const { runtime, shown } = openCustomers({ router: crmRouter().router });

      expect(runtime.view.openAddress(address)).toBe(false);
      expect(shown()).toBe('customers');
    },
  );

  it('opens the page when `hrefOf` gives a complete URL or a part behind `#`', () => {
    for (const start of ['https://example.com/crm', '#']) {
      const { router } = hostRouter('/customers', { hrefOf: (address) => start + address });
      const { runtime, shown } = openCustomers({ router });

      expect(runtime.view.openAddress(`${start}/customers/1`)).toBe(true);
      expect(shown()).toBe('customer 1');
    }
  });

  it('is right only when `hrefOf` gives the same text for the address in it', () => {
    // This router writes a mark behind the path, so a cut at the start alone is wrong.
    const hrefOf = (address: string) => `/crm${address}!`;
    const { runtime } = openCustomers({ router: hostRouter('/customers', { hrefOf }).router });

    expect(runtime.view.openAddress('/crm/customers/1')).toBe(false);
  });

  it('is the one of `hrefOf` for a page of the app only', () => {
    const { core } = openCustomers({ router: crmRouter().router });
    const { hrefOf } = core.parts.routes;

    expect(hrefOf('/customers/42?a=1')).toBe('/crm/customers/42?a=1');
    expect(hrefOf('/customers/42#notes')).toBe('/crm/customers/42#notes');
    for (const other of ['/nothing', 'https://example.com/customers', '//customers', '#a', '']) {
      expect(hrefOf(other)).toBe(other);
    }
  });

  it('stays as it is for a router with no `hrefOf`', () => {
    const { core } = openCustomers();

    expect(core.parts.routes.hrefOf('/customers')).toBe('/customers');
  });

  it('asks the router one time for each address, and again for other pages', () => {
    const hrefOf = vi.fn((address: string) => `/crm${address}`);
    const { core } = openCustomers({ router: hostRouter('/customers', { hrefOf }).router });
    const { routes } = core.parts;

    expect([routes.hrefOf('/customers'), routes.hrefOf('/customers')]).toEqual([
      '/crm/customers',
      '/crm/customers',
    ]);
    expect(routes.hrefOf('/later')).toBe('/later');
    expect(hrefOf).toHaveBeenCalledTimes(1);
    const later = { path: '/later', body: [] };
    core.update((state) => ({
      ...state,
      document: { ...state.document, pages: { ...state.document.pages, later } },
    }));
    expect(routes.hrefOf('/later')).toBe('/crm/later');
  });

  it('is in the memory for as many addresses as a page has widgets', () => {
    const hrefOf = vi.fn((address: string) => `/crm${address}`);
    const { core } = openCustomers({ router: hostRouter('/customers', { hrefOf }).router });
    const { routes } = core.parts;
    const askForFirst = () => {
      hrefOf.mockClear();
      expect(routes.hrefOf('/customers/1')).toBe('/crm/customers/1');
      return hrefOf.mock.calls.length;
    };
    expect(askForFirst()).toBe(1);

    for (let id = 2; id <= MOST_WIDGETS; id += 1) {
      routes.hrefOf(`/customers/${id}`);
    }
    expect(askForFirst()).toBe(0);
    routes.hrefOf('/customers/one-more');

    expect(askForFirst()).toBe(1);
  });

  it('is not in the memory for a very long address, such as one with the text of an input', () => {
    const hrefOf = vi.fn((address: string) => `/crm${address}`);
    const { core } = openCustomers({ router: hostRouter('/customers', { hrefOf }).router });
    const callsForTwoLinks = (address: string) => {
      hrefOf.mockClear();
      const links = [address, address].map((link) => core.parts.routes.hrefOf(link));
      expect(links).toEqual([`/crm${address}`, `/crm${address}`]);
      return hrefOf.mock.calls.length;
    };

    expect(callsForTwoLinks('/customers?text='.padEnd(2_000, 'a'))).toBe(1);
    expect(callsForTwoLinks('/customers?text='.padEnd(2_001, 'a'))).toBe(2);
  });

  it('gives one issue when `hrefOf` throws, also before the start', () => {
    const consoleError = vi.spyOn(console, 'error').mockReturnValue(undefined);
    const hrefOf = () => {
      throw new Error('secret');
    };
    const { core, issues, runtime } = openCustomers({
      router: hostRouter('/customers', { hrefOf }).router,
      start: false,
    });

    expect(core.parts.routes.hrefOf('/customers')).toBe('/customers');
    expect(core.parts.routes.hrefOf('/customers/1')).toBe('/customers/1');
    runtime.start();

    expect(issues).toEqual([CALLBACK_FAILED]);
    expect(issues[0].message).toBe(
      'The function hrefOf of the router threw. A link keeps the address of the app. The cause ' +
        'is in the console.',
    );
    expect(consoleError.mock.calls).toEqual([[new Error('secret')]]);
    consoleError.mockRestore();
  });

  it('gives the issue of `hrefOf` at the click, and asks nothing for a link to another place', () => {
    const consoleError = vi.spyOn(console, 'error').mockReturnValue(undefined);
    const asked: string[] = [];
    const hrefOf = (address: string) => {
      asked.push(address);
      if (address === '/customers/1') {
        throw new Error('No address.');
      }
      return `/crm${address}`;
    };
    const { runtime, issues } = openCustomers({
      router: hostRouter('/customers', { hrefOf }).router,
    });

    expect(runtime.view.openAddress('https://example.com/customers')).toBe(false);
    expect(asked).toEqual(['/']);
    expect(runtime.view.openAddress('/crm/customers/1')).toBe(false);

    expect(issues).toEqual([CALLBACK_FAILED]);
    consoleError.mockRestore();
  });

  it('gives its issue after the change of the form, so `onIssue` reads the typed value', async () => {
    const consoleError = vi.spyOn(console, 'error').mockReturnValue(undefined);
    const hrefOf = (address: string) => {
      if (address === '/customers/7') {
        throw new Error('No address.');
      }
      return address;
    };
    const names: unknown[] = [];
    const app = openCustomers({
      router: hostRouter('/customers/1', { hrefOf }).router,
      change: ({ pages, ...document }) => ({
        ...document,
        pages: {
          ...pages,
          customer: {
            ...pages['customer'],
            body: [
              input('name'),
              { kind: 'display', type: 'link', props: { href: '/customers/{{ $form.name }}' } },
            ],
          },
        },
      }),
      options: {
        catalog: {
          ...CATALOG,
          link: { kind: 'display', events: [], props: { href: LINK_URL } },
        },
        onIssue: () => names.push(app.runtime.getData()['name']),
      },
    });

    app.page.type('name', '7');

    expect(names).toEqual(['7']);
    consoleError.mockRestore();
  });

  it('is asked again after a computation in which `hrefOf` threw or gave no text', () => {
    const consoleError = vi.spyOn(console, 'error').mockReturnValue(undefined);
    let isReady = false;
    const hrefOf = (address: string) => {
      if (!isReady && address === '/customers/1') {
        throw new Error('Not ready.');
      }
      return (isReady ? `/crm${address}` : undefined) as string;
    };
    const { core } = openCustomers({ router: hostRouter('/customers', { hrefOf }).router });
    const addressesOfLinks = () =>
      ['/customers/1', '/customers/2#a'].map((address) => core.parts.routes.hrefOf(address));

    expect(addressesOfLinks()).toEqual(['/customers/1', '/customers/2#a']);
    isReady = true;

    expect(addressesOfLinks()).toEqual(['/crm/customers/1', '/crm/customers/2#a']);
    consoleError.mockRestore();
  });

  it('is another one after a change of the language', () => {
    const { translator, setLanguage } = fakeTranslator('en');
    const hrefOf = vi.fn((address: string) => `/${translator.lang}${address}`);
    const { core } = openCustomers({
      router: hostRouter('/customers', { hrefOf }).router,
      options: { localization: translator },
    });
    expect(core.parts.routes.hrefOf('/customers')).toBe('/en/customers');

    setLanguage('es');

    expect(core.parts.routes.hrefOf('/customers')).toBe('/es/customers');
    expect(core.parts.routes.hrefOf('/customers')).toBe('/es/customers');
    expect(hrefOf).toHaveBeenCalledTimes(2);
  });

  it('opens the first page when `hrefOf` writes its address with no slash at the end', () => {
    const hrefOf = (address: string) => `/crm${address === '/' ? '' : address}`;
    const { core, shown } = openCustomers({
      router: hostRouter('/customers', { hrefOf }).router,
      change: ({ pages, ...document }) => ({
        ...document,
        pages: { ...pages, home: { path: '/', body: [] } },
      }),
    });

    expect(core.parts.routes.openAddress('/crmx')).toBe(false);
    expect(core.parts.routes.openAddress('/crm')).toBe(true);

    expect(shown()).toBe('home');
  });

  it('stays as it is when `hrefOf` gives no text', () => {
    const { router } = hostRouter('/customers', { hrefOf: () => undefined as Json });
    const { core } = openCustomers({ router });

    expect(core.parts.routes.hrefOf('/customers')).toBe('/customers');
  });
});

describe('a page with an error of a widget', () => {
  it('leaves the list of the host at a navigation, and the new page gives its own errors', async () => {
    const consoleError = vi.spyOn(console, 'error').mockReturnValue(undefined);
    const broken = (uid: string) => text(uid, '{{ $fn.fail() }}');
    const { core, widgetErrors } = runApp(
      {
        formatVersion: 1,
        start: 'pages.first',
        pages: {
          first: { path: '/', body: [broken('one')] },
          second: { path: '/second', body: [broken('two'), input('name')] },
          third: { path: '/third', body: [input('name')] },
        },
      },
      {
        options: {
          functions: {
            fail: () => {
              throw new Error('No value.');
            },
          },
        },
      },
    );
    const last = () => widgetErrors[widgetErrors.length - 1].map(({ page, uid }) => [page, uid]);
    expect(last()).toEqual([['pages.first', 'one']]);

    await core.parts.routes.navigate('second', {});
    expect(last()).toEqual([['pages.second', 'two']]);
    await core.parts.routes.navigate('third', {});

    expect(last()).toEqual([]);
    expect(widgetErrors).toHaveLength(3);
    consoleError.mockRestore();
  });
});
