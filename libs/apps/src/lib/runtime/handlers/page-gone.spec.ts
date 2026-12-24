import { describe, expect, it } from 'vitest';
import type { RuntimeCore } from '../runtime-core.js';
import { lateAnswer, refusal, type RunAppSetup } from '../testing/run-app.js';
import { button, input, type Json, text } from '../testing/widgets.js';
import { appOf, openPage, promisesDone, runHandlers, show, toast } from './handlers.spec.utils.js';

const WAIT: Json = { effect: 'request', request: 'requests.wait' };
const TO_LIST: Json = { effect: 'navigate', page: 'pages.list' };
const TO_THIRD: Json = { effect: 'navigate', page: 'pages.third' };
const OPEN_INFO: Json = { effect: 'openDialog', dialog: 'dialogs.info' };
const CLOSE: Json = { effect: 'closeDialog' };

/** An app with three pages and two dialogs. A click on `go` starts the steps. */
function pagesApp(steps: Json[], more: Json = {}): Json {
  const go = button('go', { on: { click: 'handlers.go' } });
  return appOf(
    [input('name'), go, button('ask', { on: { click: 'handlers.ask' } })],
    { go: steps, ask: [{ effect: 'openDialog', dialog: 'dialogs.ask' }], ...more.handlers },
    {
      app: { saved: false },
      sources: { orders: { request: 'requests.list' } },
      page: { uses: ['sources.orders'] },
      pages: {
        list: { path: '/list', body: [input('name')], uses: ['sources.orders'] },
        third: { path: '/third', body: [input('name')] },
      },
      dialogs: {
        info: { body: [text('info', '')] },
        ask: { body: [input('name'), go], uses: ['sources.orders'] },
      },
    },
  );
}

/** Starts the steps, waits for the first request, and gives its answer after `leave`. */
async function runAfter(
  leave: (core: RuntimeCore) => void,
  steps: Json[],
  setup: RunAppSetup = {},
) {
  const late = lateAnswer();
  const app = runHandlers(pagesApp([WAIT, ...steps]), {
    ...setup,
    answers: { wait: [late.answer], ...setup.answers },
    requests: { list: { readOnly: true }, ...setup.requests },
  });
  app.page.type('name', 'Ada');
  app.page.send('go', 'click', { id: 3 });
  leave(app.core);
  late.give(1);
  await app.runtime.idle();
  return { ...app, codes: () => app.issues.map(({ code, message }) => [code, message]) };
}

const leavePage = (core: RuntimeCore) => openPage(core, 'list', { id: '9' });
const skipped = (words: string, reason = 'its page, dialog or record is gone') => [
  'STEP_SKIPPED',
  `The step ${words} of the handler "go" did nothing, because ${reason}.`,
];

