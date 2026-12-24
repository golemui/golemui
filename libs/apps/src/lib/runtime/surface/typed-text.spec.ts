import { describe, expect, it } from 'vitest';
import { openSurface } from '../testing/open-surface.js';
import { validator } from '../testing/spec-catalog.js';
import { input, type Json, repeater } from '../testing/widgets.js';
import { localTimeOf } from './local-time.js';

// Not the time zone of the specs, so the input shows another local text.
const NINE = '2026-01-01T09:00:00+05:00';
const picker = (path: string) => input(path, { type: 'dateTimePicker' });
const range = (path: string) => input(path, { type: 'rangePicker' });

/** Opens the page of a draft and gives it the data of its source. */
function draftWith(body: Json[], data: Json) {
  const opened = openSurface(body);
  opened.surface.fill(data);
  return opened;
}

/** Does what an input does that refuses the typed text, such as half a date. */
function refuseText({ surface }: ReturnType<typeof openSurface>, path: string): void {
  surface.store.dispatch({ type: 'SET_WIDGET_DATA', payload: { path, data: undefined } });
  surface.store.dispatch({
    type: 'INJECT_VALIDATION_ISSUES',
    payload: { path, issues: ['Incomplete date'], reportedByWidget: true },
  });
}

const secret = (path: string, more: Json = {}) =>
  input(path, { props: { autocomplete: 'one-time-code' }, ...more });

