import { describe, expect, it, vi } from 'vitest';
import { lateAnswer, refusal } from '../../testing/run-app.js';
import { button, input, type Json, repeater, text } from '../../testing/widgets.js';
import { appOf, promisesDone, runHandlers, show, stepsApp, toast } from '../handlers.spec.utils.js';
import type { ShownForm } from '../../testing/show-form.js';

const REQUIRED = { validator: { type: 'string', required: true } };
const SAVE: Json = {
  effect: 'request',
  request: 'requests.save',
  args: { data: '{{ $event.data }}' },
  onError: [{ effect: 'formErrors', issues: '{{ $error.fields }}' }],
};

describe('the step `validate`', () => {
  it('ends the run for an invalid form, with the messages and with no error', async () => {
    const { page, core, issues, texts, runtime } = runHandlers(
      stepsApp([{ effect: 'validate', onError: [toast('never')] }, toast('valid')], {
        body: [input('name', REQUIRED)],
      }),
    );

    page.send('go', 'click');
    await runtime.idle();
    expect(texts()).toEqual([]);
    expect(page.messages('name')).toEqual(['Required']);
    expect(core.getState().handlers).toEqual({ go: { status: 'idle' } });
    page.type('name', 'Ada');
    page.send('go', 'click');
    await runtime.idle();

    expect(texts()).toEqual(['valid']);
    expect(issues).toEqual([]);
  });
});

describe('the step `formData`', () => {
  it('writes the value as a change of the user, and starts no handler', async () => {
    const { page, runtime, events, core, texts } = runHandlers(
      stepsApp([{ effect: 'formData', path: 'name', value: '{{ $event.detail }}' }], {
        body: [
          input('name', {
            validator: { type: 'string', minLength: 3 },
            on: { change: 'changed' },
          }),
        ],
      }),
      { options: { validateOn: 'change' } },
    );

    page.send('go', 'click', 'A');
    await runtime.idle();

    expect(runtime.getData()).toEqual({ name: 'A' });
    expect(page.messages('name')).toEqual(['Too short']);
    expect([events, texts()]).toEqual([[], []]);
    expect(core.getState().handlers).toEqual({ go: { status: 'idle' } });
  });

  it('gives a warning for a path with no input, and the next step runs', async () => {
    const { page, runtime, issues, texts } = runHandlers(
      stepsApp([{ effect: 'formData', path: 'nmae', value: 1 }, toast('next')], {
        body: [input('name')],
      }),
    );

    page.send('go', 'click');
    await runtime.idle();

    expect(issues).toMatchObject([{ code: 'INPUT_NOT_FOUND', severity: 'warning' }]);
    expect(texts()).toEqual(['next']);
  });

  it('fails for a value that is no JSON', async () => {
    const { page, runtime, issues } = runHandlers(
      stepsApp([{ effect: 'formData', path: 'name', value: '{{ $event.detail }}' }], {
        body: [input('name')],
      }),
    );

    page.send('go', 'click', new Date(0));
    await runtime.idle();

    expect(issues).toMatchObject([{ code: 'STEP_FAILED', path: '/handlers/go/0' }]);
    expect(runtime.getData()).toEqual({ name: null });
  });

  it('leaves out a key with no value in a row, and fails for no value at all', async () => {
    const { page, runtime, issues } = runHandlers(
      stepsApp(
        [
          {
            effect: 'formData',
            path: 'lines',
            value: [{ product: '{{ $event.detail.name }}', count: '{{ $event.detail.count }}' }],
          },
          { effect: 'formData', path: 'lines', value: '{{ $event.detail.count }}' },
        ],
        {
          body: [
            repeater('lines', [
              input('lines.items.product'),
              input('lines.items.count', { defaultValue: '1' }),
            ]),
          ],
        },
      ),
    );

    page.send('go', 'click', { name: 'pen' });
    await runtime.idle();

    expect(runtime.getData()).toEqual({ lines: [{ product: 'pen', count: '1' }] });
    expect(issues.map(({ code, path }) => [code, path])).toEqual([
      ['STEP_FAILED', '/handlers/go/1'],
    ]);
  });
});