describe('a step after the user left the page', () => {
  it('still sends a request, loads a source, writes a value and tells the host', async () => {
    const { calls, runtime, texts, events, issues } = await runAfter(
      leavePage,
      [
        { effect: 'request', request: 'requests.save', args: { id: '{{ $event.detail.id }}' } },
        { effect: 'reload', source: 'sources.orders' },
        { effect: 'set', path: 'app.saved', value: true },
        toast('saved'),
        { effect: 'emit', name: 'saved' },
      ],
      { answers: { save: [1] } },
    );

    expect(calls.map(({ request, args }) => [request, args])).toEqual([
      ['wait', {}],
      ['save', { id: 3 }],
    ]);
    expect(runtime.getAppValues()).toEqual({ saved: true });
    expect(texts()).toEqual(['saved']);
    // The page has no data any more, so the host gets the data of the click.
    expect(events).toEqual([
      {
        name: 'saved',
        data: { name: 'Ada' },
        page: 'pages.home',
        widget: { uid: 'go', type: 'button' },
      },
    ]);
    expect(issues).toEqual([]);
  });

  it.each<[string, Json]>([
    ['"formData"', { effect: 'formData', path: 'name', value: 'Eve' }],
    ['"formErrors"', { effect: 'formErrors', issues: { name: 'Wrong' } }],
    ['"formProp"', { effect: 'formProp', uid: 'go', prop: 'variant', value: 'a' }],
    ['"navigate"', TO_THIRD],
    ['"openDialog"', OPEN_INFO],
    ['"closeDialog"', CLOSE],
  ])('does nothing for %s, with a warning, and the next step runs', async (words, step) => {
    const { codes, texts, runtime, page, core, issues } = await runAfter(leavePage, [
      step,
      toast('next'),
    ]);

    expect(codes()).toEqual([skipped(words)]);
    expect(issues[0]).toMatchObject({
      severity: 'warning',
      page: 'pages.home',
      path: '/handlers/go/1',
    });
    expect(texts()).toEqual(['next']);
    expect(runtime.getData()).toEqual({ name: null });
    expect(page.messages('name')).toEqual([]);
    expect(core.getState()).toMatchObject({ page: { id: 'list' }, dialog: null });
  });

  it('deletes nothing when the question of the dialog did not open', async () => {
    const { calls, codes } = await runAfter(
      leavePage,
      [
        { ...OPEN_INFO, id: 'ok' },
        { effect: 'request', request: 'requests.delete', when: '$results.ok !== null' },
        show('$results'),
      ],
      { answers: { delete: [1] } },
    );

    expect(calls.map(({ request }) => request)).toEqual(['wait']);
    expect(codes()).toEqual([skipped('"openDialog"')]);
  });

  it('ends the run at `validate`, with a warning and no failure', async () => {
    const { codes, texts, core } = await runAfter(leavePage, [
      { effect: 'validate' },
      toast('never'),
    ]);

    expect(codes()).toEqual([skipped('"validate"')]);
    expect(texts()).toEqual([]);
    expect(core.getState().handlers['go']).toEqual({ status: 'idle' });
  });

  it('writes nothing into the form when the user came back to the page', async () => {
    const { runtime, codes } = await runAfter(
      (core) => {
        openPage(core, 'list');
        openPage(core, 'home');
      },
      [{ effect: 'formData', path: 'name', value: 'Eve' }, TO_THIRD],
    );

    expect(runtime.getData()).toEqual({ name: null });
    expect(codes()).toEqual([skipped('"formData"'), skipped('"navigate"')]);
  });

  it('skips the steps of a run of a dialog that the user closed', async () => {
    const late = lateAnswer();
    const { page, dialog, runtime, issues, core } = runHandlers(pagesApp([WAIT, CLOSE, TO_LIST]), {
      answers: { wait: [late.answer] },
      requests: { list: { readOnly: true } },
    });

    page.send('ask', 'click');
    await promisesDone();
    dialog.send('go', 'click');
    runtime.view.closeDialog();
    late.give(1);
    await runtime.idle();

    expect(issues.map(({ code, dialog: reference }) => [code, reference])).toEqual([
      ['STEP_SKIPPED', 'dialogs.ask'],
      ['STEP_SKIPPED', 'dialogs.ask'],
    ]);
    expect(core.getState().page.id).toBe('home');
  });

  describe('that reads the page', () => {
    /** Both pages use the source `orders`, and each page has its own record of it. */
    const orders = (core: RuntimeCore, data: Json) =>
      core.update((state) => ({ ...state, sources: { orders: { status: 'ready', data } } }));
    const READ = show('[$route.page, $route.params.id, $sources.orders.data, $app.saved]');

    it('gets `$route` and `$sources` of the old page and `$app` of now', async () => {
      const late = lateAnswer();
      const { page, core, runtime, texts } = runHandlers(pagesApp([WAIT, READ, WAIT, READ]), {
        answers: { wait: [late.answer, 1] },
        requests: { list: { readOnly: true } },
      });
      orders(core, 'of home');

      page.send('go', 'click');
      openPage(core, 'list', { id: '9' });
      orders(core, 'of list');
      core.update((state) => ({ ...state, app: { saved: true } }));
      late.give(1);
      await runtime.idle();

      const ofOldPage = JSON.stringify(['home', null, 'of home', true]);
      expect(texts()).toEqual([ofOldPage, ofOldPage]);
    });

    it('never gets a value of the new page, also when the old source loaded late', async () => {
      const late = lateAnswer();
      const { page, core, runtime, texts } = runHandlers(
        pagesApp([WAIT, show('$sources.orders')]),
        { answers: { wait: [late.answer] }, requests: { list: { readOnly: true } } },
      );
      core.update((state) => ({ ...state, sources: { orders: { status: 'loading' } } }));

      page.send('go', 'click');
      orders(core, 'of home');
      openPage(core, 'list');
      orders(core, 'of list');
      late.give(1);
      await runtime.idle();

      // The run saw `loading` last. The value of the new page would be wrong.
      expect(texts()).toEqual(['{"status":"loading"}']);
    });

    it('gets the values of the old page after its own `navigate`', async () => {
      const late = lateAnswer();
      const { page, core, runtime, texts } = runHandlers(pagesApp([TO_LIST, WAIT, READ]), {
        answers: { wait: [late.answer] },
        requests: { list: { readOnly: true } },
      });
      orders(core, 'of home');

      page.send('go', 'click');
      await promisesDone();
      expect(core.getState().page.id).toBe('list');
      orders(core, 'of list');
      late.give(1);
      await runtime.idle();

      expect(texts()).toEqual([JSON.stringify(['home', null, 'of home', false])]);
    });

    it('gets the values of the click for a start that waited until the page was gone', async () => {
      const late = lateAnswer();
      const { page, core, runtime, texts, issues } = runHandlers(pagesApp([WAIT, READ, TO_THIRD]), {
        answers: { wait: [late.answer, 1] },
        requests: { list: { readOnly: true } },
      });
      orders(core, 'of home');

      page.send('go', 'click', { row: 3 });
      page.send('go', 'click', { row: 4 });
      openPage(core, 'list');
      orders(core, 'of list');
      late.give(1);
      await runtime.idle();

      const ofOldPage = JSON.stringify(['home', null, 'of home', false]);
      expect(texts()).toEqual([ofOldPage, ofOldPage]);
      expect(issues.map(({ code }) => code)).toEqual(['STEP_SKIPPED', 'STEP_SKIPPED']);
      expect(core.getState().page.id).toBe('list');
    });
  });

  describe('that fails', () => {
    const SAVE = { effect: 'request', request: 'requests.save', onError: [toast('handled')] };
    const failing = { answers: { save: [refusal({ message: 'Ada is taken' })] } };

    it('gives the issue of a request also with an `onError`', async () => {
      const { issues, texts } = await runAfter(leavePage, [SAVE], failing);

      expect(texts()).toEqual(['handled']);
      expect(issues).toMatchObject([
        { code: 'REQUEST_FAILED', severity: 'error', page: 'pages.home', path: '/handlers/go/1' },
      ]);
      expect(issues[0].message).not.toContain('Ada');
    });

    it('gives no issue for a fault of the step with an `onError`', async () => {
      const wrongSet = {
        effect: 'set',
        path: 'app.saved.a',
        value: 1,
        onError: [toast('handled')],
      };
      const { issues, texts } = await runAfter(leavePage, [wrongSet]);

      expect(texts()).toEqual(['handled']);
      expect(issues).toEqual([]);
    });

    it('gives no issue with an `onError` after the run itself opened the next page', async () => {
      const { page, runtime, issues, texts } = runHandlers(pagesApp([TO_LIST, SAVE]), {
        ...failing,
        requests: { list: { readOnly: true } },
      });

      page.send('go', 'click');
      await runtime.idle();

      expect(texts()).toEqual(['handled']);
      expect(issues).toEqual([]);
    });

    it('gives no issue with an `onError` while the page is there', async () => {
      const { issues, texts } = await runAfter(() => undefined, [SAVE], failing);

      expect(texts()).toEqual(['handled']);
      expect(issues).toEqual([]);
    });
  });
});

