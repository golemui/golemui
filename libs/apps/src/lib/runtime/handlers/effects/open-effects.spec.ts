import { describe, expect, it } from 'vitest';
import type { PartFactories } from '../../create-app-runtime.js';
import { lateAnswer, type RunAppSetup } from '../../testing/run-app.js';
import { button, input, type Json, text } from '../../testing/widgets.js';
import {
  appOf,
  failure,
  openPage,
  promisesDone,
  routesWith,
  runHandlers,
  show,
  smallDialogs,
  stepsApp,
  toast,
} from '../handlers.spec.utils.js';

import { MOST_OPENINGS } from '../work-limit.js';

const GO = button('go', { on: { click: 'handlers.go' } });
const DIALOG = 'dialogs.ask';

function openApp(steps: Json[], setup: RunAppSetup = {}) {
  return runHandlers(
    appOf(
      [input('name'), GO],
      { go: steps, close: [{ effect: 'closeDialog', result: '{{ $event.detail }}' }] },
      {
        pages: {
          customer: { path: '/customers/:id', body: [text('id', '{{ $route.params.id }}')] },
        },
        dialogs: { ask: { body: [button('close', { on: { click: 'handlers.close' } })] } },
      },
    ),
    setup,
  );
}

describe('the step `navigate`', () => {
  const NAVIGATE: Json = {
    effect: 'navigate',
    page: 'pages.customer',
    params: { id: '{{ $event.detail.id }}' },
    query: { sort: 'name', filter: '{{ $event.detail.missing }}' },
    replace: true,
  };

  /** Routes whose question waits until the spec answers it. */
  function withQuestion() {
    let answer: (isLeaving: boolean) => void = () => undefined;
    const routes = routesWith((core) => ({
      navigate() {
        core.update((state) => ({ ...state, leaveQuestion: { page: 'home' } }));
        return new Promise((resolve) => {
          answer = (isLeaving) => {
            core.update((state) => ({ ...state, leaveQuestion: null }));
            resolve(isLeaving);
          };
        });
      },
    }));
    return { parts: routes, answer: (isLeaving: boolean) => answer(isLeaving) };
  }

  it('gives the page and the computed values to the routes, and leaves out a missing one', async () => {
    const seen: Json[] = [];
    const { page, runtime } = openApp([NAVIGATE], {
      parts: routesWith(() => ({
        navigate(...args) {
          seen.push(args);
          return Promise.resolve(true);
        },
      })),
    });

    page.send('go', 'click', { id: 5 });
    await runtime.idle();

    expect(seen).toEqual([
      ['customer', { params: { id: 5 }, query: { sort: 'name' }, replace: true }],
    ]);
  });

  it('ends the run with no failure when the user stays, and `idle()` does not wait for it', async () => {
    const { parts, answer } = withQuestion();
    const { page, runtime, texts, issues, core } = openApp([NAVIGATE, toast('left')], { parts });

    page.send('go', 'click', { id: 5 });
    await runtime.idle();
    expect(core.getState().handlers['go']).toEqual({ status: 'running' });
    answer(false);
    await runtime.idle();

    expect(texts()).toEqual([]);
    expect(issues).toEqual([]);
    expect(core.getState().handlers['go']).toEqual({ status: 'idle' });
  });

  it('goes on after the user leaves', async () => {
    const { parts, answer } = withQuestion();
    const { page, runtime, texts } = openApp([NAVIGATE, toast('left')], { parts });

    page.send('go', 'click', { id: 5 });
    await runtime.idle();
    answer(true);
    await runtime.idle();

    expect(texts()).toEqual(['left']);
  });

  it('counts for `idle()` while it asks nobody', async () => {
    let leave: () => void = () => undefined;
    const { page, runtime, texts } = openApp([NAVIGATE, toast('left')], {
      parts: routesWith(() => ({
        navigate: () =>
          new Promise((resolve) => {
            leave = () => resolve(true);
          }),
      })),
    });

    page.send('go', 'click', { id: 5 });
    const idle = runtime.idle().then(() => texts());
    await promisesDone();
    leave();

    expect(await idle).toEqual(['left']);
  });

  it('fails when the routes refuse a param, and for a page that a batch removed', async () => {
    const { page, runtime, issues, core, texts } = openApp(
      [{ ...NAVIGATE, onError: [show('$error.message'), NAVIGATE] }],
      {
        parts: routesWith(() => ({
          navigate: () => Promise.reject(failure('STEP_FAILED', { message: 'No param' })),
        })),
      },
    );

    page.send('go', 'click', { id: 5 });
    await runtime.idle();
    core.update((state) => ({
      ...state,
      document: { ...state.document, pages: { home: state.document.pages['home'] } },
    }));
    page.send('go', 'click', { id: 5 });
    await runtime.idle();

    expect(texts().filter((message) => message.startsWith('"'))).toEqual([
      '"No param"',
      '"The app has no page \\"customer\\"."',
    ]);
    expect(issues.map(({ code, path }) => [code, path])).toEqual([
      ['STEP_FAILED', '/handlers/go/0/onError/1'],
      ['STEP_FAILED', '/handlers/go/0/onError/1'],
    ]);
  });

  describe('the count of the openings', () => {
    /** Sends one address after the other. The page stays open for a new query. */
    async function openEach(addressOf: (index: number) => Json) {
      const steps = Array.from({ length: MOST_OPENINGS + 1 }, (_step, index) => ({
        effect: 'navigate',
        ...addressOf(index),
      }));
      const app = runHandlers(
        stepsApp(steps, {
          pages: {
            list: { path: '/list', body: [GO] },
            customer: { path: '/customers/:id/:tab', body: [GO] },
          },
        }),
        {
          parts: routesWith((core) => ({
            navigate(id, { params = {}, query = {} }) {
              const texts = (values: Json) =>
                Object.fromEntries(
                  Object.entries(values).map(([key, value]) => [key, String(value)]),
                );
              const { route, page: open } = core.getState();
              const isOpen =
                route.page === id && JSON.stringify(route.params) === JSON.stringify(texts(params));
              core.update((state) => ({
                ...state,
                route: { page: id, params: texts(params), query: texts(query) },
                page: isOpen ? open : { key: core.newSurfaceKey(id), id },
              }));
              return Promise.resolve(true);
            },
          })),
        },
      );
      app.page.send('go', 'click');
      await app.runtime.idle();
      return app.issues.map(({ code }) => code);
    }

    it.each<Json>([
      { page: 'pages.list' },
      { page: 'pages.customer', params: { id: 7, tab: 'orders' } },
    ])('does not grow for a new query of %j', async (address) => {
      expect(await openEach((count) => ({ ...address, query: { count } }))).toEqual([]);
    });

    it('grows when one of two params is new', async () => {
      const codes = await openEach((tab) => ({ page: 'pages.customer', params: { id: 7, tab } }));

      expect(codes).toEqual(['TOO_MUCH_WORK']);
    });
  });

  it('does nothing after the user closed the dialog of the run, also when the run opened a new query', async () => {
    const late = lateAnswer();
    const opened: string[] = [];
    const app = runHandlers(
      stepsApp([], {
        handlers: {
          go: [
            { effect: 'navigate', page: 'pages.home', query: { tab: 'open' } },
            { effect: 'request', request: 'requests.save' },
            { effect: 'navigate', page: 'pages.list' },
          ],
        },
        pages: { list: { path: '/list', body: [] } },
        dialogs: { ask: { body: [GO] } },
      }),
      {
        answers: { save: [late.answer] },
        parts: routesWith(() => ({
          navigate(id) {
            opened.push(id);
            return Promise.resolve(true);
          },
        })),
      },
    );
    void app.core.parts.dialogs.open('ask', app.core.getState().page, { context: {} });

    app.dialog.send('go', 'click');
    await promisesDone();
    app.runtime.view.closeDialog();
    late.give(1);
    await app.runtime.idle();

    expect(opened).toEqual(['home']);
    expect(app.issues.map(({ code }) => code)).toEqual(['STEP_SKIPPED']);
  });

  it('does nothing when another handler left the page in the same moment', async () => {
    const opened: string[] = [];
    const app = runHandlers(
      appOf(
        [
          input('name', { on: { blur: 'handlers.first' } }),
          button('go', { on: { click: 'handlers.second' } }),
        ],
        {
          first: [{ effect: 'navigate', page: 'pages.list' }],
          second: [{ effect: 'navigate', page: 'pages.customer' }],
        },
        {
          pages: { list: { path: '/list', body: [] }, customer: { path: '/customer', body: [] } },
        },
      ),
      {
        parts: routesWith((core) => ({
          navigate(id) {
            opened.push(id);
            openPage(core, id);
            return Promise.resolve(true);
          },
        })),
      },
    );

    app.page.send('name', 'blur');
    app.page.send('go', 'click');
    await app.runtime.idle();

    expect(opened).toEqual(['list']);
    expect(app.issues.map(({ code }) => code)).toEqual(['STEP_SKIPPED']);
  });

  it('fails for a param that is no JSON', async () => {
    const { page, runtime, issues } = openApp([NAVIGATE]);

    page.send('go', 'click', { id: () => 5 });
    await runtime.idle();

    expect(issues).toMatchObject([
      { code: 'STEP_FAILED', message: expect.stringContaining('must be JSON') },
    ]);
  });
});

