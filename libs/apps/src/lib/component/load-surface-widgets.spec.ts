import { preloadFormWidgets } from '@golemui/core';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { handWrittenSurface } from './hand-written-view.spec.utils';
import { loadSurfaceWidgets } from './load-surface-widgets';

/** The loaders of a spec, by widget type. */
type Loaders = Record<string, () => Promise<unknown>>;

/** The layout that core puts around the widgets of a page. */
const ROOT = 'grid';

const widget = (type: string, more: object = {}) => ({
  kind: 'display',
  type,
  uid: type,
  ...more,
});
const layout = (type: string, children: object[]) => ({
  kind: 'layout',
  type,
  uid: type,
  children,
});
const repeater = (path: string, rowLayout: object) => ({
  kind: 'input',
  type: 'repeater',
  uid: path,
  path,
  props: { template: rowLayout },
});

const page = (...form: object[]) => handWrittenSurface(form);

/**
 * Loaders whose code comes at once. Core keeps the code by the function of the loader, so each spec
 * needs new functions.
 */
const loadersOf = (...types: string[]): Loaders =>
  Object.fromEntries(types.map((type) => [type, vi.fn(() => Promise.resolve({ type }))]));

/** A loader whose code comes when the spec says it. */
function slowLoader() {
  let arrive!: () => void;
  const code = new Promise<unknown>((resolve) => {
    arrive = () => resolve({});
  });
  return { loader: vi.fn(() => code), arrive };
}

/** The types whose loader ran, one entry for each call. */
const loadedTypes = (loaders: Loaders) =>
  Object.entries(loaders).flatMap(([type, loader]) => vi.mocked(loader).mock.calls.map(() => type));

/** Lets each promise that is settled call its listeners. No time passes. */
const settle = () => vi.advanceTimersByTimeAsync(0);

beforeEach(() => {
  vi.useFakeTimers();
});

afterEach(() => {
  vi.useRealTimers();
});

describe('the types that loadSurfaceWidgets loads', () => {
  it.each([
    {
      name: 'in a layout inside a layout',
      form: layout('acme-outer', [layout('acme-inner', [widget('acme-badge')])]),
      types: ['acme-outer', 'acme-inner', 'acme-badge'],
    },
    {
      name: 'in a repeater with no row',
      form: repeater('lines', layout('acme-row', [widget('acme-badge')])),
      types: ['repeater', 'acme-row', 'acme-badge'],
    },
    {
      name: 'in a repeater inside a repeater',
      form: repeater(
        'orders',
        layout('acme-row', [
          repeater('orders.items.lines', layout('acme-line', [widget('acme-badge')])),
        ]),
      ),
      types: ['repeater', 'acme-row', 'acme-line', 'acme-badge'],
    },
    {
      name: 'in a hidden widget',
      form: widget('acme-badge', { include: { when: 'false' } }),
      types: ['acme-badge'],
    },
    {
      name: 'in a hidden layout',
      form: { ...layout('acme-outer', [widget('acme-badge')]), include: { when: 'false' } },
      types: ['acme-outer', 'acme-badge'],
    },
  ])('has the ones $name', async ({ form, types }) => {
    const loaders = loadersOf(ROOT, ...types, 'acme-unused');
    const load = loadSurfaceWidgets(page(form), loaders);

    load.whenReady(() => undefined);
    await settle();

    expect(loadedTypes(loaders).sort()).toEqual([ROOT, ...types].sort());
    expect(load.ready).toBe(true);
  });
});

