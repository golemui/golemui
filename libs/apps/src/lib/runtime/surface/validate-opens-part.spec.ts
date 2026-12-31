import { addLayoutParts, toDomId } from '@golemui/core/internals';
import { afterEach, describe, expect, it } from 'vitest';
import { runApp } from '../testing/run-app.js';
import { validator } from '../testing/spec-catalog.js';
import { button, input, type Json } from '../testing/widgets.js';

// A layout of the widget set tells the form which parts are open. Here it is an object with no DOM.

const required = (uid: string) => input(uid, { validator: { type: 'string', required: true } });

const tabs = (uid: string, children: Json[]): Json => ({
  uid,
  kind: 'layout',
  type: 'tabs',
  children,
});

const SAVE = button('save', { on: { click: 'handlers.save' } });

const removals: (() => void)[] = [];

/** Puts tabs on the page, with the tab `one` open. */
function showTabs(formName: string, uid = 'parts') {
  const opened: string[] = [];
  let openTab = 'one';
  const remove = addLayoutParts(toDomId(formName, uid), {
    isOpen: (childUid) => childUid === openTab,
    open(childUid) {
      openTab = childUid;
      opened.push(childUid);
    },
  });
  removals.push(remove);
  return { opened, remove, select: (childUid: string) => (openTab = childUid) };
}

/** An app with the same body on its page and in a dialog. */
function startApp(body: Json[]) {
  const app = runApp(
    {
      formatVersion: 1,
      start: 'pages.home',
      handlers: {
        ask: [{ effect: 'openDialog', dialog: 'dialogs.rename' }],
        save: [{ effect: 'validate' }, { effect: 'closeDialog' }],
      },
      pages: {
        home: {
          path: '/',
          body: [...body, SAVE, button('ask', { on: { click: 'handlers.ask' } })],
        },
        other: { path: '/other', body: [] },
      },
      dialogs: { rename: { body: [...body, SAVE] } },
    },
    { options: { validator, name: 'crm' } },
  );
  return app;
}

const promisesDone = () => new Promise((resolve) => setTimeout(resolve));

afterEach(async () => {
  removals.splice(0).forEach((remove) => remove());
  await promisesDone();
});

