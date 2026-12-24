import { describe, expect, it, onTestFinished, vi } from 'vitest';
import { dialogsApp } from '../fixtures/dialogs-app.js';
import { createRoutes } from '../routes/create-routes.js';
import type { OpenSurface } from '../runtime-core.js';
import { runApp, type RunAppSetup, type TestApp } from '../testing/run-app.js';
import { input, type Json, text } from '../testing/widgets.js';
import { callDuringLoop, open, promisesDone, removeDialogs } from './dialogs.spec.utils.js';

/**
 * The app of the dialogs with a second page. Its routes part closes the open dialog before another
 * page opens, because the dialogs part does not see a page change.
 */
function runDialogs(setup: RunAppSetup = {}): TestApp {
  const document = dialogsApp() as Json;
  document.pages.other = { path: '/other', body: [input('name')] };
  document.dialogs.info.body.push(text('context', '{{ $dialog }}'));
  return runApp(document, {
    ...setup,
    parts: {
      routes(core) {
        const routes = createRoutes(core);
        return {
          ...routes,
          navigate(...args) {
            core.parts.dialogs.close();
            return routes.navigate(...args);
          },
        };
      },
    },
  });
}

const shownDialog = ({ dialog }: TestApp) => dialog.view()?.id;

/** Writes down the end of a step and each change of the screen, in their order. */
function logOf(app: TestApp, step: Promise<unknown>): string[] {
  const log: string[] = [];
  void step.then(() => log.push('the step ended'));
  app.runtime.view.subscribe(() => {
    const id = shownDialog(app);
    // The step goes on in a microtask, so the change of the screen is logged in a microtask too.
    queueMicrotask(() => log.push(`the screen has ${id ?? 'no dialog'}`));
  });
  return log;
}

