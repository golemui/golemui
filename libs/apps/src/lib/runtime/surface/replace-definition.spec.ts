import { afterEach, describe, expect, it, vi } from 'vitest';
import type { AppDocument } from '../../format/app-document.js';
import { nameWidgets } from '../../operations/name-widgets.js';
import { type CompiledSurface, compileSurface } from '../compile/compile-surface.js';
import { tooManyRowsHealthCode } from '../app-health-codes.js';
import { MOST_WIDGETS } from '../runtime-limits.js';
import { openSurface } from '../testing/open-surface.js';
import type { ShownForm } from '../testing/show-form.js';
import { CATALOG } from '../testing/spec-catalog.js';
import { button, input, type Json, repeater, text } from '../testing/widgets.js';
import { isGoneRow } from './followed-rows.js';
import type { OpenForm } from './surface.js';

function compiled(body: Json[], hasLock = false, states: Json = {}): CompiledSurface {
  const document = nameWidgets({ pages: { page: { body } } } as unknown as AppDocument);
  return compileSurface({ states, body: document.pages['page'].body }, CATALOG, hasLock);
}

afterEach(() => vi.unstubAllGlobals());

const OFFLINE = { status: 'errored', message: 'Offline', code: 2000 } as const;

/**
 * The form computes the new definition only after the error of the host, as after a failed load.
 */
function replaceDuringError(
  surface: OpenForm,
  next: CompiledSurface,
  duringError: () => void = () => undefined,
): void {
  surface.setHostError(OFFLINE);
  surface.replaceDefinition(next, {});
  // The runtime calls it after each change.
  surface.settle();
  duringError();
  surface.settle();
  surface.setHostError(null);
  surface.settle();
}

const LINES = repeater('lines', [input('lines.items.name', { uid: 'line' })]);
const eventRow = (index: number) => ({ index, indexes: [index], path: `lines.${index}` });

