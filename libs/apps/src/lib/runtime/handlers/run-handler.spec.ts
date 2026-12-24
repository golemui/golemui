import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { AppRuntimeIssueCode } from '../app-runtime-issue.js';
import { MOST_ROUNDS } from '../runtime-limits.js';
import { WHERE_CAUSE_IS } from '../secrets/cause-of-expression.js';
import type { Surface } from '../surface/surface.js';
import { lateAnswer, refusal } from '../testing/run-app.js';
import { button, input, type Json, repeater, text } from '../testing/widgets.js';
import {
  appOf,
  failure,
  hostRequests,
  promisesDone,
  runHandlers,
  show,
  stepsApp,
  toast,
} from './handlers.spec.utils.js';

const request = (more: Json = {}): Json => ({
  effect: 'request',
  request: 'requests.call',
  ...more,
});

/** A function of the host that throws. */
const fail = () => {
  throw new Error('Ada is rude');
};

describe('a run of a handler', () => {
  let consoleError: ReturnType<typeof vi.spyOn>;
  beforeEach(() => {
    consoleError = vi.spyOn(console, 'error').mockImplementation(() => undefined);
  });
  afterEach(() => {
    consoleError.mockRestore();
  });

  describe('the steps', () => {
    it('run one after the other, and a later one reads the result of a step with an `id`', async () => {
      const late = lateAnswer();
      const { page, texts, calls, runtime } = runHandlers(
        stepsApp([
          toast('first'),
          request({ id: 'one' }),
          request({ args: { from: '{{ $results.one.id }}' } }),
          show('$results'),
        ]),
        { answers: { call: [late.answer, 'no id'] } },
      );

      page.send('go', 'click');
      await promisesDone();
      expect(texts()).toEqual(['first']);
      expect(calls).toHaveLength(1);
      late.give({ id: 7 });
      await runtime.idle();

      expect(calls[1].args).toEqual({ from: 7 });
      expect(texts()).toEqual(['first', '{"one":{"id":7}}']);
    });

    it('do the first work at once, in the moment of the click', () => {
      const { page, texts, core } = runHandlers(stepsApp([toast('now'), toast('later')]));

      page.send('go', 'click');

      expect(texts()).toEqual(['now']);
      expect(core.getState().handlers).toEqual({ go: { status: 'running' } });
    });

    it('run only for a `when` that is exactly `true`', async () => {
      const { page, texts, runtime } = runHandlers(
        stepsApp([
          toast('1', { when: '$event.detail.number' }),
          toast('text', { when: '$event.detail.text' }),
          toast('object', { when: '$event.detail.object' }),
          toast('undefined', { when: '$event.detail.missing' }),
          toast('false', { when: '$event.detail.number === 2', id: 'none' }),
          toast('true', { when: '$event.detail.number === 1' }),
          show('$results'),
        ]),
      );

      page.send('go', 'click', { number: 1, text: 'true', object: { a: 1 } });
      await runtime.idle();

      expect(texts()).toEqual(['true', '{}']);
    });

    it('read in `when` the status of the own handler and the reason of the failed step', async () => {
      const onError = [
        toast('refused', { when: "$error.message === 'Refused'" }),
        toast('other', { when: "$error.message === 'Other'" }),
      ];
      const { page, texts, runtime } = runHandlers(
        stepsApp([
          toast('running', { when: "$handlers.go.status === 'running'" }),
          request({ onError }),
        ]),
        { answers: { call: [refusal({ message: 'Refused' })] } },
      );

      page.send('go', 'click');
      await runtime.idle();

      expect(texts()).toEqual(['running', 'refused']);
    });

    it('stay the ones of the start when a batch changes the handler', async () => {
      const late = lateAnswer();
      const { page, core, texts, runtime } = runHandlers(stepsApp([request(), toast('old')]), {
        answers: { call: [late.answer, 1] },
      });

      page.send('go', 'click');
      const { handlers } = stepsApp([request(), toast('new')]);
      core.update((state) => ({ ...state, document: { ...state.document, handlers } }));
      late.give(1);
      await runtime.idle();
      page.send('go', 'click');
      await runtime.idle();

      expect(texts()).toEqual(['old', 'new']);
    });

    it('do not compute the values of a step that `when` leaves out', async () => {
      const { page, issues, texts, runtime } = runHandlers(
        stepsApp([toast('{{ $fn.fail() }}', { when: '$event.detail === 1' }), toast('next')]),
        { options: { functions: { fail } } },
      );

      page.send('go', 'click');
      await runtime.idle();

      expect(texts()).toEqual(['next']);
      expect(issues).toEqual([]);
    });
  });

  describe('the names that a step reads', () => {
    it('are the event, the app, the address, and each source and handler with a status', async () => {
      const { page, core, texts, runtime } = runHandlers(
        appOf(
          [input('name'), button('go', { on: { click: 'handlers.go' } })],
          {
            go: [show('[$app, $route, $sources, $handlers]'), show('$event'), show('$results')],
            other: [],
            failed: [],
          },
          {
            app: { filter: 'open' },
            sources: {
              orders: { request: 'requests.list' },
              stock: { request: 'requests.list' },
            },
          },
        ),
        { requests: { list: { readOnly: true } } },
      );
      core.update((state) => ({
        ...state,
        sources: { orders: { status: 'ready', data: [1] } },
        handlers: { failed: { status: 'failed' } },
      }));

      page.send('go', 'click', { value: 1 });
      await runtime.idle();

      const [names, event, results] = texts().map((text) => JSON.parse(text));
      expect(names).toEqual([
        { filter: 'open' },
        { page: 'home', params: {}, query: {} },
        { orders: { status: 'ready', data: [1] }, stock: { status: 'idle' } },
        { go: { status: 'running' }, other: { status: 'idle' }, failed: { status: 'failed' } },
      ]);
      expect(event).toEqual({
        data: { name: null },
        detail: { value: 1 },
        widget: { uid: 'go', type: 'button' },
      });
      expect(results).toEqual({});
    });

    it('have the row of the repeater, and the row of a table is in `detail`', async () => {
      const detail = { row: { id: 9, hidden: 'secret', in: 5, out: 6 }, index: 2, key: 'out' };
      const { page, texts, runtime } = runHandlers(
        appOf([repeater('teams', [text('chart', '', { on: { click: 'handlers.go' } })])], {
          go: [
            show('[$event.row, $event.widget]'),
            show('[$event.detail.row.id, $event.detail.row[$event.detail.key]]'),
          ],
        }),
      );
      runtime.view.surfaces()[0].store.dispatch({
        type: 'SET_WIDGET_DATA',
        payload: { path: 'teams', data: [{}, {}] },
      });

      page.send('chart[1]', 'click', detail);
      await runtime.idle();

      expect(texts().map((text) => JSON.parse(text))).toEqual([
        [
          { index: 1, indexes: [1], path: 'teams.1' },
          { uid: 'chart', type: 'text' },
        ],
        [9, 6],
      ]);
    });

    it('have only `data` in the event of a submit', async () => {
      const { page, texts, runtime } = runHandlers(
        appOf(
          [input('name'), button('send', { actionType: 'submit' })],
          { go: [show('$event')] },
          {
            page: { on: { submit: 'handlers.go' } },
          },
        ),
      );
      page.type('name', 'Ada');

      page.submit();
      await runtime.idle();

      expect(texts()).toEqual(['{"data":{"name":"Ada"}}']);
    });

    it('are new at each step, except the event', async () => {
      const late = lateAnswer();
      const { page, core, texts, runtime } = runHandlers(
        stepsApp(
          [
            request(),
            show('[$app.count, $route.query, $sources.orders.data, $event.data, $event.detail]'),
          ],
          {
            body: [input('name')],
            app: { count: 0 },
            sources: { orders: { request: 'requests.list' } },
            page: { uses: ['sources.orders'] },
          },
        ),
        { answers: { call: [late.answer] }, requests: { list: { readOnly: true } } },
      );
      const row = { id: 1 };

      page.send('go', 'click', { row });
      row.id = 2;
      page.type('name', 'Ada');
      core.update((state) => ({
        ...state,
        app: { count: 1 },
        route: { ...state.route, query: { sort: 'name' } },
        sources: { orders: { status: 'ready', data: [2] } },
      }));
      late.give(null);
      await runtime.idle();

      expect(texts()).toEqual(['[1,{"sort":"name"},[2],{"name":null},{"row":{"id":1}}]']);
    });

    it('have no `$dialog` for a handler of the page below a dialog', async () => {
      const { page, texts, runtime, core } = runHandlers(
        stepsApp([show('$dialog')], {
          dialogs: { more: { body: [button('show', { on: { click: 'handlers.go' } })] } },
        }),
      );
      const { key, id } = core.getState().page;
      void core.parts.dialogs.open('more', { key, id }, { context: { id: 5 } });

      page.send('go', 'click');
      await runtime.idle();

      expect(texts()).toEqual(['nothing']);
    });

    it('have `$dialog` only for a handler that a dialog started', async () => {
      const { page, dialog, texts, runtime } = runHandlers(
        appOf(
          [button('open', { on: { click: 'handlers.open' } })],
          {
            open: [{ effect: 'openDialog', dialog: 'dialogs.more', context: { id: 5 } }],
            show: [show('$dialog'), { effect: 'closeDialog' }, show('$dialog')],
          },
          { dialogs: { more: { body: [button('show', { on: { click: 'handlers.show' } })] } } },
        ),
      );

      page.send('open', 'click');
      await promisesDone();
      dialog.send('show', 'click');
      await runtime.idle();

      expect(texts()).toEqual(['{"id":5}', '{"id":5}']);
    });
  });

  describe('a step that fails', () => {
    const REFUSAL = { message: 'No', fields: { name: 'Taken' }, code: 'conflict' };

    it('stops the list, and its `onError` reads the reason and the results of before', async () => {
      const { page, texts, toasts, issues, core, runtime } = runHandlers(
        stepsApp([
          request({ id: 'one' }),
          request({
            id: 'two',
            onError: [show('[$error, $results]'), request({ id: 'three' }), show('$results.three')],
          }),
          toast('never'),
        ]),
        {
          answers: { call: ['first', refusal(REFUSAL), 3] },
        },
      );

      page.send('go', 'click');
      await runtime.idle();

      expect(texts()).toEqual([
        '[{"message":"No","fields":{"name":"Taken"},"code":"conflict"},{"one":"first"}]',
        '3',
      ]);
      expect(core.getState().handlers).toEqual({ go: { status: 'failed' } });
      expect(issues).toEqual([]);
      expect(toasts.some(({ failed }) => failed)).toBe(false);
    });

    it('runs the `onError` of a step in an `onError` with its own reason', async () => {
      const { page, texts, runtime } = runHandlers(
        stepsApp([
          request({
            onError: [request({ onError: [show('$error.message')] }), toast('never')],
          }),
        ]),
        { answers: { call: [refusal({ message: 'one' }), refusal({ message: 'two' })] } },
      );

      page.send('go', 'click');
      await runtime.idle();

      expect(texts()).toEqual(['"two"']);
    });

    it('gives one issue and one fixed message with no `onError`, and no text of the server', async () => {
      const { page, runtime, issues } = runHandlers(
        stepsApp([request({ onError: [request(), toast('never')] }), toast('never')]),
        {
          answers: {
            call: [refusal({ message: 'Ada is rude' }), refusal({ message: 'Ada is rude' })],
          },
          options: { onToast: undefined },
        },
      );

      page.send('go', 'click');
      await runtime.idle();

      expect(runtime.view.messages()).toEqual([
        {
          id: '1',
          level: 'error',
          text: 'This did not work. Please try again.',
          failed: true,
        },
      ]);
      expect(issues).toEqual([
        {
          code: 'REQUEST_FAILED',
          severity: 'error',
          message:
            'The step "request" with the request "call" of the handler "go" failed. The code of the ' +
            'host threw or rejected. The cause is in the console.',
          page: 'pages.home',
          path: '/handlers/go/0/onError/0',
        },
      ]);
    });

    it.each<AppRuntimeIssueCode>([
      'REQUEST_NOT_ALLOWED',
      'INVALID_REQUEST_ARGS',
      'INVALID_REQUEST_RESULT',
      'VALUE_TOO_LARGE',
      'COMPUTATION_TOO_LARGE',
    ])('gives the issue %s with its reason, also with an `onError`', async (code) => {
      const { page, runtime, issues, texts } = runHandlers(
        stepsApp([request({ onError: [show('$error.message')] })]),
        {
          requests: { call: {} },
          parts: {
            sources: (core) => ({
              ...hostRequests(core),
              request: () => Promise.reject(failure(code, { message: '"id" is missing.' })),
            }),
          },
        },
      );

      page.send('go', 'click');
      await runtime.idle();

      expect(texts()).toEqual(['"\\"id\\" is missing."']);
      expect(issues.map((issue) => [issue.code, issue.message])).toEqual([
        [
          code,
          'The step "request" with the request "call" of the handler "go" failed. "id" is missing.',
        ],
      ]);
      expect(consoleError).not.toHaveBeenCalled();
    });

    it('writes the text of another part with `STEP_FAILED` only into the console', async () => {
      const { page, runtime, issues } = runHandlers(stepsApp([request()]), {
        requests: { call: {} },
        parts: {
          sources: (core) => ({
            ...hostRequests(core),
            request: () => Promise.reject(failure('STEP_FAILED', { message: 'Wrong for Ada' })),
          }),
        },
      });

      page.send('go', 'click');
      await runtime.idle();

      expect(issues.map(({ message }) => message)).toEqual([
        'The step "request" with the request "call" of the handler "go" failed. The cause is in ' +
          'the console.',
      ]);
      expect(consoleError).toHaveBeenCalledWith('Wrong for Ada');
    });

    it('can fail at its `when` and at one of its values, and the issue names the place', async () => {
      const { page, runtime, issues, texts } = runHandlers(
        appOf(
          [
            button('when', { on: { click: 'handlers.when' } }),
            button('value', { on: { click: 'handlers.value' } }),
            button('large', { on: { click: 'handlers.large' } }),
          ],
          {
            when: [toast('never', { when: '$fn.fail() === 1' })],
            value: [toast('{{ $fn.fail() }}', { onError: [show('$error')] })],
            large: [toast('{{ $fn.many() }}')],
          },
        ),
        { options: { functions: { fail, many: () => Array.from({ length: 200_000 }, () => 1) } } },
      );

      ['when', 'value', 'large'].forEach((uid) => page.send(uid, 'click'));
      await runtime.idle();

      expect(issues.map(({ code, path, message }) => [code, path, message])).toEqual([
        [
          'STEP_FAILED',
          '/handlers/when/0',
          `The step "toast" of the handler "when" failed. An expression of the app throws. ${WHERE_CAUSE_IS}`,
        ],
        [
          'VALUE_TOO_LARGE',
          '/handlers/large/0',
          `The step "toast" of the handler "large" failed. A computed value is too large. ${WHERE_CAUSE_IS}`,
        ],
      ]);
      expect(texts()).toContain('{"message":"An expression of the app throws."}');
      // The `onError` handles this failure, so no issue names the wrong expression.
      expect(consoleError.mock.calls).toEqual([
        [
          'The step "toast" of the handler "value" failed at /handlers/value/0. ' +
            `An expression of the app throws. ${WHERE_CAUSE_IS}`,
        ],
      ]);
    });

    it.each([new Error('Ada'), 'Ada', null])(
      'writes %s, which no part made, into the console only with `devTools`',
      async (fault) => {
        for (const devTools of [false, true]) {
          const { page, runtime, issues, texts } = runHandlers(
            stepsApp([request({ onError: [show('$error'), request()] })]),
            {
              requests: { call: {} },
              options: { devTools },
              parts: {
                sources: (core) => ({
                  ...hostRequests(core),
                  request: () => Promise.reject(fault),
                }),
              },
            },
          );

          page.send('go', 'click');
          await runtime.idle();

          expect(texts()[0]).toBe('{"message":"The step failed."}');
          const handled = [
            'The step "request" with the request "call" of the handler "go" failed at ' +
              `/handlers/go/0. ${WHERE_CAUSE_IS}`,
          ];
          expect(consoleError.mock.calls).toEqual(
            devTools ? [[fault], handled, [fault]] : [handled],
          );
          consoleError.mockClear();
          expect(JSON.stringify(issues)).not.toContain('Ada');
          expect(issues.map(({ message }) => message)).toEqual([
            `The step "request" with the request "call" of the handler "go" failed. ${WHERE_CAUSE_IS}`,
          ]);
        }
      },
    );

    it('gives an issue with no `path` after the handler changed', async () => {
      const late = lateAnswer();
      const { page, core, runtime, issues } = runHandlers(stepsApp([request()]), {
        answers: { call: [late.answer] },
      });

      page.send('go', 'click');
      core.update((state) => ({
        ...state,
        document: { ...state.document, handlers: { go: [toast('new')] } },
      }));
      late.refuse({ message: 'No' });
      await runtime.idle();

      expect(issues).toHaveLength(1);
      expect(issues[0]).not.toHaveProperty('path');
    });

    it('writes no place for a handled step after the handler changed', async () => {
      const late = lateAnswer();
      const steps = [request(), toast('{{ $fn.fail() }}', { onError: [] })];
      const { page, core, runtime } = runHandlers(stepsApp(steps), {
        answers: { call: [late.answer] },
        options: { functions: { fail } },
      });

      page.send('go', 'click');
      core.update((state) => ({
        ...state,
        document: { ...state.document, handlers: { go: [toast('new')] } },
      }));
      late.give(null);
      await runtime.idle();

      expect(consoleError.mock.calls).toEqual([
        [
          'The step "toast" of the handler "go" failed. An expression of the app throws. ' +
            WHERE_CAUSE_IS,
        ],
      ]);
    });

    it('writes nothing about a request that the host refused and the app handled', async () => {
      const { page, runtime, issues } = runHandlers(stepsApp([request({ onError: [] })]), {
        answers: { call: [refusal({ message: 'No' })] },
        parts: { sources: hostRequests },
      });

      page.send('go', 'click');
      await runtime.idle();

      expect(consoleError).not.toHaveBeenCalled();
      expect(issues).toEqual([]);
    });
  });

  describe('the status', () => {
    const ROWS = appOf(
      [
        repeater('lines', [button('save', { on: { click: 'handlers.save' } })], {
          defaultValue: [{}, {}],
        }),
        text('status', '{{ $handlers.save.status }}'),
      ],
      { save: [request({ onError: [] })] },
    );

    it('is `failed` until the next run', async () => {
      const { page, runtime } = runHandlers(ROWS, {
        answers: { call: [refusal({}), 1] },
      });
      const status = () => page.widget('status').props.value;

      expect(status()).toBe('idle');
      page.send('save[0]', 'click');
      expect(status()).toBe('running');
      await runtime.idle();
      expect(status()).toBe('failed');
      page.send('save[1]', 'click');
      expect(status()).toBe('running');
      await runtime.idle();
      expect(status()).toBe('idle');
    });

    it('is `running` while one of two runs works, and then `failed` when one of them failed', async () => {
      const late = lateAnswer();
      const { page, runtime } = runHandlers(ROWS, {
        answers: { call: [refusal({}), late.answer] },
      });
      const status = () => page.widget('status').props.value;

      page.send('save[0]', 'click');
      page.send('save[1]', 'click');
      await promisesDone();
      expect(status()).toBe('running');
      late.give(1);
      await runtime.idle();

      expect(status()).toBe('failed');
    });

    it('forgets the failure of a row that ran again with no failure', async () => {
      const late = lateAnswer();
      const { page, runtime } = runHandlers(ROWS, {
        answers: { call: [refusal({}), late.answer, 1] },
      });

      page.send('save[0]', 'click');
      page.send('save[1]', 'click');
      await promisesDone();
      page.send('save[0]', 'click');
      late.give(1);
      await runtime.idle();

      expect(page.widget('status').props.value).toBe('idle');
    });

    it('is the one of each handler, and a second run of a handler changes nothing', async () => {
      const { page, core, runtime } = runHandlers(
        appOf(
          [
            repeater('lines', [button('save', { on: { click: 'handlers.save' } })], {
              defaultValue: [{}, {}],
            }),
            button('load', { on: { click: 'handlers.load' } }),
          ],
          { save: [request()], load: [request()] },
        ),
        { answers: { call: [1, 1, 1] } },
      );

      page.send('save[0]', 'click');
      page.send('load', 'click');
      const { handlers } = core.getState();
      expect(handlers).toEqual({ save: { status: 'running' }, load: { status: 'running' } });
      page.send('save[1]', 'click');
      expect(core.getState().handlers).toBe(handlers);
      await runtime.idle();

      expect(core.getState().handlers).toEqual({
        save: { status: 'idle' },
        load: { status: 'idle' },
      });
    });

    it('stays `running` between a run that failed and the start that waited', async () => {
      const { page, core, runtime } = runHandlers(
        appOf(
          [
            input('name', { on: { change: 'handlers.save' } }),
            text('status', '{{ $handlers.save.status }}'),
          ],
          { save: [request()] },
        ),
        { answers: { call: [refusal({}), 1] } },
      );
      const seen: string[] = [];
      const [{ store }] = runtime.view.surfaces();
      store.state$.subscribe(() => seen.push(page.widget('status').props.value));

      page.type('name', 'A');
      page.type('name', 'Ad');
      await runtime.idle();

      expect(seen.filter((status, index) => status !== seen[index - 1])).toEqual([
        'idle',
        'running',
        'idle',
      ]);
      expect(core.getState().handlers['save'].status).toBe('idle');
    });
  });

  describe('the end of the app', () => {
    it('stops the run at `dispose()`: no later step and no callback', async () => {
      const late = lateAnswer();
      const { page, runtime, calls, texts, issues, events } = runHandlers(
        stepsApp([request(), { effect: 'emit', name: 'saved' }, toast('never'), request()]),
        { answers: { call: [late.answer, 1] } },
      );

      page.send('go', 'click');
      runtime.dispose();
      late.give(1);
      await promisesDone();

      expect(calls).toHaveLength(1);
      expect([texts(), issues, events]).toEqual([[], [], []]);
    });

    it('shows no message when the host calls `dispose()` for the issue of a failed step', async () => {
      const app = runHandlers(stepsApp([request()]), {
        answers: { call: [refusal({})] },
        options: { onIssue: () => app.runtime.dispose() },
      });

      app.page.send('go', 'click');
      await promisesDone();

      expect(app.texts()).toEqual([]);
    });

    it('runs no `onError` for a request that fails after `dispose()`', async () => {
      const late = lateAnswer();
      const { page, runtime, issues, calls } = runHandlers(
        stepsApp([request({ onError: [request()] })]),
        { answers: { call: [late.answer, 1] } },
      );

      page.send('go', 'click');
      runtime.dispose();
      late.refuse({ message: 'No' });
      await promisesDone();

      expect(calls).toHaveLength(1);
      expect(issues).toEqual([]);
    });

    it('goes on after `stop()`', async () => {
      const late = lateAnswer();
      const { page, runtime, texts } = runHandlers(stepsApp([request(), toast('saved')]), {
        answers: { call: [late.answer] },
      });

      page.send('go', 'click');
      runtime.stop();
      late.give(1);
      await runtime.idle();

      expect(texts()).toEqual(['saved']);
    });
  });

  describe('`idle()`', () => {
    it('waits for each step and for the start that waits', async () => {
      const [first, second] = [lateAnswer(), lateAnswer()];
      const { page, runtime, texts } = runHandlers(
        appOf([input('name', { on: { change: 'handlers.save' } })], {
          save: [request(), show('$event.data.name')],
        }),
        { answers: { call: [first.answer, second.answer] } },
      );
      let isIdle = false;

      page.type('name', 'A');
      page.type('name', 'Ada');
      const idle = runtime.idle().then(() => {
        isIdle = true;
      });
      await promisesDone();
      expect(isIdle).toBe(false);
      first.give(1);
      await promisesDone();
      expect(isIdle).toBe(false);
      second.give(1);
      await idle;

      expect(texts()).toEqual(['"A"', '"Ada"']);
    });

    it('does not wait for a person in a dialog, and waits for the steps after it', async () => {
      const { page, dialog, runtime, texts } = runHandlers(
        appOf(
          [button('open', { on: { click: 'handlers.open' } })],
          {
            open: [
              { effect: 'openDialog', id: 'answer', dialog: 'dialogs.ask' },
              request(),
              show('$results.answer'),
            ],
            close: [{ effect: 'closeDialog', result: 'yes' }],
          },
          { dialogs: { ask: { body: [button('yes', { on: { click: 'handlers.close' } })] } } },
        ),
        { answers: { call: [1, 2] } },
      );

      page.send('open', 'click');
      await runtime.idle();
      expect(texts()).toEqual([]);
      dialog.send('yes', 'click');
      await runtime.idle();
      expect(texts()).toEqual(['"yes"']);
      page.send('open', 'click');
      await runtime.idle();
      runtime.view.closeDialog();
      await runtime.idle();

      expect(texts()).toEqual(['"yes"', 'null']);
    });
  });

  it('can start again after the runtime dropped the work of its start', async () => {
    // The runtime stops after the last round, so one of these clicks loses the work that follows.
    for (let clickRound = MOST_ROUNDS - 4; clickRound <= MOST_ROUNDS; clickRound += 1) {
      const { page, core, runtime, issues, texts } = runHandlers(stepsApp([toast('done')]));
      let round = 0;
      const end = runtime.view.subscribe(() => {
        round += 1;
        core.update((state) => ({ ...state, messages: [] }));
        if (round === clickRound) {
          page.send('go', 'click');
        }
      });
      core.update((state) => ({ ...state, messages: [] }));
      await runtime.idle();
      expect(issues.map(({ code }) => code)).toEqual(['TOO_MUCH_WORK']);
      const runsBefore = texts().length;
      end();

      page.send('go', 'click');
      await runtime.idle();

      expect(texts()).toHaveLength(runsBefore + 1);
      expect(core.getState().handlers).toEqual({ go: { status: 'idle' } });
    }
  });

  it('does not start for a handler that a batch removed, with a warning', async () => {
    const { page, core, runtime, issues } = runHandlers(stepsApp([toast('never')]));
    core.update((state) => ({ ...state, document: { ...state.document, handlers: {} } }));

    page.send('go', 'click');
    page.send('go', 'click');
    await runtime.idle();

    const issue = {
      code: 'PART_MISSING',
      severity: 'warning',
      message: 'The app has no handler "go", so the event did nothing.',
      page: 'pages.home',
    };
    expect(issues).toEqual([issue, issue]);
    expect(core.getState().handlers).toEqual({});
  });

  it.each(['constructor', '__proto__'])(
    'has no handler with the name `%s` of each object',
    (id) => {
      const { core, issues } = runHandlers(stepsApp([toast('never')]));
      const surface = core.surface(core.getState().page.key) as Surface;

      core.parts.handlers.startFromSubmit(surface, id, { caller: 'user', by: 'submit' });

      expect(issues.map(({ code }) => code)).toEqual(['PART_MISSING']);
      expect(core.getState().handlers).toEqual({});
    },
  );
});
