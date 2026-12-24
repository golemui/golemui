import type { State } from '@golemui/core';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { tooManyRowsHealthCode } from '../app-health-codes.js';
import { MOST_WIDGETS } from '../runtime-limits.js';
import { openSurface } from '../testing/open-surface.js';
import { validator } from '../testing/spec-catalog.js';
import { button, input, type Json, repeater, text } from '../testing/widgets.js';
import { GONE_ROW } from './followed-rows.js';

const required = { validator: { required: true } };
const rowOf = (path: string, ...indexes: number[]) => ({
  index: indexes[indexes.length - 1],
  indexes,
  path,
});

describe('setProp', () => {
  const LINES = repeater('lines', [input('lines.items.qty')]);
  const TAXES = repeater('taxes', [input('taxes.items.tax')]);
  const DATA = { lines: [{}, {}], taxes: [{}, {}, {}] };

  it('changes a widget outside of the repeater of the row, and each row of another repeater', () => {
    const { surface, form, issues } = openSurface([LINES, TAXES, text('total', '')], {
      data: DATA,
    });

    surface.setProp('total', 'note', 'x', rowOf('lines.1', 1));
    surface.setProp('taxes.items.tax', 'autocomplete', 'off', rowOf('lines.1', 1));

    expect(form.widget('total').props.note).toBe('x');
    const taxes = [0, 1, 2].map((index) => form.widget(`taxes.items.tax[${index}]`));
    expect(taxes.map(({ props }) => props.autocomplete)).toEqual(['off', 'off', 'off']);
    expect(issues).toEqual([]);

    // The change is for each row, so a new one gets it too.
    form.type('taxes', [{}, {}, {}, {}]);
    surface.settle();
    expect(form.widget('taxes.items.tax[3]').props.autocomplete).toBe('off');
  });

  it('changes only the row in a repeater below a fixed index, also beside a repeater of the same list', () => {
    const { surface, form } = openSurface(
      [
        repeater('teams', [input('teams.items.title')]),
        repeater('teams.0.members', [input('teams.0.members.items.name')]),
      ],
      { data: { teams: [{ members: [{}, {}, {}] }] } },
    );

    surface.setProp('teams.0.members.items.name', 'autocomplete', 'off', {
      ...rowOf('teams.0.members.1', 1),
    });

    const names = [0, 1, 2].map((index) => form.widget(`teams.0.members.items.name[${index}]`));
    expect(names.map(({ props }) => props?.autocomplete)).toEqual([undefined, 'off', undefined]);
  });

  it.each([rowOf('teams.0', 0), rowOf(`teams.${GONE_ROW}`, GONE_ROW)])(
    'changes each row of a repeater below a fixed index for the outer row $path',
    (row) => {
      const { surface, form } = openSurface(
        [
          repeater('teams', [input('teams.items.title')]),
          repeater('teams.0.members', [input('teams.0.members.items.name')]),
        ],
        { data: { teams: [{ members: [{}] }] } },
      );

      expect(surface.setProp('teams.0.members.items.name', 'autocomplete', 'off', row)).toBe(true);
      form.type('teams.0.members', [{}, {}]);
      surface.settle();

      const names = [0, 1].map((index) => form.widget(`teams.0.members.items.name[${index}]`));
      expect(names.map(({ props }) => props?.autocomplete)).toEqual(['off', 'off']);
    },
  );

  it('changes each row of another repeater in a group with the name `items`', () => {
    const { surface, form } = openSurface(
      ['lines', 'taxes'].map((list) =>
        repeater(`order.items.${list}`, [input(`order.items.${list}.items.price`)]),
      ),
      { data: { order: { items: { lines: [{}, {}], taxes: [{}, {}] } } } },
    );

    surface.setProp('order.items.taxes.items.price', 'autocomplete', 'off', {
      ...rowOf('order.items.lines.0', 0),
    });

    // The change is for each row, so a new one gets it too.
    form.type('order.items.taxes', [{}, {}, {}]);
    surface.settle();

    const taxes = [0, 1, 2].map((index) => form.widget(`order.items.taxes.items.price[${index}]`));
    expect(taxes.map(({ props }) => props?.autocomplete)).toEqual(['off', 'off', 'off']);
  });

  it('changes the widget of the outer row for an inner row', () => {
    const people = repeater('teams.items.people', [input('teams.items.people.items.name')]);
    const { surface, form } = openSurface(
      [repeater('teams', [input('teams.items.title'), people])],
      {
        data: { teams: [{ people: [{}] }, { people: [{}] }] },
      },
    );

    surface.setProp('teams.items.title', 'autocomplete', 'off', rowOf('teams.1.people.0', 1, 0));

    expect(form.widget('teams.items.title[1]').props.autocomplete).toBe('off');
    expect(form.widget('teams.items.title[0]').props?.autocomplete).toBeUndefined();
  });

  it.each<[string, Json, Json]>([
    ['the row is gone', { lines: [{}, {}] }, { lines: [{}] }],
    ['the repeater has no row', { lines: [] }, { lines: [] }],
  ])('changes no other row when %s', (_name, data, before) => {
    const { surface, form } = openSurface([LINES], { data });
    form.type('lines', before.lines);
    surface.settle();

    surface.setProp('lines.items.qty', 'autocomplete', 'off', rowOf('lines.1', 1));

    form.type('lines', [{}, {}]);
    surface.settle();
    const props = [0, 1].map((index) => form.widget(`lines.items.qty[${index}]`).props);
    expect(props.map((ofRow) => ofRow?.autocomplete)).toEqual([undefined, undefined]);
  });

  it('changes no other row when the inner repeater of the row is empty', () => {
    const people = repeater('teams.items.people', [input('teams.items.people.items.name')]);
    const { surface, form } = openSurface([repeater('teams', [people])], {
      data: { teams: [{ people: [{}] }, { people: [] }] },
    });

    surface.setProp('teams.items.people.items.name', 'autocomplete', 'off', rowOf('teams.1', 1));

    form.type('teams.items.people[1]', [{}]);
    surface.settle();
    const props = form.widget('teams.items.people.items.name[0][0]').props;
    expect(props?.autocomplete).toBeUndefined();
  });

  it('gives a warning for a name that no widget has', () => {
    const { surface, issues } = openSurface([LINES], { data: DATA });

    // `false` would say that the row of the event is gone.
    expect(surface.setProp('nothing', 'note', 'x')).toBe(true);

    expect(issues).toEqual([
      {
        code: 'INPUT_NOT_FOUND',
        severity: 'warning',
        message:
          'A prop was not changed, because no widget has the name "nothing" of the page "page".',
        page: 'pages.page',
      },
    ]);
  });
});

