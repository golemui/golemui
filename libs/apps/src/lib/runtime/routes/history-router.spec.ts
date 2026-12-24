// @vitest-environment jsdom
/* eslint-disable no-restricted-globals -- the spec changes the history of the browser. */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { AppRouter } from '../app-router.js';
import type { Json } from '../testing/widgets.js';
import { createHistoryRouter } from './routers.js';
import { openCustomers } from './routes.spec.utils.js';

const address = () => window.location.pathname + window.location.search;
const waitFor = (check: () => void) => vi.waitFor(check, { interval: 1 });

/** Waits until the browser is at an address. A move in the history takes some time. */
const arrivesAt = (expected: string) => waitFor(() => expect(address()).toBe(expected));

/** Waits for each move that is still open. */
async function settle(): Promise<void> {
  for (let round = 0; round < 5; round += 1) {
    await new Promise((resolve) => setTimeout(resolve, 5));
  }
}

const undo: (() => void)[] = [];
/** The time of a move with the Navigation API, in milliseconds. */
let moveTime = 2;

/**
 * Gives the browser of the spec a Navigation API. The state of an entry has its key. As in a real
 * browser, a move takes some time, it finds the entry only then, and a later move ends it.
 */
function addNavigation(): void {
  const { pushState } = window.history;
  const keys = ['first'];
  let lastKey = 0;
  let endLastMove = (): void => undefined;
  const indexNow = () => (window.history.state as Json)?.index ?? 0;
  window.history.replaceState({ index: 0, key: 'first' }, '');
  window.history.pushState = function (state: Json, unused: string, url?: string | URL | null) {
    lastKey += 1;
    const index = indexNow() + 1;
    keys.splice(index, keys.length, `entry-${lastKey}`);
    pushState.call(window.history, { ...state, index, key: keys[index] }, unused, url);
  };
  (window as Json).navigation = {
    get currentEntry() {
      return { key: (window.history.state as Json)?.key };
    },
    entries: () => keys.map((key) => ({ key })),
    traverseTo(key: string) {
      const failed = Promise.reject(new Error('Another navigation started.'));
      endLastMove();
      const committed = new Promise<void>((resolve, reject) => {
        endLastMove = () => {
          clearTimeout(timer);
          reject(new Error('Another navigation started.'));
        };
        const timer = setTimeout(() => {
          const steps = keys.indexOf(key) - indexNow();
          if (!keys.includes(key)) {
            reject(new Error('The entry is gone.'));
          } else if (steps === 0) {
            resolve();
          } else {
            window.addEventListener('popstate', () => resolve(), { once: true });
            window.history.go(steps);
          }
        }, moveTime);
      });
      return { committed, finished: failed.then() };
    },
  };
  undo.push(() => {
    window.history.pushState = pushState;
    delete (window as Json).navigation;
  });
}

/** Calls a function one time, in the moment when the app asks. */
function whenAsked({ runtime }: ReturnType<typeof openCustomers>, call: () => void): void {
  const end = runtime.view.subscribe(() => {
    if (runtime.view.leaveQuestion() !== null) {
      end();
      call();
    }
  });
}

const addListener = vi.spyOn(window, 'addEventListener');
const runtimes: { dispose(): void }[] = [];

beforeEach(() => {
  window.history.pushState(null, '', '/before');
  window.history.pushState(null, '', '/customers');
  addListener.mockClear();
});

afterEach(async () => {
  runtimes.splice(0).forEach((runtime) => runtime.dispose());
  undo.splice(0).forEach((end) => end());
  await settle();
  moveTime = 2;
});

function openHere(setup: Parameters<typeof openCustomers>[0] = {}) {
  const app = openCustomers({ router: createHistoryRouter(), ...setup });
  runtimes.push(app.runtime);
  return app;
}

/** Opens the list and then the customer 1, and types a name. */
async function openWithTypedName(setup: Parameters<typeof openCustomers>[0] = {}) {
  const app = openHere(setup);
  await app.openCustomer(1);
  app.page.type('name', 'Grace');
  return app;
}

/** Opens the customer 1 with typed text between other pages, so "forward" leaves it too. */
async function openBetweenPages() {
  const app = openHere();
  const { navigate } = app.core.parts.routes;
  await app.openCustomer(1);
  await navigate('newCustomer', {});
  await navigate('customers', {});
  window.history.go(-2);
  await waitFor(() => expect(app.shown()).toBe('customer 1'));
  app.page.type('name', 'Grace');
  return app;
}

/** Gives the number of the entries that the Navigation API knows. */
const countEntries = () => (window as Json).navigation.entries().length;