describe('a reload of the data of a draft', () => {
  const LINES = repeater('lines', [input('lines.items.qty')]);

  it('takes each value that the user did not change, also in the row of a typed text', () => {
    const { surface, form } = draftWith([LINES], {
      version: 1,
      lines: [
        { id: 1, stock: 5, qty: '1' },
        { id: 2, stock: 7, qty: '1' },
      ],
    });
    form.type('lines.items.qty[0]', '3');

    surface.fill({
      version: 2,
      lines: [
        { id: 1, stock: 4, qty: '1' },
        { id: 2, stock: 6, qty: '9' },
      ],
    });

    expect(surface.data()).toEqual({
      version: 2,
      lines: [
        { id: 1, stock: 4, qty: '3' },
        { id: 2, stock: 6, qty: '9' },
      ],
    });
  });

  it.each<[string, Json]>([
    ['no parent object', { name: 'Ada' }],
    ['the parent `null`', { name: 'Ada', address: null }],
  ])('knows the row with no id of an input whose value has %s', (_name, row) => {
    const { surface, form } = draftWith(
      [repeater('lines', [input('lines.items.name'), input('lines.items.address.city')])],
      { lines: [row, { name: 'Bob' }] },
    );
    expect(surface.hasUnsavedChanges()).toBe(false);
    form.type('lines.items.address.city[0]', 'Paris');

    surface.fill({ lines: [row, { name: 'Bob 2' }] });

    expect(surface.data()['lines']).toEqual([
      { name: 'Ada', address: { city: 'Paris' } },
      { name: 'Bob 2', address: { city: null } },
    ]);
  });

  it('knows the row with no id of an input whose path has an index and no repeater', () => {
    const { surface, form } = draftWith(
      [repeater('lines', [input('lines.items.slots.0'), input('lines.items.name')])],
      { lines: [{ name: 'Ada', slots: ['a'] }] },
    );
    form.type('lines.items.slots.0[0]', 'b');

    surface.fill({
      lines: [
        { name: 'Ada', slots: ['a'] },
        { name: 'Bob', slots: ['c'] },
      ],
    });

    expect(surface.data()['lines']).toEqual([
      { name: 'Ada', slots: ['b'] },
      { name: 'Bob', slots: ['c'] },
    ]);
  });

  it.each<[string, Json[]]>([
    [
      'no row has an id',
      [
        { name: 'pen', qty: 1 },
        { name: 'ink', qty: 1 },
      ],
    ],
    [
      'two rows have the same id',
      [
        { id: 1, name: 'pen', qty: 1 },
        { id: 1, name: 'ink', qty: 1 },
      ],
    ],
  ])('keeps the complete list of the user in another order when %s', (_name, start) => {
    const { surface, form } = draftWith(
      [repeater('lines', [input('lines.items.name'), input('lines.items.qty')])],
      { lines: start },
    );
    form.type('lines.items.qty[0]', 9);

    surface.fill({ lines: [...start].reverse() });

    expect(surface.data()['lines']).toEqual([{ ...start[0], qty: 9 }, start[1]]);
  });

  it('takes a new row with no id when the source did not change the row of the typed text', () => {
    const { surface, form } = draftWith([LINES], { lines: [{ qty: '1' }, { qty: '2' }] });
    form.type('lines.items.qty[1]', '9');

    surface.fill({ lines: [{ qty: '1' }, { qty: '2' }, { qty: '3' }] });

    expect(surface.data()['lines']).toEqual([{ qty: '1' }, { qty: '9' }, { qty: '3' }]);
  });

  it('does not write a text into another record with the same currency and number of rows', () => {
    const { surface, form } = draftWith(
      [
        repeater('orders', [
          input('orders.items.customer'),
          input('orders.items.note'),
          repeater('orders.items.lines', [input('orders.items.lines.items.qty')]),
        ]),
      ],
      { orders: [{ currency: 'EUR', customer: 'Ada', lines: [{ qty: '1' }] }] },
    );
    form.type('orders.items.note[0]', 'typed');

    surface.fill({ orders: [{ currency: 'EUR', customer: 'Linus', lines: [{ qty: '7' }] }] });

    expect(surface.data()['orders']).toEqual([
      { currency: 'EUR', customer: 'Ada', note: 'typed', lines: [{ qty: '1' }] },
    ]);
  });

  it('follows the row of an input whose path has the index of a row', () => {
    const first = input('lines.0.qty', { uid: 'first' });
    const { surface, form } = draftWith([LINES, first], {
      lines: [
        { id: 1, qty: '1' },
        { id: 2, qty: '2' },
      ],
    });
    form.type('first', '99');

    surface.fill({
      lines: [
        { id: 9, qty: '9' },
        { id: 1, qty: '1' },
        { id: 2, qty: '5' },
      ],
    });

    expect(surface.data()['lines']).toEqual([
      { id: 9, qty: '9' },
      { id: 1, qty: '99' },
      { id: 2, qty: '5' },
    ]);
  });

  it('keeps a value with no input that a step wrote into a row', () => {
    const { surface } = draftWith([LINES], { lines: [{ id: 1, qty: '1', price: 5 }] });

    surface.setData({ lines: [{ id: 1, qty: '1', price: 8 }] });

    expect(surface.hasUnsavedChanges()).toBe(true);
    surface.fill({ lines: [{ id: 1, qty: '1', price: 5 }] });
    expect(surface.data()['lines']).toEqual([{ id: 1, qty: '1', price: 8 }]);
  });

  it('knows a row with no id that has no key for the default of an input', () => {
    const body = [
      repeater('lines', [
        input('lines.items.name'),
        input('lines.items.qty', { defaultValue: '1' }),
      ]),
    ];
    const { surface, form } = draftWith(body, { lines: [{ name: 'pen' }, { name: 'ink' }] });
    form.type('lines.items.name[1]', 'blue ink');

    surface.fill({ lines: [{ name: 'pen' }, { name: 'ink' }, { name: 'cap' }] });

    expect(surface.data()['lines']).toEqual([
      { name: 'pen', qty: '1' },
      { name: 'blue ink', qty: '1' },
      { name: 'cap', qty: '1' },
    ]);
  });

  it('works with a list in which the form left an empty place', () => {
    const { surface } = openSurface([LINES, input('lines.2.qty', { uid: 'third' })]);

    surface.fill({});

    expect(surface.hasUnsavedChanges()).toBe(false);
    expect(surface.typedText()).toEqual({});
    expect(() => surface.markSaved(surface.data())).not.toThrow();
  });

  it.each<[string, Json[]]>([
    [
      'added',
      [
        { id: 1, qty: '1' },
        { id: 2, qty: '2' },
        { id: null, qty: 'new' },
      ],
    ],
    ['removed', [{ id: 1, qty: '1' }]],
  ])('keeps the list of the user when the user %s a row', (_name, typed) => {
    const row = { id: 1, qty: '1' };
    const { surface, form } = draftWith([LINES], { lines: [row, { id: 2, qty: '2' }] });
    form.type('lines', typed);

    surface.fill({
      lines: [
        { ...row, qty: '5' },
        { id: 2, qty: '2' },
      ],
    });

    expect(surface.data()['lines']).toEqual(typed);
  });

  it('takes a new row beside a saved time with no seconds in its text', () => {
    const body = [repeater('visits', [picker('visits.items.at'), input('visits.items.note')])];
    const row = { id: 1, at: '2026-11-26T10:00', note: 'a' };
    const { surface, form } = draftWith(body, { visits: [row] });
    form.type('visits.items.note[0]', 'b');
    surface.markSaved(surface.data());
    expect(surface.hasUnsavedChanges()).toBe(false);

    surface.fill({ visits: [{ ...row, note: 'b' }, { id: 2 }] });

    expect((surface.data()['visits'] as Json[]).map(({ id }) => id)).toEqual([1, 2]);
    expect(surface.hasUnsavedChanges()).toBe(false);
  });

  describe('with a new row of the user', () => {
    const ITEMS = repeater('lines', [input('lines.items.qty', { defaultValue: '1' })]);
    const pen = { id: 1, product: 'pen', qty: '1' };
    const ink = { id: 2, product: 'ink', qty: '1' };

    it.each<[string, Json]>([
      ['last', pen],
      ['first', ink],
    ])('does not give it the record of the removed %s row', (_name, left) => {
      const { surface, form } = draftWith([ITEMS], { lines: [pen, ink] });
      form.type('lines', [left, {}]);
      const { surface: later } = openSurface([ITEMS], { typedText: surface.typedText() });

      surface.fill({ lines: [pen, ink] });
      later.fill({ lines: [pen, ink] });

      expect(surface.data()['lines']).toEqual([left, { qty: '1' }]);
      expect(surface.hasUnsavedChanges()).toBe(true);
      expect(later.data()['lines']).toEqual([left, { qty: '1' }]);
    });

    it('gives it the new id of the server after a save, and never the one of a removed row', () => {
      const { surface, form } = draftWith([ITEMS], { lines: [pen, ink] });
      form.type('lines', [ink, {}]);
      const sent = surface.data();
      form.type('lines.items.qty[1]', '9');
      surface.markSaved(sent);

      surface.fill({ lines: [ink, { id: 3, product: null, qty: '1' }] });

      expect(surface.data()['lines']).toEqual([ink, { id: 3, product: null, qty: '9' }]);
    });

    it('has no unsaved change when a reload gave it the id before the save', () => {
      const { surface, form } = draftWith([ITEMS], { lines: [pen] });
      form.type('lines', [pen, { qty: '5' }]);
      const sent = surface.data();
      const saved = { id: 2, product: null, qty: '5' };
      surface.fill({ lines: [pen, saved] });

      surface.markSaved(sent);

      expect(surface.hasUnsavedChanges()).toBe(false);
      surface.fill({ lines: [pen, saved, { id: 3, product: 'cup', qty: '7' }] });
      expect(surface.data()['lines']).toHaveLength(3);
    });

    it('has no unsaved change when a reload before the save has a row of another person', () => {
      const { surface, form } = draftWith([ITEMS], { lines: [pen, ink] });
      form.type('lines.items.qty[0]', '5');
      const sent = surface.data();
      const cup = { id: 3, product: 'cup', qty: '7' };
      const newPen = { ...pen, qty: '5' };
      surface.fill({ lines: [cup, ink, newPen] });

      surface.markSaved(sent);

      expect(surface.hasUnsavedChanges()).toBe(false);
      surface.fill({ lines: [ink, newPen] });
      expect(surface.data()['lines']).toEqual([ink, newPen]);
    });

    it('is an unsaved change when the user removes it after the send', () => {
      const { surface, form } = draftWith([ITEMS], { lines: [pen] });
      form.type('lines', [pen, { qty: '5' }]);
      const sent = surface.data();
      form.type('lines', [pen]);

      surface.markSaved(sent);

      expect(surface.hasUnsavedChanges()).toBe(true);
    });

    describe('with an inner list', () => {
      const ORDERS = [
        repeater('orders', [
          input('orders.items.name'),
          repeater('orders.items.lines', [input('orders.items.lines.items.qty')]),
        ]),
      ];
      const order = (id: number, ...lines: Json[]) => ({ id, name: 'x', lines });

      it.each<[string, Json[], Json[]]>([
        [
          'the order has another index now',
          [order(1, { qty: '5' }), order(2)],
          [order(2), order(1, { id: 9, qty: '5' })],
        ],
        [
          'the order is new too',
          [order(1), order(2), { name: 'new', lines: [{ qty: '5' }] }],
          [order(1), order(2), { id: 3, name: 'new', lines: [{ id: 9, qty: '5' }] }],
        ],
      ])('has no unsaved change after the save when %s', (_name, typed, incoming) => {
        const { surface, form } = draftWith(ORDERS, { orders: [order(1), order(2)] });
        form.type('orders', typed);
        const sent = surface.data();
        surface.fill({ orders: incoming });

        surface.markSaved(sent);

        expect(surface.data()['orders']).toEqual(incoming);
        expect(surface.hasUnsavedChanges()).toBe(false);
      });
    });

    it('has no unsaved change after a save when it took the place of a removed row', () => {
      const { surface, form } = draftWith([ITEMS], { lines: [pen, ink] });
      form.type('lines', [pen, {}]);

      surface.markSaved(surface.data());

      expect(surface.hasUnsavedChanges()).toBe(false);
    });

    it('does not give it a removed record of a list with one id two times', () => {
      const { surface, form } = draftWith([ITEMS], { lines: [pen, pen, ink] });
      form.type('lines', [pen, pen, {}]);

      surface.fill({ lines: [pen, pen, ink] });

      expect(surface.data()['lines']).toEqual([pen, pen, { qty: '1' }]);
    });

    it('does not write its text into another record when the server sorts the rows', () => {
      const { surface, form } = draftWith([ITEMS], { lines: [ink] });
      form.type('lines', [ink, {}]);
      surface.markSaved(surface.data());
      form.type('lines.items.qty[1]', '9');

      surface.fill({ lines: [{ id: 3, product: null, qty: '1' }, ink] });

      expect(surface.data()['lines']).toEqual([ink, { qty: '9' }]);
    });

    it('does not give it a removed record of the same outer row', () => {
      const devs = repeater('teams.items.devs', [
        input('teams.items.devs.items.name', { defaultValue: 'x' }),
      ]);
      const [ada, bob] = [
        { id: 1, name: 'x' },
        { id: 2, name: 'x' },
      ];
      const teams = [{ id: 7, devs: [ada, bob] }];
      const { surface, form } = draftWith([repeater('teams', [devs])], { teams });
      form.type('teams', [{ id: 7, devs: [ada, {}] }, {}]);

      surface.fill({ teams });

      expect((surface.data()['teams'] as Json[])[0]).toEqual({ id: 7, devs: [ada, { name: 'x' }] });
    });
  });

  it('tells the runtime when it brings the text that the user typed', () => {
    const { surface, form, changeCount } = draftWith([input('name')], { name: 'Ada' });
    form.type('name', 'Bob');
    expect(surface.hasUnsavedChanges()).toBe(true);
    const before = changeCount();

    surface.fill({ name: 'Bob' });

    expect(surface.hasUnsavedChanges()).toBe(false);
    expect(changeCount() - before).toBe(1);
  });

  it.each(['change', 'blur'] as const)(
    'shows the message of a wrong new value at a touched input that validates on %s',
    (validateOn) => {
      const { surface, form } = openSurface(
        [input('name', { validator: { required: true } }), input('note')],
        { data: { name: 'Ada' }, options: { validator, validateOn } },
      );
      surface.store.dispatch({
        type: 'ATTEMPT_VALIDATION',
        payload: { reason: validateOn, path: 'name', uid: 'name' },
      });

      surface.fill({ name: '' });

      expect(form.messages('name')).toEqual(['Required']);
    },
  );

  it('keeps an input that the user emptied, also after two reloads with no value', () => {
    const { surface, form } = draftWith([input('city', { defaultValue: 'Girona' })], {});
    form.type('city', '');

    surface.fill({});
    expect(surface.hasUnsavedChanges()).toBe(true);
    surface.fill({});

    expect(surface.data()).toEqual({ city: null });
    form.type('city', 'Girona');
    expect(surface.hasUnsavedChanges()).toBe(false);
  });

  it('keeps half a date, which is only in the web component, as an unsaved change', () => {
    const opened = draftWith([input('birth')], { birth: null });
    const { surface, form } = opened;
    refuseText(opened, 'birth');
    expect(surface.hasUnsavedChanges()).toBe(true);
    // The text is not in the data, so a later visit cannot have it.
    expect(surface.typedText()).toEqual({});

    surface.fill({ birth: '1990-05-04' });

    expect(surface.data()).toEqual({ birth: null });
    expect(form.messages('birth')).toEqual(['Incomplete date']);
  });

  it('does not move half a date into the row of another record', () => {
    const opened = draftWith([LINES], { lines: [{ id: 1, qty: '1' }] });
    refuseText(opened, 'lines.0.qty');

    opened.surface.fill({
      lines: [
        { id: 2, qty: '2' },
        { id: 1, qty: '1' },
      ],
    });

    expect(opened.surface.data()['lines']).toEqual([{ id: 1, qty: null }]);
  });

  it('keeps the entered text of the end when the user changed only the start of a range', () => {
    const { surface, form } = draftWith([range('stay')], { stay: { start: NINE, end: NINE } });
    form.type('stay', { start: '2026-02-01T10:00:00', end: localTimeOf(NINE) });

    surface.fill({ stay: null });

    expect(surface.data()['stay']).toMatchObject({ end: NINE });
  });

  it('removes the message of a server at the index of a row that is another record now', () => {
    const { surface, form } = draftWith(
      [repeater('lines', [input('lines.items.qty'), input('lines.items.note')])],
      {
        lines: [
          { id: 1, qty: '0' },
          { id: 2, qty: '0' },
        ],
      },
    );
    const tooFew = () => surface.setErrors({ 'lines.0.qty': 'Too few pens' }, surface.data());
    tooFew();
    surface.fill({
      lines: [
        { id: 1, qty: '0', note: 'new' },
        { id: 2, qty: '0' },
      ],
    });
    expect(form.messages('lines.items.qty[0]')).toEqual(['Too few pens']);

    surface.fill({
      lines: [
        { id: 2, qty: '0' },
        { id: 1, qty: '0' },
      ],
    });
    expect(form.messages('lines.items.qty[0]')).toEqual([]);

    tooFew();
    surface.fill({ lines: [{ id: 9, qty: '0' }] });
    expect(form.messages('lines.items.qty[0]')).toEqual([]);
  });

  it('counts the default in a row of a new list as no change', () => {
    const { surface, form } = draftWith(
      [
        repeater('lines', [
          input('lines.items.price'),
          input('lines.items.note', { defaultValue: 'none' }),
        ]),
      ],
      { lines: [{ id: 1, price: '1' }] },
    );
    const [row] = surface.store.getState().data['lines'];
    form.type('lines', [row, {}]);
    surface.fill({ lines: [{ id: 1, price: '1' }] });

    form.type('lines', [row]);

    expect(surface.hasUnsavedChanges()).toBe(false);
    surface.fill({ lines: [{ id: 1, price: '1', note: 'server' }] });
    expect(surface.data()).toEqual({ lines: [{ id: 1, price: '1', note: 'server' }] });
  });

  it('removes the message of a server when its value changed', () => {
    const { surface, form } = openSurface([input('name'), input('code')], {
      options: { validator },
    });
    surface.fill({ name: 'Ada', code: 'A1' });
    surface.setErrors({ name: 'Too short', code: 'Taken' }, surface.data());

    surface.fill({ name: 'Ada', code: 'B2' });

    expect(form.messages('code')).toEqual([]);
    expect(form.messages('name')).toEqual(['Too short']);
  });
});