describe('many rows', () => {
  const body = [
    repeater('lines', [input('lines.items.qty', required), input('lines.items.note')]),
    text('sum', '{{ $form.lines.length }}'),
  ];
  const lines = Array.from({ length: 50 }, () => ({ qty: '1' }));
  /** Counts the runs of the validators. Each value is right. */
  const countingValidator = () => {
    const check = vi.fn((value: unknown) => ({ value }));
    const rule = { '~standard': { version: 1 as const, vendor: 'spec', validate: check } };
    return { check, validator: () => rule };
  };

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  /**
   * Opens the page and counts the changes of its widgets. The store gives no state of the time
   * between two actions of one change, but the browser extension gets each one.
   */
  function openRecorded(data: Json) {
    const seen: State['instances'][] = [];
    const connection = {
      init: () => undefined,
      send: (_action: unknown, { instances }: State) => seen.push(instances),
    };
    vi.stubGlobal('window', { __REDUX_DEVTOOLS_EXTENSION__: { connect: () => connection } });
    const opened = openSurface(body, { data, options: { validator, devTools: true } });
    const widgetChanges = () => seen.filter((item, index) => item !== seen[index - 1]).length;
    return { ...opened, widgetChanges };
  }

  it('get one prop in one computation', () => {
    const { surface, form, widgetChanges } = openRecorded({ lines });
    const before = widgetChanges();

    surface.setProp('lines.items.qty', 'autocomplete', 'off');

    expect(widgetChanges() - before).toBe(1);
    expect(form.widget('lines.items.qty[49]').props.autocomplete).toBe('off');
  });

  it('get one value each in one computation, and one run of each validator', () => {
    const count = vi.fn((value: unknown) => value);
    const { check, validator } = countingValidator();
    const { surface } = openSurface(
      [...body, text('counted', '{{ $fn.count($form.lines).length }}')],
      { data: { lines }, options: { functions: { count }, validator } },
    );
    count.mockClear();
    check.mockClear();

    surface.setData(
      Object.fromEntries(lines.map((_line, index) => [`lines.${index}.qty`, String(index)])),
    );

    expect(count).toHaveBeenCalledTimes(1);
    expect(check).toHaveBeenCalledTimes(lines.length);
    expect(surface.data()['lines']).toHaveLength(lines.length);
  });

  it('show the message of each value that `setData` made wrong, and of no other one', () => {
    const { surface, form } = openSurface(body, {
      data: { lines: [...lines.slice(0, 2), { qty: '' }, { qty: '' }] },
      options: { validator },
    });

    surface.setData({ 'lines.0.qty': '', 'lines.1.qty': '', 'lines.3.note': 'x' });

    expect(form.messages('lines.items.qty[0]')).toEqual(['Required']);
    expect(form.messages('lines.items.qty[1]')).toEqual(['Required']);
    expect(form.messages('lines.items.qty[2]')).toEqual([]);
    expect(form.messages('lines.items.qty[3]')).toEqual([]);
  });

  it('mark only the inputs with a rule that the user did not touch', () => {
    const { surface } = openSurface(body, { data: { lines }, options: { validator } });
    const values = Object.fromEntries(
      lines.flatMap((_line, index) => [
        [`lines.${index}.qty`, '2'],
        [`lines.${index}.note`, 'x'],
      ]),
    );
    surface.store.dispatch({
      type: 'ATTEMPT_VALIDATION',
      payload: { reason: 'change', path: 'lines.0.qty', uid: 'lines.items.qty[0]' },
    });

    surface.setData(values);

    const touched = Object.keys(surface.store.getState().touchedControls);
    // The last action marks its own input too.
    expect(touched.filter((path) => path.endsWith('.note'))).toHaveLength(1);
    expect(touched.filter((path) => path.endsWith('.qty'))).toHaveLength(lines.length);
  });

  it('get the props of all rows in one computation', () => {
    const { surface, form, widgetChanges } = openRecorded({ lines: [] });
    surface.setProp('lines.items.qty', 'autocomplete', 'off');
    form.type('lines', lines);
    const before = widgetChanges();

    surface.settle();

    expect(widgetChanges() - before).toBe(1);
    expect(form.widget('lines.items.qty[49]').props.autocomplete).toBe('off');
  });
});

