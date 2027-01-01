import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { AppDocument, AppPage, AppSource } from '../../format/app-document.js';
import type { JsonObject, JsonValue } from '../../format/json-value.js';
import { AppDocumentError } from '../app-document-error.js';
import { tooManyRowsHealthCode } from '../app-health-codes.js';
import { routesApp } from '../fixtures/routes-app.js';
import { sourcesApp } from '../fixtures/sources-app.js';
import type { Cause, RuntimeCore, SourceState, StepFailure } from '../runtime-core.js';
import { MOST_ROUNDS, MOST_WIDGETS } from '../runtime-limits.js';
import { WHERE_CAUSE_IS, WHERE_PLACES_ARE } from '../secrets/cause-of-expression.js';
import {
  lateAnswer,
  refusal,
  runApp,
  type RunAppSetup,
  type TestAnswer,
  type TestApp,
} from '../testing/run-app.js';
import { input, type Json, repeater, text } from '../testing/widgets.js';

const REQUESTS = {
  'orders.list': { readOnly: true },
  'orders.get': { readOnly: true },
  'stock.list': { readOnly: true },
  'orders.add': { invalidates: ['orders.list'] },
};
const ORDERS = { request: 'requests.orders.list', auto: true } as const;
const CLICK: Cause = { caller: 'user', by: 'click' };
const NEVER: TestAnswer = () => new Promise(() => undefined);

/** Starts the app of the orders. */
function runOrders(
  answers: { [requestId: string]: readonly TestAnswer[] } = {},
  { document = sourcesApp(), ...setup }: RunAppSetup & { document?: AppDocument } = {},
): TestApp {
  return runApp(document, { ...setup, answers, requests: { ...REQUESTS, ...setup.requests } });
}

/** Opens a page, as the step `navigate` does. */
function openPage(core: RuntimeCore, id: string, params: { [name: string]: string } = {}): void {
  core.update((state) => ({
    ...state,
    page: { key: core.newSurfaceKey(id), id },
    route: { page: id, params, query: {} },
  }));
}

function openDialog(core: RuntimeCore, id: string): void {
  core.update((state) => ({
    ...state,
    dialog: { key: core.newSurfaceKey(id), id, context: {}, opener: state.page } as Json,
  }));
}

function setApp(core: RuntimeCore, app: JsonObject): void {
  core.update((state) => ({ ...state, app: { ...state.app, ...app } }));
}

/** Changes the sources of the document, as a change of an agent does. */
function changeSources(core: RuntimeCore, sources: { [id: string]: AppSource }): void {
  core.update((state) => ({ ...state, document: { ...state.document, sources } }));
}

/** Removes a source and its use from the document. */
function removeSource(core: RuntimeCore, id: string): void {
  const { document } = core.getState();
  const { [id]: _removed, ...sources } = document.sources ?? {};
  const { orders } = document.pages;
  const uses = orders.uses?.filter((reference) => reference !== `sources.${id}`);
  core.update((state) => ({
    ...state,
    document: { ...document, sources, pages: { ...document.pages, orders: { ...orders, uses } } },
  }));
}

function recordOf({ core }: TestApp, id: string): SourceState | undefined {
  return core.getState().sources[id];
}

function requestsOf({ calls }: TestApp): string[] {
  return calls.map(({ request }) => request);
}

function argsOf({ calls }: TestApp): JsonObject[] {
  return calls.map(({ args }) => args);
}

function fail(): never {
  throw new Error('no access');
}

/** Ends after every promise that can end now. Unlike `idle()`, it does not wait for a load. */
function afterAllPromises(): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve));
}

/** Says how a promise ended, without waiting for it. */
async function endOf(promise: Promise<unknown>): Promise<string> {
  const ended = promise.then(
    () => 'resolved',
    (reason: { code: string }) => `rejected ${reason.code}`,
  );
  return Promise.race([ended, afterAllPromises().then(() => 'waiting')]);
}