describe('a step after the run itself left its page or dialog', () => {
  it('can open the next page and a dialog on it', async () => {
    const { page, core, runtime, issues } = runHandlers(
      pagesApp([TO_LIST, TO_THIRD, OPEN_INFO, CLOSE, OPEN_INFO]),
      { requests: { list: { readOnly: true } } },
    );

    page.send('go', 'click');
    await runtime.idle();

    expect(issues).toEqual([]);
    const { page: open, dialog } = core.getState();
    expect([open.id, dialog?.id]).toEqual(['third', 'info']);
    expect(dialog?.opener).toEqual({ key: open.key, id: 'third' });
  });

  it('can open a page after it closed its own dialog, or opened another one in its place', async () => {
    for (const step of [CLOSE, OPEN_INFO]) {
      const { page, dialog, core, runtime, issues } = runHandlers(pagesApp([step, TO_LIST]), {
        requests: { list: { readOnly: true } },
      });

      page.send('ask', 'click');
      await promisesDone();
      const opener = { key: core.getState().dialog?.key, id: 'ask' };
      dialog.send('go', 'click');
      await promisesDone();

      expect(issues).toEqual([]);
      expect(core.getState().page.id).toBe('list');
      expect(core.getState().dialog?.opener ?? opener).toEqual(opener);
      await runtime.idle();
    }
  });

  it('opens no page after the user left the new page too', async () => {
    const late = lateAnswer();
    const { page, core, runtime, issues } = runHandlers(pagesApp([TO_LIST, WAIT, TO_THIRD]), {
      answers: { wait: [late.answer] },
      requests: { list: { readOnly: true } },
    });

    page.send('go', 'click');
    await promisesDone();
    openPage(core, 'home');
    late.give(1);
    await runtime.idle();

    expect(issues.map(({ code }) => code)).toEqual(['STEP_SKIPPED']);
    expect(core.getState().page.id).toBe('home');
  });
});

describe('a step after `stop()`', () => {
  it.each([
    ['"navigate"', TO_LIST],
    ['"openDialog"', OPEN_INFO],
  ])('does nothing for %s, with a warning', async (words, step) => {
    const late = lateAnswer();
    const { page, core, runtime, issues, texts } = runHandlers(
      pagesApp([WAIT, step, toast('next')]),
      { answers: { wait: [late.answer] }, requests: { list: { readOnly: true } } },
    );

    page.send('go', 'click');
    runtime.stop();
    late.give(1);
    await runtime.idle();

    expect(issues.map(({ code, message }) => [code, message])).toEqual([
      skipped(words, 'the app is not on the screen'),
    ]);
    expect(core.getState()).toMatchObject({ page: { id: 'home' }, dialog: null });
    expect(texts()).toEqual(['next']);
  });

  it('writes into the form, because the page is not gone', async () => {
    const late = lateAnswer();
    const { page, runtime, issues } = runHandlers(
      pagesApp([WAIT, { effect: 'formData', path: 'name', value: 'Eve' }]),
      { answers: { wait: [late.answer] }, requests: { list: { readOnly: true } } },
    );

    page.send('go', 'click');
    runtime.stop();
    late.give(1);
    await runtime.idle();

    expect(runtime.getData()).toEqual({ name: 'Eve' });
    expect(issues).toEqual([]);
  });
});
