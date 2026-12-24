import { describe, expect, it, vi } from 'vitest';
import { runApp } from '../testing/run-app.js';
import { text } from '../testing/widgets.js';
import { createHistoryRouter, createMemoryRouter } from './routers.js';

describe('createMemoryRouter', () => {
  it('starts with the address of the host, and with none at the root', () => {
    expect(createMemoryRouter('/customers/42?tab=orders').location()).toBe(
      '/customers/42?tab=orders',
    );
    expect(createMemoryRouter().location()).toBe('/');
  });

  it('calls no listener that another one ended during the same address', () => {
    const router = createMemoryRouter();
    const last = vi.fn();
    let endLast: () => void = () => undefined;
    router.subscribe(() => endLast());
    endLast = router.subscribe(last);

    router.push('/a');

    expect(last).not.toHaveBeenCalled();
  });

  it('calls each listener after a new address, until it ends', () => {
    const router = createMemoryRouter();
    const seen: string[] = [];
    const listener = vi.fn(() => seen.push(router.location()));
    const endFirst = router.subscribe(listener);
    // The same function two times gives two calls, and one end ends one of them.
    router.subscribe(listener);

    router.push('/a');
    endFirst();
    router.push('/b', { replace: true });

    expect(seen).toEqual(['/a', '/a', '/b']);
  });
});

describe('the query of the first address', () => {
  it.each([
    ['/?next=/orders?status=open', { next: '/orders?status=open' }],
    ['/?q=why?&tab=2', { q: 'why?', tab: '2' }],
    ['/?', {}],
    ['/', {}],
  ])('of %s has each value', (address, query) => {
    const home = { path: '/', body: [text('a', '')] };
    const document = { formatVersion: 1, start: 'pages.home', pages: { home } };

    const { core } = runApp(document, { options: { router: createMemoryRouter(address) } });

    expect(core.getState().route).toEqual({ page: 'home', params: {}, query });
  });
});

describe('the routes of this version', () => {
  const page = (path: string) => ({ path, body: [text('a', '{{ $route.query.sort }}')] });
  const document = {
    formatVersion: 1,
    start: 'pages.home',
    pages: { home: page('/'), orders: page('/orders') },
  };

  it('opens the page of the step `navigate` with its params and its query as texts', async () => {
    const { core, page: shown, issues } = runApp(document);
    const { key } = shown.view();

    const isOpen = await core.parts.routes.navigate('orders', {
      params: { id: 7 },
      query: { sort: true },
    });

    expect(isOpen).toBe(true);
    expect(core.getState().route).toEqual({
      page: 'orders',
      params: { id: '7' },
      query: { sort: 'true' },
    });
    expect(shown.view()).toMatchObject({ id: 'orders', focusHeading: true });
    expect(shown.view().key).toMatch(/^orders:\d+$/);
    expect(shown.view().key).not.toBe(key);
    expect(shown.widget('a').props.value).toBe('true');
    expect(issues).toEqual([]);
  });

  it('opens no page before `start()`, and follows no address', async () => {
    const { core, runtime, page: shown } = runApp(document, { start: false });

    expect(await core.parts.routes.navigate('orders', {})).toBe(false);
    expect(runtime.view.openAddress('/orders')).toBe(false);
    expect(shown.view().id).toBe('home');
  });
});

describe('createHistoryRouter', () => {
  it('says that this version has no code for it', () => {
    expect(() => createHistoryRouter()).toThrow(
      new Error(
        'createHistoryRouter does not work in this version of @golemui/apps. Use ' +
          'createMemoryRouter, or write an AppRouter for the router of your framework.',
      ),
    );
  });
});