describe('an input at a fixed index beside a repeater of the same list', () => {
  const body = [
    repeater('lines', [input('lines.items.qty')]),
    input('lines.0.code'),
    input('lines.0.at', { type: 'dateTimePicker' }),
  ];
  const at = '2026-01-01T09:00:00+05:00';

  it('is `null` when it is empty, and a time has its zone', () => {
    const { surface } = openSurface(body, { data: { lines: [{ qty: '1' }, { qty: '2' }] } });
    expect(surface.data()).toStrictEqual({
      lines: [{ qty: '1', code: null, at: null }, { qty: '2' }],
    });

    surface.setData({ 'lines.0.at': at });

    expect(surface.data()['lines']).toStrictEqual([{ qty: '1', code: null, at }, { qty: '2' }]);
  });

  it('shows the message of the server', () => {
    const { surface, form, issues } = openSurface(body, { data: { lines: [{ qty: '1' }] } });

    surface.setErrors({ 'lines.0.code': 'Wrong code' }, surface.data());

    expect(form.messages('lines.0.code')).toEqual(['Wrong code']);
    expect(issues).toEqual([]);
  });
});

describe('setErrors', () => {
  it.each([
    ['before', [false, true]],
    ['after', [true, false]],
  ])(
    'shows a message at the input that the user can change %s its read-only copy',
    (_name, readonly) => {
      const { surface, form, issues } = openSurface(
        readonly.map((isCopy) =>
          input('email', { uid: isCopy ? 'copy' : 'input', readonly: isCopy }),
        ),
        { data: { email: 'a@b.c' } },
      );

      surface.setErrors({ email: 'Taken' }, surface.data());

      expect(form.messages('input')).toEqual(['Taken']);
      expect(issues).toEqual([]);
    },
  );

  it('shows no message at another record after the user removed a row', () => {
    const { surface, form, issues } = openSurface([repeater('lines', [input('lines.items.qty')])], {
      data: {
        lines: [
          { id: 1, qty: '0' },
          { id: 2, qty: '0' },
          { id: 3, qty: '4' },
        ],
      },
    });
    const sent = surface.data();
    form.type('lines', [
      { id: 2, qty: '0' },
      { id: 3, qty: '4' },
    ]);

    surface.setErrors({ 'lines.0.qty': 'The pen needs a number' }, sent);

    expect(form.messages('lines.items.qty[0]')).toEqual([]);
    expect(issues.map(({ code }) => code)).toEqual(['INPUT_NOT_FOUND']);
  });

  describe('for rows with no `id`', () => {
    function openLines(...prices: string[]) {
      const opened = openSurface([repeater('lines', [input('lines.items.price')]), input('name')], {
        data: { lines: prices.map((price) => ({ price })) },
      });
      return {
        ...opened,
        sent: opened.surface.data(),
        messages: () =>
          opened.form
            .uids()
            .filter((uid) => uid.startsWith('lines.items.price['))
            .map((uid) => opened.form.messages(uid)),
      };
    }

    it('shows no message after a removal, because an equal row can be at the index', () => {
      const { surface, form, sent, messages, issues } = openLines('1', '5', '5');
      form.removeRow('lines', 0);

      surface.setErrors({ 'lines.1.price': 'Too high' }, sent);

      expect(messages()).toEqual([[], []]);
      expect(issues.map(({ code }) => code)).toEqual(['INPUT_NOT_FOUND']);
    });

    it('shows no message after new data for the list', () => {
      const { surface, sent, messages } = openLines('5', '5');
      surface.setData({ lines: [{ price: '5' }, { price: '5' }, { price: '1' }] });
      surface.setErrors({ 'lines.0.price': 'Too high' }, sent);
      expect(messages()).toEqual([['Too high'], [], []]);

      surface.setData({ lines: [{ price: '2' }, { price: '5' }] });
      surface.setErrors({ 'lines.1.price': 'Too high' }, sent);

      expect(messages()).toEqual([[], []]);
    });

    it('shows no message after the form got another record with an equal row', () => {
      const { surface, sent, messages } = openLines('5');
      surface.clear();
      surface.fill({ lines: [{ price: '5' }] });

      surface.setErrors({ 'lines.0.price': 'Too high' }, sent);

      expect(messages()).toEqual([[]]);
    });

    it('shows a message while the user adds a row and types in other inputs', () => {
      const { surface, form, sent, messages } = openLines('1', '5');
      form.addRow('lines');
      form.type('lines.items.price[0]', '2');
      form.type('name', 'Ada');

      surface.setErrors({ 'lines.1.price': 'Too high', 'lines.2.price': 'Wrong' }, sent);

      expect(messages()).toEqual([[], ['Too high'], []]);
    });

    it('shows a message for data that `data()` gave after the removal', () => {
      const { surface, form, messages } = openLines('1', '5', '5');
      form.removeRow('lines', 0);

      surface.setErrors({ 'lines.1.price': 'Too high' }, surface.data());

      expect(messages()).toEqual([[], ['Too high']]);
    });
  });

  it('compares an input with the newest value that code wrote into it', () => {
    const { surface, form } = openSurface([repeater('lines', [input('lines.items.qty')])], {
      data: { lines: [{ qty: '0' }] },
    });
    const sent = surface.data();
    const write = (path: string, value: Json) => {
      surface.setData({ [path]: value });
      return surface.data();
    };
    const list = write('lines', [{ qty: '1' }, { qty: '2' }]);
    const input1 = write('lines.1.qty', '3');

    surface.setErrors({ 'lines.1.qty': 'Too few' }, sent, { lines: list, 'lines.1.qty': input1 });

    expect(form.messages('lines.items.qty[1]')).toEqual(['Too few']);
  });

  it('shows a message for a row of a group after a load, and not when its list was another one', () => {
    const { surface, form } = openSurface([
      input('order.note'),
      repeater('order.lines', [input('order.lines.items.qty')]),
    ]);
    const load = (note: string, qty: string) => surface.fill({ order: { note, lines: [{ qty }] } });
    const messages = () => form.messages('order.lines.items.qty[0]');
    load('a', '1');
    const sent = surface.data();

    load('b', '1');
    surface.setErrors({ 'order.lines.0.qty': 'Too few' }, sent);
    expect(messages()).toEqual(['Too few']);

    // The row has the same text again, but nothing says that it is the same row.
    load('b', '2');
    load('b', '1');
    surface.setErrors({ 'order.lines.0.qty': 'Wrong' }, sent);
    expect(messages()).toEqual([]);
  });

  it('shows a message in its row while the user adds a row', () => {
    const { surface, form } = openSurface([repeater('lines', [input('lines.items.qty')])], {
      data: { lines: [{ id: 1, qty: '0' }] },
    });
    const sent = surface.data();
    form.type('lines', [{ id: 1, qty: '0' }, {}]);

    surface.setErrors({ 'lines.0.qty': 'Too few' }, sent);

    expect(form.messages('lines.items.qty[0]')).toEqual(['Too few']);
  });

  it('keeps the message of the input itself, because its text is not in the data', () => {
    const { surface, form, issues } = openSurface([input('birth')], { data: {} });
    const reported = { path: 'birth', issues: ['Incomplete date'], reportedByWidget: true };
    surface.store.dispatch({ type: 'INJECT_VALIDATION_ISSUES', payload: reported });

    surface.setErrors({ birth: 'Choose a date' }, surface.data());
    surface.setErrors({ birth: null }, surface.data());

    expect(form.messages('birth')).toEqual(['Incomplete date']);
    expect(surface.validate()).toBe(false);
    expect(issues.map(({ code }) => code)).toEqual(['INPUT_NOT_FOUND']);
  });

  it('shows the message of an input that is the same while the user changes another one', () => {
    const { surface, form } = openSurface(
      [repeater('lines', [input('lines.items.qty'), input('lines.items.note')])],
      { data: { lines: [{ qty: '0', note: 'a' }] } },
    );
    const sent = surface.data();
    form.type('lines.items.note[0]', 'b');

    surface.setErrors({ 'lines.0.qty': 'Too few' }, sent);

    expect(form.messages('lines.items.qty[0]')).toEqual(['Too few']);
  });

  it('shows a message at a later row after the user removed the last one', () => {
    const rows = [1, 2, 3].map((id) => ({ id, qty: '0' }));
    const { surface, form } = openSurface([repeater('lines', [input('lines.items.qty')])], {
      data: { lines: rows },
    });
    const sent = surface.data();
    form.type('lines', rows.slice(0, 2));

    surface.setErrors({ 'lines.1.qty': 'Too few' }, sent);

    expect(form.messages('lines.items.qty[1]')).toEqual(['Too few']);
  });

  it.each<[string | string[]]>([[''], [['']], [[]]])(
    'removes its message with the empty message %j',
    (message) => {
      const { surface, form } = openSurface([input('email')], { data: { email: 'a@b.c' } });
      surface.setErrors({ email: 'Taken' }, surface.data());

      surface.setErrors({ email: message }, surface.data());

      expect(form.messages('email')).toEqual([]);
      expect(surface.validate()).toBe(true);
    },
  );

  it('removes its message with `null`', () => {
    const { surface, form } = openSurface([input('name')], { data: { name: 'Ada' } });
    surface.setErrors({ name: 'Taken' }, surface.data());
    expect(form.messages('name')).toEqual(['Taken']);

    surface.setErrors({ name: null }, surface.data());

    expect(form.messages('name')).toEqual([]);
  });

  it('gives a warning for a row that is gone while the page shows an error', () => {
    const devs = repeater('teams.items.devs', [input('teams.items.devs.items.name')]);
    const team = (id: number) => ({ id, devs: [{ id: 1, name: 'a' }] });
    const { surface, issues } = openSurface([repeater('teams', [devs])], {
      data: { teams: [team(1), team(2)] },
    });
    surface.setHostError({ status: 'errored', message: 'Wait' });
    surface.setData({ teams: [team(1)] });

    surface.setErrors({ 'teams.1.devs.0.name': 'Taken' }, surface.data());

    expect(issues.map(({ code }) => code)).toEqual(['INPUT_NOT_FOUND']);
  });

  it('gives a warning for an input that the user does not see', () => {
    const { surface, issues } = openSurface([input('name', { exclude: { when: 'true' } })], {
      data: { name: 'Ada' },
    });

    surface.setErrors({ name: 'Taken' }, surface.data());

    expect(issues.map(({ code }) => code)).toEqual(['INPUT_NOT_FOUND']);
  });

  it('does nothing for the end of a message that no input has', () => {
    const { surface, issues, changeCount } = openSurface([input('name')], { data: {} });
    const before = changeCount();

    surface.setErrors({ name: null, wrong: null }, {});

    expect(changeCount()).toBe(before);
    expect(issues).toEqual([]);
  });

  it('does not compare two objects of a class by their content', () => {
    const { surface, form, issues } = openSurface([input('doc')], {
      data: { doc: new File(['a'], 'a.txt') as unknown as Json },
    });
    const sent = surface.data();
    form.type('doc', new File(['b'], 'b.txt'));

    surface.setErrors({ doc: 'Too large' }, sent);

    expect(form.messages('doc')).toEqual([]);
    expect(issues).toHaveLength(1);
  });
});