describe('the address of the browser', () => {
  it('is the address of the app, and a push changes it', () => {
    const router = createHistoryRouter();
    window.history.replaceState(null, '', '/customers/1?tab=a#notes');
    expect(router.location()).toBe('/customers/1?tab=a');
    const entries = window.history.length;

    router.push('/customers/2');
    expect(address()).toBe('/customers/2');
    expect(window.history.length).toBe(entries + 1);
    window.history.replaceState({ ofTheHost: 1 }, '');
    router.push('/customers/3', { replace: true });

    expect(address()).toBe('/customers/3');
    expect(window.history.length).toBe(entries + 1);
    expect(window.history.state).toEqual({ ofTheHost: 1 });
  });

  it.each(['/crm', '/crm/'])('has no base path %s in the app', (basePath) => {
    const router = createHistoryRouter({ basePath });

    router.push('/customers/1?tab=a');
    expect(address()).toBe('/crm/customers/1?tab=a');
    expect(router.location()).toBe('/customers/1?tab=a');
    router.push('/customers/2', { replace: true });
    expect(address()).toBe('/crm/customers/2');
    expect(router.hrefOf?.('/customers/1')).toBe('/crm/customers/1');
    for (const [path, expected] of [
      ['/crm', '/'],
      ['/crm/', '/'],
      ['/crm?a=1', '/?a=1'],
      ['/crmx/customers', '/'],
      ['/customers', '/'],
    ]) {
      window.history.replaceState(null, '', path);
      expect(router.location()).toBe(expected);
    }
  });

  it.each([undefined, '/'])('is complete with the base path %s', (basePath) => {
    const router = createHistoryRouter({ basePath });

    expect(router.hrefOf?.('/customers')).toBe('/customers');
    expect(router.location()).toBe('/customers');
  });

  it('has a base path with letters that the browser encodes', () => {
    const router = createHistoryRouter({ basePath: '/caf\u00e9' });

    router.push('/customers');

    expect(address()).toBe('/caf%C3%A9/customers');
    expect(router.location()).toBe('/customers');
  });

  it.each([
    ['in small letters', '/caf\u00e9', '/caf%c3%a9/customers'],
    ['for a letter with an own code for its accent', '/caf\u00e9', '/cafe%CC%81/customers'],
    ['for a letter that needs none', '/crm', '/%63rm/customers'],
    ['that nobody can decode', '/100%', '/100%/customers'],
  ])('finds the base path with a percent code %s', (_name, basePath, path) => {
    const router = createHistoryRouter({ basePath });

    window.history.replaceState(null, '', path);

    expect(router.location()).toBe('/customers');
  });

  it.each([
    'crm',
    '',
    '//example.com/crm',
    // The browser removes the part "." and the tab, and then two slashes are left.
    '/.//example.com',
    '/a/..//example.com',
    '/\t/example.com',
    'https://example.com/crm',
    '/crm?a=1',
    '/crm#a',
    '/crm\\admin',
    '/crm\n',
    7,
    null,
  ])('needs a path, and %j is none', (basePath) => {
    expect(() => createHistoryRouter({ basePath: basePath as Json })).toThrow(
      new TypeError(
        'createHistoryRouter needs a "basePath" that is a path, such as "/crm". It starts with ' +
          'one "/", and it has no "?", no "#", no backslash and no control character.',
      ),
    );
  });

  it('opens the page of the address, and the page of "back" and of "forward"', async () => {
    const { shown, openCustomer } = openHere();
    expect(shown()).toBe('customers');
    await openCustomer(1);
    expect(address()).toBe('/customers/1');

    window.history.back();
    await waitFor(() => expect(shown()).toBe('customers'));
    window.history.forward();

    await waitFor(() => expect(shown()).toBe('customer 1'));
  });

  it('tells no listener about an address of the host outside the base path', async () => {
    window.history.replaceState(null, '', '/home');
    const router = createHistoryRouter({ basePath: '/crm' });
    const app = openHere({ router });
    await app.openCustomer(1);

    window.history.back();
    await arrivesAt('/home');
    await settle();

    expect(app.shown()).toBe('customer 1');
  });

  it('has one listener on the window while someone listens, and then none', () => {
    const router = createHistoryRouter();
    const removed = vi.spyOn(window, 'removeEventListener');
    expect(addListener).not.toHaveBeenCalled();

    const ends = [router.subscribe(vi.fn()), router.onBeforeLeave?.(() => true)];
    expect(addListener.mock.calls.map(([name]) => name)).toEqual(['popstate']);
    ends[0]?.();
    ends[0]?.();
    expect(removed).not.toHaveBeenCalled();
    ends[1]?.();

    expect(removed.mock.calls.map(([name]) => name)).toEqual(['popstate']);
    removed.mockRestore();
  });
});