describe('loadSurfaceWidgets before whenReady', () => {
  it('starts no loader and no timer', async () => {
    const loaders = loadersOf(ROOT, 'acme-badge');

    const load = loadSurfaceWidgets(page(widget('acme-badge')), loaders);
    await settle();

    expect(load.ready).toBe(false);
    expect(loadedTypes(loaders)).toEqual([]);
    expect(vi.getTimerCount()).toBe(0);
  });

  it('is ready from the start when all code was preloaded', async () => {
    const loaders = loadersOf(ROOT, 'acme-badge');
    await preloadFormWidgets({ widgetLoaders: loaders });

    const load = loadSurfaceWidgets(page(widget('acme-badge')), loaders);

    expect(load.ready).toBe(true);
    expect(loadedTypes(loaders)).toEqual([ROOT, 'acme-badge']);
  });

  it('is not ready when the code of one type was not preloaded', async () => {
    const preloaded = loadersOf(ROOT, 'acme-badge');
    await preloadFormWidgets({ widgetLoaders: preloaded });

    const load = loadSurfaceWidgets(page(widget('acme-badge'), widget('acme-map')), {
      ...preloaded,
      ...loadersOf('acme-map'),
    });

    expect(load.ready).toBe(false);
  });

  it.each<{ name: string; loaders: Loaders }>([
    { name: 'a type with no loader', loaders: {} },
    { name: 'a type whose loader is undefined', loaders: { 'acme-map': undefined as never } },
  ])('does not wait for $name', async ({ loaders }) => {
    const preloaded = loadersOf(ROOT);
    await preloadFormWidgets({ widgetLoaders: preloaded });

    const load = loadSurfaceWidgets(page(widget('acme-map')), { ...preloaded, ...loaders });

    expect(load.ready).toBe(true);
  });

  it('does not take a function that each object inherits for a loader', async () => {
    const preloaded = loadersOf(ROOT);
    await preloadFormWidgets({ widgetLoaders: preloaded });

    const load = loadSurfaceWidgets(page(widget('constructor', { uid: 'badge' })), preloaded);

    expect(load.ready).toBe(true);
  });
});

describe('whenReady', () => {
  it('calls the listener one time when all code is there, and leaves no timer', async () => {
    const slow = slowLoader();
    const loaders = { ...loadersOf(ROOT), 'acme-map': slow.loader };
    const load = loadSurfaceWidgets(page(widget('acme-map')), loaders);
    const readyInListener: boolean[] = [];

    load.whenReady(() => readyInListener.push(load.ready));
    await settle();
    expect(readyInListener).toEqual([]);
    expect(load.ready).toBe(false);

    slow.arrive();
    await settle();

    expect(readyInListener).toEqual([true]);
    expect(vi.getTimerCount()).toBe(0);
  });

  it('calls the listener at once when all code was there from the start', async () => {
    const loaders = loadersOf(ROOT);
    await preloadFormWidgets({ widgetLoaders: loaders });
    const load = loadSurfaceWidgets(page(), loaders);
    const listener = vi.fn();

    const endWait = load.whenReady(listener);

    expect(listener).toHaveBeenCalledTimes(1);
    expect(loadedTypes(loaders)).toEqual([ROOT]);
    expect(vi.getTimerCount()).toBe(0);
    expect(endWait).not.toThrow();
  });

  it.each([
    { name: 'rejects', fail: () => Promise.reject(new Error('The server is away.')) },
    {
      name: 'throws',
      fail: () => {
        throw new Error('The server is away.');
      },
    },
  ])('waits for the other code when one loader $name', async ({ fail }) => {
    const slow = slowLoader();
    const loaders = { ...loadersOf(ROOT), 'acme-broken': vi.fn(fail), 'acme-map': slow.loader };
    const load = loadSurfaceWidgets(page(widget('acme-broken'), widget('acme-map')), loaders);
    const listener = vi.fn();

    load.whenReady(listener);
    await settle();
    expect(loadedTypes(loaders).sort()).toEqual(['acme-broken', 'acme-map', ROOT]);
    expect(listener).not.toHaveBeenCalled();

    slow.arrive();
    await settle();

    expect(listener).toHaveBeenCalledTimes(1);
    expect(load.ready).toBe(true);
    expect(vi.getTimerCount()).toBe(0);
  });

  it('is ready after two seconds, and code that comes later calls no listener', async () => {
    const slow = slowLoader();
    const loaders = { ...loadersOf(ROOT), 'acme-map': slow.loader };
    const load = loadSurfaceWidgets(page(widget('acme-map')), loaders);
    const listener = vi.fn();
    load.whenReady(listener);

    await vi.advanceTimersByTimeAsync(1999);
    expect(load.ready).toBe(false);
    expect(listener).not.toHaveBeenCalled();

    await vi.advanceTimersByTimeAsync(1);
    expect(load.ready).toBe(true);
    expect(listener).toHaveBeenCalledTimes(1);

    slow.arrive();
    await settle();
    expect(listener).toHaveBeenCalledTimes(1);
  });

  it('stays ready after two seconds, and starts no loader and no timer again', async () => {
    const loaders = { ...loadersOf(ROOT), 'acme-map': slowLoader().loader };
    const load = loadSurfaceWidgets(page(widget('acme-map')), loaders);
    load.whenReady(() => undefined);
    await vi.advanceTimersByTimeAsync(2000);
    const listener = vi.fn();

    load.whenReady(listener);

    expect(listener).toHaveBeenCalledTimes(1);
    expect(loadedTypes(loaders)).toEqual([ROOT, 'acme-map']);
    expect(vi.getTimerCount()).toBe(0);
  });
});