describe('hasUnsavedChanges', () => {
  it('counts a text that an empty input in a row refused', () => {
    const lines = repeater('lines', [input('lines.items.qty')]);
    const opened = draftWith([lines], { lines: [{ id: 1, qty: null }] });

    refuseText(opened, 'lines.0.qty');

    expect(opened.surface.hasUnsavedChanges()).toBe(true);
  });

  it('counts a value of `setData`, and a reload keeps it', () => {
    const { surface } = draftWith([input('name')], { name: 'Ada' });

    surface.setData({ name: 'Linus' });

    expect(surface.hasUnsavedChanges()).toBe(true);
    surface.fill({ name: 'Ada B' });
    expect(surface.data()).toEqual({ name: 'Linus' });
  });
});

describe('the text of an earlier visit', () => {
  const PRICES = repeater('lines', [input('lines.items.price')]);

  it('goes into the row of the same record', () => {
    const lines = [
      { id: 1, price: '1' },
      { id: 2, price: '2' },
    ];
    const first = draftWith([PRICES], { lines });
    first.form.type('lines.items.price[1]', '99');
    const { surface, issues } = openSurface([PRICES], { typedText: first.surface.typedText() });

    surface.fill({ lines: [{ id: 0, price: '0' }, ...lines] });

    expect(surface.data()['lines']).toEqual([
      { id: 0, price: '0' },
      lines[0],
      { id: 2, price: '99' },
    ]);
    expect(surface.hasUnsavedChanges()).toBe(true);
    expect(issues).toEqual([]);
  });

  it('keeps the list of the user when its record is gone', () => {
    const first = draftWith([PRICES], { lines: [{ id: 1, price: '1' }] });
    first.form.type('lines.items.price[0]', '99');
    const { surface } = openSurface([PRICES], { typedText: first.surface.typedText() });

    surface.fill({ lines: [] });

    expect(surface.data()['lines']).toEqual([{ id: 1, price: '99' }]);
  });

  it('takes each secret value of a list from the new data', () => {
    const body = [
      repeater('cards', [
        input('cards.items.number', { props: { autocomplete: 'cc-number' } }),
        input('cards.items.name'),
      ]),
    ];
    const cards = [
      { id: 1, number: '**** 1111', name: 'A' },
      { id: 2, number: '**** 2222', name: 'B' },
    ];
    const first = draftWith(body, { cards });
    first.form.type('cards', [...cards, { number: '4000', name: 'C' }]);
    const typedText = first.surface.typedText();
    expect(JSON.stringify(typedText)).not.toMatch(/\*|4000/);
    const { surface } = openSurface(body, { typedText });

    surface.fill({ cards });

    expect(surface.data()['cards']).toEqual([...cards, { number: null, name: 'C' }]);
  });

  const CARD = input('cards.items.number', { props: { autocomplete: 'cc-number' } });
  const CARDS = repeater('cards', [CARD, input('cards.items.name')]);

  it.each<[string, Json[], Json, (opened: ReturnType<typeof openSurface>) => void]>([
    [
      'after the user removed all rows',
      [CARDS],
      { cards: [{ id: 1, number: 'secret', name: 'A' }] },
      ({ form }) => form.type('cards', []),
    ],
    [
      'in a row that came while the page shows an error',
      [CARDS],
      { cards: [] },
      ({ surface }) => {
        surface.setHostError({ status: 'errored', message: 'Wait' });
        surface.setData({ cards: [{ number: 'secret', name: 'A' }] });
      },
    ],
    [
      'in a list of secret texts, in the row of another change',
      [
        repeater('users', [
          input('users.items.name'),
          repeater('users.items.codes', [
            input('users.items.codes.items', { props: { autocomplete: 'one-time-code' } }),
          ]),
        ]),
      ],
      { users: [{ id: 1, name: 'A', codes: ['secret'] }] },
      ({ form }) => form.type('users.items.name[0]', 'B'),
    ],
    [
      'when a step made the input secret and the row is gone',
      [repeater('cards', [input('cards.items.number'), input('cards.items.name')])],
      { cards: [{ id: 1, number: 'secret', name: 'A' }] },
      ({ surface, form }) => {
        surface.setProp('cards.items.number', 'autocomplete', 'cc-number');
        form.type('cards', []);
      },
    ],
  ])('has no secret value %s', (_name, body, data, change) => {
    const opened = draftWith(body, data);

    change(opened);

    expect(Object.keys(opened.surface.typedText())).toHaveLength(1);
    expect(JSON.stringify(opened.surface.typedText())).not.toContain('secret');
  });

  it.each<[string, Json[], Json, (opened: ReturnType<typeof openSurface>) => void]>([
    [
      'one item of a list in a row',
      [repeater('users', [input('users.items.name'), secret('users.items.codes.0')])],
      { users: [{ id: 1, name: 'A', codes: ['secret'] }] },
      ({ form }) => form.type('users.items.name[0]', 'B'),
    ],
    [
      'an input beside the repeater of its row',
      [repeater('cards', [input('cards.items.name')]), secret('cards.0.number', { uid: 'first' })],
      { cards: [{ id: 1, name: 'A', number: null }] },
      ({ form }) => {
        form.type('first', 'secret');
        form.type('cards.items.name[0]', 'B');
      },
    ],
    [
      'one item of a list in the value of another input',
      [input('all'), secret('all.codes.0')],
      { all: { codes: ['x'] } },
      ({ form }) => form.type('all', { codes: ['secret'], other: 1 }),
    ],
    [
      'one key in the value of another input',
      [input('all'), secret('all.code')],
      { all: { code: null } },
      ({ form }) => form.type('all', { code: 'secret', other: 1 }),
    ],
    [
      'an input beside the repeater of its row, when the user types in the row',
      [
        repeater('cards', [input('cards.items.name')]),
        input('cards.0.holder'),
        secret('cards.0.number'),
      ],
      { cards: [{ id: 1, name: 'A', holder: 'Ada', number: 'secret' }] },
      ({ form }) => form.type('cards.items.name[0]', 'B'),
    ],
    [
      'an inner repeater at a fixed index of its row',
      [
        repeater('cards', [input('cards.items.name')]),
        repeater('cards.0.subs', [secret('cards.0.subs.items.code')]),
      ],
      { cards: [{ id: 1, name: 'A', subs: [{ code: 'secret' }] }] },
      ({ surface, form }) => form.type('cards', [...surface.store.getState().data['cards'], {}]),
    ],
  ])('has no secret value of %s', (_name, body, data, change) => {
    const opened = draftWith(body, data);

    change(opened);

    expect(JSON.stringify(opened.surface.typedText())).not.toContain('secret');
  });

  describe('with a secret input at a fixed index of a repeater', () => {
    const FIRST = secret('cards.0.number', { uid: 'first' });
    const NAMES = [repeater('cards', [input('cards.items.name')]), FIRST];

    it('keeps the other values of the list, and takes the secret one from the new data', () => {
      const cards = [
        { id: 1, number: '**** 1111', name: 'A' },
        { id: 2, number: '**** 2222', name: 'B' },
      ];
      const first = draftWith(NAMES, { cards });
      first.form.type('first', 'secret');
      first.form.type('cards.items.name[0]', 'typed');
      const typedText = first.surface.typedText();
      expect(typedText).toEqual({
        cards: {
          value: [
            { id: 1, name: 'typed' },
            { id: 2, name: 'B' },
          ],
          startRows: [
            { id: 1, name: 'A' },
            { id: 2, name: 'B' },
          ],
        },
      });
      const { surface } = openSurface(NAMES, { typedText });

      surface.fill({ cards: [cards[1], { ...cards[0], number: '**** 3333' }] });

      expect(surface.data()['cards']).toEqual([
        cards[1],
        { id: 1, number: '**** 3333', name: 'typed' },
      ]);
    });

    it('keeps the text of a repeater when no input at a fixed index is secret', () => {
      const codes = draftWith([repeater('codes', [input('codes.items')]), input('codes.0')], {
        codes: ['a', 'b'],
      });
      const cards = draftWith(
        [...NAMES, repeater('cards.0.subs', [input('cards.0.subs.items.label')])],
        { cards: [{ id: 1, name: 'A', number: null, subs: [{ label: 'x' }] }] },
      );

      codes.form.type('codes', ['a', 'typed']);
      cards.form.type('cards.items.name[0]', 'typed');

      expect(JSON.stringify(codes.surface.typedText())).toContain('typed');
      expect(JSON.stringify(cards.surface.typedText())).toContain('typed');
    });

    it('is empty when the user changed only the secret value', () => {
      const { surface, form } = draftWith(NAMES, { cards: [{ id: 1, number: null, name: 'A' }] });

      form.type('first', 'secret');

      expect(surface.typedText()).toEqual({});
      expect(surface.hasUnsavedChanges()).toBe(true);
    });

    it('has no secret value of a row that moved to another index', () => {
      const { surface, form } = draftWith(NAMES, { cards: [{ id: 1, number: null, name: 'A' }] });
      form.type('first', 'secret');
      const [card] = surface.store.getState().data['cards'];

      form.type('cards', [{ name: 'New' }, card]);

      expect(Object.keys(surface.typedText())).toEqual(['cards']);
      expect(JSON.stringify(surface.typedText())).not.toContain('secret');
    });

    it.each([
      ['the same row', { number: '**** 1111', name: 'A' }],
      ['another record', { number: '**** 2222', name: 'B' }],
    ])('is empty for %s when the row has no id and the user changed the secret', (_name, card) => {
      const first = draftWith(NAMES, { cards: [{ number: '**** 1111', name: 'A' }] });
      first.form.type('first', 'secret');
      first.form.type('cards.items.name[0]', 'typed');
      const { surface } = openSurface(NAMES, { typedText: first.surface.typedText() });

      surface.fill({ cards: [card] });

      expect(surface.data()['cards']).toEqual([{ number: null, name: 'typed' }]);
    });

    it.each<[string, Json[], Json, (opened: ReturnType<typeof openSurface>) => void]>([
      [
        'when another input of each row has the same path',
        [repeater('cards', [input('cards.items.name'), input('cards.items.number')]), FIRST],
        { cards: [{ id: 1, number: 'secret', name: 'A' }] },
        ({ form }) => form.type('cards.items.name[0]', 'typed'),
      ],
      [
        'when an input of each row has the parent path',
        [
          repeater('cards', [input('cards.items.name'), input('cards.items.holder')]),
          secret('cards.0.holder.code'),
        ],
        { cards: [{ id: 1, holder: { code: 'secret' }, name: 'A' }] },
        ({ form }) => form.type('cards.items.name[0]', 'typed'),
      ],
      [
        'when an input of each row is below it',
        [
          repeater('cards', [input('cards.items.name'), input('cards.items.holder.city')]),
          secret('cards.0.holder'),
          input('cards.1.holder.zip'),
        ],
        {
          cards: [
            { id: 1, holder: { code: 'secret' }, name: 'A' },
            { id: 2, holder: { code: 'secret' }, name: 'B' },
          ],
        },
        ({ form }) => form.type('cards.items.name[0]', 'typed'),
      ],
      [
        'when a step made the input secret',
        [repeater('cards', [input('cards.items.name')]), input('cards.0.number', { uid: 'late' })],
        { cards: [{ id: 1, number: 'secret', name: 'A' }] },
        ({ surface, form }) => {
          surface.setProp('late', 'autocomplete', 'cc-number');
          form.type('cards.items.name[0]', 'typed');
        },
      ],
    ])('leaves out only the secret value %s', (_name, body, data, change) => {
      const opened = draftWith(body, data);

      change(opened);

      const { cards } = opened.surface.typedText() as Json;
      expect(cards.value[0]).toMatchObject({ id: 1, name: 'typed' });
      expect(JSON.stringify(cards)).not.toContain('secret');
    });

    it.each([
      ['with an id', { id: 1 }, { id: 2 }],
      ['with no id', {}, {}],
    ])('takes a secret value inside an object from the server, in each row %s', (_name, a, b) => {
      const body = [repeater('cards', [input('cards.items.label')]), secret('cards.0.holder.code')];
      const cards = [
        { ...a, label: 'A', holder: { city: 'X', code: '**** 1111' } },
        { ...b, label: 'B', holder: { city: 'Y', code: '**** 2222' } },
      ];
      const first = draftWith(body, { cards });
      first.form.type('cards.items.label[0]', 'typed');
      const { surface } = openSurface(body, { typedText: first.surface.typedText() });

      surface.fill({ cards });

      expect(surface.data()['cards']).toEqual([{ ...cards[0], label: 'typed' }, cards[1]]);
    });

    it('has no secret value of a repeater in the row when another row has another input there', () => {
      const body = [
        repeater('teams', [input('teams.items.name'), input('teams.items.codes.0.label')]),
        repeater('teams.0.codes', [secret('teams.0.codes.items.pin')]),
      ];
      const teams = [{ id: 1, name: 'A', codes: [{ pin: null, label: 'L' }] }];
      const { surface, form } = draftWith(body, { teams });
      form.type('teams.0.codes.items.pin[0]', 'secret');
      const [team] = surface.store.getState().data['teams'];

      form.type('teams', [{ id: 2, name: 'B' }, team]);

      expect(Object.keys(surface.typedText())).toEqual(['teams']);
      expect(JSON.stringify(surface.typedText())).not.toContain('secret');
    });

    it('has no list when the input is a complete row', () => {
      const body = [repeater('cards', [input('cards.items.name')]), secret('cards.0')];
      const { surface, form } = draftWith(body, { cards: [{ id: 1, name: 'secret' }, { id: 2 }] });

      form.type('cards.items.name[1]', 'typed');

      expect(surface.typedText()).toEqual({});
    });
  });

  it('has no list whose rows are secret texts, and no input with a secret value in its own', () => {
    const { surface, form } = draftWith(
      [
        repeater('codes', [secret('codes.items')]),
        input('all'),
        secret('all.0'),
        input('card'),
        secret('card.code'),
      ],
      { codes: ['a'], all: ['b'], card: { code: 'c' } },
    );

    form.type('codes', ['a', 'new']);
    form.type('all', ['new']);
    form.type('card', { code: 'c', name: 'new' });

    expect(surface.typedText()).toEqual({});
  });

  it('shows no secret value of another record after the user replaced a row with no id', () => {
    const cards = [
      { number: '**** 1111', name: 'A' },
      { number: '**** 2222', name: 'B' },
    ];
    const first = draftWith([CARDS], { cards });
    first.form.type('cards', [cards[1], { number: '4000', name: 'C' }]);
    const { surface } = openSurface([CARDS], { typedText: first.surface.typedText() });

    surface.fill({ cards });

    expect(surface.data()['cards']).toEqual([
      { number: null, name: 'B' },
      { number: null, name: 'C' },
    ]);
  });

  it('keeps the secret value of an unchanged row beside a changed one with no id', () => {
    const cards = [
      { number: '**** 1111', name: 'A' },
      { number: '**** 2222', name: 'B' },
    ];
    const first = draftWith([CARDS], { cards });
    first.form.type('cards', [cards[0], { number: '4000', name: 'C' }]);
    const { surface } = openSurface([CARDS], { typedText: first.surface.typedText() });

    surface.fill({ cards });

    expect(surface.data()['cards']).toEqual([cards[0], { number: null, name: 'C' }]);
  });

  it('goes into the form one time', () => {
    const first = draftWith([input('name')], { name: 'Ada' });
    first.form.type('name', 'typed');
    const { surface, form } = openSurface([input('name')], {
      typedText: first.surface.typedText(),
    });
    surface.fill({ name: 'Ada' });
    expect(surface.data()).toEqual({ name: 'typed' });
    form.type('name', 'Ada');

    surface.fill({ name: 'Bob' });

    expect(surface.data()).toEqual({ name: 'Bob' });
    expect(surface.typedText()).toEqual({});
  });

  it('is not for a page with no source, because this page has no first data to wait for', () => {
    const typedText = { name: { value: 'typed' } };
    const { surface } = openSurface([input('name')], { data: { name: 'Ada' }, typedText });

    expect(surface.data()).toEqual({ name: 'Ada' });
    expect(surface.typedText()).toEqual({});
  });

  it('gets the message of a wrong text again', () => {
    const body = [input('name', { validator: { required: true } })];
    const first = openSurface(body, { options: { validator } });
    first.surface.fill({ name: 'Ada' });
    first.form.type('name', '');
    const { surface, form } = openSurface(body, {
      typedText: first.surface.typedText(),
      options: { validator },
    });

    surface.fill({ name: 'Ada' });

    expect(form.messages('name')).toEqual(['Required']);
  });

  it('has the text of an input with another prop of a step', () => {
    const { surface, form } = draftWith([input('name')], { name: 'Ada' });
    form.type('name', 'typed');

    surface.setProp('name', 'note', 'x');

    expect(surface.typedText()).toEqual({ name: { value: 'typed' } });
  });

  describe('with rows that have an id and inner rows that have none', () => {
    const CODES = [
      repeater('users', [
        input('users.items.name'),
        repeater('users.items.subs', [
          input('users.items.subs.items.b'),
          secret('users.items.subs.items.code'),
        ]),
      ]),
    ];
    const user = (id: number) => ({ id, name: 'x', subs: [{ b: `b${id}`, code: `c${id}` }] });

    it.each<[string, (rows: Json[]) => Json[], Json[], Json[]]>([
      ['the user removed the row above', ([, second]) => [second], [1, 2], [user(2)]],
      [
        'the user added a row',
        (rows) => [...rows, {}],
        [2, 1],
        [user(1), user(2), { name: null, subs: null }],
      ],
    ])('keeps a secret value that nobody touched when %s', (_name, change, order, expected) => {
      const first = draftWith(CODES, { users: [user(1), user(2)] });
      first.form.type('users', change(first.surface.store.getState().data['users']));
      const { surface } = openSurface(CODES, { typedText: first.surface.typedText() });

      surface.fill({ users: order.map(user) });

      expect(surface.data()['users']).toEqual(expected);
    });
  });

  describe('with a secret value that the user changed in a row with an id', () => {
    const CARDS = [
      repeater('cards', [
        input('cards.items.name'),
        secret('cards.items.number'),
        repeater('cards.items.subs', [
          input('cards.items.subs.items.b'),
          secret('cards.items.subs.items.code'),
        ]),
      ]),
    ];
    const card = (id: number) => ({
      id,
      name: 'x',
      number: `n${id}`,
      subs: [
        { b: 'b1', code: 'c1' },
        { b: 'b2', code: 'c2' },
      ],
    });
    const cards = [card(1), card(2)];

    it('takes the secret value of the server again, in each row', () => {
      const first = draftWith(CARDS, { cards });
      first.form.type('cards.items.name[1]', 'u');
      first.form.type('cards.items.number[1]', 'typed');
      const { surface } = openSurface(CARDS, { typedText: first.surface.typedText() });

      surface.fill({ cards });

      expect(surface.data()['cards']).toEqual([cards[0], { ...cards[1], name: 'u' }]);
    });

    it('is `null` when the value is in an inner row with no id', () => {
      const first = draftWith(CARDS, { cards });
      const subs = [cards[1].subs[0], { b: 'u', code: 'typed' }];
      first.form.type('cards', [cards[0], { ...cards[1], subs }]);
      const { surface } = openSurface(CARDS, { typedText: first.surface.typedText() });

      surface.fill({ cards });

      const newSubs = [cards[1].subs[0], { b: 'u', code: null }];
      expect(surface.data()['cards']).toEqual([cards[0], { ...cards[1], subs: newSubs }]);
    });
  });

  it('takes the times of an inner list with a secret value from the server, with their row', () => {
    const body = [
      repeater('lines', [
        input('lines.items.a'),
        repeater('lines.items.subs', [picker('lines.items.subs.items.at')]),
        secret('lines.items.subs.0.code'),
      ]),
    ];
    const line = { id: 1, a: 'x', subs: [{ at: NINE, code: 'c' }] };
    const first = draftWith(body, { lines: [line] });
    first.form.type('lines', [{ ...line, a: 'u' }, {}]);
    const { surface } = openSurface(body, { typedText: first.surface.typedText() });

    surface.fill({ lines: [{ id: 2, a: 'y', subs: [] }, line] });

    expect(surface.data()['lines']).toEqual([
      { ...line, a: 'u' },
      { a: null, subs: [{ at: null, code: null }] },
    ]);
  });

  describe('with a secret value that the user changed in a row with no id', () => {
    const ROWS = [repeater('rows', [input('rows.items.a'), secret('rows.items.code')])];
    const rows = [
      { a: 's1', code: 'c1' },
      { a: 's2', code: 'c2' },
    ];

    it.each<[string, [string, string][], Json[], Json[]]>([
      [
        'keeps the secret value of another changed row',
        [
          ['rows.items.code[0]', 'typed'],
          ['rows.items.a[1]', 'u'],
        ],
        rows,
        [
          { a: 's1', code: null },
          { a: 'u', code: 'c2' },
        ],
      ],
      [
        'takes the new rows and the new values of the server',
        [
          ['rows.items.a[0]', 'u'],
          ['rows.items.code[0]', 'typed'],
        ],
        [rows[0], { a: 'new', code: 'c2' }, { a: 's3', code: 'c3' }],
        [
          { a: 'u', code: null },
          { a: 'new', code: 'c2' },
          { a: 's3', code: 'c3' },
        ],
      ],
      [
        'does not bring back a row that the server deleted',
        [
          ['rows.items.a[0]', 'u'],
          ['rows.items.code[0]', 'typed'],
        ],
        [rows[0]],
        [{ a: 'u', code: null }],
      ],
    ])('%s', (_name, changes, incoming, expected) => {
      const first = draftWith(ROWS, { rows });
      changes.forEach(([uid, value]) => first.form.type(uid, value));
      const { surface } = openSurface(ROWS, { typedText: first.surface.typedText() });

      surface.fill({ rows: incoming });

      expect(surface.data()['rows']).toEqual(expected);
      expect(surface.hasUnsavedChanges()).toBe(true);
    });

    it('takes no value of another record when a step made the input secret later', () => {
      const body = [repeater('rows', [input('rows.items.a'), input('rows.items.code')])];
      const first = draftWith(body, { rows: [rows[0]] });
      first.form.type('rows.items.a[0]', 'u');
      first.form.type('rows.items.code[0]', 'typed');
      const second = openSurface(body, { typedText: first.surface.typedText() });
      second.surface.setProp('rows.items.code', 'autocomplete', 'one-time-code');
      // The second reading of the text must not forget which values nobody kept.
      const third = openSurface(ROWS, { typedText: second.surface.typedText() });
      const { surface } = openSurface(ROWS, { typedText: third.surface.typedText() });

      surface.fill({ rows: [{ a: 'u', code: 'other' }] });

      expect(surface.data()['rows']).toEqual([{ a: 'u', code: null }]);
    });
  });

  it.each<[string, unknown]>([
    ['an empty text', ''],
    ['`undefined`', undefined],
  ])('has `null` for an input that the user cleared to %s', (_name, value) => {
    const { surface, form } = draftWith(
      [input('name'), repeater('lines', [input('lines.items.a')])],
      {
        name: 'Ada',
        lines: [{ a: 'x' }],
      },
    );
    form.type('name', value);
    form.type('lines.items.a[0]', value);

    expect(surface.typedText()).toStrictEqual({
      name: { value: null },
      lines: { value: [{ a: null }], startRows: [{ a: 'x' }] },
    });
  });

  it('stays the same in a visit whose data never comes', () => {
    const body = [
      input('note'),
      picker('at'),
      range('stay'),
      repeater('lines', [
        picker('lines.items.at'),
        secret('lines.items.code'),
        picker('lines.items.on'),
        repeater('lines.items.subs', [input('lines.items.subs.items.b')]),
      ]),
    ];
    const line = { at: NINE, code: 'c', on: NINE, subs: [{ b: '1' }] };
    const first = draftWith(body, { at: null, stay: null, lines: [line, line] });
    first.form.type('note', 'typed');
    first.form.type('at', '2026-02-01T10:00');
    first.form.type('stay', { start: '2026-02-01T10:00', end: null });
    first.form.type('lines.items.at[0]', '2026-02-01T10:00');
    first.form.type('lines.items.code[1]', 'typed');
    const typedText = first.surface.typedText();
    expect(Object.keys(typedText)).toHaveLength(4);

    const { surface } = openSurface(body, { typedText });

    expect(surface.typedText()).toEqual(typedText);
  });

  it('has no value that got secret after an earlier visit', () => {
    const body = [
      input('card'),
      input('note'),
      repeater('cards', [input('cards.items.number'), input('cards.items.name')]),
    ];
    const first = draftWith(body, { cards: [{ id: 1, number: null, name: 'A' }] });
    first.form.type('card', 'secret');
    first.form.type('note', 'typed');
    first.form.type('cards.items.number[0]', 'secret');
    const { surface } = openSurface(body, { typedText: first.surface.typedText() });

    surface.setProp('card', 'autocomplete', 'cc-number');
    surface.setProp('cards.items.number', 'autocomplete', 'cc-number');

    expect(Object.keys(surface.typedText()).sort()).toEqual(['cards', 'note']);
    expect(JSON.stringify(surface.typedText())).not.toContain('secret');
    surface.fill({ cards: [{ id: 1, number: null, name: 'A' }] });
    expect(surface.typedText()).toEqual({ note: { value: 'typed' } });
    expect(surface.data()).toMatchObject({ card: 'secret', cards: [{ number: 'secret' }] });
  });

  it('takes the secret values of rows with no id from the same data', () => {
    const cards = [
      { number: '**** 1111', name: 'A' },
      { number: '**** 2222', name: 'B' },
    ];
    const first = draftWith([CARDS], { cards });
    first.form.type('cards.items.name[0]', 'typed');
    const { surface } = openSurface([CARDS], { typedText: first.surface.typedText() });

    surface.fill({ cards });

    expect(surface.data()['cards']).toEqual([{ ...cards[0], name: 'typed' }, cards[1]]);
  });

  it('shows the date of the server again where the user typed half a date', () => {
    const body = [
      input('day'),
      input('name'),
      repeater('visits', [input('visits.items.day'), input('visits.items.note')]),
    ];
    const data = { day: '2026-01-01', name: '', visits: [{ id: 1, day: '2026-02-02', note: '' }] };
    const first = draftWith(body, data);
    refuseText(first, 'day');
    refuseText(first, 'visits.0.day');
    first.form.type('name', 'Ada');
    first.form.type('visits.items.note[0]', 'typed');
    const { surface } = openSurface(body, { typedText: first.surface.typedText() });

    surface.fill(data);

    expect(surface.data()).toEqual({
      day: '2026-01-01',
      name: 'Ada',
      visits: [{ id: 1, day: '2026-02-02', note: 'typed' }],
    });
  });

  it('takes the new time of the server when the user typed another value of the row', () => {
    const body = [repeater('visits', [picker('visits.items.at'), input('visits.items.note')])];
    // The input shows no part of a second, so the time leaves in another text than it entered.
    const visit = { id: 1, at: '2026-01-05T10:00:00.5', note: 'a' };
    const first = draftWith(body, { visits: [visit] });
    first.form.type('visits.items.note[0]', 'typed');
    const { surface } = openSurface(body, { typedText: first.surface.typedText() });
    const expected = draftWith(body, { visits: [{ ...visit, at: '2026-02-06T10:00:00.5' }] });

    surface.fill({ visits: [{ ...visit, at: '2026-02-06T10:00:00.5' }] });

    const [{ at }] = expected.surface.data()['visits'] as Json[];
    expect(surface.data()['visits']).toEqual([{ id: 1, at, note: 'typed' }]);
  });

  it('keeps the text of a time that a list of the user takes from the new data', () => {
    const body = [repeater('visits', [picker('visits.items.at'), input('visits.items.note')])];
    const visit = { id: 1, at: NINE, note: 'a' };
    const first = draftWith(body, { visits: [visit] });
    refuseText(first, 'visits.0.at');
    const [row] = first.surface.store.getState().data['visits'];
    first.form.type('visits', [row, { note: 'new' }]);
    const { surface } = openSurface(body, { typedText: first.surface.typedText() });

    surface.fill({ visits: [{ id: 2, at: '2026-02-01T09:00:00+05:00', note: 'b' }, visit] });

    expect(surface.data()['visits']).toEqual([visit, { at: null, note: 'new' }]);
  });

  it('gives no time of the new data to a row of the user', () => {
    const body = [repeater('visits', [picker('visits.items.at')])];
    const first = draftWith(body, { visits: [{ id: 1, at: null }] });
    first.form.type('visits', [{ id: 1, at: undefined }, { at: undefined }]);
    const { surface, form } = openSurface(body, { typedText: first.surface.typedText() });
    surface.fill({
      visits: [
        { id: 1, at: null },
        { id: 2, at: NINE },
      ],
    });

    // The same time as the one of the other record, but the user typed it.
    form.type('visits.items.at[1]', localTimeOf(NINE));

    expect(surface.data()['visits']).toEqual([
      { id: 1, at: null },
      { at: new Date(NINE).toISOString() },
    ]);
  });

  it.each<[string, Json]>([
    ['an expression', { props: { autocomplete: '{{ $form.kind }}' } }],
    ['a translation', { props: { autocomplete: { key: 'card' } } }],
    [
      'another value in one state',
      { props: { autocomplete: 'off', 'autocomplete.pay': 'cc-csc' } },
    ],
  ])('has no value of an input whose `autocomplete` is %s', (_name, more) => {
    const { surface, form } = openSurface([input('card', more)], {
      states: { pay: 'true' },
      data: {},
    });

    form.type('card', '4000');

    expect(surface.typedText()).toEqual({});
    expect(surface.hasUnsavedChanges()).toBe(true);
  });

  it('has no value of an input that a step made secret', () => {
    const { surface, form } = openSurface([input('card'), input('name')], { data: {} });
    form.type('card', '4000');
    form.type('name', 'Ada');

    surface.setProp('card', 'autocomplete', 'cc-number');

    expect(Object.keys(surface.typedText())).toEqual(['name']);
  });

  it('keeps the same `File` object', () => {
    const file = new File(['a'], 'a.txt');
    const first = draftWith([input('doc')], { doc: null });
    first.form.type('doc', file);
    const { surface } = openSurface([input('doc')], { typedText: first.surface.typedText() });

    surface.fill({ doc: null });

    expect(surface.data()['doc']).toBe(file);
  });

  it('gives a warning for each input that the page does not have any more', () => {
    const first = draftWith([input('old'), input('name')], {});
    first.form.type('old', 'x');
    first.form.type('name', 'Ada');
    const { surface, issues } = openSurface([input('name')], {
      typedText: first.surface.typedText(),
    });

    surface.fill({ name: null });

    expect(surface.data()).toEqual({ name: 'Ada' });
    expect(issues.map(({ code, message }) => [code, message])).toEqual([
      [
        'INPUT_NOT_FOUND',
        'A text of an earlier visit was not written, because no input has the path "old" of the ' +
          'page "page".',
      ],
    ]);
  });

  it('stays when it makes too many rows with the new data, and comes back with fewer rows', () => {
    const rows = (count: number, row: Json) => Array.from({ length: count }, () => ({ ...row }));
    const body = [
      repeater('sent', [input('sent.items.name')]),
      repeater('open', [input('open.items.name')]),
      input('note'),
    ];
    const first = draftWith(body, { sent: [], open: [] });
    first.form.type('sent', rows(3_000, { name: 'typed' }));
    first.form.type('note', 'typed');
    const typedText = first.surface.typedText();
    const { surface, form, issues } = openSurface(body, { typedText });

    expect(surface.fill({ sent: [], open: rows(3_000, { name: 'a' }) })).toBe(true);

    expect(issues.map(({ code }) => code)).toEqual(['VALUE_TOO_LARGE']);
    expect(surface.data()['note']).toBeNull();
    expect(surface.typedText()).toEqual(typedText);
    // A newer text wins against the one of the earlier visit.
    form.type('note', 'newer');
    surface.fill({ sent: [], open: [] });
    expect(surface.data()).toEqual({
      sent: rows(3_000, { name: 'typed' }),
      open: [],
      note: 'newer',
    });
  });

  it('comes beside a value that a step wrote before the first data', () => {
    const { surface } = openSurface([input('name'), input('phone')], {
      typedText: { phone: { value: '9' } },
    });
    surface.setData({ name: 'Step' });
    expect(Object.keys(surface.typedText()).sort()).toEqual(['name', 'phone']);

    surface.fill({ name: 'Ada', phone: '1' });
    surface.fill({ name: 'Ada B', phone: '2' });

    expect(surface.data()).toEqual({ name: 'Step', phone: '9' });
  });

  it('stays in `typedText()` until the first data, and `clear` removes it', () => {
    const first = draftWith([input('name')], {});
    first.form.type('name', 'Ada');
    const typedText = first.surface.typedText();

    const { surface } = openSurface([input('name')], { typedText });

    expect(surface.typedText()).toEqual(typedText);
    surface.clear();
    expect(surface.typedText()).toEqual({});
  });
});

