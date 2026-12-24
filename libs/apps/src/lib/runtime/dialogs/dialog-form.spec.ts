import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { tooManyRowsHealthCode } from '../app-health-codes.js';
import { dialogsApp } from '../fixtures/dialogs-app.js';
import { MOST_WIDGETS } from '../runtime-limits.js';
import { WHERE_CAUSE_IS } from '../secrets/cause-of-expression.js';
import { runApp } from '../testing/run-app.js';
import { input, type Json, repeater, text } from '../testing/widgets.js';
import { open, promisesDone } from './dialogs.spec.utils.js';

beforeEach(() => {
  vi.spyOn(console, 'error').mockImplementation(() => undefined);
});
afterEach(() => {
  vi.restoreAllMocks();
});

describe('the title of a dialog', () => {
  /** The app of the dialogs with another title of the dialog `rename`. */
  function titled(title: string) {
    const document = dialogsApp() as Json;
    document.dialogs.rename.title = title;
    return runApp(document);
  }

  it('reads the context of the step and the values of the app', () => {
    const app = titled('Rename {{ $dialog.oldName }} ({{ $app.answer }})');

    open(app, 'rename', { context: { oldName: 'Ada' } });
    expect(app.dialog.view().title).toBe('Rename Ada ()');
    app.core.update((state) => ({ ...state, app: { answer: 2 } }));

    expect(app.dialog.view().title).toBe('Rename Ada (2)');
    expect(app.runtime.view.documentTitle()).toBe('Customer');
    expect(app.issues).toEqual([]);
  });

  it('gives an issue with its place in the document when it throws, and the dialog opens', () => {
    const app = titled('Rename {{ $dialog.oldName.toFixed(1) }}');

    open(app, 'rename', { context: { oldName: 'Confidential' } });

    expect(app.issues).toEqual([
      {
        code: 'WIDGET_ERROR',
        severity: 'error',
        message: `The title of the dialog "rename" cannot be computed. ${WHERE_CAUSE_IS}`,
        path: '/dialogs/rename/title',
        dialog: 'dialogs.rename',
      },
    ]);
    expect(app.dialog.view()).toMatchObject({ id: 'rename', health: { status: 'ok' } });
    expect(app.dialog.view().title).toBeUndefined();
  });

  it('gives this issue again for each opening', () => {
    const app = titled('{{ $dialog.oldName.toFixed(1) }}');

    for (const oldName of ['Ada', 'Eve']) {
      open(app, 'rename', { context: { oldName } });
      app.runtime.view.closeDialog();
    }

    expect(app.issues.map(({ path }) => path)).toEqual([
      '/dialogs/rename/title',
      '/dialogs/rename/title',
    ]);
  });

  it('is missing for a dialog with none', () => {
    const app = runApp(dialogsApp());

    open(app, 'info');

    expect(app.dialog.view()).not.toHaveProperty('title');
  });
});

describe('a page and its dialog that have a widget with one name', () => {
  const pageError = { code: 'WIDGET_ERROR', uid: 'hello', page: 'pages.customer' };
  const dialogError = { code: 'WIDGET_ERROR', uid: 'hello', dialog: 'dialogs.rename' };

  it('give two errors, the one of the page first, and the end of the dialog removes its own', () => {
    const app = runApp(dialogsApp());
    expect(app.widgetErrors).toEqual([[]]);
    open(app, 'rename');
    // The dialog fails first, so the order of the list is not the order of the two faults.
    app.dialog.type('name', 'fail');
    expect(app.widgetErrors.at(-1)).toMatchObject([dialogError]);

    app.page.type('name', 'fail');
    const both = app.widgetErrors.at(-1) ?? [];
    app.runtime.view.closeDialog();

    expect(both).toMatchObject([pageError, dialogError]);
    expect(both).toHaveLength(2);
    expect(both[0]).not.toHaveProperty('dialog');
    expect(both[1]).not.toHaveProperty('page');
    expect(app.widgetErrors).toHaveLength(4);
    expect(app.widgetErrors.at(-1)).toEqual([both[0]]);
    expect(app.issues).toMatchObject([dialogError, pageError]);
  });

  it('give only the error of the page after another dialog took the place of the first one', () => {
    const app = runApp(dialogsApp());
    app.page.type('name', 'fail');
    open(app, 'rename', { data: { name: 'fail' } });
    expect(app.widgetErrors.at(-1)).toMatchObject([pageError, dialogError]);

    open(app, 'info');

    expect(app.widgetErrors.at(-1)).toMatchObject([pageError]);
    expect(app.widgetErrors.at(-1)).toHaveLength(1);
  });
});

describe('a dialog whose first values make too many widgets', () => {
  const ROWS = Array.from({ length: MOST_WIDGETS }, () => ({}));

  function linesApp() {
    const document = dialogsApp() as Json;
    document.dialogs.lines = {
      body: [repeater('lines', [input('lines.items.product')]), text('end', 'End')],
    };
    return runApp(document);
  }

  it('shows an error view, and the page still works', async () => {
    const app = linesApp();

    const ends = open(app, 'lines', { data: { lines: ROWS } });
    app.page.type('name', 'Ada');

    const { health } = app.dialog.view();
    expect(health).toMatchObject({ status: 'errored', code: tooManyRowsHealthCode });
    expect(app.health).toEqual([{ status: 'ok' }, health]);
    expect(app.issues).toMatchObject([{ code: 'VALUE_TOO_LARGE', dialog: 'dialogs.lines' }]);
    expect(app.issues).toHaveLength(1);
    expect(app.page.view().health).toEqual({ status: 'ok' });
    expect(app.page.widget('hello').props.value).toBe('Ada');
    expect(app.runtime.getData()).toMatchObject({ name: 'Ada' });

    app.runtime.view.closeDialog();
    await promisesDone();
    expect(ends).toEqual([null]);
    expect(app.health.at(-1)).toEqual({ status: 'ok' });
  });

  it('opens with fewer rows after it', () => {
    const app = linesApp();
    open(app, 'lines', { data: { lines: ROWS } });
    app.runtime.view.closeDialog();

    open(app, 'lines', { data: { lines: ROWS.slice(0, 2) } });

    expect(app.dialog.view().health).toEqual({ status: 'ok' });
    expect(app.dialog.uids()).toContain('lines.items.product[1]');
    expect(app.issues).toHaveLength(1);
  });
});
