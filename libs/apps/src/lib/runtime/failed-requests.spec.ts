import { addLayoutParts, toDomId } from '@golemui/core/internals';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { AppFailedRequest } from './app-failed-request.js';
import {
  lateAnswer,
  refusal,
  runApp,
  type RunAppSetup,
  type TestAnswer,
  type TestApp,
} from './testing/run-app.js';
import { button, input, type Json, repeater, text } from './testing/widgets.js';

const REFUSED = refusal({
  message: 'The server refused "Ada".',
  fields: { name: 'Taken by Ada' },
  code: 'NAME_TAKEN',
});

const alert = (uid: string, value: string, more: Json = {}): Json => ({
  kind: 'display',
  type: 'alert',
  uid,
  ...more,
  props: { text: value, ...more.props },
});

const set = (path: string, value: Json): Json => ({ effect: 'set', path: `app.${path}`, value });
const toast = (value: string): Json => ({ effect: 'toast', level: 'error', text: value });
const showFields: Json = { effect: 'formErrors', issues: '{{ $error.fields }}' };

/** Makes the step that saves. Its `onError` has the steps of the test. */
const save = (onError?: Json[]): Json => ({
  effect: 'request',
  request: 'requests.save',
  ...(onError === undefined ? {} : { onError }),
});

/** Makes an app with an input `name` and a button `go` that starts the steps. */
function appWith(steps: Json[], { body = [], page = {}, ...more }: Json = {}): Json {
  const start = { path: '/', body: [input('name'), goButton, ...body], ...page };
  return {
    formatVersion: 1,
    start: 'pages.home',
    handlers: { go: steps },
    ...more,
    pages: { home: start, ...more.pages },
  };
}

const goButton = button('go', { on: { click: 'handlers.go' } });

function run(
  document: Json,
  answers: { [requestId: string]: readonly TestAnswer[] } = { save: [REFUSED] },
  more: RunAppSetup = {},
): TestApp {
  return runApp(document, { ...more, answers });
}

/** Clicks on the button and gives what the host got for the failures. */
async function failuresAfterClick(app: TestApp): Promise<AppFailedRequest[]> {
  const before = app.failedRequests.length;
  app.page.send('go', 'click');
  await app.runtime.idle();
  return app.failedRequests.slice(before);
}

async function shownAfterClick(app: TestApp): Promise<(readonly string[])[]> {
  return (await failuresAfterClick(app)).map(({ shown }) => shown);
}