describe('the step `openDialog`', () => {
  const OPEN: Json = { effect: 'openDialog', dialog: DIALOG };

  /** Writes down what the dialogs part gets. */
  function withCalls(): { calls: Json[]; dialogs: PartFactories['dialogs'] } {
    const calls: Json[] = [];
    return {
      calls,
      dialogs(core) {
        const part = smallDialogs(core);
        return {
          ...part,
          open(...args) {
            calls.push(args);
            return part.open(...args);
          },
        };
      },
    };
  }

  it('gives the computed context, the first data and the page to the dialogs', async () => {
    const { calls, dialogs } = withCalls();
    const { page, runtime, core } = openApp(
      [
        {
          ...OPEN,
          context: {
            id: '{{ $event.detail.id }}',
            none: '{{ $event.detail.missing }}',
            row: { phone: '{{ $event.detail.missing }}', id: 7 },
          },
          data: { name: '{{ $event.data.name }}', phone: '{{ $event.detail.missing }}' },
        },
        { ...OPEN, data: '{{ $event.detail.first }}' },
        { ...OPEN, data: '{{ $event.detail.missing }}' },
        OPEN,
      ],
      { parts: { dialogs } },
    );
    page.type('name', 'Ada');
    const { key, id } = core.getState().page;

    page.send('go', 'click', { id: 5, first: { name: 'Eve' } });
    await runtime.idle();

    expect(calls).toEqual([
      ['ask', { key, id }, { context: { id: 5, row: { id: 7 } }, data: { name: 'Ada' } }],
      ['ask', { key, id }, { context: {}, data: { name: 'Eve' } }],
      ['ask', { key, id }, { context: {} }],
      ['ask', { key, id }, { context: {} }],
    ]);
  });

  it('waits for the result only with an `id`', async () => {
    const { page, dialog, runtime, texts } = openApp([
      OPEN,
      toast('open'),
      { ...OPEN, id: 'answer' },
      show('$results.answer'),
    ]);

    page.send('go', 'click');
    await runtime.idle();
    expect(texts()).toEqual(['open']);
    dialog.send('close', 'click', { a: 1 });
    await runtime.idle();

    expect(texts()).toEqual(['open', '{"a":1}']);
  });

  it('can read the result of an earlier step with the same `id`', async () => {
    const { calls, dialogs } = withCalls();
    const again = { ...OPEN, id: 'answer', context: { before: '{{ $results.answer }}' } };
    const { page, dialog, runtime } = openApp([{ ...OPEN, id: 'answer' }, again], {
      parts: { dialogs },
    });

    page.send('go', 'click');
    await runtime.idle();
    dialog.send('close', 'click', { a: 1 });
    await runtime.idle();

    expect(calls[1][2]).toEqual({ context: { before: { a: 1 } } });
  });

  it('keeps the results of the steps before', async () => {
    const request = { effect: 'request', request: 'requests.count' };
    const { page, runtime, texts } = openApp(
      [
        { ...request, id: 'first' },
        { ...request, id: 'second' },
        { ...OPEN, id: 'answer', when: '$results.second === 2' },
        show('$results'),
      ],
      {
        answers: { count: [1, 2] },
        parts: {
          dialogs: (core) => ({ ...smallDialogs(core), open: () => Promise.resolve('yes') }),
        },
      },
    );

    page.send('go', 'click');
    await runtime.idle();

    expect(texts()).toEqual(['{"first":1,"second":2,"answer":"yes"}']);
  });

  it('gives `null` for a dialog that closes with no result', async () => {
    const { page, dialog, runtime, texts } = openApp([
      { ...OPEN, id: 'answer' },
      show('$results.answer'),
    ]);

    page.send('go', 'click');
    await promisesDone();
    dialog.send('close', 'click');
    await runtime.idle();

    expect(texts()).toEqual(['null']);
  });

  it.each([{}, { id: 'answer' }])(
    'fails with %j when the part refuses the dialog',
    async (more) => {
      const { page, runtime, texts } = openApp(
        [{ ...OPEN, ...more, onError: [show('$error.message')] }, toast('never')],
        {
          parts: {
            dialogs: (core) => ({
              ...smallDialogs(core),
              open: () => Promise.reject(failure('STEP_FAILED', { message: 'No dialog' })),
            }),
          },
        },
      );

      page.send('go', 'click');
      await runtime.idle();

      expect(texts()).toEqual(['"No dialog"']);
    },
  );

  it.each<[string, Json, Json, string]>([
    ['first data that is a list', { data: '{{ $event.detail }}' }, [1], 'must be an object'],
    ['first data that is a text', { data: '{{ $event.detail }}' }, 'Ada', 'must be an object'],
    ['a function in the first data', { data: '{{ $event.detail }}' }, { a: () => 1 }, 'JSON'],
    ['a function in the context', { context: { a: '{{ $event.detail }}' } }, () => 1, 'JSON'],
  ])('fails for %s, and opens nothing', async (_name, more, detail, reason) => {
    const { page, runtime, core, issues } = openApp([{ ...OPEN, ...more }]);

    page.send('go', 'click', detail);
    await runtime.idle();

    expect(core.getState().dialog).toBeNull();
    expect(issues).toMatchObject([{ code: 'STEP_FAILED', path: '/handlers/go/0' }]);
    expect(issues[0].message).toContain(reason);
    expect(issues[0].message).not.toContain('Ada');
  });
});