describe.each([
  ['a browser with the Navigation API', true],
  ['a browser with no Navigation API', false],
])('unsaved changes and the button "back" in %s', (_name, hasNavigation) => {
  beforeEach(() => {
    if (hasNavigation) {
      addNavigation();
    }
  });

  it('goes back to the page while the question is open, and leaves after the answer', async () => {
    const { runtime, shown } = await openWithTypedName();

    window.history.back();
    await waitFor(() => expect(runtime.view.leaveQuestion()).toEqual({ page: 'customer' }));
    await arrivesAt('/customers/1');
    await settle();
    expect(shown()).toBe('customer 1');
    runtime.view.answerLeave('leave');

    await waitFor(() => expect(shown()).toBe('customers'));
    expect(address()).toBe('/customers');
    window.history.back();
    await arrivesAt('/before');
  });

  it('stays on the page after the answer `stay`, and asks again at the next press', async () => {
    const { runtime, shown, core, page } = await openWithTypedName();
    window.history.back();
    await waitFor(() => expect(runtime.view.leaveQuestion()).not.toBeNull());
    await arrivesAt('/customers/1');

    runtime.view.answerLeave('stay');
    await settle();

    expect(shown()).toBe('customer 1');
    expect(address()).toBe('/customers/1');
    expect(core.surface(page.view().key)?.data()).toMatchObject({ name: 'Grace' });
    window.history.back();
    await waitFor(() => expect(runtime.view.leaveQuestion()).not.toBeNull());
  });

  it('gives one question for two presses, and one answer ends it', async () => {
    const { runtime, shown } = await openWithTypedName();
    const questions = new Set<unknown>();
    runtime.view.subscribe(() => questions.add(runtime.view.leaveQuestion()));

    window.history.back();
    await waitFor(() => expect(runtime.view.leaveQuestion()).not.toBeNull());
    await arrivesAt('/customers/1');
    window.history.back();
    await settle();
    expect(address()).toBe('/customers/1');
    expect(questions.size).toBe(1);
    runtime.view.answerLeave('leave');

    await waitFor(() => expect(shown()).toBe('customers'));
    await settle();
    expect(address()).toBe('/customers');
    expect(runtime.view.leaveQuestion()).toBeNull();
  });

  it('handles an entry that the app did not write in the same way', async () => {
    window.history.pushState({ ofTheHost: 1 }, '', '/customers/new');
    window.history.pushState(null, '', '/customers');
    const { runtime, shown } = await openWithTypedName();

    window.history.go(-2);
    await waitFor(() => expect(runtime.view.leaveQuestion()).not.toBeNull());
    await arrivesAt('/customers/1');
    await settle();
    expect(shown()).toBe('customer 1');
    runtime.view.answerLeave('leave');

    await waitFor(() => expect(shown()).toBe('newCustomer'));
    expect(address()).toBe('/customers/new');
  });

  it('asks for an address of the host outside the base path', async () => {
    window.history.replaceState(window.history.state, '', '/home');
    const { runtime, shown } = await openWithTypedName({
      router: createHistoryRouter({ basePath: '/crm' }),
    });

    window.history.back();
    await waitFor(() => expect(runtime.view.leaveQuestion()).not.toBeNull());
    await arrivesAt('/crm/customers/1');
    runtime.view.answerLeave('leave');

    await arrivesAt('/home');
    expect(shown()).toBe('customer 1');
  });

  it('leaves the page when a dialog of the host left an entry in the history', async () => {
    const { runtime, shown, openCustomer, page } = await openWithTypedName();
    window.history.back();
    await waitFor(() => expect(runtime.view.leaveQuestion()).not.toBeNull());
    await arrivesAt('/customers/1');
    await settle();
    window.history.pushState(null, '', '#dialog');

    runtime.view.answerLeave('leave');

    await waitFor(() => expect(shown()).toBe('customers'));
    expect(address()).toBe('/customers');
    await settle();
    await openCustomer(1);
    page.type('name', 'Mary');
    window.history.back();
    await waitFor(() => expect(runtime.view.leaveQuestion()).not.toBeNull());
  });

  it('closes the question when another query opens, because the browser forgot the move', async () => {
    const { runtime, shown, core, page } = await openWithTypedName();
    window.history.back();
    await waitFor(() => expect(runtime.view.leaveQuestion()).not.toBeNull());
    await arrivesAt('/customers/1');
    await settle();

    runtime.view.openAddress('/customers/1?tab=orders');

    expect(shown()).toBe('customer 1 tab=orders');
    expect(runtime.view.leaveQuestion()).toBeNull();
    expect(core.surface(page.view().key)?.data()).toMatchObject({ name: 'Grace' });
    await settle();
    expect(address()).toBe('/customers/1?tab=orders');
  });

  it('keeps the page and its text when the app starts again while the browser goes back', async () => {
    const { runtime, shown, page, core } = await openWithTypedName();
    const { key } = page.view();
    let restarts = 0;
    runtime.view.subscribe(() => {
      if (runtime.view.leaveQuestion() !== null && restarts === 0) {
        restarts += 1;
        runtime.stop();
        runtime.start();
      }
    });

    window.history.back();
    await waitFor(() => expect(restarts).toBe(1));
    await settle();

    expect(address()).toBe('/customers/1');
    expect(shown()).toBe('customer 1');
    expect(page.view().key).toBe(key);
    expect(core.surface(key)?.data()).toMatchObject({ name: 'Grace' });
    window.history.back();
    await waitFor(() => expect(runtime.view.leaveQuestion()).not.toBeNull());
  });

  it('stays at the address of the browser when a listener of the question calls `dispose()`', async () => {
    const app = await openWithTypedName();
    whenAsked(app, () => app.runtime.dispose());

    window.history.back();
    await arrivesAt('/customers');
    await settle();

    expect(address()).toBe('/customers');
  });

  it.each([false, true])(
    'opens a page after the browser is back, with the option `replace` %s',
    async (replace) => {
      const app = await openWithTypedName();
      const { navigate } = app.core.parts.routes;
      whenAsked(app, () => {
        setTimeout(() => {
          app.save();
          void navigate('newCustomer', { replace });
        });
      });

      window.history.back();
      await arrivesAt('/customers/new');
      await settle();

      expect([app.shown(), address()]).toEqual(['newCustomer', '/customers/new']);
      window.history.back();
      await waitFor(() => expect(app.shown()).toBe(replace ? 'customers' : 'customer 1'));
    },
  );

  it.each([
    ['`false`', () => false],
    ['a promise', () => Promise.resolve(false)],
  ])('stays at the page that a check opens before it gives %s', async (_name, refuse) => {
    const router = createHistoryRouter();
    const app = openHere({ router });
    await app.openCustomer(1);
    const check = vi.fn<() => boolean | Promise<boolean>>(() => true);
    check.mockImplementationOnce(() => {
      router.push('/customers/2');
      return refuse();
    });
    undo.push(router.onBeforeLeave?.(check) ?? (() => undefined));

    window.history.back();
    await arrivesAt('/customers/2');
    await settle();
    expect([app.shown(), address()]).toEqual(['customer 2', '/customers/2']);

    window.history.back();
    await waitFor(() => expect(check).toHaveBeenCalledTimes(2));
    await settle();
    expect(app.shown()).toBe('customers');
  });

  it('asks also for the first page, which the app did not open itself', async () => {
    window.history.replaceState(window.history.state, '', '/customers/1');
    const { runtime, page } = openHere();
    page.type('name', 'Grace');

    window.history.back();
    await waitFor(() => expect(runtime.view.leaveQuestion()).not.toBeNull());

    await arrivesAt('/customers/1');
  });

  it('gives the address of the page while the browser goes back to it, also a second time', async () => {
    const router = createHistoryRouter();
    const { runtime } = await openWithTypedName({ router });
    window.history.back();
    await waitFor(() => expect(runtime.view.leaveQuestion()).not.toBeNull());
    expect(router.location()).toBe('/customers/1');
    await arrivesAt('/customers/1');
    await settle();
    window.history.replaceState(window.history.state, '', '/customers/1?tab=host');
    expect(router.location()).toBe('/customers/1?tab=host');
    window.history.replaceState(window.history.state, '', '/customers/1');
    const addresses: string[] = [];
    window.addEventListener('popstate', () => addresses.push(router.location()), { once: true });

    window.history.back();
    await waitFor(() => expect(addresses).toEqual(['/customers/1']));
    await arrivesAt('/customers/1');
  });

  it('closes the question when the host opens the address of the page again', async () => {
    const router = createHistoryRouter();
    const app = await openWithTypedName({ router });
    window.history.back();
    await waitFor(() => expect(app.runtime.view.leaveQuestion()).not.toBeNull());
    await arrivesAt('/customers/1');
    await settle();

    router.push('/customers/1');

    expect(app.runtime.view.leaveQuestion()).toBeNull();
    expect(app.runtime.getData()).toMatchObject({ name: 'Grace' });
  });

  it('stays at the address after `dispose()`, also when the host still listens', async () => {
    const router = createHistoryRouter();
    undo.push(router.subscribe(() => undefined));
    const { runtime } = await openWithTypedName({ router });
    window.history.back();
    await waitFor(() => expect(runtime.view.leaveQuestion()).not.toBeNull());
    await arrivesAt('/customers/1');
    await settle();

    runtime.dispose();
    await settle();

    expect(address()).toBe('/customers/1');
  });

  it('does not ask for a place in the same page', async () => {
    const { runtime, shown, openList } = await openWithTypedName();

    window.location.hash = '#notes';
    await settle();
    window.history.back();
    await settle();

    expect(address()).toBe('/customers/1');
    expect(runtime.view.leaveQuestion()).toBeNull();
    expect(shown()).toBe('customer 1');
    void openList();
    expect(runtime.view.leaveQuestion()).not.toBeNull();
  });

  it('does not move in the history when the app opens a page during the question', async () => {
    const app = await openWithTypedName();
    window.history.back();
    await waitFor(() => expect(app.runtime.view.leaveQuestion()).not.toBeNull());
    await arrivesAt('/customers/1');
    await settle();

    app.save();
    await app.core.parts.routes.navigate('newCustomer', {});
    await settle();

    expect(app.runtime.view.leaveQuestion()).toBeNull();
    expect(app.shown()).toBe('newCustomer');
    expect(address()).toBe('/customers/new');
    window.history.back();
    await waitFor(() => expect(app.shown()).toBe('customer 1'));
  });

  it('does not move in the history after `stop()` and after `dispose()`', async () => {
    const { runtime } = await openWithTypedName();
    window.history.back();
    await waitFor(() => expect(runtime.view.leaveQuestion()).not.toBeNull());
    await arrivesAt('/customers/1');
    await settle();

    runtime.stop();
    await settle();
    expect(address()).toBe('/customers/1');
    runtime.start();
    window.history.back();
    await waitFor(() => expect(runtime.view.leaveQuestion()).not.toBeNull());
    await arrivesAt('/customers/1');
    await settle();
    runtime.dispose();
    await settle();

    expect(address()).toBe('/customers/1');
  });

  it('stays on the page that opened while a check of another page waits', async () => {
    const router = createHistoryRouter();
    let answer: (mayLeave: boolean) => void = () => undefined;
    const check = vi.fn(() => new Promise<boolean>((resolve) => (answer = resolve)));
    const end = router.onBeforeLeave?.(check);
    undo.push(() => end?.());
    router.push('/customers/1');
    window.history.back();
    await waitFor(() => expect(check).toHaveBeenCalledTimes(1));
    await arrivesAt('/customers/1');
    await settle();

    router.push('/customers/2');
    answer(true);
    await settle();

    expect(address()).toBe('/customers/2');
  });

  it('goes back to the page when a check gives `false` at once', async () => {
    const router = createHistoryRouter();
    const listener = vi.fn();
    const check = vi.fn(() => false);
    const ends = [router.subscribe(listener), router.onBeforeLeave?.(check)];
    undo.push(() => ends.forEach((end) => end?.()));
    router.push('/customers/1');
    listener.mockClear();

    window.history.back();
    await waitFor(() => expect(check).toHaveBeenCalledWith('/customers'));
    await arrivesAt('/customers/1');
    await settle();

    expect(address()).toBe('/customers/1');
    expect(check).toHaveBeenCalledTimes(1);
  });

  it('asks no other check after the first refusal, so the app opens no question', async () => {
    const router = createHistoryRouter();
    let answer: boolean | Promise<boolean> = false;
    const end = router.onBeforeLeave?.(() => answer);
    undo.push(() => end?.());
    const { runtime, shown } = await openWithTypedName({ router });

    window.history.back();
    await settle();
    expect(address()).toBe('/customers/1');
    expect(runtime.view.leaveQuestion()).toBeNull();
    answer = Promise.resolve(false);
    window.history.back();
    await settle();
    expect(address()).toBe('/customers/1');
    expect(runtime.view.leaveQuestion()).toBeNull();

    answer = Promise.resolve(true);
    window.history.back();
    await waitFor(() => expect(runtime.view.leaveQuestion()).not.toBeNull());
    await arrivesAt('/customers/1');
    runtime.view.answerLeave('leave');
    await waitFor(() => expect(shown()).toBe('customers'));
  });

  it('asks no check that another one ended', async () => {
    const router = createHistoryRouter();
    const last = vi.fn(() => false);
    const endFirst = router.onBeforeLeave?.(() => {
      endLast?.();
      return true;
    });
    const endLast = router.onBeforeLeave?.(last);
    undo.push(() => endFirst?.());
    router.push('/customers/1');

    window.history.back();
    await arrivesAt('/customers');
    await settle();

    expect(address()).toBe('/customers');
    expect(last).not.toHaveBeenCalled();
  });

  it.each([
    [
      'throws',
      () => {
        throw new Error('No answer.');
      },
    ],
    ['rejects', () => Promise.reject(new Error('No answer.'))],
  ])('stays on the page when a check %s', async (_name, check) => {
    const consoleError = vi.spyOn(console, 'error').mockReturnValue(undefined);
    undo.push(() => consoleError.mockRestore());
    const router = createHistoryRouter();
    const end = router.onBeforeLeave?.(check);
    undo.push(() => end?.());
    router.push('/customers/1');

    window.history.back();
    await waitFor(() => expect(consoleError).toHaveBeenCalledTimes(1));
    await arrivesAt('/customers/1');
    await settle();

    expect(address()).toBe('/customers/1');
  });

  it('follows the address also when a listener of the host throws', async () => {
    const consoleError = vi.spyOn(console, 'error').mockReturnValue(undefined);
    undo.push(() => consoleError.mockRestore());
    const router = createHistoryRouter();
    undo.push(
      router.subscribe(() => {
        throw new Error('No menu.');
      }),
    );
    const { shown, openCustomer, issues } = openHere({ router });

    expect(await openCustomer(1)).toBe(true);
    expect(consoleError).toHaveBeenCalledWith(new Error('No menu.'));
    expect(shown()).toBe('customer 1');
    window.history.back();

    await waitFor(() => expect(shown()).toBe('customers'));
    expect(issues).toEqual([]);
  });
});