describe('the step `formErrors`', () => {
  const SAVE_APP = appOf(
    [input('start', REQUIRED), input('end'), button('save', { actionType: 'submit' })],
    { save: [SAVE] },
    { page: { on: { submit: 'handlers.save' } } },
  );

  it('shows no message at another row after the user removed one', async () => {
    const late = lateAnswer();
    const { page, runtime, issues } = runHandlers(
      stepsApp([{ ...SAVE, onError: [{ effect: 'formErrors', issues: '{{ $error.fields }}' }] }], {
        body: [repeater('lines', [input('lines.items.price')])],
      }),
      { answers: { save: [late.answer] } },
    );
    page.type('lines', [{ price: '1' }, { price: '5' }, { price: '5' }]);

    page.send('go', 'click');
    page.removeRow('lines', 0);
    page.addRow('lines');
    late.refuse({ fields: { 'lines.1.price': 'Too high' } });
    await runtime.idle();

    expect([0, 1, 2].map((row) => page.messages(`lines.items.price[${row}]`))).toEqual([
      [],
      [],
      [],
    ]);
    expect(issues.map(({ code }) => code)).toEqual(['INPUT_NOT_FOUND']);
  });

  it('shows the message of the server, and an edit of another input can send the form again', async () => {
    const { page, runtime, calls } = runHandlers(SAVE_APP, {
      answers: { save: [refusal({ fields: { start: 'It is after the end' } }), 1] },
    });
    page.type('start', '5');
    page.type('end', '3');

    page.submit();
    await runtime.idle();
    expect(page.messages('start')).toEqual(['It is after the end']);
    page.type('end', '7');
    page.submit();
    await runtime.idle();

    expect(calls.map(({ args }) => args)).toEqual([
      { data: { start: '5', end: '3' } },
      { data: { start: '5', end: '7' } },
    ]);
    expect(page.messages('start')).toEqual([]);
  });

  it.each<[string, (page: ShownForm) => void, string[]]>([
    ['shows the message at an input that the run wrote', () => undefined, ['Wrong']],
    ['but not after the user typed over it', (page) => page.type('code', 'mine'), []],
  ])('%s', async (_name, change, messages) => {
    const late = lateAnswer();
    const { page, runtime } = runHandlers(
      stepsApp([{ effect: 'formData', path: 'code', value: 'A-1' }, SAVE], {
        body: [input('code')],
      }),
      { answers: { save: [late.answer] } },
    );

    page.send('go', 'click');
    await promisesDone();
    change(page);
    late.refuse({ fields: { code: 'Wrong' } });
    await runtime.idle();

    expect(page.messages('code')).toEqual(messages);
  });

  it.each<[string, (page: ShownForm) => void, string[][]]>([
    ['in the rows that the run wrote', () => undefined, [[], ['Wrong'], ['Wrong']]],
    [
      'and none after the user removed a row above them',
      (page) => page.removeRow('lines', 0),
      [[], [], []],
    ],
  ])('shows the messages %s', async (_name, change, messages) => {
    const late = lateAnswer();
    const lines = ['1', '2', '2'].map((price) => ({ price }));
    const { page, runtime } = runHandlers(
      stepsApp([{ effect: 'formData', path: 'lines', value: lines }, SAVE], {
        body: [repeater('lines', [input('lines.items.price')])],
      }),
      { answers: { save: [late.answer] } },
    );
    page.type('lines', [{ price: '1' }]);

    page.send('go', 'click');
    await promisesDone();
    change(page);
    page.addRow('lines');
    late.refuse({ fields: { 'lines.1.price': 'Wrong', 'lines.2.price': 'Wrong' } });
    await runtime.idle();

    expect([0, 1, 2].map((row) => page.messages(`lines.items.price[${row}]`))).toEqual(messages);
  });

  it('shows the message at an input that the run wrote before and after its list', async () => {
    const write = (path: string, value: Json) => ({ effect: 'formData', path, value });
    const { page, runtime } = runHandlers(
      stepsApp(
        [
          write('lines.0.price', '1'),
          write('lines', [{ price: '2' }]),
          write('lines.0.price', '3'),
          SAVE,
        ],
        { body: [repeater('lines', [input('lines.items.price')])] },
      ),
      { answers: { save: [refusal({ fields: { 'lines.0.price': 'Wrong' } })] } },
    );
    page.type('lines', [{ price: '0' }]);

    page.send('go', 'click');
    await runtime.idle();

    expect(page.messages('lines.items.price[0]')).toEqual(['Wrong']);
  });

  it('shows no message at an input that the user changed meanwhile', async () => {
    const late = lateAnswer();
    const { page, runtime, issues } = runHandlers(SAVE_APP, { answers: { save: [late.answer] } });
    page.type('start', '5');

    page.submit();
    page.type('start', '6');
    late.refuse({ fields: { start: 'Wrong' } });
    await runtime.idle();

    expect(page.messages('start')).toEqual([]);
    expect(issues).toMatchObject([{ code: 'INPUT_NOT_FOUND', severity: 'warning' }]);
  });

  it('does nothing for a failure with no `fields`, and the next step runs', async () => {
    const { page, runtime, issues, texts } = runHandlers(
      stepsApp([
        {
          ...SAVE,
          onError: [...SAVE.onError, show('$error.message')],
        },
      ]),
      { answers: { save: [refusal({ message: 'No' })] } },
    );

    page.send('go', 'click');
    await runtime.idle();

    expect(texts()).toEqual(['"No"']);
    expect(issues).toEqual([]);
  });

  it('takes a text, a list of texts, `null` and no value at each path', async () => {
    const issuesOfStep = {
      a: 'One',
      b: ['Two', 'Three'],
      c: null,
      d: '{{ $event.detail.missing }}',
    };
    const { page, runtime, issues } = runHandlers(
      stepsApp(
        [
          { effect: 'formErrors', issues: { c: 'Old', d: 'Old' } },
          { effect: 'formErrors', issues: issuesOfStep },
        ],
        { body: ['a', 'b', 'c', 'd'].map((path) => input(path)) },
      ),
    );
    ['a', 'b', 'c', 'd'].forEach((path) => page.type(path, 'x'));

    page.send('go', 'click');
    await runtime.idle();

    expect(['a', 'b', 'c', 'd'].map(page.messages)).toEqual([
      ['One'],
      ['Two', 'Three'],
      [],
      ['Old'],
    ]);
    expect(issues).toEqual([]);
  });

  it.each<[string, unknown, string]>([
    ['a text', 'Ada', 'The messages must be an object with the path of an input at each key.'],
    ['a number at a path', { name: 5 }, 'Each message must be a text or a list of texts.'],
    ['a list with a number', { name: ['a', 5] }, 'Each message must be a text or a list of texts.'],
  ])('fails for %s', async (_name, detail, reason) => {
    const { page, runtime, issues } = runHandlers(
      stepsApp([{ effect: 'formErrors', issues: '{{ $event.detail }}' }], {
        body: [input('name')],
      }),
    );

    page.send('go', 'click', detail);
    await runtime.idle();

    expect(issues).toHaveLength(1);
    expect(issues[0].message).toContain(reason);
    expect(issues[0].message).not.toContain('Ada');
  });

  it('gives a warning for the path `__proto__` of a server', async () => {
    const { page, runtime, issues } = runHandlers(
      stepsApp([{ effect: 'formErrors', issues: '{{ $event.detail }}' }], {
        body: [input('name')],
      }),
    );

    page.send('go', 'click', JSON.parse('{"__proto__":"Wrong","name":"Taken"}'));
    await runtime.idle();

    expect(issues).toMatchObject([
      { code: 'INPUT_NOT_FOUND', message: expect.stringContaining('__proto__') },
    ]);
  });
});