describe('open', () => {
  it('shows the dialog with its context and its first values, beside the page', () => {
    const app = runDialogs();
    app.page.type('name', 'Ada');

    open(app, 'rename', { context: { oldName: 'Ada' }, data: { name: 'Linus' } });

    expect(app.core.getState().dialog).toEqual({
      key: 'rename:2',
      id: 'rename',
      context: { oldName: 'Ada' },
      data: { name: 'Linus' },
      opener: { key: 'customer:1', id: 'customer' },
    });
    expect(app.dialog.view()).toMatchObject({ id: 'rename', kind: 'dialog', title: 'Rename Ada' });
    expect(app.dialog.widget('hello').props.value).toBe('Linus');
    expect(app.page.widget('hello').props.value).toBe('Ada');
  });

  it('gives an empty `$dialog` to a dialog with no context', () => {
    const app = runDialogs();

    open(app, 'info');

    expect(app.dialog.widget('context').props.value).toEqual({});
  });

  it('works with copies, so a later change of a source changes nothing in the dialog', () => {
    const app = runDialogs();
    const order: Json = { name: 'Ada', tags: ['new'] };

    open(app, 'info', { context: { order }, data: order });
    order.name = 'Eve';
    order.tags.push('late');

    const copy = { name: 'Ada', tags: ['new'] };
    expect(app.core.getState().dialog).toMatchObject({ context: { order: copy }, data: copy });
  });

  it('keeps a key `__proto__` of the context as each other key', () => {
    const app = runDialogs();

    open(app, 'info', { context: JSON.parse('{ "__proto__": { "isAdmin": true } }') });

    const context = app.core.getState().dialog?.context as Json;
    expect(Object.keys(context)).toEqual(['__proto__']);
    expect(Object.getPrototypeOf(context)).toBe(Object.prototype);
  });

  it('gives a new key and an empty form to a dialog that opens again', () => {
    const app = runDialogs();
    open(app, 'rename');
    app.dialog.type('name', 'Linus');
    const { key } = app.dialog.view();
    app.runtime.view.closeDialog();

    open(app, 'rename');

    expect(app.dialog.view().key).not.toBe(key);
    expect(app.core.surface(app.dialog.view().key)?.data()).toEqual({ name: null });
  });

  it('opens nothing and gives `null` while the app is not on the screen', async () => {
    const app = runDialogs({ start: false });
    const ends = [open(app, 'info')];
    app.runtime.start();
    app.runtime.stop();
    ends.push(open(app, 'info'), open(app, 'gone'));
    app.runtime.start();
    // The host can still react to the signal while `dispose()` works.
    app.core.disposed.addEventListener('abort', () => ends.push(open(app, 'info')));
    app.runtime.dispose();
    ends.push(open(app, 'info'));
    await promisesDone();

    expect(ends).toEqual([[null], [null], [null], [null], [null]]);
    expect(app.core.getState().dialog).toBeNull();
  });

  it('works where the global `structuredClone` is missing, as in a window of jsdom', () => {
    const app = runDialogs();
    vi.stubGlobal('structuredClone', undefined);
    onTestFinished(() => void vi.unstubAllGlobals());

    open(app, 'rename', { context: { oldName: 'Ada' }, data: { name: 'Linus' } });

    expect(app.dialog.view().title).toBe('Rename Ada');
  });

  it.each(['gone', '__proto__', 'toString'])(
    'rejects for the id "%s" that the document does not have, and the open dialog stays',
    async (id) => {
      const app = runDialogs();
      const first = open(app, 'info');

      const second = open(app, id);
      await promisesDone();

      const message = `The app has no dialog "${id}".`;
      expect(second).toMatchObject([
        { kind: 'stepFailure', code: 'STEP_FAILED', error: { message } },
      ]);
      expect(first).toEqual([]);
      expect(shownDialog(app)).toBe('info');
    },
  );

  it('rejects in a document that has no dialog any more', async () => {
    const app = runDialogs();
    removeDialogs(app.core);

    const ends = open(app, 'info');
    await promisesDone();

    expect(ends).toMatchObject([{ code: 'STEP_FAILED' }]);
  });

  it.each<[string, (app: TestApp) => void]>([
    ['stops the app', ({ runtime }) => runtime.stop()],
    ['removes the dialog from the document', ({ core }) => removeDialogs(core)],
    ['opens another page', ({ core }) => void core.parts.routes.navigate('other', {})],
    ['ends the app', ({ runtime }) => runtime.dispose()],
  ])('gives `null` when a call that came before it %s', async (_name, callBefore) => {
    const app = runDialogs();
    let ends: unknown[] = [];

    // The calls wait for the end of this change. Only `dispose()` works at once.
    app.core.update((state) => {
      callBefore(app);
      ends = open(app, 'info');
      return state;
    });
    await promisesDone();

    expect(ends).toEqual([null]);
    expect(app.core.getState().dialog).toBeNull();
    expect(app.issues).toEqual([]);
  });

  it('opens no dialog for a dialog that closed before it, and gives `null`', async () => {
    const app = runDialogs();
    open(app, 'rename');
    const opener = app.core.getState().dialog as OpenSurface;
    const ends: unknown[] = [];

    app.core.update((state) => {
      app.runtime.view.closeDialog();
      void app.core.parts.dialogs.open('info', opener, {}).then((end) => ends.push(end));
      return state;
    });
    await promisesDone();

    expect(ends).toEqual([null]);
    expect(shownDialog(app)).toBeUndefined();
  });

  it('opens no dialog after its step ended, also when the work before it throws', async () => {
    const app = runDialogs();
    let ends: unknown[] = [];
    const work = () =>
      app.core.update((state) => {
        app.core.update(() => {
          throw new Error('A fault');
        });
        ends = open(app, 'info');
        return state;
      });

    expect(work).toThrow('A fault');
    await promisesDone();
    expect(ends).toEqual([null]);
    app.core.update((state) => ({ ...state, app: { answer: 1 } }));

    expect(shownDialog(app)).toBeUndefined();
  });

  it('gives `null` for a dialog that did not open before the end of the app', async () => {
    const app = runDialogs();
    let ends: unknown[] = [];

    app.core.update((state) => {
      ends = open(app, 'info');
      app.runtime.dispose();
      return state;
    });
    await promisesDone();

    expect(ends).toEqual([null]);
  });
});

