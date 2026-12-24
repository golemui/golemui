import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { dialogsApp } from '../fixtures/dialogs-app.js';
import { MOST_ROUNDS } from '../runtime-limits.js';
import { lateAnswer, runApp, type TestApp } from '../testing/run-app.js';
import { button, input, type Json, repeater, text } from '../testing/widgets.js';
import { callDuringLoop, promisesDone, removeDialogs } from './dialogs.spec.utils.js';

/** The app of the dialogs. `answer` has a first value, so that a spec sees the result `null`. */
function renameApp(): Json {
  return { ...dialogsApp(), app: { answer: 'no answer yet' } };
}

const answerOf = ({ runtime }: TestApp) => runtime.getAppValues()['answer'];

describe('a handler that waits for the result of a dialog', () => {
  it('gets the result of the step `closeDialog`', async () => {
    const app = runApp(renameApp());
    app.page.type('name', 'Ada');

    app.page.send('rename', 'click');
    expect(app.dialog.view().title).toBe('Rename Ada');
    expect(app.dialog.widget('hello').props.value).toBe('Ada');
    app.dialog.type('name', 'Linus');
    app.dialog.send('ok', 'click');
    await app.runtime.idle();

    expect(answerOf(app)).toEqual({ name: 'Linus' });
    expect(app.runtime.view.surfaces()).toHaveLength(1);
    expect(app.runtime.getData()).toMatchObject({ name: 'Ada' });
    expect(app.issues).toEqual([]);
  });

  it.each<[string, (app: TestApp) => void]>([
    ['the user closes the dialog', ({ runtime }) => runtime.view.closeDialog()],
    ['a button of the dialog opens another one', ({ dialog }) => dialog.send('replace', 'click')],
  ])('gets `null` when %s', async (_name, end) => {
    const app = runApp(renameApp());

    app.page.send('rename', 'click');
    await app.runtime.idle();
    expect(answerOf(app)).toBe('no answer yet');
    end(app);
    await app.runtime.idle();

    expect(answerOf(app)).toBeNull();
    expect(app.issues).toEqual([]);
  });

  it('names the first dialog as the opener of the one that takes its place', async () => {
    const app = runApp(renameApp());
    app.page.send('rename', 'click');
    await app.runtime.idle();
    const { key } = app.dialog.view();

    app.dialog.send('replace', 'click');
    await app.runtime.idle();

    expect(app.core.getState().dialog).toMatchObject({
      id: 'info',
      opener: { key, id: 'rename' },
    });
    app.dialog.send('done', 'click');
    await app.runtime.idle();
    expect(app.runtime.view.surfaces()).toHaveLength(1);
  });

  it('counts for `idle()` again from the moment in which the dialog closes', async () => {
    const document = renameApp();
    document.handlers.openRename.push({ effect: 'request', request: 'requests.save' });
    const late = lateAnswer();
    const app = runApp(document, { answers: { save: [late.answer] } });

    app.page.send('rename', 'click');
    await app.runtime.idle();
    expect(app.dialog.view().id).toBe('rename');

    app.runtime.view.closeDialog();
    const isIdle = vi.fn();
    const idle = app.runtime.idle().then(isIdle);
    await promisesDone();
    expect(app.calls).toHaveLength(1);
    expect(isIdle).not.toHaveBeenCalled();
    late.give(1);
    await idle;

    expect(app.core.getState().handlers['openRename']).toEqual({ status: 'idle' });
  });

  it('runs no later step after `dispose()`', async () => {
    const app = runApp(renameApp());
    app.page.send('rename', 'click');
    await app.runtime.idle();
    // The state does not change after `dispose()`, so only a computed value shows a later step.
    const evaluate = vi.spyOn(app.core, 'evaluate');

    app.runtime.dispose();
    await app.runtime.idle();
    await promisesDone();

    expect(evaluate).not.toHaveBeenCalled();
  });

  it('ends with `null` when the runtime stopped its work before the dialog opened', async () => {
    const app = runApp(renameApp());

    // The click is the last round of the loop, so the change of its step is dropped.
    callDuringLoop(app.core, () => app.page.send('rename', 'click'), MOST_ROUNDS - 1);
    await app.runtime.idle();

    expect(app.issues.map(({ code }) => code)).toEqual(['TOO_MUCH_WORK']);
    expect(app.runtime.view.surfaces()).toHaveLength(1);
    expect(answerOf(app)).toBeNull();
    // A click during a run is ignored, so this click shows that the run ended.
    app.page.send('rename', 'click');
    expect(app.dialog.view().id).toBe('rename');
  });
});