describe('an open form with a new definition', () => {
  it('keeps the values, the typed text and what counts as unsaved', () => {
    const { surface, form, issues } = openSurface([input('name'), input('city')], {
      data: { name: 'Ada', city: 'Paris' },
    });
    form.type('name', 'Grace');

    const startsAgain = surface.replaceDefinition(
      compiled([input('city'), input('name', { label: 'Name' }), input('note')]),
      {},
    );

    expect(startsAgain).toBe(false);
    expect(surface.data()).toEqual({ name: 'Grace', city: 'Paris', note: null });
    expect(surface.typedPaths()).toEqual(['name']);
    form.type('name', 'Ada');
    expect(surface.hasUnsavedChanges()).toBe(false);
    expect(surface.health()).toEqual({ status: 'ok' });
    expect(issues).toEqual([]);
  });

  it('counts a new `defaultValue` as a start value, and a removed input as nothing', () => {
    const { surface, form } = openSurface([input('name'), input('city')], { data: {} });
    form.type('name', 'Grace');

    surface.replaceDefinition(compiled([input('city'), input('note', { defaultValue: 'x' })]), {});

    expect(surface.hasUnsavedChanges()).toBe(false);
    expect(surface.typedPaths()).toEqual([]);
    expect(surface.data()).toEqual({ city: null, note: 'x' });
  });

  it('knows which value of a new `defaultValue` with rows the user changed', () => {
    const { surface, form } = openSurface([input('name')], { data: {} });
    const lines = repeater('lines', [input('lines.items.name')], {
      defaultValue: [{ name: 'a' }, { name: 'b' }],
    });
    surface.replaceDefinition(compiled([input('name'), lines]), {});
    expect(surface.hasUnsavedChanges()).toBe(false);

    form.type('lines.items.name[0]', 'c');

    expect(surface.typedPaths()).toEqual(['lines.0.name']);
  });

  it.each([false, true])(
    'gives a removed input its first value when it comes back, with an error view: %s',
    (hasError) => {
      const { surface, form } = openSurface([input('name'), input('city')], {
        data: { name: 'Ada' },
      });
      form.type('name', 'Grace');
      if (hasError) {
        surface.setHostError({ status: 'errored', message: 'Offline', code: 2000 });
      }
      surface.replaceDefinition(compiled([input('city')]), {});
      surface.settle();
      surface.setHostError(null);
      // The runtime calls it after each change.
      surface.settle();
      surface.replaceDefinition(compiled([input('city'), input('name')]), {});

      expect(surface.data()).toEqual({ city: null, name: 'Ada' });
      expect(surface.hasUnsavedChanges()).toBe(false);
    },
  );

  it('keeps the value of the record for a removed input, as a page that never had it', () => {
    const { surface, form } = openSurface([input('name'), input('note')]);
    surface.fill({ name: 'Ada', note: 'Call' });
    form.type('name', 'Grace');
    surface.markSaved({ name: 'Grace', note: 'Later' });

    surface.replaceDefinition(compiled([input('name')], true), {});

    expect(surface.data()).toEqual({ name: 'Grace', note: 'Later' });
    expect(surface.hasUnsavedChanges()).toBe(false);
  });

  it('keeps the column of a removed input in its rows, also after another row is gone', () => {
    const column = (...more: Json[]) =>
      repeater('lines', [input('lines.items.name', { uid: 'line' }), ...more]);
    const price = input('lines.items.price', { uid: 'price' });
    const { surface, form } = openSurface([column(price)]);
    surface.fill({
      lines: [
        { id: 1, name: 'a', price: 10 },
        { id: 2, name: 'b', price: 20 },
        { id: 3, name: 'c', price: 30 },
      ],
    });
    form.removeRow('lines', 0);

    surface.replaceDefinition(compiled([column()], true), {});
    expect(surface.data()).toEqual({
      lines: [
        { id: 2, name: 'b', price: 20 },
        { id: 3, name: 'c', price: 30 },
      ],
    });

    surface.replaceDefinition(compiled([column(price)], true), {});
    expect(surface.data()).toMatchObject({ lines: [{ price: 20 }, { price: 30 }] });
  });

  describe('with a repeater that loses a column', () => {
    const column = (...more: Json[]) =>
      repeater('lines', [input('lines.items.name', { uid: 'line' }), ...more]);
    const price = input('lines.items.price', { uid: 'price' });
    const TWO_ROWS = [
      { name: 'a', price: 10 },
      { name: 'b', price: 20 },
    ];

    it.each<[string, (form: ShownForm) => void, Json[]]>([
      [
        'a row whose text the user changed',
        (form) => form.type('line[0]', 'typed'),
        [{ name: 'typed', price: 10 }, TWO_ROWS[1]],
      ],
      ['the row after a removed one', (form) => form.removeRow('lines', 0), [TWO_ROWS[1]]],
    ])('keeps the value of %s, also with no `id`', (_what, change, rows) => {
      const { surface, form } = openSurface([column(price)]);
      surface.fill({ lines: TWO_ROWS });
      change(form);

      surface.replaceDefinition(compiled([column()], true), {});

      expect(surface.data()).toEqual({ lines: rows });
    });

    it('still follows a row with no `id`', () => {
      const { surface } = openSurface([column(price)]);
      surface.fill({ lines: TWO_ROWS });
      const row = surface.rows.follow(eventRow(1), 'owner');

      surface.replaceDefinition(compiled([column()], true), {});

      expect(row.now()).toEqual(eventRow(1));
    });

    it('keeps the number of a row that JSON cannot write', () => {
      const { surface } = openSurface([column(price)]);
      surface.fill({ lines: [{ name: 'a', price: 1 }] });
      const { store } = surface;
      const lines = [{ name: 'a', price: NaN }];
      store.dispatch({ type: 'SET_DATA', payload: { data: { lines } } });

      surface.replaceDefinition(compiled([column(price), input('note')], true), {});

      expect(store.getState().data['lines']).toEqual(lines);
    });
  });

  it('gives a removed repeater its rows when it comes back', () => {
    const { surface } = openSurface([LINES], { data: { lines: [{ name: 'a' }, { name: 'b' }] } });

    surface.replaceDefinition(compiled([input('note')]), {});
    surface.replaceDefinition(compiled([LINES]), {});

    expect(surface.data()).toEqual({ lines: [{ name: 'a' }, { name: 'b' }] });
  });

  it('does not keep the default value of a removed input, because the server never had it', () => {
    const { surface } = openSurface([input('name'), input('kind', { defaultValue: 'x' })], {
      data: { name: 'Ada' },
    });
    expect(surface.data()).toEqual({ name: 'Ada', kind: 'x' });

    surface.replaceDefinition(compiled([input('name')]), {});

    expect(surface.data()).toEqual({ name: 'Ada' });
  });

  it('does not keep the default value of a removed column', () => {
    const list = (...more: Json[]) => repeater('list', [input('list.items.name'), ...more]);
    const { surface } = openSurface([list(input('list.items.kind', { defaultValue: 'x' }))], {
      data: { list: [{ id: 1, name: 'Ada' }] },
    });
    expect(surface.data()).toEqual({ list: [{ id: 1, name: 'Ada', kind: 'x' }] });

    surface.replaceDefinition(compiled([list()]), {});

    expect(surface.data()).toEqual({ list: [{ id: 1, name: 'Ada' }] });
  });

  it('does not keep a default value that a save did not send', () => {
    const { surface, form } = openSurface([input('name'), input('kind', { defaultValue: 'x' })]);
    surface.fill({ name: 'Ada' });
    form.type('name', 'Grace');
    surface.markSaved({ name: 'Grace' });

    surface.replaceDefinition(compiled([input('name')], true), {});

    expect(surface.data()).toEqual({ name: 'Grace' });
  });

  it('gives an input at the place of a removed group the value of the record', () => {
    const { surface } = openSurface([input('address.city')]);
    surface.fill({ address: { city: 'Paris', zip: '1' } });

    surface.replaceDefinition(compiled([input('address')], true), {});

    expect(surface.data()).toEqual({ address: { city: 'Paris', zip: '1' } });
    expect(surface.hasUnsavedChanges()).toBe(false);
  });

  it.each([false, true])(
    'counts an input at the place of a removed group as not changed, with an error view: %s',
    (hasError) => {
      const { surface, form } = openSurface([input('address.city')], {
        data: { address: { city: 'Paris' } },
      });
      form.type('address.city', 'Rome');
      if (hasError) {
        surface.setHostError({ status: 'errored', message: 'Offline', code: 2000 });
      }

      surface.replaceDefinition(compiled([input('address')]), {});
      surface.settle();
      surface.setHostError(null);
      surface.settle();

      expect(surface.hasUnsavedChanges()).toBe(false);
    },
  );

  const MOMENT = '2026-01-01T09:00:00Z';
  const picker = (path: string) => input(path, { type: 'dateTimePicker' });
  const rowsWith = (widget: Json) => repeater('visits', [{ ...widget, uid: 'at' }]);
  it.each<[string, Json[], Json[], Json]>([
    ['another type', [picker('at')], [input('at')], { at: MOMENT }],
    ['the type of a date with a time', [input('at')], [picker('at')], { at: MOMENT }],
    ['no input any more', [picker('at')], [input('name')], { at: MOMENT, name: null }],
    [
      'another type in each row',
      [rowsWith(picker('visits.items.at'))],
      [rowsWith(input('visits.items.at'))],
      { visits: [{ at: MOMENT }, { at: null }] },
    ],
  ])('sends the same moment for %s of an input', (_what, before, after, sent) => {
    const { visits, at } = sent;
    const { surface } = openSurface(before, { data: visits === undefined ? { at } : { visits } });
    const first = surface.data();
    expect(first).toEqual(visits === undefined ? { at } : { visits });

    surface.replaceDefinition(compiled(after), {});

    expect(surface.data()).toEqual(sent);
    expect(surface.hasUnsavedChanges()).toBe(false);
  });

  describe('for a typed time with more digits than an input shows', () => {
    const TYPED = '2026-02-02T09:00:00.750Z';
    const rows = [
      { id: 1, at: '2026-01-01T09:00:00.250Z' },
      { id: 2, at: '2026-03-01T09:00:00.500Z' },
    ];

    it('sends the typed moment, and not the one of the record', () => {
      const { surface, form } = openSurface([input('at')], { data: { at: MOMENT } });
      form.type('at', TYPED);

      surface.replaceDefinition(compiled([picker('at')]), {});

      expect(surface.data()).toEqual({ at: TYPED });
    });

    it.each([false, true])(
      'sends the moment of its own row after a removed row, with a removed column: %s',
      (isRemoved) => {
        const { surface, form } = openSurface([rowsWith(input('visits.items.at'))]);
        surface.fill({ visits: rows });
        form.removeRow('visits', 0);

        const name = input('visits.items.name');
        const pickers = compiled([rowsWith(picker('visits.items.at'))], true);
        surface.replaceDefinition(isRemoved ? compiled([rowsWith(name)], true) : pickers, {});
        surface.replaceDefinition(pickers, {});

        expect(surface.data()).toMatchObject({ visits: [rows[1]] });
      },
    );

    it.each<[string, Json, Json]>([
      ['the type of a date with a time', input('at'), picker('at')],
      ['another type', picker('at'), input('at')],
    ])('sends the moments that the form gets while %s waits', (_what, before, after) => {
      const changes: ((surface: OpenForm) => void)[] = [
        (surface) => surface.fill({ at: TYPED }),
        (surface) => surface.setData({ at: TYPED }),
        (surface) => {
          surface.clear();
          surface.fill({ at: TYPED });
        },
      ];
      for (const change of changes) {
        const { surface } = openSurface([before], { data: { at: MOMENT } });

        replaceDuringError(surface, compiled([after]), () => {
          expect(surface.data()).toEqual({ at: MOMENT });
          change(surface);
          expect(surface.data()).toEqual({ at: TYPED });
        });

        expect(surface.data()).toEqual({ at: TYPED });
      }
    });

    it('counts it as saved when the save ends while the new definition waits', () => {
      const { surface, form } = openSurface([input('at')], { data: { at: MOMENT } });
      form.type('at', TYPED);

      replaceDuringError(surface, compiled([picker('at')]), () => surface.markSaved({ at: TYPED }));

      expect(surface.data()).toEqual({ at: TYPED });
      expect(surface.hasUnsavedChanges()).toBe(false);
    });
  });

  it('keeps the typed time as the input of a new definition that waits writes it', () => {
    const { surface, form } = openSurface([picker('at')], { data: { at: MOMENT } });
    form.type('at', '2026-02-02T10:00:00');
    const { at } = surface.data();

    replaceDuringError(surface, compiled([input('at')]), () => {
      expect(surface.typedText()).toEqual({ at: { value: at } });
    });

    expect(surface.typedText()).toEqual({ at: { value: at } });
  });

  const range = (path: string, type = 'rangePicker') => input(path, { type });
  it.each<[string, Json, Json[], Json[]]>([
    [
      'two dates in place of a range',
      { visit: { start: MOMENT, end: '2026-02-02T09:00:00Z' } },
      [range('visit')],
      [picker('visit.start'), picker('visit.end')],
    ],
    [
      'the rows of a repeater in place of a list of ranges',
      { visits: [{ start: MOMENT, end: '2026-02-02T09:00:00Z' }] },
      [range('visits', 'rangesPicker')],
      [
        repeater('visits', [
          { ...picker('visits.items.start'), uid: 'start' },
          { ...picker('visits.items.end'), uid: 'end' },
        ]),
      ],
    ],
  ])('sends the same moments for %s, and also in the other direction', (_what, data, one, two) => {
    for (const [before, after] of [
      [one, two],
      [two, one],
    ]) {
      const { surface } = openSurface(before, { data });

      surface.replaceDefinition(compiled(after), {});

      expect(surface.data()).toEqual(data);
      const { store } = openSurface(after, { data }).surface;
      expect(surface.store.getState().data).toEqual(store.getState().data);
    }
  });

  it('gives the inputs the text that their new type writes', () => {
    const { surface } = openSurface([input('at')], { data: { at: MOMENT } });
    const textOfPicker = openSurface([picker('at')], { data: { at: MOMENT } });
    const valueOf = ({ store }: typeof surface) => store.getState().data;
    expect(valueOf(textOfPicker.surface)).not.toEqual({ at: MOMENT });

    surface.replaceDefinition(compiled([picker('at')]), {});
    expect(valueOf(surface)).toEqual(valueOf(textOfPicker.surface));

    surface.replaceDefinition(compiled([input('at')]), {});
    expect(valueOf(surface)).toEqual({ at: MOMENT });
  });

  it('counts the default value of an input as no text of the user', () => {
    const kind = input('kind', { defaultValue: 'x' });
    const { surface } = openSurface([input('name'), kind], { data: { name: 'Ada' } });

    surface.replaceDefinition(compiled([input('name'), kind, input('note')]), {});

    expect(surface.data()).toEqual({ name: 'Ada', kind: 'x', note: null });
    expect(surface.typedPaths()).toEqual([]);
  });

  it('counts the text that the user types while the new definition waits', () => {
    const { surface, form } = openSurface([input('name')], { data: { name: 'Ada' } });
    surface.setHostError({ status: 'errored', message: 'Offline', code: 2000 });
    surface.replaceDefinition(compiled([input('name'), input('note')]), {});
    form.type('name', 'Grace');

    surface.setHostError(null);
    surface.settle();

    expect(surface.data()).toEqual({ name: 'Grace', note: null });
    expect(surface.typedPaths()).toEqual(['name']);
  });

  it('counts the text as saved when the save ends while the new definition waits', () => {
    const { surface, form } = openSurface([input('name')], { data: { name: 'Ada' } });
    form.type('name', 'Grace');
    surface.setHostError({ status: 'errored', message: 'Offline', code: 2000 });
    surface.replaceDefinition(compiled([input('name'), input('note')]), {});
    surface.markSaved({ name: 'Grace' });

    surface.setHostError(null);
    surface.settle();

    expect(surface.typedPaths()).toEqual([]);
    form.type('name', 'Ada');
    expect(surface.typedPaths()).toEqual(['name']);
  });

  it('gives a removed input the value of the record when a step writes while it waits', () => {
    const { surface, form } = openSurface(
      [input('name'), input('address.city'), input('kind', { defaultValue: 'x' }), input('note')],
      { data: { name: 'Ada', note: 'Call' } },
    );
    form.type('name', 'Grace');
    form.type('address.city', 'Paris');

    replaceDuringError(surface, compiled([input('note')]), () =>
      surface.setData({ note: 'Later' }),
    );

    expect(surface.data()).toEqual({ name: 'Ada', note: 'Later' });
  });

  describe('that waits for a value within the limits of an expression', () => {
    // An expression that builds more than 10,000,000 characters stops the computation of the form.
    const TOO_LONG = 'a'.repeat(6_000_000);
    const STATES = { isLong: '($form.name + $form.name).length > 5' };
    const next = [input('name'), LINES, input('note')];
    const rowsFrom = (...ids: number[]) => ids.map((id) => ({ id, name: `row ${id}` }));

    function openTooLong() {
      const { surface, form } = openSurface([input('name'), LINES], {
        data: { name: TOO_LONG, lines: rowsFrom(1, 2, 3) },
      });
      const row = surface.rows.follow(eventRow(2), 'owner');
      surface.replaceDefinition(compiled(next, false, STATES), {});
      surface.settle();
      expect(surface.health()).toMatchObject({ code: 50 });
      return { surface, form, row };
    }

    it('counts the value of the step that ends the error as not saved', () => {
      const { surface } = openTooLong();

      surface.setData({ name: 'Ada' });
      surface.settle();

      expect(surface.health()).toEqual({ status: 'ok' });
      expect(surface.typedPaths()).toEqual(['name']);
    });

    it('counts the text that ends the error as text of the user', () => {
      const { surface, form } = openTooLong();

      form.type('name', 'Ada');
      surface.settle();

      expect(surface.data()).toMatchObject({ name: 'Ada', note: null });
      expect(surface.typedPaths()).toEqual(['name']);
    });

    it('follows a row one time when a record with other rows ends the error', () => {
      const { surface, row } = openTooLong();

      surface.fill({ name: 'Ada', lines: rowsFrom(2, 3, 4) });
      surface.settle();

      expect(row.now()).toEqual(eventRow(1));
    });
  });

  it('has the right start values when the browser extension of `devTools` throws', () => {
    const send = vi.fn();
    const connection = { init: () => undefined, subscribe: () => undefined, send };
    vi.stubGlobal('window', { __REDUX_DEVTOOLS_EXTENSION__: { connect: () => connection } });
    const { surface, form } = openSurface([input('name'), input('at')], {
      data: { name: 'Ada', at: MOMENT },
      options: { devTools: true } as Json,
    });
    form.type('name', 'Grace');
    send.mockImplementation(({ type }: Json) => {
      if (type === 'SET_DATA') {
        throw new Error('The extension is gone.');
      }
    });

    expect(() =>
      surface.replaceDefinition(compiled([input('name'), picker('at')]), {}),
    ).toThrowError('The extension is gone.');

    send.mockReset();
    expect(surface.typedPaths()).toEqual(['name']);
  });

  it('computes the form one time, with the new values of the names', () => {
    const { surface, form, changeCount } = openSurface([text('a', '{{ $route.id }}')], {
      data: {},
      values: { route: { id: 1 } },
    });
    const before = changeCount();
    const states: unknown[] = [];
    surface.store.state$.subscribe(() => states.push(form.widget('a')?.props.value));
    states.length = 0;

    surface.replaceDefinition(compiled([text('a', 'New {{ $route.id }}')]), { route: { id: 2 } });

    expect(form.widget('a').props.value).toBe('New 2');
    expect(states).not.toContain('New 1');
    expect(changeCount()).toBe(before + 1);
  });

  it('keeps a prop that a step wrote until the document changes this prop', () => {
    const { surface, form } = openSurface([text('a', 'One'), text('b', 'Two')], { data: {} });
    surface.setProp('a', 'value', 'Step');

    surface.replaceDefinition(compiled([text('a', 'One', { size: 6 }), text('b', 'Two')]), {});
    expect(form.widget('a').props.value).toBe('Step');

    surface.replaceDefinition(compiled([text('a', 'Three'), text('b', 'Two')]), {});
    expect(form.widget('a').props.value).toBe('Three');
  });

  it('follows a row whose list stays, and ends one whose list is gone', () => {
    const { surface } = openSurface([LINES], { data: { lines: [{ name: 'a' }, { name: 'b' }] } });
    const row = surface.rows.follow(eventRow(1), 'owner');

    surface.replaceDefinition(compiled([input('note'), LINES]), {});
    expect(row.now()).toEqual(eventRow(1));

    surface.replaceDefinition(compiled([input('note')]), {});
    expect(isGoneRow(row.now())).toBe(true);
    // The same list later is a new one for the run.
    surface.replaceDefinition(compiled([LINES]), {});
    expect(isGoneRow(row.now())).toBe(true);
    surface.replaceDefinition(compiled([LINES, input('note')]), {});
    expect(isGoneRow(row.now())).toBe(true);
  });

  it('follows no row of a later list with the same path', () => {
    const { surface } = openSurface([LINES], { data: { lines: [{ name: 'a' }] } });
    const old = surface.rows.follow(eventRow(0), 'owner');
    surface.replaceDefinition(compiled([input('note')]), {});
    surface.replaceDefinition(compiled([LINES]), {});

    const later = surface.rows.follow(eventRow(0), 'owner');

    expect(later.now()).toEqual(eventRow(0));
    expect(later.key).not.toBe(old.key);
    expect(old.now()).toEqual({
      index: Number.MAX_SAFE_INTEGER,
      indexes: [Number.MAX_SAFE_INTEGER],
      path: `lines.${Number.MAX_SAFE_INTEGER}`,
    });
  });

  it('ends only the inner row when the definition removes the inner repeater', () => {
    const orders = (...columns: Json[]) =>
      repeater('orders', [input('orders.items.name', { uid: 'order' }), ...columns]);
    const parts = repeater('orders.items.parts', [input('orders.items.parts.items.name')]);
    const { surface } = openSurface([orders(parts)], {
      data: { orders: [{ name: 'a' }, { name: 'b', parts: [{ name: 'c' }] }] },
    });
    const path = 'orders.1.parts.0';
    const inner = surface.rows.follow({ index: 0, indexes: [1, 0], path }, 'owner');
    const outer = surface.rows.follow({ index: 1, indexes: [1], path: 'orders.1' }, 'owner');

    surface.replaceDefinition(compiled([orders()]), {});

    expect(isGoneRow(inner.now())).toBe(true);
    expect(inner.now().path).toBe(`orders.1.parts.${Number.MAX_SAFE_INTEGER}`);
    expect(outer.now()).toEqual({ index: 1, indexes: [1], path: 'orders.1' });
  });

  it.each<[string, Json, boolean]>([
    ['another type', button('first'), true],
    ['another path', input('other', { uid: 'first' }), true],
    ['another label', input('name', { uid: 'first', label: 'Name' }), false],
  ])('gives the event `load` of a widget with %s: %s', (_what, widget, isFirst) => {
    // The name of the second one starts with the name of the first one.
    const second = text('firstRow', 'Rows');
    const { surface } = openSurface([input('name', { uid: 'first' }), second], { data: {} });
    expect(surface.isFirstLoadEvent('firstRow')).toBe(true);
    expect(surface.isFirstLoadEvent('first')).toBe(true);
    expect(surface.isFirstLoadEvent('first')).toBe(false);

    surface.replaceDefinition(compiled([widget, second]), {});

    expect(surface.isFirstLoadEvent('first')).toBe(isFirst);
    expect(surface.isFirstLoadEvent('firstRow')).toBe(false);
  });

  it('gives the event `load` for each row of a repeater with another widget', () => {
    const { surface } = openSurface([LINES], { data: { lines: [{ name: 'a' }] } });
    expect(surface.isFirstLoadEvent('line[0]')).toBe(true);

    const other = repeater('lines', [
      input('lines.items.name', { uid: 'line', type: 'numberinput' }),
    ]);
    surface.replaceDefinition(compiled([other]), {});

    expect(surface.isFirstLoadEvent('line[0]')).toBe(true);
  });

  it('gives the issue of a widget again only when the definition changes this widget', () => {
    const wrong = (uid: string, keys: Json = {}) => text(uid, '{{ $fn.none($form.name) }}', keys);
    const { surface, issues } = openSurface([wrong('a'), wrong('b')], { data: { name: 'Ada' } });
    surface.settle();
    const uids = () => issues.map(({ uid }) => uid);
    expect(uids()).toEqual(['a', 'b']);

    surface.replaceDefinition(compiled([wrong('a'), wrong('b', { label: 'B' })]), {});
    surface.settle();

    expect(uids()).toEqual(['a', 'b', 'b']);
  });

  it('gives a later row the prop of the document when the definition changes this prop', () => {
    const rowText = (value: string, keys: Json = {}) =>
      repeater('lines', [input('lines.items.name', { uid: 'line' }), text('hint', value, keys)]);
    const { surface, form } = openSurface([rowText('One')], { data: { lines: [{ name: 'a' }] } });
    const hints = () =>
      form
        .uids()
        .filter((uid) => uid.startsWith('hint'))
        .map((uid) => form.widget(uid).props.value);
    surface.setProp('hint', 'value', 'Step');

    surface.replaceDefinition(compiled([input('note'), rowText('One')]), {});
    form.addRow('lines');
    surface.settle();
    expect(hints()).toEqual(['Step', 'Step']);

    surface.replaceDefinition(compiled([rowText('One', { label: 'Hint' })]), {});
    form.addRow('lines');
    surface.settle();
    expect(hints()).toEqual(['Step', 'Step', 'Step']);

    surface.replaceDefinition(compiled([rowText('Two')]), {});
    form.addRow('lines');
    surface.settle();
    expect(hints()).toEqual(['Two', 'Two', 'Two', 'Two']);
  });

  it('shows the error view while the new repeater makes too many widgets, and keeps the data', () => {
    const lines = Array.from({ length: MOST_WIDGETS / 4 }, (_item, index) => ({
      name: `${index}`,
    }));
    const small = [input('note'), LINES];
    const { surface, form, issues, changeCount } = openSurface(small, {
      data: { lines, note: 'x' },
    });
    expect(surface.health().status).toBe('ok');
    form.type('note', 'typed');
    const changesBefore = changeCount();

    const large = repeater('lines', [
      input('lines.items.name', { uid: 'line' }),
      ...['p', 'q', 'r'].map((uid) => text(uid, uid)),
    ]);
    expect(surface.replaceDefinition(compiled([input('note'), large]), {})).toBe(false);

    expect(surface.health().code).toBe(tooManyRowsHealthCode);
    // With the error in the store, the form computes no row.
    expect(surface.store.getState().formHealth.status).toBe('errored');
    expect(surface.data()).toMatchObject({ note: 'typed' });
    expect(changeCount()).toBeGreaterThan(changesBefore);
    expect(issues.map(({ code }) => code)).toEqual(['VALUE_TOO_LARGE']);

    surface.setHostError(OFFLINE);
    surface.replaceDefinition(compiled([large, input('note'), input('more')]), {});
    expect(surface.store.getState().formHealth).toMatchObject({ code: OFFLINE.code });
    surface.setHostError(null);
    expect(surface.store.getState().formHealth.status).toBe('errored');

    surface.replaceDefinition(compiled(small), {});

    expect(surface.health().status).toBe('ok');
    expect(surface.data()).toMatchObject({ note: 'typed' });
    expect(surface.typedPaths()).toEqual(['note']);
  });

  it('starts again when the first data was too large for the old definition', () => {
    const lines = Array.from({ length: MOST_WIDGETS }, () => ({ name: 'a' }));
    const large = repeater('lines', [input('lines.items.name', { uid: 'line' }), text('p', 'p')]);
    const { surface } = openSurface([large, input('note')], { data: { lines, note: 'x' } });
    expect(surface.health().status).toBe('errored');

    expect(surface.replaceDefinition(compiled([input('note')]), {})).toBe(true);

    expect(surface.health().status).toBe('ok');
    expect(surface.data()).toMatchObject({ note: 'x' });
  });

  it.each<[string, Json, string]>([
    ['another type', { type: 'table', props: { value: 'One' } }, 'One'],
    ['another part of the prop', { props: { value: 'One', 'value.more': 'x' } }, 'One'],
    ['another prop', { props: { value: 'One', valueText: 'x' } }, 'Step'],
  ])('keeps the prop of a step for a later row or not: %s', (_what, keys, expected) => {
    const lines = (more: Json = {}) =>
      repeater('lines', [
        input('lines.items.name', { uid: 'line' }),
        { ...text('hint', 'One'), ...more },
      ]);
    const { surface, form } = openSurface([lines()], { data: { lines: [] } });
    surface.setProp('hint', 'value', 'Step');

    surface.replaceDefinition(compiled([lines(keys)]), {});
    surface.replaceDefinition(compiled([lines()]), {});
    form.addRow('lines');
    surface.settle();

    expect(form.widget('hint[0]').props.value).toBe(expected);
  });

  it('names the kept text that waits for its data', () => {
    const body = [input('name'), input('note')];
    const earlier = openSurface(body, { data: { name: 'Ada', note: 'x' } });
    earlier.form.type('name', 'Grace');
    const { surface } = openSurface(body, { typedText: earlier.surface.typedText() });

    expect(surface.typedPaths()).toEqual(['name']);

    surface.fill({ name: 'Ada', note: 'x' });

    expect(surface.typedPaths()).toEqual(['name']);
    expect(surface.data()).toEqual({ name: 'Grace', note: 'x' });
  });

  it('keeps the lock of a draft, and the first data ends it', () => {
    const { surface, form } = openSurface([input('name')]);

    surface.replaceDefinition(compiled([input('name', { label: 'Name' })], true), {});
    expect(form.widget('name')).toMatchObject({ label: 'Name', readonly: true });

    surface.fill({ name: 'Ada' });
    expect(form.widget('name').readonly).not.toBe(true);
    expect(surface.data()).toEqual({ name: 'Ada' });
  });

  it('has no value of a hidden input during an error of the host', () => {
    const hidden = input('more', { include: { when: "$form.name === 'more'" } });
    const { surface } = openSurface([input('name'), hidden], { data: { name: 'Ada', more: 'x' } });
    expect(surface.data()).toEqual({ name: 'Ada' });

    surface.setHostError(OFFLINE);
    expect(surface.data()).toEqual({ name: 'Ada' });

    surface.replaceDefinition(compiled([input('name'), hidden, input('note')]), {});

    expect(surface.data()).toEqual({ name: 'Ada', note: null });
  });

  it('waits for the end of an error of the host, and then has the typed text', () => {
    const { surface, form } = openSurface([input('name')], { data: { name: 'Ada' } });
    form.type('name', 'Grace');
    surface.setHostError({ status: 'errored', message: 'Offline', code: 2000 });

    surface.replaceDefinition(compiled([input('name'), input('note', { defaultValue: 'n' })]), {});
    surface.setHostError(null);

    expect(form.widget('note')).toBeDefined();
    expect(surface.data()).toEqual({ name: 'Grace', note: 'n' });
    expect(surface.typedPaths()).toEqual(['name']);
  });

  it('does the second load of the code of the widgets for a new definition', () => {
    const { surface, form } = openSurface([button('a')], { data: {} });
    form.failToLoad('button');
    expect(surface.health()).toMatchObject({ status: 'errored' });

    surface.replaceDefinition(compiled([text('a', 'No button')]), {});

    expect(surface.health()).toEqual({ status: 'ok' });
  });
});