describe('close', () => {
  it.each([[{ name: 'Linus' }], [[1, 2]], ['yes'], [0], [false], ['']])(
    'gives the result %j to the step that opened the dialog',
    async (result) => {
      const app = runDialogs();
      const ends = open(app, 'rename');
      await promisesDone();
      expect(ends).toEqual([]);

      app.core.parts.dialogs.close(result);
      await promisesDone();

      expect(ends).toEqual([result]);
      expect(app.core.getState().dialog).toBeNull();
      expect(app.runtime.view.surfaces()).toHaveLength(1);
    },
  );

  it.each<[string, (app: TestApp) => unknown]>([
    ['the user closes the dialog', ({ runtime }) => runtime.view.closeDialog()],
    ['the step that closes it has no result', ({ core }) => core.parts.dialogs.close()],
    ['another page opens', ({ core }) => core.parts.routes.navigate('other', {})],
    ['another dialog opens', (app) => open(app, 'info')],
    ['the host ends the app', ({ runtime }) => runtime.dispose()],
  ])('gives `null` when %s', async (_name, end) => {
    const app = runDialogs();
    const ends = open(app, 'rename');

    end(app);
    await promisesDone();

    expect(ends).toEqual([null]);
  });

  it('ends the step in the same moment in which the dialog leaves the screen', async () => {
    const app = runDialogs();
    const { page } = app.core.getState();
    const log = logOf(app, app.core.parts.dialogs.open('info', page, {}));
    await promisesDone();
    log.length = 0;

    app.runtime.view.closeDialog();
    await promisesDone();

    expect(log).toEqual(['the step ended', 'the screen has no dialog']);
  });

  it('changes nothing with no open dialog, also not the result of the next one', async () => {
    const app = runDialogs();
    const listener = vi.fn();
    app.runtime.view.subscribe(listener);
    const state = app.core.getState();

    app.core.parts.dialogs.close('early');
    app.runtime.view.closeDialog();
    expect(app.core.getState()).toBe(state);
    expect(listener).not.toHaveBeenCalled();

    const ends = open(app, 'rename');
    await promisesDone();
    expect(ends).toEqual([]);
  });

  it('gives only the first result of a dialog that closes two times', async () => {
    const app = runDialogs();
    const ends = open(app, 'rename');

    app.core.parts.dialogs.close('first');
    app.core.parts.dialogs.close('second');
    await promisesDone();

    expect(ends).toEqual(['first']);
  });

  it('closes a dialog that opens during the same work', async () => {
    const app = runDialogs();
    let ends: unknown[] = [];

    app.core.update((state) => {
      ends = open(app, 'rename');
      app.runtime.view.closeDialog();
      return state;
    });
    await promisesDone();

    expect(ends).toEqual([null]);
    expect(shownDialog(app)).toBeUndefined();
  });

  it('gives no result to a dialog that was not open at the call', async () => {
    const app = runDialogs();
    let ends: unknown[] = [];

    app.core.update((state) => {
      ends = open(app, 'rename');
      app.core.parts.dialogs.close(true);
      return state;
    });
    await promisesDone();

    expect(ends).toEqual([]);
    expect(shownDialog(app)).toBe('rename');
  });

  it('keeps the form and the text of the page, and asks nothing about the text of the dialog', () => {
    const app = runDialogs();
    app.page.type('name', 'Ada');
    const { key, store } = app.page.view();
    open(app, 'rename');
    app.dialog.type('name', 'Linus');

    app.runtime.view.closeDialog();

    expect(app.runtime.view.leaveQuestion()).toBeNull();
    expect(app.page.view().key).toBe(key);
    expect(app.page.view().store).toBe(store);
    expect(app.runtime.getData()).toEqual({ name: 'Ada' });
  });

  it('calls nothing of the host after `dispose()`', async () => {
    const app = runDialogs();
    const listener = vi.fn();
    open(app, 'rename');
    app.runtime.view.subscribe(listener);
    const lists = () => [app.events, app.issues, app.health, app.widgetErrors, app.toasts];
    const before = lists().map(({ length }) => length);

    app.runtime.dispose();
    app.runtime.view.closeDialog();
    app.core.parts.dialogs.close('late');
    await promisesDone();

    expect(lists().map(({ length }) => length)).toEqual(before);
    expect(listener).not.toHaveBeenCalled();
  });
});