describe('a step `validate` with a wrong input in a closed part', () => {
  it('opens the part of a dialog, and the dialog stays open', async () => {
    const app = startApp([tabs('parts', [input('one'), required('two'), required('three')])]);
    app.page.send('ask', 'click');
    await app.runtime.idle();
    const { opened } = showTabs('crm-rename');

    app.dialog.send('save', 'click');
    await app.runtime.idle();

    expect(opened).toEqual(['two']);
    expect(app.dialog.messages('two')).toHaveLength(1);
    expect(app.runtime.view.surfaces()).toHaveLength(2);
  });

  it('opens the part of the page', async () => {
    const app = startApp([tabs('parts', [input('one'), required('two')])]);
    const { opened } = showTabs('crm-home');

    app.page.send('save', 'click');
    await app.runtime.idle();

    expect(opened).toEqual(['two']);
  });

  it('opens the part again after the user opened another one and changed nothing', async () => {
    const app = startApp([tabs('parts', [input('one'), required('two')])]);
    const shown = showTabs('crm-home');
    app.page.send('save', 'click');
    await app.runtime.idle();
    shown.select('one');

    app.page.send('save', 'click');
    await app.runtime.idle();

    expect(shown.opened).toEqual(['two', 'two']);
  });

  it('opens the part again also when nothing in the form changed', () => {
    const app = startApp([tabs('parts', [input('one'), required('two')])]);
    const shown = showTabs('crm-home');
    const form = app.core.surface(app.core.getState().page.key);

    form?.validate({ opensPart: true });
    shown.select('one');
    form?.validate({ opensPart: true });

    expect(shown.opened).toEqual(['two', 'two']);
  });

  // Such a page saves without a button. Another tab must not open at each key press.
  it.each(['change', 'blur'])(
    'opens nothing at the event `%s`, and shows the messages',
    async (event) => {
      const first = input('one', { on: { [event]: 'handlers.save' } });
      const app = startApp([tabs('parts', [first, required('two')])]);
      const { opened } = showTabs('crm-home');

      app.page.type('one', 'a');
      app.page.send('one', event);
      await app.runtime.idle();

      expect(app.page.messages('two')).toHaveLength(1);
      expect(opened).toEqual([]);
    },
  );

  /** Runs the steps after a click. A request `check` of them waits for `answer()`. */
  const startSteps = (steps: Json[], children: Json[], more: Json = {}) => {
    let answer!: () => void;
    const app = runApp(
      {
        formatVersion: 1,
        start: 'pages.home',
        handlers: { save: [...steps, { effect: 'validate' }] },
        pages: { home: { path: '/', body: [tabs('parts', children), SAVE] } },
        ...more,
      },
      {
        requests: { check: { run: () => new Promise<void>((resolve) => (answer = resolve)) } },
        options: { validator, name: 'crm' },
      },
    );
    const shown = showTabs('crm-home');
    app.page.send('save', 'click');
    return { ...app, shown, answer: () => answer() };
  };
  const CHECK = { effect: 'request', request: 'requests.check' };
  const write = (path: string) => ({ effect: 'formData', path, value: 'text of a step' });

  it.each<[string, Json[], string, string[]]>([
    ['the part when the user waited', [CHECK], '', ['two']],
    ['nothing when the user typed', [CHECK], 'text', []],
    ['nothing when the user typed and a step wrote after it', [CHECK, write('3')], 'text', []],
  ])('after a request opens %s during the request', async (_name, steps, typed, opened) => {
    const app = startSteps(steps, [input('one'), required('two'), input('3')]);
    if (typed !== '') {
      app.page.type('one', typed);
    }

    app.answer();
    await app.runtime.idle();

    expect(app.page.messages('two')).toHaveLength(1);
    expect(app.shown.opened).toEqual(opened);
  });

  it.each<[string, Json[]]>([
    ['`formData`', [write('one'), write('3')]],
    ['`set`, which shows an input', [{ effect: 'set', path: 'app.isOpen', value: true }]],
  ])('opens the part after a step %s of the same run', async (_name, steps) => {
    const shownLater = input('later', { include: { when: '$app.isOpen' }, defaultValue: 'a' });
    const app = startSteps(steps, [input('one'), required('two'), input('3'), shownLater], {
      app: { isOpen: false },
    });

    await app.runtime.idle();

    expect(app.shown.opened).toEqual(['two']);
  });

  it('opens nothing while the record of a draft still loads', async () => {
    let answer!: (order: Json) => void;
    const app = runApp(
      {
        formatVersion: 1,
        start: 'pages.home',
        sources: { order: { request: 'requests.get' } },
        handlers: { save: [{ effect: 'validate' }] },
        pages: {
          home: {
            path: '/',
            draft: { from: 'sources.order' },
            body: [tabs('parts', [input('one'), required('two')]), SAVE],
          },
        },
      },
      {
        requests: {
          get: { readOnly: true, run: () => new Promise((resolve) => (answer = resolve)) },
        },
        options: { validator, name: 'crm' },
      },
    );
    const { opened } = showTabs('crm-home');

    app.page.send('save', 'click');
    await promisesDone();
    expect(opened).toEqual([]);

    answer({ one: null, two: null });
    await app.runtime.idle();
    app.page.send('save', 'click');
    await app.runtime.idle();
    expect(opened).toEqual(['two']);
  });

  it('opens nothing while the user sees a wrong input', async () => {
    const app = startApp([required('name'), tabs('parts', [input('one'), required('two')])]);
    const { opened } = showTabs('crm-home');

    app.page.send('save', 'click');
    await app.runtime.idle();

    expect(opened).toEqual([]);
  });

  it('opens nothing for a form with no wrong input', async () => {
    const app = startApp([tabs('parts', [input('one'), required('two')])]);
    const { opened } = showTabs('crm-home');
    app.page.type('two', 'text');

    app.page.send('save', 'click');
    await app.runtime.idle();

    expect(opened).toEqual([]);
  });

  it('opens the part of a layout that comes to the page after the step', async () => {
    const inner = tabs('inner', [input('first'), required('two')]);
    const app = startApp([tabs('parts', [input('one'), inner])]);
    const outer = showTabs('crm-home');
    app.page.send('save', 'click');
    await app.runtime.idle();
    expect(outer.opened).toEqual(['inner']);

    const { opened } = showTabs('crm-home', 'inner');
    await promisesDone();

    expect(opened).toEqual(['two']);
  });

  it('opens nothing on a later visit of the page', async () => {
    const inner = tabs('inner', [input('first'), required('two')]);
    const app = startApp([tabs('parts', [input('one'), inner])]);
    const outer = showTabs('crm-home');
    app.page.send('save', 'click');
    await app.runtime.idle();
    app.runtime.view.openAddress('/other');
    await app.runtime.idle();
    outer.remove();
    app.runtime.view.openAddress('/');
    await app.runtime.idle();

    showTabs('crm-home').select('inner');
    const { opened } = showTabs('crm-home', 'inner');
    await promisesDone();

    expect(opened).toEqual([]);
  });
});

it('a message of a step `formErrors` opens no part, and a later step `validate` removes it', async () => {
  const body = [tabs('parts', [input('one'), input('two')])];
  const app = runApp(
    {
      formatVersion: 1,
      start: 'pages.home',
      handlers: {
        refuse: [{ effect: 'formErrors', issues: { two: 'Taken' } }],
        save: [{ effect: 'validate' }],
      },
      pages: {
        home: {
          path: '/',
          body: [...body, SAVE, button('refuse', { on: { click: 'handlers.refuse' } })],
        },
      },
    },
    { options: { name: 'crm' } },
  );
  const { opened } = showTabs('crm-home');

  app.page.send('refuse', 'click');
  await app.runtime.idle();

  expect(app.page.messages('two')).toEqual(['Taken']);
  app.page.send('save', 'click');
  await app.runtime.idle();
  expect(app.page.messages('two')).toEqual([]);
  expect(opened).toEqual([]);
});