describe('createSources', () => {
  beforeEach(() => {
    vi.spyOn(console, 'error').mockImplementation(() => undefined);
  });
  afterEach(() => {
    vi.restoreAllMocks();
  });

  describe('the load of a page', () => {
    it('sends the computed args, and the page shows the status and then the rows', async () => {
      const app = runOrders({ 'orders.list': [[{ id: 1 }]] });

      expect(app.page.widget('status').props.value).toBe('loading');
      expect(app.calls).toEqual([
        {
          request: 'orders.list',
          args: { status: 'open' },
          context: { caller: 'user', userGesture: false, signal: expect.any(AbortSignal) },
        },
      ]);

      await app.runtime.idle();

      expect(app.page.widget('status').props.value).toBe('ready');
      expect(app.page.widget('rows').props.value).toEqual([{ id: 1 }]);
      expect(app.issues).toEqual([]);
    });

    it('does not load a source with no `auto`', async () => {
      const app = runOrders({ 'orders.list': [[]] });
      await app.runtime.idle();

      expect(requestsOf(app)).toEqual(['orders.list']);
      expect(recordOf(app, 'stock')).toBeUndefined();
    });

    it('calls no function of the host for the args of a source that no step loads', async () => {
      const document = sourcesApp();
      document.sources = {
        ...document.sources,
        stock: { request: 'requests.stock.list', args: { of: '{{ $fn.need($app.filter) }}' } },
      };
      const need = vi.fn((value: unknown) => value);
      const app = runOrders(
        { 'orders.list': [[], []], 'stock.list': [[1]] },
        { document, options: { functions: { need } } },
      );
      setApp(app.core, { filter: 'all' });
      expect(need).not.toHaveBeenCalled();

      await app.core.parts.sources.reload('stock', CLICK);
      expect(argsOf(app).at(-1)).toEqual({ of: 'all' });

      setApp(app.core, { filter: 'open' });
      expect(recordOf(app, 'stock')).toBeUndefined();
    });

    it('calls no function of the host before the first `start()`', async () => {
      const document = sourcesApp();
      document.sources = {
        ...document.sources,
        orders: { request: 'requests.orders.list', auto: true, args: { day: '{{ $fn.today() }}' } },
      };
      const today = vi.fn(() => 'Monday');
      const app = runOrders(
        { 'orders.list': [[]] },
        { document, start: false, options: { functions: { today } } },
      );
      setApp(app.core, { filter: 'all' });
      app.runtime.refresh(['orders.list']);

      expect(today).not.toHaveBeenCalled();
      expect(app.calls).toEqual([]);
      expect(app.core.getState().sources).toEqual({});

      app.runtime.start();
      await app.runtime.idle();

      expect(today).toHaveBeenCalledTimes(1);
      expect(argsOf(app)).toEqual([{ day: 'Monday' }]);
    });

    it('loads a source of the page and of its dialog one time', async () => {
      const document = {
        ...sourcesApp(),
        dialogs: { pick: { uses: ['sources.orders', 'sources.order'], body: [input('a')] } },
      } as AppDocument;
      const app = runOrders({ 'orders.list': [[]], 'orders.get': [{ id: 1 }] }, { document });
      await app.runtime.idle();

      openDialog(app.core, 'pick');
      await app.runtime.idle();

      expect(requestsOf(app)).toEqual(['orders.list', 'orders.get']);
    });
  });

  describe('the key of an answer', () => {
    it('removes the old rows at once when an arg changes', async () => {
      const second = lateAnswer();
      const app = runOrders({ 'orders.list': [[{ id: 1 }], second.answer] });
      await app.runtime.idle();

      setApp(app.core, { filter: 'all' });

      expect(recordOf(app, 'orders')).toEqual({ status: 'loading' });
      expect(app.page.widget('rows').props.value).toBeUndefined();

      second.give([{ id: 2 }]);
      await app.runtime.idle();
      expect(recordOf(app, 'orders')).toEqual({ status: 'ready', data: [{ id: 2 }] });
      expect(argsOf(app)).toEqual([{ status: 'open' }, { status: 'all' }]);
    });

    it('removes the old rows also when the new args are refused', async () => {
      const args = { type: 'object', properties: { status: { type: 'string' } } };
      const app = runOrders(
        { 'orders.list': [[{ id: 1 }]] },
        { requests: { 'orders.list': { readOnly: true, args } } },
      );
      await app.runtime.idle();

      setApp(app.core, { filter: 7 });
      await app.runtime.idle();

      expect(recordOf(app, 'orders')).toEqual({
        status: 'error',
        error: { message: 'The args do not fit the request: "status" has a wrong value.' },
      });
      expect(app.calls).toHaveLength(1);
    });

    it('aborts the load of the old args, and its late answer changes nothing', async () => {
      const first = lateAnswer();
      const app = runOrders({ 'orders.list': [first.answer, [{ id: 2 }]] });

      setApp(app.core, { filter: 'all' });
      expect(app.calls.map(({ context }) => context.signal.aborted)).toEqual([true, false]);
      await app.runtime.idle();
      first.give([{ id: 1 }]);
      await afterAllPromises();

      expect(recordOf(app, 'orders')).toEqual({ status: 'ready', data: [{ id: 2 }] });
      expect(app.issues).toEqual([]);
      expect(console.error).not.toHaveBeenCalled();
    });

    it('removes the rows of a source with no `auto`, and loads no new ones', async () => {
      const document = sourcesApp();
      document.sources = {
        ...document.sources,
        stock: { request: 'requests.stock.list', args: { status: '{{ $app.filter }}' } },
      };
      const app = runOrders({ 'orders.list': [[], []], 'stock.list': [[1]] }, { document });
      await app.core.parts.sources.reload('stock', CLICK);

      setApp(app.core, { filter: 'all' });
      await app.runtime.idle();

      expect(recordOf(app, 'stock')).toBeUndefined();
      expect(requestsOf(app).filter((id) => id === 'stock.list')).toHaveLength(1);
    });

    it('needs a new answer for a draft whose source got other args on another page', async () => {
      const document = sourcesApp() as Json;
      document.sources.stock.args = { status: '{{ $app.filter }}' };
      document.pages.edit = {
        path: '/edit',
        draft: { from: 'sources.stock' },
        body: [input('name')],
      };
      const app = runOrders(
        { 'orders.list': [[], []], 'stock.list': [{ name: 'Pens' }, { name: 'Ink' }] },
        { document },
      );
      await app.core.parts.sources.reload('stock', CLICK);
      setApp(app.core, { filter: 'all' });

      openPage(app.core, 'edit');
      await app.runtime.idle();

      expect(recordOf(app, 'stock')).toEqual({ status: 'ready', data: { name: 'Ink' } });
    });

    it('is the same for args in another order and for a change that no arg reads', async () => {
      const document = sourcesApp();
      document.sources = {
        ...document.sources,
        orders: { ...ORDERS, args: { status: '{{ $app.filter }}', page: 1 } },
      };
      const app = runOrders({ 'orders.list': [[]] }, { document });
      setApp(app.core, { filter: 'open', other: 1 });
      await app.runtime.idle();
      const record = recordOf(app, 'orders');

      setApp(app.core, { other: 2 });
      changeSources(app.core, {
        ...app.core.getState().document.sources,
        orders: { args: { page: 1, status: 'open' }, auto: true, request: 'requests.orders.list' },
      });
      await app.runtime.idle();

      expect(app.calls).toHaveLength(1);
      expect(recordOf(app, 'orders')).toBe(record);
    });

    it('removes the record of a page that opens with another param', async () => {
      const second = lateAnswer();
      const app = runOrders({
        'orders.list': [[]],
        'orders.get': [{ id: 1, title: 'Pens', cost: 7 }, second.answer],
      });
      openPage(app.core, 'order', { id: '1' });
      await app.runtime.idle();
      expect(recordOf(app, 'order')).toEqual({ status: 'ready', data: { id: 1, title: 'Pens' } });

      openPage(app.core, 'order', { id: '2' });

      expect(recordOf(app, 'order')).toEqual({ status: 'loading' });
      expect(app.calls[2].args).toEqual({ id: '2' });
    });

    it('does not change when a function of the host gives a new value at each call', async () => {
      const document = sourcesApp();
      document.sources = {
        ...document.sources,
        orders: { request: 'requests.orders.list', auto: true, args: { at: '{{ $fn.next() }}' } },
      };
      let lastValue = 0;
      const next = () => ++lastValue;
      const app = runOrders(
        { 'orders.list': [[]] },
        { document, options: { functions: { next } } },
      );
      await app.runtime.idle();
      const { sources } = app.core.parts;

      expect(sources.recordsFor(app.core.getState())).toBe(app.core.getState().sources);
      sources.loadWhatIsNeeded();
      sources.loadWhatIsNeeded();
      app.page.type('search', 'pens');
      await app.runtime.idle();

      expect(argsOf(app)).toEqual([{ at: 1 }]);
    });
  });

  describe('the status', () => {
    it('keeps the old rows after a failed load, and gives the page the error', async () => {
      const reason = { message: 'Server is down', code: 'down' };
      const app = runOrders({ 'orders.list': [[{ id: 1 }], refusal(reason)] });
      await app.runtime.idle();

      app.runtime.refresh(['orders.list']);
      expect(recordOf(app, 'orders')).toEqual({ status: 'loading', data: [{ id: 1 }] });
      await app.runtime.idle();

      expect(recordOf(app, 'orders')).toEqual({
        status: 'error',
        data: [{ id: 1 }],
        error: reason,
      });
      expect(app.page.widget('problem').props.value).toBe('Server is down');
    });

    it('gives an issue for a failed load that has no text of the host', async () => {
      const app = runOrders({ 'orders.list': [new Error('secret')] });
      await app.runtime.idle();

      expect(app.issues).toEqual([
        {
          code: 'REQUEST_FAILED',
          severity: 'error',
          message:
            'The source "orders" did not load with the request "orders.list". The code of the ' +
            'host threw or rejected. The cause is in the console.',
          path: '/sources/orders',
        },
      ]);
      expect(console.error).toHaveBeenCalledWith(new Error('secret'));
    });

    it('loads no second time after an error, until the page opens again', async () => {
      const app = runOrders({ 'orders.list': [new Error('No'), []], 'orders.get': [NEVER] });
      await app.runtime.idle();
      setApp(app.core, { other: 1 });
      app.page.type('search', 'pens');
      await app.runtime.idle();
      expect(app.calls).toHaveLength(1);

      openPage(app.core, 'order', { id: '1' });
      openPage(app.core, 'orders');
      await app.runtime.idle();

      expect(requestsOf(app)).toEqual(['orders.list', 'orders.get', 'orders.list']);
      expect(recordOf(app, 'orders')).toEqual({ status: 'ready', data: [] });
    });

    it('gives an error for an answer that is no JSON', async () => {
      const app = runOrders({ 'orders.list': [() => ({ save: () => undefined })] });
      await app.runtime.idle();

      expect(recordOf(app, 'orders')?.status).toBe('error');
      expect(app.issues).toMatchObject([
        { code: 'INVALID_REQUEST_RESULT', path: '/sources/orders' },
      ]);
    });

    it('is `ready` with no data for a request with no answer', async () => {
      const app = runOrders({ 'orders.list': [undefined] });
      await app.runtime.idle();

      expect(recordOf(app, 'orders')).toEqual({ status: 'ready' });
      expect(app.issues).toEqual([]);
    });

    it('is `loading` again at the next visit after a request with no answer', async () => {
      const app = runOrders({ 'orders.list': [undefined, [{ id: 1 }]], 'orders.get': [{}] });
      await app.runtime.idle();
      openPage(app.core, 'order', { id: '1' });
      openPage(app.core, 'orders');
      expect(recordOf(app, 'orders')).toEqual({ status: 'loading' });
      await app.runtime.idle();

      expect(recordOf(app, 'orders')).toEqual({ status: 'ready', data: [{ id: 1 }] });
    });

    it('of one source changes while the other sources of the page stay', async () => {
      const app = runOrders({ 'orders.list': [[], NEVER], 'stock.list': [[1]] });
      await app.core.parts.sources.reload('stock', CLICK);
      const stock = recordOf(app, 'stock');

      app.runtime.refresh(['orders.list']);

      expect(app.core.getState().sources).toEqual({
        orders: { status: 'loading', data: [] },
        stock: { status: 'ready', data: [1] },
      });
      expect(recordOf(app, 'stock')).toBe(stock);
    });

    it('keeps the object of the data while the answer is the same one', async () => {
      const second = lateAnswer();
      const app = runOrders({ 'orders.list': [[{ id: 1 }], second.answer] });
      await app.runtime.idle();
      const data = recordOf(app, 'orders')?.data;

      app.runtime.refresh(['orders.list']);
      expect(recordOf(app, 'orders')?.data).toBe(data);
      second.refuse(new Error('No'));
      await app.runtime.idle();

      expect(recordOf(app, 'orders')?.data).toBe(data);
    });
  });

  describe('the args', () => {
    /** An app whose source `orders` has these args. */
    function runWithArgs(
      args: { [name: string]: JsonValue },
      { app = {}, ...setup }: RunAppSetup & { app?: JsonObject } = {},
    ): TestApp {
      const document = sourcesApp();
      document.app = { ...document.app, ...app };
      document.sources = {
        ...document.sources,
        orders: { request: 'requests.orders.list', auto: true, args },
      };
      return runOrders({ 'orders.list': [[], []] }, { ...setup, document });
    }

    it('leave out a value that is `undefined`', () => {
      const app = runWithArgs({ status: '{{ $route.query.status }}', page: 1 });

      expect(argsOf(app)).toEqual([{ page: 1 }]);
    });

    it('give a text with braces to the host as the user typed it', () => {
      const app = runWithArgs({ status: '{{ $app.filter }}' });
      setApp(app.core, { filter: '{{ $app.other }}' });

      expect(argsOf(app)).toEqual([{ status: 'open' }, { status: '{{ $app.other }}' }]);
    });

    it('give one issue with no value for a fault that stays', async () => {
      const args = { type: 'object', properties: { status: { type: 'integer' } } };
      const requests = { 'orders.list': { readOnly: true, args } };
      const app = runWithArgs({ status: '{{ $app.filter }}' }, { requests });
      await app.runtime.idle();
      setApp(app.core, { other: 1 });
      await app.runtime.idle();

      expect(app.calls).toEqual([]);
      expect(app.issues).toEqual([
        {
          code: 'INVALID_REQUEST_ARGS',
          severity: 'error',
          message:
            'The source "orders" did not load with the request "orders.list". The args do not fit ' +
            'the request: "status" has a wrong value.',
          path: '/sources/orders',
        },
      ]);
    });

    it('over a limit keep the code of the limit, and args that are no JSON have words', async () => {
      const tooLarge = runWithArgs(
        { rows: '{{ $app.rows }}' },
        { app: { rows: [1, 2, 3, 4, 5, 6] }, options: { limits: { valuePlaces: 5 } } },
      );
      const noJson = runWithArgs(
        { count: '{{ $fn.count() }}' },
        { options: { functions: { count: () => Number.NaN } } },
      );
      await Promise.all([tooLarge.runtime.idle(), noJson.runtime.idle()]);

      expect(tooLarge.issues.map(({ code }) => code)).toEqual(['VALUE_TOO_LARGE']);
      expect(recordOf(noJson, 'orders')).toEqual({
        status: 'error',
        error: { message: 'The args are no JSON: "count" has the number NaN.' },
      });
      expect(noJson.issues.map(({ message }) => message)).toEqual([
        'The source "orders" did not load with the request "orders.list". The args are no JSON: ' +
          `"count" has the number NaN. ${WHERE_PLACES_ARE}`,
      ]);
      expect(console.error).not.toHaveBeenCalled();
    });

    it('have the reason of now when they fail again with the same code', async () => {
      const count = (filter: string) => {
        if (filter === 'open') {
          throw new Error('secret');
        }
        return Number.NaN;
      };
      const app = runWithArgs(
        { count: '{{ $fn.count($app.filter) }}' },
        { options: { functions: { count } } },
      );
      await app.runtime.idle();
      setApp(app.core, { filter: 'all' });

      app.runtime.refresh(['orders.list']);
      await app.runtime.idle();

      expect(app.issues.map(({ message }) => message)).toEqual([
        expect.stringContaining('The args cannot be computed.'),
        expect.stringContaining('The args are no JSON: "count" has the number NaN.'),
      ]);
    });

    it('give one issue when they cannot be computed, and the next correct args load', async () => {
      const check = (value: unknown) => {
        if (value !== 'all') {
          throw new Error('secret');
        }
        return value;
      };
      const app = runWithArgs(
        { status: '{{ $fn.check($app.filter) }}' },
        { options: { functions: { check } } },
      );
      await app.runtime.idle();
      setApp(app.core, { filter: 'closed' });
      await app.runtime.idle();

      expect(app.calls).toEqual([]);
      expect(recordOf(app, 'orders')?.status).toBe('error');
      expect(app.issues).toHaveLength(1);
      expect(app.issues[0]).toMatchObject({
        code: 'INVALID_REQUEST_ARGS',
        message: expect.stringContaining(`The args cannot be computed. ${WHERE_CAUSE_IS}`),
      });
      expect(recordOf(app, 'orders')?.error).toEqual({ message: 'The args cannot be computed.' });
      expect(console.error).not.toHaveBeenCalled();

      setApp(app.core, { filter: 'all' });
      await app.runtime.idle();
      expect(recordOf(app, 'orders')).toEqual({ status: 'ready', data: [] });
    });
  });

  describe('the limit of the work for all args together', () => {
    const FEW = [1, 2, 3];
    const MANY = Array.from({ length: 440 }, (_, index) => index);
    const TOO_LARGE = { status: 'error', error: { message: 'An expression needs too much work.' } };

    /** Starts a page with 40 sources. Each one compares each number with each other number. */
    function runManySources(rows: number[]) {
      const ids = Array.from({ length: 40 }, (_, index) => `source${index}`);
      const count =
        '{{ $app.rows.map(a => $app.rows.filter(b => $fn.isLess(a, b)).length).length + $app.more }}';
      const document = sourcesApp();
      document.app = { rows, more: 0 };
      document.sources = Object.fromEntries(ids.map((id) => [id, { ...ORDERS, args: { count } }]));
      document.pages = {
        orders: {
          path: '/orders',
          uses: ids.map((id) => `sources.${id}` as const),
          body: [input('search')],
        },
      };
      document.handlers = {};
      const isLess = vi.fn((first: number, second: number) => first < second);
      const app = runApp(document, {
        answers: { 'orders.list': Array.from({ length: 200 }, () => []) },
        requests: { 'orders.list': { readOnly: true } },
        options: { functions: { isLess } },
      });
      const records = () => ids.map((id) => recordOf(app, id));
      return { app, isLess, records };
    }

    it('stops the work of 40 sources, and one issue names the first one that failed', async () => {
      const { app, isLess, records } = runManySources(MANY);
      await app.runtime.idle();
      const loadedCount = app.calls.length;

      expect(isLess.mock.calls.length).toBeLessThan(1_000_000);
      expect(loadedCount).toBeGreaterThan(0);
      expect(records().slice(0, loadedCount)).toEqual(
        Array(loadedCount).fill({ status: 'ready', data: [] }),
      );
      expect(records().slice(loadedCount)).toEqual(Array(40 - loadedCount).fill(TOO_LARGE));
      expect(app.issues).toEqual([
        {
          code: 'COMPUTATION_TOO_LARGE',
          severity: 'error',
          message:
            `The source "source${loadedCount}" did not load with the request "orders.list". An ` +
            `expression needs too much work. ${WHERE_CAUSE_IS} The args of all sources that the app ` +
            'computes together share one limit, so each later source can have the same error, with ' +
            'no issue of its own.',
          path: `/sources/source${loadedCount}`,
        },
      ]);
    });

    it('removes the old rows, and the next change starts with a new limit', async () => {
      const { app, isLess, records } = runManySources(FEW);
      await app.runtime.idle();
      expect(records()).toEqual(Array(40).fill({ status: 'ready', data: [] }));

      isLess.mockClear();
      setApp(app.core, { rows: MANY });
      await app.runtime.idle();
      expect(isLess.mock.calls.length).toBeLessThan(1_000_000);
      expect(records().at(-1)).toEqual(TOO_LARGE);

      setApp(app.core, { rows: FEW, more: 1 });
      await app.runtime.idle();
      expect(records()).toEqual(Array(40).fill({ status: 'ready', data: [] }));
      expect(app.issues).toHaveLength(1);
    });
  });

  describe('a page that closes', () => {
    it('aborts its load, and the late answer changes nothing', async () => {
      const first = lateAnswer();
      const app = runOrders({ 'orders.list': [first.answer, [{ id: 2 }]], 'orders.get': [NEVER] });

      openPage(app.core, 'order', { id: '1' });
      expect(app.calls[0].context.signal.aborted).toBe(true);
      expect(recordOf(app, 'orders')).toBeUndefined();
      first.give([{ id: 1 }]);
      await afterAllPromises();
      expect(recordOf(app, 'orders')).toBeUndefined();

      openPage(app.core, 'orders');
      await app.runtime.idle();
      expect(recordOf(app, 'orders')).toEqual({ status: 'ready', data: [{ id: 2 }] });
      expect(app.issues).toEqual([]);
    });

    it('keeps its answer, so the next visit shows it with no load', async () => {
      const app = runOrders({ 'orders.list': [[{ id: 1 }]], 'orders.get': [NEVER] });
      await app.runtime.idle();
      const record = recordOf(app, 'orders');

      openPage(app.core, 'order', { id: '1' });
      expect(recordOf(app, 'orders')).toBe(record);
      openPage(app.core, 'orders');

      expect(recordOf(app, 'orders')).toBe(record);
      expect(requestsOf(app)).toEqual(['orders.list', 'orders.get']);
    });

    it('during a second load keeps the old rows, and the next visit loads again', async () => {
      const app = runOrders({
        'orders.list': [[{ id: 1 }], NEVER, [{ id: 3 }]],
        'orders.get': [NEVER],
      });
      await app.runtime.idle();
      app.runtime.refresh(['orders.list']);

      openPage(app.core, 'order', { id: '1' });
      expect(recordOf(app, 'orders')).toEqual({ status: 'ready', data: [{ id: 1 }] });

      openPage(app.core, 'orders');
      expect(recordOf(app, 'orders')).toEqual({ status: 'loading', data: [{ id: 1 }] });
      await app.runtime.idle();
      expect(recordOf(app, 'orders')).toEqual({ status: 'ready', data: [{ id: 3 }] });
    });

    it('during a load after a failed one keeps the error', async () => {
      const app = runOrders({
        'orders.list': [[]],
        'stock.list': [[1], new Error('Server down'), NEVER, NEVER],
        'orders.get': [NEVER],
      });
      const { sources } = app.core.parts;
      await sources.reload('stock', CLICK);
      expect(await endOf(sources.reload('stock', CLICK))).toBe('rejected REQUEST_FAILED');
      const failed = { status: 'error', data: [1], error: { message: 'Server down' } };
      expect(recordOf(app, 'stock')).toEqual(failed);

      void sources.reload('stock', CLICK);
      expect(recordOf(app, 'stock')).toEqual({ status: 'loading', data: [1] });
      openPage(app.core, 'order', { id: '1' });

      expect(recordOf(app, 'stock')).toEqual(failed);
    });

    it('during a load after a good one forgets an older error', async () => {
      const app = runOrders({
        'orders.list': [[]],
        'stock.list': [new Error('Server down'), [1], NEVER],
        'orders.get': [NEVER],
      });
      const { sources } = app.core.parts;
      await endOf(sources.reload('stock', CLICK));
      await sources.reload('stock', CLICK);

      void sources.reload('stock', CLICK);
      openPage(app.core, 'order', { id: '1' });

      expect(recordOf(app, 'stock')).toEqual({ status: 'ready', data: [1] });
    });

    it('after a failed step `reload` loads again at the next visit', async () => {
      const app = runOrders({
        'orders.list': [[{ id: 1 }], new Error('No'), [{ id: 3 }]],
        'orders.get': [NEVER],
      });
      await app.runtime.idle();
      expect(await endOf(app.core.parts.sources.reload('orders', CLICK))).toContain('rejected');

      openPage(app.core, 'order', { id: '1' });
      openPage(app.core, 'orders');
      await app.runtime.idle();

      expect(recordOf(app, 'orders')).toEqual({ status: 'ready', data: [{ id: 3 }] });
    });

    it('does not abort the load when the next page uses the same source', () => {
      const document = sourcesApp();
      document.pages['order'].uses = ['sources.order', 'sources.orders'];
      const app = runOrders({ 'orders.list': [NEVER], 'orders.get': [NEVER] }, { document });

      openPage(app.core, 'order', { id: '1' });

      expect(requestsOf(app)).toEqual(['orders.list', 'orders.get']);
      expect(app.calls[0].context.signal.aborted).toBe(false);
      expect(recordOf(app, 'orders')).toEqual({ status: 'loading' });
    });
  });

  describe('a change of the document', () => {
    it('that removes a source removes its record and aborts its load', async () => {
      const app = runOrders({ 'orders.list': [[{ id: 1 }], NEVER] });
      await app.runtime.idle();
      app.runtime.refresh(['orders.list']);

      removeSource(app.core, 'orders');

      expect(app.core.getState().sources).toEqual({});
      expect(app.calls[1].context.signal.aborted).toBe(true);
    });

    it('that removes a source from `uses` and writes it again loads the source again', async () => {
      const document = sourcesApp();
      document.pages['orders'].body = [input('search')];
      const app = runOrders({ 'orders.list': [NEVER, [{ id: 2 }]] }, { document });
      const setUses = (uses: AppPage['uses']) =>
        app.core.update((state) => {
          const orders = { ...document.pages['orders'], uses };
          return { ...state, document: { ...document, pages: { ...document.pages, orders } } };
        });

      setUses([]);
      expect(app.calls[0].context.signal.aborted).toBe(true);
      setUses(['sources.orders']);
      await app.runtime.idle();

      expect(recordOf(app, 'orders')).toEqual({ status: 'ready', data: [{ id: 2 }] });
    });

    it('that removes a source and writes it again loads it as a new one', async () => {
      const app = runOrders({ 'orders.list': [[{ id: 1 }], [{ id: 2 }]] });
      await app.runtime.idle();
      const { document } = app.core.getState();

      removeSource(app.core, 'orders');
      app.core.update((state) => ({ ...state, document }));
      await app.runtime.idle();

      expect(app.calls).toHaveLength(2);
      expect(recordOf(app, 'orders')).toEqual({ status: 'ready', data: [{ id: 2 }] });
    });

    it('that writes `auto` loads the source of the open page', async () => {
      const app = runOrders({ 'orders.list': [[]], 'stock.list': [[1, 2]] });
      await app.runtime.idle();

      changeSources(app.core, {
        ...app.core.getState().document.sources,
        stock: { request: 'requests.stock.list', auto: true },
      });
      await app.runtime.idle();

      expect(recordOf(app, 'stock')).toEqual({ status: 'ready', data: [1, 2] });
    });

    it('that writes another `pick` loads again', async () => {
      const app = runOrders({ 'orders.list': [[{ id: 1, a: 1 }], [{ id: 1, a: 1 }]] });
      await app.runtime.idle();
      const { sources = {} } = app.core.getState().document;

      changeSources(app.core, { ...sources, orders: { ...sources['orders'], pick: ['id'] } });
      expect(recordOf(app, 'orders')).toEqual({ status: 'loading' });
      await app.runtime.idle();

      expect(recordOf(app, 'orders')?.data).toEqual([{ id: 1 }]);
    });
  });

  describe('the draft of a page', () => {
    function runCustomer(answer: TestAnswer, document: Json = routesApp()): TestApp {
      const app = runApp(document, {
        answers: { 'customers.get': [answer], 'customers.update': [] },
        requests: { 'customers.get': { readOnly: true } },
      });
      openPage(app.core, 'customer', { id: '42' });
      return app;
    }

    it('gets its values from the load, also when `auto` is missing', async () => {
      const document = routesApp() as Json;
      delete document.sources.customer.auto;
      const app = runCustomer({ name: 'Ada', phone: '1' }, document);
      await app.runtime.idle();

      expect(argsOf(app)).toEqual([{ id: '42' }]);
      expect(app.runtime.getData()).toMatchObject({ name: 'Ada', phone: '1' });
      expect(app.issues).toEqual([]);
    });

    it('gives an issue when the source has no answer, because the page stays read-only', async () => {
      const app = runCustomer(undefined);
      await app.runtime.idle();

      expect(recordOf(app, 'customer')).toEqual({
        status: 'error',
        error: { message: 'The request gave no answer.' },
      });
      expect(app.issues).toEqual([
        {
          code: 'INVALID_REQUEST_RESULT',
          severity: 'error',
          message:
            'The draft of the page "customer" needs an object, and the source "customer" gave nothing.',
          path: '/pages/customer/draft/from',
          page: 'pages.customer',
        },
      ]);
    });

    it('keeps the text of the user when a second load gives no answer', async () => {
      const app = runApp(routesApp(), {
        answers: { 'customers.get': [{ name: 'Ada', phone: '1' }, undefined] },
        requests: { 'customers.get': { readOnly: true }, 'customers.update': {} },
      });
      openPage(app.core, 'customer', { id: '42' });
      await app.runtime.idle();
      app.page.type('name', 'Eve');

      app.runtime.refresh(['customers.get']);
      await app.runtime.idle();

      expect(app.runtime.getData()).toMatchObject({ name: 'Eve', phone: '1' });
      expect(recordOf(app, 'customer')).toEqual({
        status: 'error',
        data: { name: 'Ada', phone: '1' },
        error: { message: 'The request gave no answer.' },
      });
      expect(app.issues.map(({ code }) => code)).toEqual(['INVALID_REQUEST_RESULT']);
    });

    it('loads again at the next visit after a load with no answer', async () => {
      const app = runApp(routesApp(), {
        answers: { 'customers.get': [undefined, { name: 'Ada', phone: '1' }] },
        requests: { 'customers.get': { readOnly: true }, 'customers.update': {} },
      });
      openPage(app.core, 'customer', { id: '42' });
      await app.runtime.idle();
      openPage(app.core, 'customers');
      openPage(app.core, 'customer', { id: '42' });
      await app.runtime.idle();

      expect(app.runtime.getData()).toMatchObject({ name: 'Ada', phone: '1' });
    });

    it('with too many rows gives an issue and does not fill the page', async () => {
      const document = routesApp() as Json;
      document.pages.customer.body.push(repeater('rows', [input('rows.items.name')]));
      const rows = Array.from({ length: MOST_WIDGETS }, () => ({ name: 'Ada' }));
      const app = runCustomer({ name: 'Ada', rows }, document);
      await app.runtime.idle();

      expect(recordOf(app, 'customer')?.status).toBe('ready');
      expect(app.page.view().health?.code).toBe(tooManyRowsHealthCode);
      expect(app.issues.map(({ code }) => code)).toEqual(['VALUE_TOO_LARGE']);
      expect(app.page.uids()).not.toContain('rows.items.name[0]');
    });
  });

  describe('`refresh`', () => {
    it('loads a visible source at once, and its old load is aborted', async () => {
      const first = lateAnswer();
      const app = runOrders({ 'orders.list': [first.answer, [{ id: 2 }]] });

      app.runtime.refresh(['orders.list']);
      expect(app.calls.map(({ context }) => context.signal.aborted)).toEqual([true, false]);
      await app.runtime.idle();

      expect(recordOf(app, 'orders')).toEqual({ status: 'ready', data: [{ id: 2 }] });
    });

    it('loads the source of another page when that page opens', async () => {
      const app = runOrders({ 'orders.list': [[], [{ id: 2 }]], 'orders.get': [{ id: 1 }] });
      await app.runtime.idle();
      openPage(app.core, 'order', { id: '1' });
      await app.runtime.idle();

      app.runtime.refresh(['orders.list']);
      await app.runtime.idle();
      expect(requestsOf(app)).toEqual(['orders.list', 'orders.get']);
      expect(recordOf(app, 'orders')).toEqual({ status: 'ready', data: [] });

      openPage(app.core, 'orders');
      await app.runtime.idle();
      expect(recordOf(app, 'orders')?.data).toEqual([{ id: 2 }]);
    });

    it('loads a source with no `auto` again only while a step loads it', async () => {
      const app = runOrders({ 'orders.list': [[]], 'stock.list': [NEVER, [2]] });
      const step = app.core.parts.sources.reload('stock', CLICK);

      app.runtime.refresh(['stock.list']);
      await step;
      expect(recordOf(app, 'stock')).toEqual({ status: 'ready', data: [2] });

      app.runtime.refresh(['stock.list']);
      await app.runtime.idle();
      expect(requestsOf(app)).toEqual(['orders.list', 'stock.list', 'stock.list']);
    });

    describe('of a source with wrong args', () => {
      const shop = { type: 'object', properties: { shop: { type: 'string' } } };

      /** Starts the orders with an arg that only the host can change. */
      function runShop(currentShop: () => unknown, answers: TestAnswer[] = [[{ id: 1 }]]) {
        const document = sourcesApp();
        const orders = { ...ORDERS, args: { shop: '{{ $fn.currentShop() }}' } };
        document.sources = { ...document.sources, orders };
        document.pages['order'] = { path: '/orders/:id', body: [input('note')] };
        document.dialogs = {
          list: { title: 'Orders', uses: ['sources.orders'], body: [input('search')] },
        };
        return runOrders(
          { 'orders.list': answers },
          {
            document,
            options: { functions: { currentShop } },
            requests: { 'orders.list': { readOnly: true, args: shop } },
          },
        );
      }

      it.each([
        ['cannot be computed', () => fail()],
        ['do not fit the request', () => 7],
      ])('that %s loads with the args of now', async (_name, before) => {
        const currentShop = vi.fn<() => unknown>(before);
        const app = runShop(currentShop);
        await app.runtime.idle();
        expect(recordOf(app, 'orders')?.status).toBe('error');
        expect(app.calls).toEqual([]);

        currentShop.mockReturnValue('Girona');
        app.core.parts.sources.refresh(['orders.list'], { caller: 'agent', by: 'source' });
        await app.runtime.idle();

        expect(argsOf(app)).toEqual([{ shop: 'Girona' }]);
        expect(app.calls[0].context.caller).toBe('agent');
        expect(recordOf(app, 'orders')).toEqual({ status: 'ready', data: [{ id: 1 }] });
        expect(app.issues).toHaveLength(1);

        currentShop.mockReturnValue('Reus');
        app.runtime.refresh(['orders.list']);
        await app.runtime.idle();
        expect(argsOf(app)).toEqual([{ shop: 'Girona' }, { shop: 'Girona' }]);
      });

      it('has the same rule for a dialog that opens again', async () => {
        const currentShop = vi.fn<() => unknown>(() => 7);
        const app = runShop(currentShop);
        openPage(app.core, 'order', { id: '1' });
        openDialog(app.core, 'list');
        await app.runtime.idle();
        expect(recordOf(app, 'orders')?.status).toBe('error');
        app.core.update((state) => ({ ...state, dialog: null }));

        currentShop.mockReturnValue('Girona');
        openDialog(app.core, 'list');
        await app.runtime.idle();

        expect(recordOf(app, 'orders')?.status).toBe('ready');
      });

      it('does not compute correct args again, so a page keeps its rows', async () => {
        let lastShop = 0;
        const app = runShop(() => `shop ${++lastShop}`);
        await app.runtime.idle();

        app.runtime.refresh(['orders.list']);

        expect(recordOf(app, 'orders')).toEqual({ status: 'loading', data: [{ id: 1 }] });
        expect(argsOf(app)).toEqual([{ shop: 'shop 1' }, { shop: 'shop 1' }]);
      });

      it('does not compute correct args again after a failure of the server', async () => {
        let lastShop = 0;
        const app = runShop(() => `shop ${++lastShop}`, [new Error('no access')]);
        await app.runtime.idle();

        app.runtime.refresh(['orders.list']);
        await app.runtime.idle();

        expect(argsOf(app)).toEqual([{ shop: 'shop 1' }, { shop: 'shop 1' }]);
      });
    });

    it('keeps its ids when the host changes the list while the work waits', async () => {
      const app = runOrders({ 'orders.list': [[], [{ id: 2 }]] });
      await app.runtime.idle();
      const requests = ['orders.list'];

      app.core.update((state) => {
        app.runtime.refresh(requests);
        requests.length = 0;
        return state;
      });
      await app.runtime.idle();

      expect(recordOf(app, 'orders')?.data).toEqual([{ id: 2 }]);
    });

    it('leaves the sources of the other requests', async () => {
      const app = runOrders({ 'orders.list': [[]] });
      await app.runtime.idle();

      app.runtime.refresh(['orders.get', 'stock.list']);
      await app.runtime.idle();

      expect(app.calls).toHaveLength(1);
    });

    it('tells the host that an agent caused the load, also with no `agent` in `callers`', async () => {
      const app = runOrders({ 'orders.list': [[], []] });
      await app.runtime.idle();

      app.core.parts.sources.refresh(['orders.list'], { caller: 'agent', by: 'source' });
      await app.runtime.idle();

      expect(app.calls.map(({ context }) => context.caller)).toEqual(['user', 'agent']);
      expect(recordOf(app, 'orders')?.status).toBe('ready');
    });
  });

  describe('`request`', () => {
    it('gives the answer, and the sources of `invalidates` load before it ends', async () => {
      const app = runOrders({ 'orders.list': [[], [{ id: 2 }]], 'orders.add': [{ id: 2 }] });
      await app.runtime.idle();

      const answer = await app.core.parts.sources.request('orders.add', { title: 'New' }, CLICK);

      expect(answer).toEqual({ id: 2 });
      expect(requestsOf(app)).toEqual(['orders.list', 'orders.add', 'orders.list']);
      expect(app.calls[1].context.userGesture).toBe(true);
      expect(app.calls[2].context).toMatchObject({ caller: 'user', userGesture: false });
      expect(recordOf(app, 'orders')).toEqual({ status: 'loading', data: [] });
    });

    it('loads no source after a failure, and leaves the issue to its caller', async () => {
      const app = runOrders({ 'orders.list': [[]], 'orders.add': [new Error('No')] });
      await app.runtime.idle();

      await expect(app.core.parts.sources.request('orders.add', {}, CLICK)).rejects.toEqual({
        kind: 'stepFailure',
        code: 'REQUEST_FAILED',
        error: { message: 'No' },
      });

      expect(requestsOf(app)).toEqual(['orders.list', 'orders.add']);
      expect(app.issues).toEqual([]);
    });

    it('of an agent loads the sources for the agent', async () => {
      const callers = ['user', 'agent'] as const;
      const app = runOrders(
        { 'orders.list': [[], []], 'orders.add': [undefined] },
        { requests: { 'orders.add': { invalidates: ['orders.list'], callers } } },
      );
      await app.runtime.idle();

      await app.core.parts.sources.request('orders.add', {}, { caller: 'agent', by: 'click' });

      expect(app.calls.map(({ context }) => context.caller)).toEqual(['user', 'agent', 'agent']);
    });

    it('loads two sources of the same request one time each', async () => {
      const document = sourcesApp() as Json;
      document.sources.second = { ...document.sources.orders, args: { status: 'all' } };
      document.pages.orders.uses.push('sources.second');
      const app = runOrders(
        { 'orders.list': [[], [], [], []], 'orders.add': [undefined] },
        { document },
      );
      await app.runtime.idle();

      await app.core.parts.sources.request('orders.add', {}, CLICK);
      await app.runtime.idle();

      expect(requestsOf(app).filter((id) => id === 'orders.list')).toHaveLength(4);
    });
  });

  describe('`reload`', () => {
    it('loads a source with no `auto`, and ends after its answer is in the page', async () => {
      const app = runOrders({ 'orders.list': [[]], 'stock.list': [[1, 2]] });

      const step = app.core.parts.sources.reload('stock', CLICK);
      expect(recordOf(app, 'stock')).toEqual({ status: 'loading' });
      await step;

      expect(app.page.widget('stock').props.value).toBe(2);
      expect(app.calls[1].context).toMatchObject({ caller: 'user', userGesture: true });
    });

    it('waits for the newer load of the same key', async () => {
      const second = lateAnswer();
      const app = runOrders({ 'orders.list': [[], NEVER, second.answer] });
      await app.runtime.idle();
      const { sources } = app.core.parts;

      const steps = [sources.reload('orders', CLICK), sources.reload('orders', CLICK)];
      expect(await Promise.all(steps.map(endOf))).toEqual(['waiting', 'waiting']);

      second.give([{ id: 3 }]);
      await Promise.all(steps);
      expect(recordOf(app, 'orders')?.data).toEqual([{ id: 3 }]);
      expect(app.calls).toHaveLength(3);
    });

    it('sends the args of this moment, also the new value of a function of the host', async () => {
      const document = sourcesApp();
      document.sources = {
        ...document.sources,
        stock: { request: 'requests.stock.list', args: { at: '{{ $fn.next() }}' } },
      };
      let lastValue = 0;
      const app = runOrders(
        { 'orders.list': [[]], 'stock.list': [[], []] },
        { document, options: { functions: { next: () => ++lastValue } } },
      );

      await app.core.parts.sources.reload('stock', CLICK);
      await app.core.parts.sources.reload('stock', CLICK);

      const [, first, second] = argsOf(app) as { at: number }[];
      expect(second.at).toBeGreaterThan(first.at);
    });

    it('ends when another key replaces its load', async () => {
      const app = runOrders({ 'orders.list': [[], NEVER, NEVER] });
      await app.runtime.idle();
      const step = app.core.parts.sources.reload('orders', CLICK);

      setApp(app.core, { filter: 'all' });

      expect(await endOf(step)).toBe('resolved');
    });

    it('ends when its page closes', async () => {
      const app = runOrders({ 'orders.list': [[], NEVER], 'orders.get': [NEVER] });
      await app.runtime.idle();
      const step = app.core.parts.sources.reload('orders', CLICK);

      openPage(app.core, 'order', { id: '1' });

      expect(await endOf(step)).toBe('resolved');
    });

    it('of a source that no open page uses loads when the page opens', async () => {
      const app = runOrders({ 'orders.list': [[], [{ id: 2 }]], 'orders.get': [{ id: 1 }] });
      await app.runtime.idle();
      openPage(app.core, 'order', { id: '1' });
      await app.runtime.idle();

      await app.core.parts.sources.reload('orders', CLICK);
      expect(app.calls).toHaveLength(2);

      openPage(app.core, 'orders');
      await app.runtime.idle();
      expect(recordOf(app, 'orders')?.data).toEqual([{ id: 2 }]);
    });

    it('rejects with the failure of the load, and leaves the issue to its caller', async () => {
      const app = runOrders({ 'orders.list': [[{ id: 1 }], new Error('No')] });
      await app.runtime.idle();

      await expect(app.core.parts.sources.reload('orders', CLICK)).rejects.toEqual({
        kind: 'stepFailure',
        code: 'REQUEST_FAILED',
        error: { message: 'No' },
      });

      expect(recordOf(app, 'orders')).toMatchObject({ status: 'error', data: [{ id: 1 }] });
      expect(app.issues).toEqual([]);
    });

    it('has ended, so a later failed load gives its own issue', async () => {
      const app = runOrders({ 'orders.list': [[], [], new Error('No')] });
      await app.runtime.idle();
      await app.core.parts.sources.reload('orders', CLICK);

      app.runtime.refresh(['orders.list']);
      await app.runtime.idle();

      expect(app.issues.map(({ code }) => code)).toEqual(['REQUEST_FAILED']);
    });

    it('of an agent needs `agent` in `callers`', async () => {
      const app = runOrders({ 'orders.list': [[]], 'stock.list': [[]] });
      const step = app.core.parts.sources.reload('stock', { caller: 'agent', by: 'click' });

      await expect(step).rejects.toMatchObject({ code: 'REQUEST_NOT_ALLOWED' });
      expect(requestsOf(app)).toEqual(['orders.list']);
    });

    it('that is refused changes nothing, so the load of the user goes on', async () => {
      const first = lateAnswer();
      const app = runOrders({ 'orders.list': [first.answer], 'orders.get': [NEVER] });
      const { sources } = app.core.parts;
      const agent: Cause = { caller: 'agent', by: 'click' };
      const state = app.core.getState();

      expect(await endOf(sources.reload('orders', agent))).toBe('rejected REQUEST_NOT_ALLOWED');
      expect(app.core.getState()).toBe(state);
      first.give([{ id: 1 }]);
      await app.runtime.idle();
      expect(recordOf(app, 'orders')).toEqual({ status: 'ready', data: [{ id: 1 }] });

      openPage(app.core, 'order', { id: '1' });
      expect(await endOf(sources.reload('orders', agent))).toBe('rejected REQUEST_NOT_ALLOWED');
      openPage(app.core, 'orders');
      expect(requestsOf(app)).toEqual(['orders.list', 'orders.get']);
    });

    it.each(['missing', 'constructor', '__proto__'])(
      'rejects for the source %j that the document does not have',
      async (id) => {
        const app = runOrders({ 'orders.list': [[]] });

        await expect(app.core.parts.sources.reload(id, CLICK)).rejects.toEqual({
          kind: 'stepFailure',
          code: 'STEP_FAILED',
          error: { message: 'The app has no such source any more.' },
        });
      },
    );

    it('ends in each round of work that never ends, and no failed load stays silent', async () => {
      const tooMuchWork = 'The app had too much work, so the source did not load.';
      const ends = new Set<string>();
      for (let round = MOST_ROUNDS - 6; round < MOST_ROUNDS; round += 1) {
        const document = { ...sourcesApp(), app: { filter: 'open', rounds: 0 } };
        document.pages['orders'].title = '{{ $app.rounds }}';
        let step: Promise<void> | undefined;
        const app: TestApp = runOrders(
          { 'orders.list': [[]], 'stock.list': [() => loadOfHost()] },
          {
            document,
            start: false,
            options: {
              onTitle(title) {
                setApp(app.core, { rounds: Number(title) + 1 });
                if (Number(title) === round) {
                  step = app.core.parts.sources.reload('stock', CLICK);
                }
              },
            },
          },
        );
        // More work of the host, so the limit can also come between the two tasks of the step.
        const loadOfHost = () => {
          app.runtime.refresh(['orders.get']);
          return fail();
        };
        app.runtime.start();

        const { code, error } = await (step as Promise<void>).then(
          () => fail(),
          (failure: StepFailure) => failure,
        );
        await afterAllPromises();

        const isLoaded = requestsOf(app).includes('stock.list');
        const isToldToHost = app.issues.some((issue) => issue.code === 'REQUEST_FAILED');
        expect(isToldToHost).toBe(isLoaded && code !== 'REQUEST_FAILED');
        ends.add(`${isLoaded ? 'loaded' : 'not loaded'}, ${code}: ${error.message}`);
      }

      expect([...ends]).toEqual([
        'loaded, REQUEST_FAILED: no access',
        `loaded, TOO_MUCH_WORK: ${tooMuchWork}`,
        `not loaded, TOO_MUCH_WORK: ${tooMuchWork}`,
      ]);
    });

    it('rejects when a change removes its source', async () => {
      const app = runOrders({ 'orders.list': [[]], 'stock.list': [NEVER] });
      const step = app.core.parts.sources.reload('stock', CLICK);

      removeSource(app.core, 'stock');

      expect(await endOf(step)).toBe('rejected STEP_FAILED');
    });
  });

  describe('the life of the app', () => {
    it('keeps a load over `stop()` and `start()`, so a second start sends nothing', async () => {
      const first = lateAnswer();
      const app = runOrders({ 'orders.list': [first.answer] });

      app.runtime.stop();
      app.runtime.start();
      first.give([{ id: 1 }]);
      await app.runtime.idle();

      expect(app.calls).toHaveLength(1);
      expect(recordOf(app, 'orders')).toEqual({ status: 'ready', data: [{ id: 1 }] });
    });

    it('starts no load after `stop()`, and the next `start()` loads what is out of date', async () => {
      const app = runOrders({ 'orders.list': [[], [{ id: 2 }]] });
      await app.runtime.idle();
      app.runtime.stop();

      app.runtime.refresh(['orders.list']);
      expect(app.calls).toHaveLength(1);
      expect(recordOf(app, 'orders')).toEqual({ status: 'ready', data: [] });

      app.runtime.start();
      await app.runtime.idle();
      expect(app.calls).toHaveLength(2);
      expect(recordOf(app, 'orders')).toEqual({ status: 'ready', data: [{ id: 2 }] });
    });

    it('removes the old rows after `stop()` too, and the next `start()` loads the new ones', async () => {
      const app = runOrders({ 'orders.list': [[{ id: 1 }], [{ id: 2 }]] });
      await app.runtime.idle();
      app.runtime.stop();

      setApp(app.core, { filter: 'all' });
      expect(recordOf(app, 'orders')).toBeUndefined();

      app.runtime.start();
      await app.runtime.idle();
      expect(argsOf(app)).toEqual([{ status: 'open' }, { status: 'all' }]);
      expect(recordOf(app, 'orders')).toEqual({ status: 'ready', data: [{ id: 2 }] });
    });

    it('loads for a step `reload` also after `stop()`, so the run of the step ends', async () => {
      const app = runOrders({ 'orders.list': [[]], 'stock.list': [[1]] });
      await app.runtime.idle();
      app.runtime.stop();

      app.runtime.refresh(['orders.list']);

      await app.core.parts.sources.reload('stock', CLICK);

      expect(recordOf(app, 'stock')).toEqual({ status: 'ready', data: [1] });
      // The other load waits for the next start.
      expect(requestsOf(app)).toEqual(['orders.list', 'stock.list']);
    });

    it('waits for the newer answer when a `refresh` comes after `stop()`', async () => {
      const old = lateAnswer();
      const app = runOrders({ 'orders.list': [[]], 'stock.list': [old.answer, [2]] });
      const step = app.core.parts.sources.reload('stock', CLICK);
      app.runtime.stop();

      app.runtime.refresh(['stock.list']);
      old.give([1]);
      await step;

      expect(recordOf(app, 'stock')).toEqual({ status: 'ready', data: [2] });
      expect(requestsOf(app)).toEqual(['orders.list', 'stock.list', 'stock.list']);
    });

    it('loads again at the next visit when a `refresh` came before an old answer', async () => {
      const old = lateAnswer();
      const app = runOrders({ 'orders.list': [old.answer, [{ id: 2 }]], 'orders.get': [{}] });
      app.runtime.stop();
      app.runtime.refresh(['orders.list']);
      old.give([{ id: 1 }]);
      await afterAllPromises();
      expect(recordOf(app, 'orders')?.data).toEqual([{ id: 1 }]);

      openPage(app.core, 'order', { id: '1' });
      app.runtime.start();
      openPage(app.core, 'orders');
      await app.runtime.idle();

      expect(recordOf(app, 'orders')).toEqual({ status: 'ready', data: [{ id: 2 }] });
    });

    it('keeps the data of before when a `refresh` came before an old answer', async () => {
      const old = lateAnswer();
      const app = runOrders({ 'orders.list': [[{ id: 1 }], old.answer, [{ id: 3 }]] });
      await app.runtime.idle();
      app.runtime.refresh(['orders.list']);
      app.runtime.stop();
      app.runtime.refresh(['orders.list']);

      old.give([{ id: 2 }]);
      await afterAllPromises();
      expect(recordOf(app, 'orders')).toEqual({ status: 'ready', data: [{ id: 1 }] });

      app.runtime.start();
      await app.runtime.idle();
      expect(recordOf(app, 'orders')).toEqual({ status: 'ready', data: [{ id: 3 }] });
    });

    it('keeps the error of before when a `refresh` came before an old answer', async () => {
      const old = lateAnswer();
      const app = runOrders({
        'orders.list': [[{ id: 1 }], refusal({ message: 'Server down' }), old.answer],
      });
      await app.runtime.idle();
      app.runtime.refresh(['orders.list']);
      await app.runtime.idle();
      const failed = { status: 'error', data: [{ id: 1 }], error: { message: 'Server down' } };
      expect(recordOf(app, 'orders')).toEqual(failed);
      app.runtime.refresh(['orders.list']);
      app.runtime.stop();
      app.runtime.refresh(['orders.list']);

      old.give([{ id: 2 }]);
      await afterAllPromises();

      expect(recordOf(app, 'orders')).toEqual(failed);
    });

    it('lets `idle()` end when the work of an answer throws', async () => {
      const list = lateAnswer();
      const app = runOrders({ 'orders.list': [list.answer] });
      vi.spyOn(app.core.parts.sources, 'recordsFor').mockImplementationOnce(() => fail());

      list.give([]);

      expect(await endOf(app.runtime.idle())).toBe('resolved');
      expect(console.error).toHaveBeenCalledWith(new Error('no access'));
    });

    it('forgets a load that waited for `start()` when no page needs it any more', async () => {
      const document = sourcesApp();
      document.pages['orders'].body = [input('search')];
      const app = runOrders({ 'orders.list': [[]] }, { document });
      await app.runtime.idle();
      app.runtime.stop();
      setApp(app.core, { filter: 'all' });

      const orders = { ...document.pages['orders'], uses: [] };
      app.core.update((state) => ({
        ...state,
        document: { ...document, pages: { ...document.pages, orders } },
      }));
      app.runtime.start();
      await app.runtime.idle();

      expect(argsOf(app)).toEqual([{ status: 'open' }]);
    });

    it('changes nothing after `dispose()`, and each promise of a step ends', async () => {
      const list = lateAnswer();
      const add = lateAnswer();
      const app = runOrders({
        'orders.list': [list.answer, list.answer],
        'orders.add': [add.answer],
      });
      const { sources } = app.core.parts;
      const steps = [sources.request('orders.add', {}, CLICK), sources.reload('orders', CLICK)];
      const state = app.core.getState();

      app.runtime.dispose();
      list.give([{ id: 1 }]);
      add.refuse(new Error('secret'));

      expect(await Promise.all(steps.map(endOf))).toEqual([
        'rejected REQUEST_FAILED',
        'rejected REQUEST_FAILED',
      ]);
      await expect(sources.reload('orders', CLICK)).rejects.toEqual({
        kind: 'stepFailure',
        code: 'REQUEST_FAILED',
        error: { message: 'The app ended before the load.' },
      });
      expect(app.core.getState()).toBe(state);
      expect(app.calls.every(({ context }) => context.signal.aborted)).toBe(true);
      expect(app.issues).toEqual([]);
      expect(console.error).not.toHaveBeenCalled();
    });

    it('lets `idle()` wait for each load and each request', async () => {
      const list = lateAnswer();
      const add = lateAnswer();
      const app = runOrders({ 'orders.list': [list.answer, []], 'orders.add': [add.answer] });
      const request = app.core.parts.sources.request('orders.add', {}, CLICK);
      const idle = app.runtime.idle();

      list.give([]);
      expect(await endOf(idle)).toBe('waiting');
      add.give(undefined);
      await request;

      expect(await endOf(idle)).toBe('resolved');
      expect(recordOf(app, 'orders')?.status).toBe('ready');
    });
  });

  describe('the check of the document', () => {
    it('throws for each source with a request that is not `readOnly`', () => {
      const document = sourcesApp() as Json;
      document.sources.added = { request: 'requests.orders.add' };
      const create = () => runOrders({}, { document, start: false });

      expect(create).toThrow(AppDocumentError);
      expect(create).toThrow(
        /^The app document has an error: The source "added" uses the request "orders\.add"/,
      );
    });

    it('throws for a handler on the event `load`, which no user causes', () => {
      const document = sourcesApp() as Json;
      document.pages.orders.body.push(input('note', { on: { load: 'handlers.addOrder' } }));

      expect(() => runOrders({}, { document, start: false })).toThrow(AppDocumentError);
    });

    it('accepts such a request in a step', () => {
      expect(() => runOrders({}, { start: false })).not.toThrow();
    });
  });

  it('shows a text of the page while a source has no answer', () => {
    const document = sourcesApp() as Json;
    document.pages.orders.body.push(text('state', 'Status: {{ $sources.stock.status }}'));

    const { page } = runOrders({ 'orders.list': [NEVER] }, { document });

    expect(page.widget('state').props.value).toBe('Status: idle');
  });
});