describe('the validity of the form', () => {
  it('counts a new right value of an input that nobody touched', () => {
    const { surface, form } = openSurface(
      [
        input('name', required),
        input('phone', required),
        button('send', { disabled: { when: '$formIsInvalid' } }),
      ],
      { options: { validator } },
    );
    surface.fill({ name: 'Ada' });
    form.type('name', 'Ada L');
    expect(form.widget('send').disabled).toBe(true);

    surface.fill({ name: 'Ada', phone: '1' });

    expect(form.widget('send').disabled).toBe(false);
  });

  it('counts a value of `setData` also when a change does not validate', () => {
    const { surface, form } = openSurface([input('name', required), input('phone', required)], {
      data: {},
      options: { validator, validateOn: 'blur' },
    });
    surface.setData({ name: '', phone: '' });
    expect(form.messages('name')).toEqual([]);
    expect(surface.store.getState().touchedControls).toEqual({});
    surface.validate();
    expect(form.messages('name')).toEqual(['Required']);

    surface.setData({ name: 'Ada' });

    expect(form.messages('name')).toEqual([]);
    expect(form.messages('phone')).toEqual(['Required']);
  });
});

describe('the first data', () => {
  it('ends the messages of a form that the user checked before', () => {
    const { surface, form } = openSurface([input('name', required)], { options: { validator } });
    surface.validate();
    expect(form.messages('name')).toEqual(['Required']);

    surface.fill({ name: 'Ada' });

    expect(form.messages('name')).toEqual([]);
    expect(surface.store.getState().isFormValid).toBe(true);
  });

  it('ends the error of too many default rows', () => {
    const rows = Array.from({ length: MOST_WIDGETS }, () => ({}));
    const { surface, issues } = openSurface([
      repeater('lines', [input('lines.items.a')], { defaultValue: rows }),
      input('name'),
    ]);
    expect(surface.health().code).toBe(tooManyRowsHealthCode);
    expect(issues.map(({ code }) => code)).toEqual(['VALUE_TOO_LARGE']);

    expect(surface.fill({ name: 'Ada', lines: [{ a: '1' }] })).toBe(true);

    expect(surface.health()).toEqual({ status: 'ok' });
    expect(surface.validate()).toBe(true);
  });
});