describe('a value that is secret', () => {
  const secret = (path: string, uid = path) =>
    input(path, { uid, props: { autocomplete: 'one-time-code' } });

  it.each<[string, Json[], Json[], Json]>([
    ['a plain input', [secret('code')], [input('code')], { code: '1234' }],
    ['a plain input with another name', [secret('code', 'a')], [input('code')], { code: '1234' }],
    [
      'the plain inputs with each other name',
      [secret('code', 'a'), input('other', { uid: 'b' })],
      [input('code', { uid: 'b' }), input('other', { uid: 'a' })],
      { code: '1234' },
    ],
    [
      'an input of the complete object',
      [secret('card.code'), input('card', { uid: 'all' })],
      [input('card', { uid: 'all' })],
      { card: { code: '1234' } },
    ],
  ])('stays secret when the new definition has %s at its place', (_what, before, after, typed) => {
    const { surface, form } = openSurface([...before, input('name')]);
    surface.fill({});
    const [uid] = before.map((widget) => widget.uid);
    form.type(uid, '1234');
    form.type('name', 'Ada');
    expect(surface.data()).toMatchObject(typed);

    surface.replaceDefinition(compiled([...after, input('name')], true), {});

    expect(surface.data()).toMatchObject(typed);
    expect(surface.typedText()).toEqual({ name: { value: 'Ada' } });

    // Also after one more definition, which has no secret input before it.
    surface.replaceDefinition(compiled([...after, input('name'), input('note')], true), {});
    expect(surface.typedText()).toEqual({ name: { value: 'Ada' } });
  });

  it('goes away when inputs for its parts come in its place', () => {
    const { surface, form } = openSurface([secret('card')]);
    surface.fill({});
    form.type('card', { code: '1234', owner: { name: 'Ada' } });

    const parts = [input('card.code'), input('card.owner.name')];
    surface.replaceDefinition(compiled(parts, true), {});

    expect(surface.data()).toEqual({ card: { code: null, owner: { name: null } } });
    expect(JSON.stringify(surface.typedText() ?? {})).not.toMatch('1234|Ada');
  });

  it('does not make the text at another place secret', () => {
    const { surface, form } = openSurface([secret('code', 'a')]);
    surface.fill({});

    surface.replaceDefinition(compiled([input('note', { uid: 'a' })], true), {});
    form.type('a', 'Milk');

    expect(surface.typedText()).toEqual({ note: { value: 'Milk' } });
  });

  const users = (...more: Json[]) =>
    repeater('users', [input('users.items.name', { uid: 'name' }), ...more]);

  it('goes away with its column, and no later input shows it', () => {
    const { surface, form } = openSurface([users(secret('users.items.code', 'code'))]);
    surface.fill({ users: [{ id: 1, name: 'a', code: '12' }] });
    form.type('code[0]', '1234');
    surface.markSaved(surface.data());

    surface.replaceDefinition(compiled([users()], true), {});
    form.type('name[0]', 'b');

    expect(surface.data()).toEqual({ users: [{ id: 1, name: 'b' }] });
    expect(surface.typedText()).toMatchObject({ users: { value: [{ id: 1, name: 'b' }] } });

    surface.replaceDefinition(compiled([users(input('users.items.code'))], true), {});
    expect(surface.data()).toEqual({ users: [{ id: 1, name: 'b', code: null }] });
  });

  it.each<[string, Json]>([
    ['the user saved', { code: null }],
    ['the server sent', { code: '1234' }],
  ])('does not come back in a plain input when %s it before', (_what, record) => {
    const { surface, form } = openSurface([secret('code'), input('note')]);
    surface.fill(record);
    form.type('code', '1234');
    surface.markSaved(surface.data());

    surface.replaceDefinition(compiled([input('note')], true), {});
    expect(surface.data()).toEqual({ note: null });

    surface.replaceDefinition(compiled([input('note'), input('code')], true), {});
    expect(surface.data()).toEqual({ note: null, code: null });
  });

  it('stays secret in an input of the complete list', () => {
    const list = repeater('users', [secret('users.items.code', 'code')], { uid: 'list' });
    const { surface, form } = openSurface([list]);
    surface.fill({ users: [{ id: 1, code: '1234' }] });

    surface.replaceDefinition(compiled([input('users', { uid: 'list', type: 'tags' })], true), {});
    form.type('list', [...(surface.data()['users'] as Json[]), 'a']);

    expect(surface.data()).toEqual({ users: [{ id: 1, code: '1234' }, 'a'] });
    expect(surface.typedPaths()).toEqual(['users']);
    expect(surface.typedText()).toEqual({});
  });

  it('does not come back when the first one of two definitions that wait has no input for it', () => {
    const { surface, form } = openSurface([secret('code'), input('note')]);
    surface.fill({ code: '12' });
    form.type('code', '1234');

    replaceDuringError(surface, compiled([input('note')], true), () => {
      surface.replaceDefinition(compiled([input('note'), input('code')], true), {});
    });

    expect(surface.data()).toEqual({ note: null, code: null });
    expect(surface.typedText()).toEqual({});
  });

  it.each<[string, Json[], Json[], string]>([
    [
      'the row of a repeater, also with an input at the index',
      [secret('cards.0.number', 'first')],
      [
        input('cards.0.name', { uid: 'name' }),
        repeater('cards', [input('cards.items.number', { uid: 'row' })]),
      ],
      'row[0]',
    ],
    [
      'an input at the index',
      [
        repeater('cards', [secret('cards.items.number', 'row')]),
        input('cards.0.number', { uid: 'first' }),
      ],
      [input('cards.0.number', { uid: 'first' })],
      'first',
    ],
  ])('stays secret in %s', (_what, before, after, uid) => {
    const { surface, form } = openSurface(before);
    surface.fill({ cards: [{ id: 1, number: '12' }] });

    surface.replaceDefinition(compiled(after, true), {});
    expect(surface.data()).toMatchObject({ cards: [{ number: '12' }] });
    form.type(uid, '1234');

    expect(surface.typedPaths()).toEqual(['cards.0.number']);
    expect(JSON.stringify(surface.typedText())).not.toContain('1234');
  });

  it('stays secret in each row', () => {
    const rows = (widget: Json) => repeater('users', [widget, input('users.items.name')]);
    const { surface, form } = openSurface([rows(secret('users.items.code', 'code'))]);
    surface.fill({ users: [{ id: 1, name: 'a' }] });
    form.type('code[0]', '1234');

    surface.replaceDefinition(compiled([rows(input('users.items.code'))], true), {});

    expect(surface.data()).toMatchObject({ users: [{ code: '1234' }] });
    expect(JSON.stringify(surface.typedText())).not.toContain('1234');
  });
});