describe('a request after the question of a dialog', () => {
  const ASK: Json = { effect: 'openDialog', id: 'ok', dialog: DIALOG };
  const DELETE: Json = {
    effect: 'request',
    request: 'requests.delete',
    when: '$results.ok !== null',
  };

  function deleteApp(steps: Json[], setup: RunAppSetup = {}) {
    return openApp(steps, { ...setup, answers: { delete: [1] } });
  }

  it('runs for a result, and not when another dialog takes the place', async () => {
    const { page, dialog, runtime, core, calls } = deleteApp([ASK, DELETE]);

    page.send('go', 'click');
    await promisesDone();
    const { key, id } = core.getState().page;
    void core.parts.dialogs.open('ask', { key, id }, { context: {} });
    await runtime.idle();
    expect(calls).toEqual([]);

    runtime.view.closeDialog();
    page.send('go', 'click');
    await promisesDone();
    dialog.send('close', 'click', true);
    await runtime.idle();
    expect(calls).toHaveLength(1);
  });

  it('does not run in the `onError` of a dialog that did not open', async () => {
    const { page, runtime, calls, texts } = deleteApp(
      [{ ...ASK, onError: [DELETE, show('$results')] }],
      {
        parts: {
          dialogs: (core) => ({
            ...smallDialogs(core),
            open: () => Promise.reject(failure('STEP_FAILED')),
          }),
        },
      },
    );

    page.send('go', 'click');
    await runtime.idle();

    expect(calls).toEqual([]);
    expect(texts()).toEqual(['{"ok":null}']);
  });

  it('does not run for the answer of an earlier question with the same `id`', async () => {
    const { page, runtime, core, calls } = runHandlers(
      stepsApp(
        [
          { effect: 'openDialog', id: 'ok', dialog: 'dialogs.ask' },
          { effect: 'openDialog', id: 'ok', dialog: 'dialogs.ask' },
          { effect: 'request', request: 'requests.delete', when: '$results.ok === true' },
        ],
        { dialogs: { ask: { body: [] } }, pages: { next: { path: '/next', body: [] } } },
      ),
      { answers: { delete: [1] } },
    );

    page.send('go', 'click');
    await promisesDone();
    core.parts.dialogs.close(true);
    openPage(core, 'next');
    await runtime.idle();

    expect(calls).toEqual([]);
  });

  it('runs when the author of the app asks nobody, because of the `when` of the dialog', async () => {
    const { page, runtime, core, calls, texts } = deleteApp([
      { ...ASK, when: 'false' },
      show('$results'),
      DELETE,
    ]);

    page.send('go', 'click');
    await runtime.idle();

    expect(core.getState().dialog).toBeNull();
    expect(texts()).toEqual(['{}']);
    expect(calls).toHaveLength(1);
  });
});