describe('clear', () => {
  it('empties the form and makes it read-only until the next data', () => {
    const { surface, form } = openSurface([input('name')]);
    surface.fill({ id: 1, name: 'Ada' });
    form.type('name', 'Typed');

    surface.clear();

    expect(form.widget('name').readonly).toBe(true);
    expect(surface.data()).toEqual({ name: null });
    expect(surface.hasUnsavedChanges()).toBe(false);
    expect(surface.validate()).toBe(false);

    surface.fill({ id: 2, name: 'Bob' });
    expect(surface.data()).toEqual({ id: 2, name: 'Bob' });
    expect(form.widget('name').readonly).not.toBe(true);
  });

  it('forgets the values of before, also when the default rows of the page are too many', () => {
    const rows = Array.from({ length: MOST_WIDGETS }, () => ({}));
    const { surface } = openSurface([
      repeater('lines', [input('lines.items.a')], { defaultValue: rows }),
      input('name'),
    ]);
    surface.fill({ name: 'Ada', lines: [{ a: '1' }] });

    surface.clear();

    expect(surface.hasUnsavedChanges()).toBe(false);
    expect(surface.typedText()).toEqual({});
    surface.fill({ name: 'Bob', lines: [{ a: '2' }] });
    expect(surface.data()).toEqual({ name: 'Bob', lines: [{ a: '2' }] });
  });
});