describe('onRequestFailed', () => {
  let removeLayout: (() => void) | undefined;
  beforeEach(() => {
    vi.spyOn(console, 'error').mockImplementation(() => undefined);
  });
  afterEach(() => {
    removeLayout?.();
    removeLayout = undefined;
    vi.restoreAllMocks();
  });

  describe('for a step that fails', () => {
    it('names the request, the code and the step', async () => {
      const app = run(appWith([toast('Wait'), save([])]));

      expect(await failuresAfterClick(app)).toEqual([
        {
          request: 'save',
          code: 'REQUEST_FAILED',
          path: '/handlers/go/1',
          shown: [],
        },
      ]);
    });

    it('has no text of the server and no text of the user', async () => {
      const app = run(appWith([save([showFields, toast('{{ $error.message }}')])]));
      app.page.type('name', 'Ada');

      expect(JSON.stringify(await failuresAfterClick(app))).not.toMatch(/Ada|NAME_TAKEN/);
    });

    it('comes one time at the end of the run, before `idle()` ends', async () => {
      const answer = lateAnswer();
      const document = appWith([save([{ ...save([]), request: 'requests.log' }, toast('Sorry')])]);
      const app = run(document, { save: [REFUSED], log: [answer.answer] });
      app.page.send('go', 'click');
      await vi.waitFor(() => expect(app.calls).toHaveLength(2));
      expect(app.failedRequests).toEqual([]);

      answer.give(null);
      await app.runtime.idle();

      expect(app.failedRequests.map(({ shown }) => shown)).toEqual([['toast']]);
    });

    it('gives no new issue for a failure that an `onError` handles', async () => {
      const app = run(appWith([save([])]));
      await failuresAfterClick(app);

      expect(app.issues).toEqual([]);
    });

    it('comes also for args that the app cannot compute', async () => {
      const step = { ...save([]), args: { ids: '{{ $app.id.map((id) => id) }}' } };
      const app = run(appWith([step], { app: { id: 1 } }));

      expect(await failuresAfterClick(app)).toMatchObject([
        { request: 'save', code: 'STEP_FAILED', shown: [] },
      ]);
      expect(app.calls).toEqual([]);
    });

    it('comes for a step `reload`, one time and with the path of the step', async () => {
      const steps = [{ effect: 'reload', source: 'sources.orders', onError: [] }];
      const document = appWith(steps, {
        sources: { orders: { request: 'requests.orders' } },
        page: { uses: ['sources.orders'] },
      });
      const app = run(document, { orders: [REFUSED] }, READ_ONLY);

      expect(await failuresAfterClick(app)).toEqual([
        {
          request: 'orders',
          code: 'REQUEST_FAILED',
          path: '/handlers/go/0',
          shown: [],
        },
      ]);
    });

    it('comes for a `when` that throws, because the user waits for the step', async () => {
      const app = run(appWith([{ ...save([]), when: '$app.id.includes(1)' }], { app: { id: 1 } }));

      expect(await failuresAfterClick(app)).toMatchObject([
        { request: 'save', code: 'STEP_FAILED', path: '/handlers/go/0', shown: [] },
      ]);
      expect(app.calls).toEqual([]);
    });

    it('comes for a step `reload` whose source is gone since the step started', async () => {
      const answer = lateAnswer();
      const document = appWith([{ effect: 'reload', source: 'sources.orders', onError: [] }], {
        sources: { orders: { request: 'requests.orders' } },
        page: { uses: ['sources.orders'] },
      });
      const app = run(
        document,
        { orders: [answer.answer] },
        { requests: { orders: { readOnly: true } } },
      );
      app.page.send('go', 'click');
      await vi.waitFor(() => expect(app.calls).toHaveLength(1));

      app.core.update((state) => ({ ...state, document: { ...state.document, sources: {} } }));
      await app.runtime.idle();

      expect(app.failedRequests).toMatchObject([{ request: 'orders', code: 'STEP_FAILED' }]);
    });

    it('comes for no other step', async () => {
      const app = run(appWith([{ ...showFields, issues: '{{ $event.widget.uid }}', onError: [] }]));

      expect(await failuresAfterClick(app)).toEqual([]);
    });

    it('comes for each failure of a run, with what the user saw after it', async () => {
      const document = appWith([
        save([toast('Not saved'), { ...save([]), request: 'requests.log' }]),
      ]);
      const app = run(document, { save: [REFUSED], log: [REFUSED] });

      expect(await failuresAfterClick(app)).toMatchObject([
        { request: 'save', path: '/handlers/go/0', shown: ['toast'] },
        { request: 'log', path: '/handlers/go/0/onError/1', shown: [] },
      ]);
    });

    it('does not come after `dispose()`', async () => {
      const answer = lateAnswer();
      const app = run(appWith([save([])]), { save: [answer.answer] });
      app.page.send('go', 'click');

      app.runtime.dispose();
      answer.refuse({});
      await new Promise((resolve) => setTimeout(resolve));

      expect(app.failedRequests).toEqual([]);
    });
  });

  describe('a message', () => {
    it('is the fixed one for a step with no `onError`', async () => {
      expect(await shownAfterClick(run(appWith([save()])))).toEqual([['toast']]);
    });

    it('is in English when the translator gives no text, and the run ends', async () => {
      const translate = ((key: string) => (key.startsWith('golemui.app') ? {} : key)) as never;
      const localization = { lang: 'es-ES', translate, subscribe: () => () => undefined };
      const app = run(appWith([save()]), undefined, { options: { localization } });

      expect(await shownAfterClick(app)).toEqual([['toast']]);
      expect(app.toasts).toMatchObject([{ text: 'This did not work. Please try again.' }]);
      expect(app.core.getState().handlers['go']?.status).toBe('failed');
    });

    it('is a step `toast` with a text', async () => {
      const app = run(appWith([save([toast('Sorry')])]));
      const empty = run(appWith([save([toast('{{ $error.none }}')])]));

      expect(await shownAfterClick(app)).toEqual([['toast']]);
      expect(await shownAfterClick(empty)).toEqual([[]]);
    });

    it('does not count after `stop()`, except for a host that shows it itself', async () => {
      const stopped = async (options: RunAppSetup['options']) => {
        const answer = lateAnswer();
        const app = run(appWith([save([toast('Sorry')])]), { save: [answer.answer] }, { options });
        app.page.send('go', 'click');
        app.runtime.stop();
        answer.refuse({});
        await app.runtime.idle();
        return app.failedRequests.map(({ shown }) => shown);
      };

      expect(await stopped({ onToast: undefined })).toEqual([[]]);
      expect(await stopped({})).toEqual([['toast']]);
    });
  });

  describe('a message at an input', () => {
    it('counts when the failure has one for an input on the screen', async () => {
      expect(await shownAfterClick(run(appWith([save([showFields])])))).toEqual([['inputMessage']]);
    });

    it('does not count when the failure has none, or one for no input on the screen', async () => {
      const refusals = [
        refusal({}),
        refusal({ fields: { name: '' } }),
        refusal({ fields: { other: 'Wrong', hidden: 'Wrong', fixed: 'Wrong' } }),
      ];
      const body = [
        input('hidden', { include: { when: 'false' } }),
        input('fixed', { readonly: true }),
      ];
      const app = run(appWith([save([showFields])], { body }), { save: refusals });

      for (const answer of refusals) {
        expect(await shownAfterClick(app), JSON.stringify(answer)).toEqual([[]]);
      }
    });

    it('does not count when the document gives only spaces', async () => {
      const app = run(appWith([save([{ effect: 'formErrors', issues: { name: ' ' } }])]));

      expect(await shownAfterClick(app)).toEqual([[]]);
    });

    it('does not count after `stop()`', async () => {
      const answer = lateAnswer();
      const app = run(appWith([save([showFields])]), { save: [answer.answer] });
      app.page.send('go', 'click');
      app.runtime.stop();
      answer.refuse({ fields: { name: 'Taken' } });
      await app.runtime.idle();

      expect(app.failedRequests.map(({ shown }) => shown)).toEqual([[]]);
    });

    it('counts in a tab only while the tab is open', async () => {
      const tabs = {
        kind: 'layout',
        type: 'tabs',
        uid: 'parts',
        children: [text('first', 'One'), input('city')],
      };
      const answer = refusal({ fields: { city: 'Unknown' } });
      const app = run(appWith([save([showFields])], { body: [tabs] }), { save: [answer, answer] });
      let openPart = 'first';
      const { formName } = app.page.view().store.getState();
      removeLayout = addLayoutParts(toDomId(formName, 'parts'), {
        isOpen: (uid) => uid === openPart,
        open: () => undefined,
      });

      expect(await shownAfterClick(app)).toEqual([[]]);
      openPart = 'city';
      expect(await shownAfterClick(app)).toEqual([['inputMessage']]);
    });

    describe('while a second request of the `onError` runs', () => {
      const lines = repeater('lines', [input('lines.items.name')], { defaultValue: [{}, {}] });
      const failAndThen = async (path: string, change: (app: TestApp) => void) => {
        const log = lateAnswer();
        const document = appWith([save([showFields, { ...save([]), request: 'requests.log' }])], {
          body: [lines],
        });
        const app = run(document, {
          save: [refusal({ fields: { [path]: 'Taken' } })],
          log: [log.answer],
        });
        app.page.send('go', 'click');
        await vi.waitFor(() => expect(app.calls).toHaveLength(2));
        change(app);
        log.give(null);
        await app.runtime.idle();
        return app.failedRequests.map(({ shown }) => shown);
      };

      it('still counts after the row of the input moved', async () => {
        const removeFirstRow = (app: TestApp) => app.page.removeRow('lines', 0);

        expect(await failAndThen('lines.1.name', removeFirstRow)).toEqual([['inputMessage']]);
      });

      it('does not count when the input has a message of its own instead', async () => {
        const reportOwnMessage = (app: TestApp) => {
          app.page.type('name', 'Ada');
          app.page.view().store.dispatch({
            type: 'INJECT_VALIDATION_ISSUES',
            payload: { path: 'name', issues: ['Half a name'], reportedByWidget: true },
          });
        };

        expect(await failAndThen('name', reportOwnMessage)).toEqual([[]]);
      });
    });

    it('does not count on the page behind an open dialog', async () => {
      const answer = lateAnswer();
      const document = appWith([save([showFields])], {
        handlers: {
          go: [save([showFields])],
          open: [{ effect: 'openDialog', dialog: 'dialogs.help' }],
        },
        body: [button('help', { on: { click: 'handlers.open' } })],
        dialogs: { help: { title: 'Help', body: [text('helpText', 'Help')] } },
      });
      const app = run(document, { save: [answer.answer] });
      app.page.send('go', 'click');
      app.page.send('help', 'click');

      answer.refuse({ fields: { name: 'Taken' } });
      await app.runtime.idle();

      expect(app.page.messages('name')).toEqual(['Taken']);
      expect(app.failedRequests.map(({ shown }) => shown)).toEqual([[]]);
    });
  });

  it('is behind the question about unsaved changes, so nothing on the page counts', async () => {
    const answer = lateAnswer();
    const problem = alert('problem', 'Not saved', { include: { when: '$app.hasFailed' } });
    const leave = button('leave', { on: { click: 'handlers.leave' } });
    const document = appWith([save([showFields, set('hasFailed', true)])], {
      app: { hasFailed: false },
      sources: { order: { request: 'requests.order', auto: true } },
      page: { uses: ['sources.order'], draft: { from: 'sources.order' } },
      body: [problem, leave],
      pages: { help: { path: '/help', body: [text('help', 'Help')] } },
    });
    document.handlers.leave = [{ effect: 'navigate', page: 'pages.help' }];
    const answers = { order: [{ name: 'Ada' }], save: [answer.answer, REFUSED] };
    const app = run(document, answers, { requests: { order: { readOnly: true } } });
    await app.runtime.idle();
    app.page.type('name', 'Linus');
    app.page.send('go', 'click');
    app.page.send('leave', 'click');
    await vi.waitFor(() => expect(app.runtime.view.leaveQuestion()).not.toBeNull());

    answer.refuse(REFUSED.reason);
    await vi.waitFor(() => expect(app.failedRequests).toHaveLength(1));
    app.runtime.view.answerLeave('stay');

    expect(app.failedRequests).toMatchObject([{ request: 'save', shown: [] }]);
    expect(await shownAfterClick(app)).toEqual([['inputMessage']]);
  });

  describe('a dialog', () => {
    const open: Json = { effect: 'openDialog', dialog: 'dialogs.sorry' };
    const body = [
      text('sorryText', 'Not saved'),
      button('ok', { on: { click: 'handlers.close' } }),
    ];
    const appThatOpens = (onError: Json[]) =>
      run(
        appWith([], {
          handlers: { go: [save(onError)], close: [{ effect: 'closeDialog' }] },
          dialogs: { sorry: { title: 'Sorry', body } },
        }),
      );

    it('counts when the `onError` opened it', async () => {
      expect(await shownAfterClick(appThatOpens([open]))).toEqual([['dialog']]);
    });

    it('does not count when a later step closed it', async () => {
      const app = appThatOpens([open, { effect: 'closeDialog' }]);

      expect(await shownAfterClick(app)).toEqual([[]]);
    });

    it('counts when the step waited until the user closed it', async () => {
      const app = appThatOpens([{ ...open, id: 'answer' }]);
      app.page.send('go', 'click');
      await vi.waitFor(() => expect(app.core.getState().dialog).not.toBeNull());
      app.dialog.send('ok', 'click');
      await app.runtime.idle();

      expect(app.failedRequests.map(({ shown }) => shown)).toEqual([['dialog']]);
    });
  });

  it('looks at the screen before the next run of the same handler starts', async () => {
    const steps = [
      { effect: 'formErrors', issues: { city: null } },
      { ...save([showFields]), args: { name: '{{ $event.data.name }}' } },
    ];
    const body = [input('city'), input('search', { on: { change: 'handlers.go' } })];
    const answer = lateAnswer();
    const app = run(appWith(steps, { body }), { save: [answer.answer, {}] });
    app.page.type('search', 'a');
    app.page.type('search', 'ab');
    answer.refuse({ message: 'No', fields: { city: 'Unknown' } });
    await app.runtime.idle();

    expect(app.calls).toHaveLength(2);
    expect(app.failedRequests.map(({ shown }) => shown)).toEqual([['inputMessage']]);
  });

  it('has no toast when the `onToast` of the host throws', async () => {
    const onToast = () => {
      throw new Error('The list of messages is not ready.');
    };
    const app = run(appWith([save()]), undefined, { options: { onToast } });

    expect(await shownAfterClick(app)).toEqual([[]]);
  });

  it('does not count a widget that an `onError` changed, because the app does not know its text', async () => {
    const app = { hasFailed: false, items: ['Pens'] };
    const body = [
      alert('problem', 'Not saved', { include: { when: '$app.hasFailed' } }),
      alert('basket', 'Your basket is empty', { include: { when: '$app.items.length === 0' } }),
      alert('status', 'Failed', { include: { when: "$handlers.go.status === 'failed'" } }),
    ];
    const steps = [save([set('hasFailed', true), set('items', [])])];

    expect(await shownAfterClick(run(appWith(steps, { app, body })))).toEqual([[]]);
  });

  describe('for a source that does not load', () => {
    const orders = { orders: { request: 'requests.orders', auto: true } };
    const loads = (body: Json[], answers: readonly TestAnswer[] = [REFUSED], more: Json = {}) =>
      run(
        appWith([], { sources: orders, page: { uses: ['sources.orders'] }, body, ...more }),
        { orders: answers },
        READ_ONLY,
      );
    const shownOf = async (app: TestApp) => {
      await app.runtime.idle();
      return app.failedRequests.map(({ shown }) => shown);
    };

    it('names the request, the code and the source', async () => {
      const app = loads([text('rows', '{{ $sources.orders.data }}')]);
      await app.runtime.idle();

      expect(app.failedRequests).toEqual([
        { request: 'orders', code: 'REQUEST_FAILED', path: '/sources/orders', shown: [] },
      ]);
      expect(app.issues).toMatchObject([{ code: 'REQUEST_FAILED' }]);
    });

    it('has a widget when one shows the failure', async () => {
      const failed = { include: { when: "$sources.orders.status === 'error'" } };

      expect(await shownOf(loads([alert('problem', 'No orders', failed)]))).toEqual([['widget']]);
      expect(
        await shownOf(loads([alert('message', '{{ $sources.orders.error.message }}')])),
      ).toEqual([['widget']]);
    });

    it('has none when the widget says nothing about the failure', async () => {
      const empty = { exclude: { when: "$sources.orders.status === 'loading'" } };
      const wait = { include: { when: "$sources.orders.status !== 'ready'" } };
      const kept = { exclude: { when: '$sources.orders.error && !$sources.orders.data' } };

      expect(await shownOf(loads([alert('empty', 'No orders', empty)]))).toEqual([[]]);
      expect(await shownOf(loads([alert('wait', 'Loading', wait)]))).toEqual([[]]);
      const withOldRows = loads([alert('list', 'Orders', kept)], [['Pens'], REFUSED]);
      await withOldRows.runtime.idle();
      withOldRows.runtime.refresh(['orders']);
      expect(await shownOf(withOldRows)).toEqual([[]]);
    });

    it('has none for a widget that only comes back after the load', async () => {
      const notLoading = { include: { when: "$sources.orders.status !== 'loading'" } };
      const loaded = {
        include: {
          when: "$sources.orders.status === 'ready' || $sources.orders.status === 'error'",
        },
      };
      const notEmpty = {
        exclude: {
          when: "$sources.orders.status === 'loading' || ($sources.orders.error && !$sources.orders.data)",
        },
      };
      const level = "{{ $sources.orders.data.length > 5 ? 'error' : 'info' }}";
      const failedWithNoRows = '$sources.orders.error && !$sources.orders.data';
      const widgets = [
        alert('list', '{{ $sources.orders.data.length }}', {
          ...notLoading,
          props: { hint: level },
        }),
        alert('list', 'Your orders', loaded),
        alert('list', 'Your orders', notEmpty),
        alert('list', `{{ ${failedWithNoRows} ? 'No orders' : 'Your orders' }}`, notLoading),
      ];

      for (const widget of widgets) {
        const app = loads([widget], [['Pens'], REFUSED]);
        await app.runtime.idle();
        app.runtime.refresh(['orders']);

        expect(await shownOf(app), JSON.stringify(widget)).toEqual([[]]);
      }
    });

    it('has none for the alert of another source that failed before with the same message', async () => {
      const failed = { include: { when: "$sources.orders.status === 'error'" } };
      const body = [alert('problem', 'No orders: {{ $sources.orders.error.message }}', failed)];
      const app = run(
        appWith([], {
          sources: { ...orders, stock: { request: 'requests.stock', auto: true } },
          page: { uses: ['sources.orders', 'sources.stock'] },
          body,
        }),
        { orders: [REFUSED], stock: [REFUSED] },
        { requests: { orders: { readOnly: true }, stock: { readOnly: true } } },
      );
      await app.runtime.idle();

      expect(app.failedRequests).toMatchObject([
        { request: 'orders', shown: ['widget'] },
        { request: 'stock', shown: [] },
      ]);
    });

    it('has none for a widget with an empty text, or with no prop that the catalog requires', async () => {
      const failed = { include: { when: "$sources.orders.status === 'error'" } };

      expect(await shownOf(loads([alert('problem', ' ', failed)]))).toEqual([[]]);
      expect(await shownOf(loads([text('problem', 'No orders', failed)]))).toEqual([[]]);
    });

    it('has none for a widget that the user cannot see', async () => {
      const failed = { include: { when: "$sources.orders.status === 'error'" } };
      const problem = alert('problem', 'No orders', failed);
      const tabs = { kind: 'layout', type: 'tabs', uid: 'parts', children: [problem] };
      const answer = lateAnswer();
      const behindDialog = loads([problem], [answer.answer], {
        handlers: { go: [{ effect: 'openDialog', dialog: 'dialogs.help' }] },
        dialogs: { help: { title: 'Help', body: [text('helpText', 'Help')] } },
      });
      behindDialog.page.send('go', 'click');
      answer.refuse({});

      expect(await shownOf(loads([tabs]))).toEqual([[]]);
      expect(await shownOf(behindDialog)).toEqual([[]]);
    });

    it('does not read the page for a load that works', async () => {
      const app = loads([text('rows', '{{ $sources.orders.data }}')], [['Pens'], ['Ink']]);
      const readPage = vi.spyOn(app.core, 'displaysOnScreen');
      await app.runtime.idle();
      app.runtime.refresh(['orders']);

      expect(await shownOf(app)).toEqual([]);
      expect(app.calls).toHaveLength(2);
      expect(readPage).not.toHaveBeenCalled();
    });

    it('comes again for each load that fails', async () => {
      const failed = { include: { when: '$sources.orders.error !== undefined' } };
      const app = loads([alert('problem', 'No orders', failed)], [[], REFUSED, REFUSED]);
      await app.runtime.idle();
      app.runtime.refresh(['orders']);
      await app.runtime.idle();
      app.runtime.refresh(['orders']);

      expect(await shownOf(app)).toEqual([['widget'], ['widget']]);
    });

    it('comes for a draft whose request gives nothing', async () => {
      const app = loads([], [null, undefined], {
        page: { draft: { from: 'sources.orders' } },
      });
      app.runtime.refresh(['orders']);
      await app.runtime.idle();

      expect(app.failedRequests.at(-1)).toEqual({
        request: 'orders',
        code: 'INVALID_REQUEST_RESULT',
        path: '/sources/orders',
        shown: [],
      });
    });

    it('comes for a draft whose request gives no object, and not for another source', async () => {
      const draft = { page: { draft: { from: 'sources.orders' } } };
      const app = loads([], [['Pens']], draft);

      expect(await shownOf(app)).toEqual([[]]);
      expect(app.failedRequests).toMatchObject([{ code: 'INVALID_REQUEST_RESULT' }]);
      expect(app.issues).toMatchObject([{ code: 'INVALID_REQUEST_RESULT' }]);
      expect(await shownOf(loads([], [['Pens']]))).toEqual([]);
    });

    it('does not come for a load that nobody needs any more', async () => {
      const answer = lateAnswer();
      const app = loads([], [answer.answer], {
        pages: { other: { path: '/other', body: [input('search')] } },
      });
      app.core.update((state) => ({
        ...state,
        page: { key: app.core.newSurfaceKey('other'), id: 'other' },
        route: { page: 'other', params: {}, query: {} },
      }));
      answer.refuse({});

      expect(await shownOf(app)).toEqual([]);
    });
  });
});

const READ_ONLY: RunAppSetup = { requests: { orders: { readOnly: true } } };