describe('the second load of one page', () => {
  it('is ready from the start after the wait of the first one, also when code is missing', async () => {
    const surface = page(widget('acme-map'));
    const loaders = { ...loadersOf(ROOT), 'acme-map': slowLoader().loader };
    loadSurfaceWidgets(surface, loaders).whenReady(() => undefined);
    await vi.advanceTimersByTimeAsync(2000);

    const again = loadSurfaceWidgets({ ...surface, key: `${surface.key}:again` }, loaders);

    expect(again.ready).toBe(true);
    expect(loadSurfaceWidgets(page(widget('acme-map')), loaders).ready).toBe(false);
  });

  it('waits when the wait of the first one did not end', async () => {
    const surface = page(widget('acme-map'));
    const loaders = { ...loadersOf(ROOT), 'acme-map': slowLoader().loader };
    loadSurfaceWidgets(surface, loaders).whenReady(() => undefined)();
    await vi.advanceTimersByTimeAsync(2000);

    expect(loadSurfaceWidgets(surface, loaders).ready).toBe(false);
  });
});

describe('the end of a wait', () => {
  it('leaves no timer, and the listener gets no call', async () => {
    const slow = slowLoader();
    const loaders = { ...loadersOf(ROOT), 'acme-map': slow.loader };
    const load = loadSurfaceWidgets(page(widget('acme-map')), loaders);
    const listener = vi.fn();
    const endWait = load.whenReady(listener);

    endWait();

    expect(vi.getTimerCount()).toBe(0);
    slow.arrive();
    await vi.advanceTimersByTimeAsync(2000);
    expect(listener).not.toHaveBeenCalled();
    expect(load.ready).toBe(false);
  });

  // React in its strict mode runs an effect, its end and the effect again.
  it('lets a second wait start at once, with one call of each loader', async () => {
    const slow = slowLoader();
    const loaders = { ...loadersOf(ROOT), 'acme-map': slow.loader };
    const load = loadSurfaceWidgets(page(widget('acme-map')), loaders);
    const firstListener = vi.fn();
    const secondListener = vi.fn();

    const endFirstWait = load.whenReady(firstListener);
    endFirstWait();
    load.whenReady(secondListener);
    endFirstWait();
    slow.arrive();
    await settle();

    expect(firstListener).not.toHaveBeenCalled();
    expect(secondListener).toHaveBeenCalledTimes(1);
    expect(load.ready).toBe(true);
    expect(loadedTypes(loaders)).toEqual([ROOT, 'acme-map']);
    expect(vi.getTimerCount()).toBe(0);
  });

  it('lets a second wait end at once when the code came between the two', async () => {
    const loaders = loadersOf(ROOT, 'acme-map');
    const load = loadSurfaceWidgets(page(widget('acme-map')), loaders);
    load.whenReady(() => undefined)();
    await settle();
    const listener = vi.fn();

    load.whenReady(listener);

    expect(listener).toHaveBeenCalledTimes(1);
    expect(load.ready).toBe(true);
    expect(vi.getTimerCount()).toBe(0);
  });
});