describe('a dialog that the document does not have any more', () => {
  beforeEach(() => {
    vi.spyOn(console, 'error').mockImplementation(() => undefined);
  });
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it.each([
    ['rename', 'openRename'],
    ['info', 'openInfo'],
  ])('makes the step of the button "%s" fail', async (uid, handlerId) => {
    const app = runApp(renameApp());
    removeDialogs(app.core, {});

    app.page.send(uid, 'click');
    await app.runtime.idle();

    expect(app.issues).toMatchObject([
      { code: 'STEP_FAILED', path: `/handlers/${handlerId}/0`, page: 'pages.customer' },
    ]);
    expect(app.issues[0].message).toContain(`The app has no dialog "${uid}".`);
    expect(answerOf(app)).toBe('no answer yet');
    expect(app.runtime.view.surfaces()).toHaveLength(1);
  });

  it('gives the reason to the `onError` of the step', async () => {
    const document = renameApp();
    document.handlers.openInfo[0].onError = [
      { effect: 'set', path: 'app.answer', value: '{{ $error.message }}' },
    ];
    const app = runApp(document);
    removeDialogs(app.core, {});

    app.page.send('info', 'click');
    await app.runtime.idle();

    expect(answerOf(app)).toBe('The app has no dialog "info".');
    expect(app.issues).toEqual([]);
  });
});

describe('a dialog that a widget of a repeater row opens', () => {
  /** An order with rows. A click on `edit` in a row opens the dialog `line` for this row. */
  function orderApp(): Json {
    const row = '$event.data.lines[$event.row.index]';
    return {
      formatVersion: 1,
      start: 'pages.order',
      handlers: {
        editLine: [
          {
            effect: 'openDialog',
            id: 'line',
            dialog: 'dialogs.line',
            context: { product: `{{ ${row}.product }}` },
            data: `{{ ${row} }}`,
          },
          {
            effect: 'formProp',
            when: '$results.line !== null',
            uid: 'price',
            prop: 'note',
            value: '{{ $results.line.price }}',
          },
        ],
        save: [{ effect: 'closeDialog', result: '{{ $event.data }}' }],
      },
      pages: {
        order: {
          path: '/order',
          body: [
            repeater('lines', [
              input('lines.items.product'),
              text('price', '{{ $item.price }}'),
              button('edit', { on: { click: 'handlers.editLine' } }),
            ]),
          ],
        },
      },
      dialogs: {
        line: {
          title: 'Price of {{ $dialog.product }}',
          body: [input('price'), button('save', { on: { click: 'handlers.save' } })],
        },
      },
    };
  }

  function openLine() {
    const app = runApp(orderApp());
    app.core.surface(app.page.view().key)?.setData({
      lines: [
        { product: 'pen', price: '1' },
        { product: 'ink', price: '2' },
      ],
    });
    app.page.send('edit[1]', 'click');
    const notes = () => [0, 1].map((index) => app.page.widget(`price[${index}]`).props.note);
    return { ...app, notes };
  }

  it('gets the values of this row, and its result goes to this row', async () => {
    const { dialog, runtime, notes, issues } = openLine();
    expect(dialog.view().title).toBe('Price of ink');
    expect(dialog.view().store.getState().data['price']).toBe('2');

    dialog.type('price', '3');
    dialog.send('save', 'click');
    await runtime.idle();

    expect(notes()).toEqual([undefined, '3']);
    expect(runtime.getData()).toEqual({
      lines: [
        { product: 'pen', price: '1' },
        { product: 'ink', price: '2' },
      ],
    });
    expect(issues).toEqual([]);
  });

  it('changes no row when the user closes it', async () => {
    const { runtime, notes, issues } = openLine();

    runtime.view.closeDialog();
    await runtime.idle();

    expect(notes()).toEqual([undefined, undefined]);
    expect(issues).toEqual([]);
  });
});