describe('an error of the host', () => {
  it('computes the health again from the current data when the error ends', () => {
    const pairs = '$form.rows.filter(a => $form.rows.filter(b => a < b).length < 0).length';
    const { surface } = openSurface([input('rows')], {
      states: { slow: `${pairs} > 0` },
      data: { rows: Array.from({ length: 1_100 }, (_, index) => index) },
      options: { limits: { steps: 10_000_000 } },
    });
    expect(surface.health()).toMatchObject({ code: 50 });

    surface.setHostError({ status: 'errored', message: 'Wait' });
    surface.setData({ rows: [] });
    surface.setHostError(null);

    expect(surface.health()).toEqual({ status: 'ok' });
  });

  it('gives the rows that `setData` wrote during the error in `data()`', () => {
    const body = [
      repeater('lines', [
        input('lines.items.at', { type: 'dateTimePicker' }),
        input('lines.items.note'),
      ]),
    ];
    const { surface } = openSurface(body, { data: { lines: [] } });
    surface.setHostError({ status: 'errored', message: 'Wait' });

    surface.setData({ lines: [{ at: '2026-11-26T09:00:00Z' }] });

    expect(surface.data()).toEqual({ lines: [{ at: '2026-11-26T09:00:00Z', note: null }] });
    surface.setData({ lines: [] });
    expect(surface.data()).toEqual({ lines: [] });
  });
});