describe('a second dialog', () => {
  it('takes the place of the first one after the step of the first one ended', async () => {
    const app = runDialogs();
    const { page } = app.core.getState();
    const first = app.core.parts.dialogs.open('rename', page, {});
    const log = logOf(app, first);

    open(app, 'info');
    await promisesDone();

    // One change of the screen, so a component never draws the page with no dialog between.
    expect(log).toEqual(['the step ended', 'the screen has info']);
  });

  it('ends the step of a dialog that opened during the same work', async () => {
    const app = runDialogs();
    let ends: unknown[][] = [];

    app.core.update((state) => {
      ends = [open(app, 'rename'), open(app, 'info')];
      return state;
    });
    await promisesDone();
    expect(ends).toEqual([[null], []]);
    expect(shownDialog(app)).toBe('info');

    app.core.parts.dialogs.close('done');
    await promisesDone();
    expect(ends).toEqual([[null], ['done']]);
  });

  it.each([true, null])('does not get the result %j of the dialog before it', async (result) => {
    const app = runDialogs();
    const first = open(app, 'rename');
    let second: unknown[] = [];

    app.core.update((state) => {
      second = open(app, 'info');
      app.core.parts.dialogs.close(result);
      return state;
    });
    await promisesDone();

    expect(first).toEqual([null]);
    expect(second).toEqual([]);
    expect(shownDialog(app)).toBe('info');
  });
});

describe('a runtime that stops its work at the limit', () => {
  it('gives `null` for a dialog that did not open', async () => {
    const app = runDialogs();
    const first = open(app, 'rename');
    let second: unknown[] = [];

    callDuringLoop(app.core, () => {
      second = open(app, 'info');
    });
    await promisesDone();

    expect(app.issues.map(({ code }) => code)).toEqual(['TOO_MUCH_WORK']);
    expect(second).toEqual([null]);
    expect(first).toEqual([]);
    expect(shownDialog(app)).toBe('rename');
  });

  it('keeps the step of a dialog that did not close, until the dialog closes', async () => {
    const app = runDialogs();
    const ends = open(app, 'rename');

    callDuringLoop(app.core, () => app.core.parts.dialogs.close('dropped'));
    await promisesDone();
    expect(app.issues.map(({ code }) => code)).toEqual(['TOO_MUCH_WORK']);
    expect(shownDialog(app)).toBe('rename');
    expect(ends).toEqual([]);

    app.core.parts.dialogs.close('again');
    await promisesDone();
    expect(ends).toEqual(['again']);
  });
});

describe('an open dialog at `stop()`', () => {
  it('is on the screen again after `start()`, with its text, and its step still waits', async () => {
    const app = runDialogs();
    const ends = open(app, 'rename');
    app.dialog.type('name', 'Linus');
    const view = app.dialog.view();

    app.runtime.stop();
    app.runtime.start();
    await promisesDone();

    expect(app.dialog.view()).toBe(view);
    expect(app.dialog.widget('hello').props.value).toBe('Linus');
    expect(ends).toEqual([]);
    app.core.parts.dialogs.close('done');
    await promisesDone();
    expect(ends).toEqual(['done']);
  });

  it('can close before the next `start()`', async () => {
    const app = runDialogs();
    const ends = open(app, 'rename');

    app.runtime.stop();
    app.core.parts.dialogs.close('done');
    await promisesDone();

    expect(ends).toEqual(['done']);
    expect(shownDialog(app)).toBeUndefined();
  });
});