describe('the step `closeDialog`', () => {
  it('leaves out a key with no value in the result', async () => {
    const { page, dialog, runtime, texts } = openApp([
      { effect: 'openDialog', id: 'answer', dialog: DIALOG },
      show('$results.answer'),
    ]);

    page.send('go', 'click');
    await promisesDone();
    dialog.send('close', 'click', { name: 'Ada', phone: undefined, more: { city: undefined } });
    await runtime.idle();

    expect(texts()).toEqual(['{"name":"Ada","more":{}}']);
  });

  it('closes the dialog that the run opened', async () => {
    const late = lateAnswer();
    const { page, runtime, core, issues } = openApp(
      [
        { effect: 'openDialog', dialog: DIALOG },
        { effect: 'request', request: 'requests.save' },
        { effect: 'closeDialog' },
      ],
      { answers: { save: [late.answer] } },
    );

    page.send('go', 'click');
    await promisesDone();
    expect(core.getState().dialog?.id).toBe('ask');
    late.give(1);
    await runtime.idle();

    expect(core.getState().dialog).toBeNull();
    expect(issues).toEqual([]);
  });

  it('does not close a dialog that the user opened meanwhile, and tells the host', async () => {
    const late = lateAnswer();
    const { page, runtime, core, issues } = openApp(
      [
        { effect: 'openDialog', dialog: DIALOG },
        { effect: 'request', request: 'requests.save' },
        { effect: 'closeDialog' },
      ],
      { answers: { save: [late.answer] } },
    );

    page.send('go', 'click');
    await promisesDone();
    runtime.view.closeDialog();
    const { key, id } = core.getState().page;
    void core.parts.dialogs.open('ask', { key, id }, { context: {} });
    late.give(1);
    await runtime.idle();

    expect(core.getState().dialog?.id).toBe('ask');
    expect(issues).toMatchObject([
      {
        code: 'STEP_SKIPPED',
        message: expect.stringContaining('because the open dialog is not the one of this run.'),
      },
    ]);
  });

  it('does not close the dialog that another handler opened in the same moment', async () => {
    const { page, runtime, core, issues } = runHandlers(
      appOf(
        [
          input('name', { on: { blur: 'handlers.ask' } }),
          button('go', { on: { click: 'handlers.close' } }),
        ],
        {
          ask: [{ effect: 'openDialog', dialog: DIALOG }],
          close: [{ effect: 'closeDialog' }],
        },
        { dialogs: { ask: { body: [] } } },
      ),
    );

    page.send('name', 'blur');
    page.send('go', 'click');
    await runtime.idle();

    expect(core.getState().dialog?.id).toBe('ask');
    expect(issues.map(({ code }) => code)).toEqual(['STEP_SKIPPED']);
  });

  it.each([
    ['closes its own dialog', 'dialog', null, []],
    ['leaves the dialog of the user', 'page', 'ask', ['STEP_SKIPPED']],
  ] as const)(
    '%s after an `openDialog` that opened nothing',
    async (_name, startedIn, openAfter, codes) => {
      const app = runHandlers(
        appOf(
          [GO],
          { go: [{ effect: 'openDialog', dialog: DIALOG }, { effect: 'closeDialog' }] },
          { dialogs: { ask: { body: [GO] } } },
        ),
        {
          parts: {
            dialogs: (core) => ({ ...smallDialogs(core), open: () => Promise.resolve(null) }),
          },
        },
      );
      const { key, id } = app.core.getState().page;
      const dialog = { key: app.core.newSurfaceKey('ask'), id: 'ask', opener: { key, id } };
      app.core.update((state) => ({ ...state, dialog: { ...dialog, context: {} } }));

      app[startedIn].send('go', 'click');
      await app.runtime.idle();

      expect(app.core.getState().dialog?.id ?? null).toBe(openAfter);
      expect(app.issues.map(({ code }) => code)).toEqual(codes);
    },
  );

  it('does not answer the question of another run that opened its dialog in the same moment', async () => {
    const { page, runtime, core, calls } = runHandlers(
      appOf(
        [
          button('save', { on: { click: 'handlers.save' } }),
          button('delete', { on: { click: 'handlers.delete' } }),
        ],
        {
          save: [
            { effect: 'openDialog', dialog: 'dialogs.saving' },
            { effect: 'closeDialog', result: true },
          ],
          delete: [
            { effect: 'openDialog', id: 'ok', dialog: 'dialogs.question' },
            { effect: 'request', request: 'requests.delete', when: '$results.ok === true' },
          ],
        },
        { dialogs: { saving: { body: [] }, question: { body: [] } } },
      ),
      { answers: { delete: [1] } },
    );

    page.send('save', 'click');
    page.send('delete', 'click');
    await promisesDone();
    expect(core.getState().dialog?.id).toBe('question');
    runtime.view.closeDialog();
    await runtime.idle();

    expect(calls).toEqual([]);
  });

  it('lets a later step read the sources of the page that is still open', async () => {
    const { page, dialog, runtime, core, texts } = runHandlers(
      appOf(
        [button('ask', { on: { click: 'handlers.ask' } })],
        {
          ask: [{ effect: 'openDialog', dialog: 'dialogs.add' }],
          add: [
            { effect: 'closeDialog' },
            { effect: 'request', request: 'requests.add' },
            show('[$sources.orders.data, $sources.names.data, $route.page]'),
          ],
        },
        {
          sources: {
            orders: { request: 'requests.list' },
            names: { request: 'requests.list' },
          },
          page: { uses: ['sources.orders'] },
          dialogs: {
            add: {
              uses: ['sources.orders', 'sources.names'],
              body: [button('add', { on: { click: 'handlers.add' } })],
            },
          },
        },
      ),
      {
        requests: { list: { readOnly: true } },
        answers: {
          add: [
            () => core.update((state) => ({ ...state, sources: { orders: ready(['a', 'b']) } })),
          ],
        },
      },
    );
    const ready = (data: Json) => ({ status: 'ready' as const, data });
    core.update((state) => ({ ...state, sources: { orders: ready(['a']), names: ready(['n']) } }));

    page.send('ask', 'click');
    await promisesDone();
    dialog.send('add', 'click');
    await runtime.idle();

    // The source of the dialog has no record any more, so its last value stays.
    expect(texts()).toEqual(['[["a","b"],["n"],"home"]']);
  });

  it('fails for a result that is no JSON, and the dialog stays open', async () => {
    const { page, dialog, runtime, core, issues } = openApp([
      { effect: 'openDialog', dialog: DIALOG },
    ]);

    page.send('go', 'click');
    await promisesDone();
    dialog.send('close', 'click', () => 1);
    await runtime.idle();

    expect(core.getState().dialog?.id).toBe('ask');
    expect(issues).toMatchObject([{ code: 'STEP_FAILED', dialog: DIALOG }]);
  });
});