describe('the entries after the page', () => {
  it('are still there after the answer `stay` in a browser with the Navigation API', async () => {
    addNavigation();
    const go = vi.spyOn(window.history, 'go');
    undo.push(() => go.mockRestore());
    const app = openHere();
    await app.openCustomer(1);
    await app.core.parts.routes.navigate('newCustomer', {});
    window.history.back();
    await waitFor(() => expect(app.shown()).toBe('customer 1'));
    app.page.type('name', 'Grace');
    const entries = window.history.length;

    window.history.back();
    await waitFor(() => expect(app.runtime.view.leaveQuestion()).not.toBeNull());
    await arrivesAt('/customers/1');
    app.runtime.view.answerLeave('stay');
    await settle();

    expect(window.history.length).toBe(entries);
    // One move back to the page. A move of 0 entries would load the page again.
    expect(go.mock.calls).toEqual([[1]]);
    app.save();
    window.history.forward();
    await waitFor(() => expect(app.shown()).toBe('newCustomer'));
  });

  it('are found over more than one step', async () => {
    addNavigation();
    const app = openHere();
    await app.core.parts.routes.navigate('newCustomer', {});
    await app.openCustomer(1);
    app.page.type('name', 'Grace');

    window.history.go(-2);
    await waitFor(() => expect(app.runtime.view.leaveQuestion()).not.toBeNull());
    await arrivesAt('/customers/1');
    await settle();
    app.runtime.view.answerLeave('leave');

    await waitFor(() => expect(app.shown()).toBe('customers'));
    expect(address()).toBe('/customers');
  });

  it('are counted from the page when a dialog of the host removes its own one', async () => {
    addNavigation();
    const { runtime, shown } = await openWithTypedName();
    window.history.back();
    await waitFor(() => expect(runtime.view.leaveQuestion()).not.toBeNull());
    await arrivesAt('/customers/1');
    await settle();
    window.history.pushState(null, '', '#dialog');

    runtime.view.answerLeave('leave');
    window.history.back();

    await waitFor(() => expect(shown()).toBe('customers'));
    await new Promise((resolve) => setTimeout(resolve, 250));
    expect(address()).toBe('/customers');
    window.history.back();
    await arrivesAt('/before');
  });

  it('do not come back when another page opens after the answer `leave`', async () => {
    addNavigation();
    const { runtime, shown, save, core } = await openWithTypedName();
    window.history.back();
    await waitFor(() => expect(runtime.view.leaveQuestion()).not.toBeNull());
    await arrivesAt('/customers/1');
    await settle();
    // The router waits, because the dialog of the host can remove its own entry.
    window.history.pushState(null, '', '#dialog');
    runtime.view.answerLeave('leave');
    await new Promise((resolve) => setTimeout(resolve));

    save();
    await core.parts.routes.navigate('newCustomer', {});
    await new Promise((resolve) => setTimeout(resolve, 250));

    expect([shown(), address()]).toEqual(['newCustomer', '/customers/new']);
  });

  it('are the same after a press during the move of the answer `leave`', async () => {
    addNavigation();
    const { runtime, shown } = await openBetweenPages();
    window.history.back();
    await waitFor(() => expect(runtime.view.leaveQuestion()).not.toBeNull());
    await arrivesAt('/customers/1');
    await settle();
    const before = countEntries();
    moveTime = 30;
    runtime.view.answerLeave('leave');
    await new Promise((resolve) => setTimeout(resolve, 5));

    window.history.go(2);
    await waitFor(() => expect(shown()).toBe('customers'));
    await new Promise((resolve) => setTimeout(resolve, 3 * moveTime));

    expect(address()).toBe('/customers');
    expect(countEntries()).toBe(before);
  });

  it('are free again after `stop()` during the move of the answer `leave`', async () => {
    addNavigation();
    const { runtime, shown } = await openWithTypedName();
    window.history.back();
    await waitFor(() => expect(runtime.view.leaveQuestion()).not.toBeNull());
    await arrivesAt('/customers/1');
    await settle();
    moveTime = 20;
    runtime.view.answerLeave('leave');
    await new Promise((resolve) => setTimeout(resolve));
    runtime.stop();
    await arrivesAt('/customers');
    runtime.start();
    expect(shown()).toBe('customers');

    window.history.forward();
    await waitFor(() => expect(shown()).toBe('customer 1'));
    await new Promise((resolve) => setTimeout(resolve, 3 * moveTime));

    expect([shown(), address()]).toEqual(['customer 1', '/customers/1']);
  });

  it('are opened again when an entry of the host removed them', async () => {
    addNavigation();
    const app = openHere();
    await app.openCustomer(1);
    await app.core.parts.routes.navigate('newCustomer', {});
    window.history.back();
    await waitFor(() => expect(app.shown()).toBe('customer 1'));
    app.page.type('name', 'Grace');
    window.history.forward();
    await waitFor(() => expect(app.runtime.view.leaveQuestion()).not.toBeNull());
    await arrivesAt('/customers/1');
    await settle();
    window.history.pushState(null, '', '#dialog');

    app.runtime.view.answerLeave('leave');

    await waitFor(() => expect(app.shown()).toBe('newCustomer'));
    expect(address()).toBe('/customers/new');
  });

  it('are found in an older browser, also behind an older entry of the page', async () => {
    const app = openHere();
    await app.openCustomer(1);
    await app.openList();
    window.history.back();
    await waitFor(() => expect(app.shown()).toBe('customer 1'));
    app.page.type('name', 'Grace');
    window.history.forward();
    await waitFor(() => expect(app.runtime.view.leaveQuestion()).not.toBeNull());
    await arrivesAt('/customers/1');
    await settle();
    // The entries are now the page, the list and the page again.
    window.history.go(-2);
    await settle();

    app.runtime.view.answerLeave('leave');

    await waitFor(() => expect(app.shown()).toBe('customers'));
    expect(address()).toBe('/customers');
    expect(app.runtime.view.leaveQuestion()).toBeNull();
  });

  it('have the page again when the host removed it with an entry of its own', async () => {
    addNavigation();
    const router = createHistoryRouter();
    const app = await openWithTypedName({ router });
    whenAsked(app, () => window.history.pushState(null, '', '#dialog'));

    window.history.back();
    await waitFor(() => expect(app.runtime.view.leaveQuestion()).not.toBeNull());
    await settle();
    expect([address(), window.location.hash]).toEqual(['/customers/1', '']);
    window.history.replaceState(window.history.state, '', '/customers/1?tab=host');
    expect(router.location()).toBe('/customers/1?tab=host');
    window.history.replaceState(window.history.state, '', '/customers/1');

    app.runtime.view.answerLeave('stay');
    const pushState = vi.spyOn(window.history, 'pushState');
    window.history.back();
    await waitFor(() => expect(app.runtime.view.leaveQuestion()).not.toBeNull());
    await arrivesAt('/customers/1');
    await settle();
    // The router knows the new entry of the page, so it adds no other one.
    expect(pushState).not.toHaveBeenCalled();
    pushState.mockRestore();
    app.runtime.view.answerLeave('leave');
    await waitFor(() => expect(app.shown()).toBe('customers'));
    expect(address()).toBe('/customers');
  });

  describe('and a page that waits for the way back', () => {
    /** Goes back with typed text. During the way back, a save ends and the calls follow. */
    async function callsDuringTheWayBack(
      calls: (app: Awaited<ReturnType<typeof openWithTypedName>>) => void,
    ) {
      addNavigation();
      moveTime = 30;
      const app = await openWithTypedName();
      let isCalled = false;
      whenAsked(app, () => {
        setTimeout(() => {
          app.save();
          calls(app);
          isCalled = true;
        });
      });
      window.history.back();
      await waitFor(() => expect(isCalled).toBe(true));
      return app;
    }
    const waitForMoves = () => new Promise((resolve) => setTimeout(resolve, 5 * moveTime));

    it.each(['stop', 'dispose'] as const)('do not open it after `%s()`', async (end) => {
      let isOpen: Promise<boolean> | undefined;
      const app = await callsDuringTheWayBack(({ runtime, core }) => {
        isOpen = core.parts.routes.navigate('newCustomer', {});
        runtime[end]();
        if (end === 'stop') {
          runtime.start();
        }
      });

      expect(await isOpen).toBe(false);
      await waitForMoves();
      expect([app.shown(), address()]).toEqual(['customer 1', '/customers/1']);
    });

    it.each(['before', 'after'])('open it with the answer `leave` %s it', async (order) => {
      const app = await callsDuringTheWayBack(({ runtime, core }) => {
        const calls = [
          () => runtime.view.answerLeave('leave'),
          () => void core.parts.routes.navigate('newCustomer', {}),
        ];
        const [first, second] = order === 'before' ? calls : calls.reverse();
        first();
        setTimeout(second);
      });

      await waitForMoves();
      expect([app.shown(), address()]).toEqual(['newCustomer', '/customers/new']);
    });

    it('open it only after the last way back, when the user leaves the page two times', async () => {
      addNavigation();
      const app = await openBetweenPages();
      moveTime = 60;
      whenAsked(app, () => window.history.forward());
      window.history.forward();
      // The second way back ended the first one, and it is not over.
      await new Promise((resolve) => setTimeout(resolve, 30));
      expect(address()).toBe('/customers');
      app.save();
      void app.core.parts.routes.navigate('newCustomer', {});

      await waitForMoves();
      expect([app.shown(), address()]).toEqual(['newCustomer', '/customers/new']);
    });

    it('open the entry of the answer `leave` when the host removed the page', async () => {
      const app = await callsDuringTheWayBack(({ runtime }) => {
        window.history.pushState(null, '', '#dialog');
        runtime.view.answerLeave('leave');
      });

      await waitForMoves();
      expect([app.shown(), address()]).toEqual(['customers', '/customers']);
    });

    it('have the page one time when another move ends the way back', async () => {
      addNavigation();
      const app = await openBetweenPages();
      moveTime = 30;
      const before = countEntries();
      window.history.forward();
      await waitFor(() => expect(app.runtime.view.leaveQuestion()).not.toBeNull());

      const { traverseTo, currentEntry } = (window as Json).navigation;
      const { committed, finished } = traverseTo(currentEntry.key);
      void Promise.allSettled([committed, finished]);
      await waitForMoves();

      expect(countEntries()).toBe(before);
      expect(app.shown()).toBe('customer 1');
    });

    it('open only the last one of two', async () => {
      const results: Promise<boolean>[] = [];
      const pages: string[] = [];
      await callsDuringTheWayBack(({ runtime, core, shown }) => {
        runtime.view.subscribe(() => pages.push(shown()));
        results.push(core.parts.routes.navigate('customer', { params: { id: 2 } }));
        results.push(core.parts.routes.navigate('newCustomer', {}));
      });

      await waitForMoves();
      expect(await Promise.all(results)).toEqual([false, true]);
      expect(pages).toContain('newCustomer');
      expect(pages).not.toContain('customer 2');
      expect(address()).toBe('/customers/new');
    });

    it('close the question, so `idle()` waits for the page', async () => {
      let idle: Promise<string> | undefined;
      await callsDuringTheWayBack(({ runtime, shown }) => {
        runtime.view.openAddress('/customers/new');
        expect(runtime.view.leaveQuestion()).toBeNull();
        idle = runtime.idle().then(shown);
      });

      expect(await idle).toBe('newCustomer');
    });

    it('do not get the page again after `dispose()` when the host removed it', async () => {
      await callsDuringTheWayBack(({ runtime }) => {
        runtime.dispose();
        window.history.pushState(null, '', '/home');
      });

      await waitForMoves();
      expect(address()).toBe('/home');
    });

    it('open a later page also when the browser refused the entry of the page', async () => {
      const failure = vi.spyOn(console, 'error').mockImplementation(() => undefined);
      const app = await callsDuringTheWayBack(() => {
        window.history.pushState(null, '', '#dialog');
        vi.spyOn(window.history, 'pushState').mockImplementationOnce(() => {
          throw new Error('Too many calls.');
        });
      });
      await waitForMoves();
      expect(failure).toHaveBeenCalledTimes(1);
      failure.mockRestore();

      expect(await app.core.parts.routes.navigate('newCustomer', {})).toBe(true);
      expect(address()).toBe('/customers/new');
    });
  });

  it('are found when the way back to the page takes long', async () => {
    addNavigation();
    moveTime = 300;
    const app = await openWithTypedName();
    whenAsked(app, () => app.runtime.view.answerLeave('leave'));

    window.history.back();
    await vi.waitFor(() => expect(app.shown()).toBe('customers'), { interval: 5, timeout: 3000 });
    await new Promise((resolve) => setTimeout(resolve, 2 * moveTime));

    expect([app.shown(), address()]).toEqual(['customers', '/customers']);
  });

  it('are found when the answer comes before the browser is back at the page', async () => {
    addNavigation();
    const app = await openWithTypedName();
    const answers: string[] = [];
    app.runtime.view.subscribe(() => {
      if (app.runtime.view.leaveQuestion() !== null) {
        answers.push(address());
        app.runtime.view.answerLeave('leave');
      }
    });

    window.history.back();
    await waitFor(() => expect(app.shown()).toBe('customers'));
    await settle();

    expect(answers).toEqual(['/customers']);
    expect(address()).toBe('/customers');
    expect(app.shown()).toBe('customers');
  });
});