describe('markSaved', () => {
  const NAMES = repeater('lines', [input('lines.items.name')]);

  describe('with only some of the inputs in the sent data', () => {
    const RECORD = {
      status: 'open',
      notes: 'a',
      address: { city: 'Vic', zip: '1' },
      lines: [
        { id: 1, name: 'a', price: '1' },
        { id: 2, name: 'b', price: '2' },
      ],
    };

    const BODY = [
      input('status'),
      input('notes'),
      input('address.city'),
      input('address.zip'),
      repeater('lines', [input('lines.items.name'), input('lines.items.price')]),
    ];

    it.each<[string, { [uid: string]: string }, Json, Json]>([
      [
        'at the top',
        { status: 'done', notes: 'typed' },
        { status: 'done' },
        { ...RECORD, notes: 'typed' },
      ],
      [
        'in an object',
        { 'address.city': 'Girona', 'address.zip': 'typed' },
        { address: { city: 'Girona' } },
        { ...RECORD, address: { city: 'Vic', zip: 'typed' } },
      ],
      [
        'in a row',
        { 'lines.items.name[1]': 'c', 'lines.items.price[1]': 'typed' },
        { lines: [{ id: 1 }, { id: 2, name: 'c' }] },
        { ...RECORD, lines: [RECORD.lines[0], { id: 2, name: 'b', price: 'typed' }] },
      ],
      [
        'in a row of an object that has only the index of the row',
        { 'lines.items.name[1]': 'c', 'lines.items.price[1]': 'typed' },
        { lines: { 1: { name: 'c' } } },
        { ...RECORD, lines: [RECORD.lines[0], { id: 2, name: 'b', price: 'typed' }] },
      ],
      [
        'in a row that is missing',
        { 'lines.items.name[0]': 'c', 'lines.items.price[1]': 'typed' },
        { lines: [{ id: 1, name: 'c' }] },
        { ...RECORD, lines: [RECORD.lines[0], { id: 2, name: 'b', price: 'typed' }] },
      ],
    ])('leaves a changed input that is missing %s', (_place, typed, sent, expected) => {
      const { surface, form } = draftWith(BODY, RECORD);
      Object.entries(typed).forEach(([uid, value]) => form.type(uid, value));

      surface.markSaved(sent);
      expect(surface.hasUnsavedChanges()).toBe(true);
      surface.fill(RECORD);

      // The record of the server replaces only the value that was sent.
      expect(surface.data()).toEqual(expected);
    });
  });

  it('gives a new row the id of the server, also when the user types in it after the submit', () => {
    const { surface, form } = draftWith([NAMES], { lines: [{ id: 1, name: 'a' }] });
    form.type('lines', [{ id: 1, name: 'a' }, { name: 'b' }]);
    const sent = surface.data();
    form.type('lines.items.name[1]', 'b typed');
    surface.markSaved(sent);

    surface.fill({
      lines: [
        { id: 1, name: 'a new' },
        { id: 2, name: 'b' },
      ],
    });

    expect(surface.data()['lines']).toEqual([
      { id: 1, name: 'a new' },
      { id: 2, name: 'b typed' },
    ]);
  });

  it('gives a new row the id of the server, also when the user adds one more row', () => {
    const { surface, form } = draftWith([NAMES], { lines: [] });
    form.type('lines', [{ name: 'a' }]);
    surface.markSaved(surface.data());
    form.type('lines', [{ name: 'a' }, { name: 'b' }]);

    surface.fill({ lines: [{ id: 1, name: 'a' }] });

    expect(surface.data()['lines']).toEqual([{ id: 1, name: 'a' }, { name: 'b' }]);
  });

  it('keeps the start value of a hidden input in a row with no id, after a new row', () => {
    const tax = input('lines.items.tax', { include: { when: "$form.mode === 'full'" } });
    const { surface, form } = draftWith(
      [input('mode'), repeater('lines', [input('lines.items.name'), tax])],
      { lines: [{ name: 'a', tax: '1' }] },
    );
    form.type('lines', [{ name: 'a', tax: '1' }, { name: 'b' }]);

    surface.markSaved(surface.data());

    expect(surface.typedText()).toEqual({});
    surface.fill({ lines: [{ name: 'a', tax: '2' }, { name: 'b', tax: '3' }, { name: 'c' }] });
    form.type('mode', 'full');
    expect(surface.data()['lines']).toEqual([
      { name: 'a', tax: '2' },
      { name: 'b', tax: '3' },
      { name: 'c', tax: null },
    ]);
  });

  it('keeps the start value of a hidden input with an index in its path', () => {
    const second = input('slots.1', { include: { when: "$form.mode === 'full'" } });
    const { surface, form } = draftWith([input('mode'), input('slots.0'), second], {
      slots: ['a', 'b'],
    });
    form.type('slots.0', 'typed');

    surface.markSaved(surface.data());

    surface.fill({ slots: ['new a', 'new b'] });
    form.type('mode', 'full');
    expect(surface.data()['slots']).toEqual(['new a', 'new b']);
  });

  it('keeps the start value of a hidden input inside an object and inside a row', () => {
    const hidden = { include: { when: "$form.mode === 'full'" } };
    const { surface, form } = draftWith(
      [
        input('mode'),
        input('address.city'),
        input('address.zip', hidden),
        repeater('lines', [input('lines.items.name'), input('lines.items.tax', hidden)]),
      ],
      { address: { city: 'Vic', zip: 'old' }, lines: [{ name: 'a', tax: 'old' }] },
    );
    form.type('address.city', 'Girona');
    surface.markSaved(surface.data());
    expect(surface.typedText()).toEqual({});

    surface.fill({ address: { city: 'Girona', zip: 'new' }, lines: [{ name: 'a', tax: 'new' }] });
    form.type('mode', 'full');

    expect(surface.data()).toMatchObject({
      address: { city: 'Girona', zip: 'new' },
      lines: [{ name: 'a', tax: 'new' }],
    });
  });

  it('counts a time that leaves in another text format as saved', () => {
    const { surface, form } = draftWith([picker('at'), input('name')], {
      at: '2026-01-05T10:00:00.123456',
      name: 'Ada',
    });
    form.type('name', 'Linus');

    surface.markSaved(surface.data());

    expect(surface.hasUnsavedChanges()).toBe(false);
  });

  it('counts the same `File` object as saved', () => {
    const { surface, form } = draftWith([input('doc')], { doc: null });
    form.type('doc', new File(['a'], 'a.txt'));

    surface.markSaved(surface.data());

    expect(surface.hasUnsavedChanges()).toBe(false);
  });

  it('counts a new and a removed row as saved', () => {
    const { surface, form } = draftWith([repeater('lines', [input('lines.items.name')])], {
      lines: [
        { id: 1, name: 'a' },
        { id: 2, name: 'b' },
      ],
    });
    form.type('lines', [{ id: 2, name: 'b' }, { name: 'c' }]);

    surface.markSaved(surface.data());

    expect(surface.hasUnsavedChanges()).toBe(false);
    form.type('lines.items.name[1]', 'd');
    expect(surface.hasUnsavedChanges()).toBe(true);
  });
});