describe('the step `formProp`', () => {
  const FIND = {
    effect: 'request',
    id: 'price',
    request: 'requests.price',
    args: { product: '{{ $event.data.lines[$event.row.index].product }}' },
  };
  const NOTE: Json = {
    effect: 'formProp',
    uid: 'note',
    prop: 'note',
    value: '{{ $results.price }}',
  };

  function pricesApp(answers: Json[], steps: Json[] = [FIND, NOTE]) {
    const app = runHandlers(
      appOf(
        [
          repeater('lines', [
            input('lines.items.product', { on: { change: 'handlers.find' } }),
            input('lines.items.count'),
            text('note', '{{ $item.product }}'),
          ]),
          text('outside', 'x'),
        ],
        { find: steps },
      ),
      { answers: { price: answers } },
    );
    const { store } = app.runtime.view.surfaces()[0];
    return {
      ...app,
      setLines: (data: Json[]) =>
        store.dispatch({ type: 'SET_WIDGET_DATA', payload: { path: 'lines', data } }),
      notes: () =>
        app.page
          .uids()
          .filter((uid) => uid.startsWith('note['))
          .map((uid) => app.page.widget(uid).props.note),
    };
  }

  it('changes only the row of the event', async () => {
    const { page, runtime, setLines, notes } = pricesApp([12]);
    setLines([{ product: 'pen' }, { product: 'ink' }]);

    page.type('lines.items.product[1]', 'cap');
    await runtime.idle();

    expect(notes()).toEqual([undefined, 12]);
  });

  it('follows the row when the user removes a row above it while the request runs', async () => {
    const late = lateAnswer();
    const { page, runtime, setLines, notes } = pricesApp([late.answer]);
    setLines([{ product: 'pen' }, { product: 'ink' }, { product: 'cap' }]);

    page.type('lines.items.product[1]', 'inks');
    page.removeRow('lines', 0);
    page.type('lines.items.count[0]', '3');
    late.give('5 EUR');
    await runtime.idle();

    expect(notes()).toEqual(['5 EUR', undefined]);
  });

  it('changes no row when the row of the event is gone, and tells the host', async () => {
    const late = lateAnswer();
    const { page, runtime, setLines, notes, issues } = pricesApp([late.answer]);
    setLines([{ product: 'pen' }, { product: 'ink' }]);

    page.type('lines.items.product[1]', 'inks');
    page.removeRow('lines', 1);
    page.addRow('lines');
    page.type('lines.items.count[1]', '3');
    late.give('5 EUR');
    await runtime.idle();
    page.addRow('lines');

    expect(notes()).toEqual([undefined, undefined, undefined]);
    expect(issues).toEqual([
      {
        code: 'STEP_SKIPPED',
        severity: 'warning',
        message:
          'The step "formProp" of the handler "find" did nothing, because the row of the event is ' +
          'gone.',
        page: 'pages.home',
        path: '/handlers/find/1',
      },
    ]);
  });

  it('keeps its row while the user types in another input of it and adds a row', async () => {
    const late = lateAnswer();
    const { page, runtime, setLines, notes } = pricesApp([late.answer]);
    setLines([{ product: 'pen' }]);

    page.type('lines.items.product[0]', 'pens');
    page.type('lines.items.count[0]', '3');
    page.addRow('lines');
    late.give('5 EUR');
    await runtime.idle();

    expect(notes()).toEqual(['5 EUR', undefined]);
  });

  it('finds the row by its `id` after a load with another order', async () => {
    const late = lateAnswer();
    const { page, runtime, core, notes } = pricesApp([late.answer]);
    const [pen, ink] = ['pen', 'ink'].map((product, id) => ({ id, product }));
    const load = (...lines: Json[]) => core.surface(core.getState().page.key)?.fill({ lines });
    load(pen, ink);

    page.send('lines.items.product[1]', 'change');
    load(ink, pen);
    late.give('5 EUR');
    await runtime.idle();

    expect(notes()).toEqual(['5 EUR', undefined]);
  });

  it.each<[string, string, Json, number[]]>([
    ['whose list is hidden during the request', 'lines', {}, [0, 1]],
    ['whose list is hidden and shorter after it', 'lines', { isRemoved: true }, [0]],
    ['below a fixed index', 'teams.0.members', { isRemoved: true, isShown: true }, [0]],
  ])('changes a row %s', async (_name, path, { isRemoved, isShown }, rows) => {
    const late = lateAnswer();
    const { page, core, runtime, issues } = runHandlers(
      appOf(
        [
          repeater(
            path,
            [input(`${path}.items.product`, { on: { change: 'handlers.find' } }), text('note', '')],
            { include: { when: '$app.isShown' } },
          ),
        ],
        {
          find: [
            { effect: 'request', request: 'requests.price' },
            { ...NOTE, value: 'new' },
          ],
        },
        { app: { isShown: true } },
      ),
      { answers: { price: [late.answer] } },
    );
    const show = (value: boolean) =>
      core.update((state) => ({ ...state, app: { isShown: value } }));
    page.type(path, [{ product: 'pen' }, { product: 'ink' }]);

    page.type(`${path}.items.product[1]`, 'inks');
    if (isRemoved) {
      page.removeRow(path, 0);
    }
    show(isShown === true);
    late.give(1);
    await runtime.idle();
    show(true);

    expect(rows.map((row) => page.widget(`note[${row}]`).props.note)).toEqual(
      isRemoved ? ['new'] : [undefined, 'new'],
    );
    expect(issues).toEqual([]);
  });

  it('changes a widget of the outer row after the inner row of the event is gone', async () => {
    const late = lateAnswer();
    const devs = repeater('teams.items.devs', [
      input('teams.items.devs.items.name', { on: { change: 'handlers.find' } }),
      text('inner', ''),
    ]);
    const { page, runtime, issues } = runHandlers(
      appOf([repeater('teams', [text('note', ''), devs])], {
        find: [
          { effect: 'request', request: 'requests.price' },
          { ...NOTE, value: 'new' },
          { ...NOTE, uid: 'inner', value: 'new' },
        ],
      }),
      { answers: { price: [late.answer] } },
    );
    page.type('teams', [{}, { devs: [{ name: 'x' }, { name: 'y' }] }]);

    page.send('teams.items.devs.items.name[1][0]', 'change');
    page.removeRow('teams.items.devs[1]', 0);
    page.removeRow('teams', 0);
    page.addRow('teams');
    late.give(1);
    await runtime.idle();

    expect(['note[0]', 'note[1]', 'inner[0][0]'].map((uid) => page.widget(uid).props.note)).toEqual(
      ['new', undefined, undefined],
    );
    expect(issues.map(({ code, path }) => [code, path])).toEqual([
      ['STEP_SKIPPED', '/handlers/find/2'],
    ]);
  });

  it('changes a widget outside of the repeater, also when the row is gone', async () => {
    const late = lateAnswer();
    const { page, runtime, issues, setLines } = pricesApp(
      [late.answer],
      [FIND, { ...NOTE, uid: 'outside' }],
    );
    setLines([{ product: 'pen' }]);

    page.type('lines.items.product[0]', 'pens');
    page.removeRow('lines', 0);
    late.give('5 EUR');
    await runtime.idle();

    expect(page.widget('outside').props.note).toBe('5 EUR');
    expect(issues).toEqual([]);
  });

  it('changes the widget of each row for an event outside of the repeater', async () => {
    const { page, runtime } = runHandlers(
      stepsApp([{ ...NOTE, value: 'new' }], {
        body: [repeater('lines', [text('note', '')], { defaultValue: [{}, {}] })],
      }),
    );

    page.send('go', 'click');
    await runtime.idle();

    expect([0, 1].map((row) => page.widget(`note[${row}]`).props.note)).toEqual(['new', 'new']);
  });

  it('fails for a value that is no JSON', async () => {
    const { page, runtime, issues } = runHandlers(
      stepsApp([{ effect: 'formProp', uid: 'go', prop: 'variant', value: '{{ $event.detail }}' }]),
    );

    page.send('go', 'click', vi.fn());
    await runtime.idle();

    expect(issues).toMatchObject([{ code: 'STEP_FAILED' }]);
  });

  it('leaves out a key with no value, and fails for no value at all', async () => {
    const step = { effect: 'formProp', uid: 'go', prop: 'variant' };
    const { page, runtime, issues } = runHandlers(
      stepsApp([
        { ...step, value: { a: 1, b: '{{ $event.detail.b }}' } },
        { ...step, value: '{{ $event.detail.b }}' },
      ]),
    );

    page.send('go', 'click', {});
    await runtime.idle();

    expect(page.widget('go').props.variant).toEqual({ a: 1 });
    expect(issues.map(({ code, path }) => [code, path])).toEqual([
      ['STEP_FAILED', '/handlers/go/1'],
    ]);
  });
});