describe('the first event `load` of a widget', () => {
  it.each<[string, (opened: ReturnType<typeof openSurface>) => void]>([
    [
      'the user removed a row',
      ({ surface }) =>
        surface.store.dispatch({
          type: 'SET_WIDGET_DATA',
          payload: { path: 'lines', data: [{}], rowChange: { type: 'removed', index: 1 } },
        }),
    ],
    ['the host wrote a shorter list', ({ surface }) => surface.setData({ lines: [{}] })],
  ])('counts again for a new row after %s', (_name, removeRow) => {
    const opened = openSurface([repeater('lines', [input('lines.items.a')])], {
      data: { lines: [{}, {}] },
    });
    const { surface, form } = opened;
    const first = ['lines.items.a[0]', 'lines.items.a[1]'].map(surface.isFirstLoadEvent);

    removeRow(opened);
    form.type('lines', [{}, {}]);

    expect(first).toEqual([true, true]);
    expect(surface.isFirstLoadEvent('lines.items.a[0]')).toBe(false);
    expect(surface.isFirstLoadEvent('lines.items.a[1]')).toBe(true);
  });
});

describe('the issues of a widget', () => {
  beforeEach(() => {
    vi.spyOn(console, 'error').mockImplementation(() => undefined);
  });
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('report a fault one time, also when another fault of the same widget hid it before', () => {
    const throwsFor = (path: string) =>
      `{{ $form.${path} && $form.${path}.length.map(part => part) }}`;
    const { surface, form, issues } = openSurface(
      [input('a'), input('b'), text('both', throwsFor('b'), { props: { note: throwsFor('a') } })],
      { data: {} },
    );
    const change = (path: string, value: string) => {
      form.type(path, value);
      surface.settle();
    };

    change('a', 'x');
    change('b', 'x');
    change('b', '');
    const count = issues.length;
    change('b', 'x');

    expect(count).toBeGreaterThan(0);
    expect(issues).toHaveLength(count);
    change('a', '');
    change('b', '');
    change('b', 'x');
    expect(issues).toHaveLength(count + 1);
  });
});

describe('validate', () => {
  it('does not run the validators again when the component validated the same values', () => {
    const check = vi.fn((value: unknown) => ({ value }));
    const rule = { '~standard': { version: 1 as const, vendor: 'spec', validate: check } };
    const { surface } = openSurface([input('name', required), button('send')], {
      data: { name: 'Ada' },
      options: { validator: () => rule },
    });
    check.mockClear();

    surface.store.dispatch({ type: 'VALIDATE_ALL' });
    const runs = check.mock.calls.length;
    expect(runs).toBeGreaterThan(0);
    surface.validate();
    expect(check).toHaveBeenCalledTimes(runs);

    surface.setData({ name: 'Linus' });
    check.mockClear();
    surface.validate();
    expect(check).toHaveBeenCalled();
  });
});