describe('the closed tab', () => {
  /** Closes the tab, and gives `true` when the browser asks the user. */
  function closeTab(): boolean {
    const event = new Event('beforeunload', { cancelable: true });
    window.dispatchEvent(event);
    return event.defaultPrevented;
  }
  const unloadListeners = () =>
    addListener.mock.calls.filter(([name]) => name === 'beforeunload').length;

  it('asks only while there are unsaved changes, and has no listener before them', async () => {
    const app = openHere();
    await app.openCustomer(1);
    expect(closeTab()).toBe(false);
    expect(unloadListeners()).toBe(0);

    app.page.type('name', 'Grace');
    expect(unloadListeners()).toBe(1);
    expect(closeTab()).toBe(true);
    app.page.type('name', 'Ada');
    expect(closeTab()).toBe(false);
    app.page.type('name', 'Grace');
    app.save();

    const removed = vi.spyOn(window, 'removeEventListener');
    expect(closeTab()).toBe(false);
    app.page.type('name', 'Mary');
    app.save();
    expect(removed.mock.calls.map(([name]) => name)).toEqual(['beforeunload']);
    removed.mockRestore();
  });

  it('tells an older browser with a value of the event', () => {
    const router = createHistoryRouter() as Required<AppRouter>;
    const end = router.onBeforeUnload(() => true);
    const event = { type: 'beforeunload', preventDefault: vi.fn(), returnValue: undefined };
    const [, listener] = addListener.mock.calls[0];

    (listener as (event: Json) => void)(event);

    expect(event.returnValue).toBe(true);
    end();
  });
});
