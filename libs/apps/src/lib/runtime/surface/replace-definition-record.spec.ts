import { describe, expect, it } from 'vitest';
import type { AppDocument } from '../../format/app-document.js';
import { nameWidgets } from '../../operations/name-widgets.js';
import { type CompiledSurface, compileSurface } from '../compile/compile-surface.js';
import { openSurface } from '../testing/open-surface.js';
import { CATALOG } from '../testing/spec-catalog.js';
import { input, type Json, repeater } from '../testing/widgets.js';
import { isGoneRow } from './followed-rows.js';
import { localTimeOf } from './local-time.js';
import type { OpenForm } from './surface.js';

// Each input that only one of two definitions has gets the value of the record, which is the data
// that the page got or that a save sent.

function compiled(...body: Json[]): CompiledSurface {
  const document = nameWidgets({ pages: { page: { body } } } as unknown as AppDocument);
  return compileSurface({ states: {}, body: document.pages['page'].body }, CATALOG, true);
}

/** Shows an error of the host during `change`, so a definition that comes then waits. */
function duringError(surface: OpenForm, change: () => void): void {
  surface.setHostError({ status: 'errored', message: 'Offline', code: 2000 });
  change();
  // The runtime calls it after each change.
  surface.settle();
  surface.setHostError(null);
  surface.settle();
}

/** Saves only some values, as a request with `$event.data.<path>`. */
function save(surface: OpenForm, ...paths: string[]): void {
  surface.markSaved(surface.sentData(surface.data(), { values: paths, lists: [] }, {}));
}

const secret = (path: string, uid = path) =>
  input(path, { uid, props: { autocomplete: 'one-time-code' } });
const picker = (path: string, uid = path) => input(path, { uid, type: 'dateTimePicker' });
const lines = (...columns: Json[]) =>
  repeater('lines', [input('lines.items.name', { uid: 'name' }), ...columns], { uid: 'lines' });
const price = input('lines.items.price', { uid: 'price' });
const kind = input('lines.items.kind', { uid: 'kind', defaultValue: 'x' });
const note = input('note');

describe('the rows of a list after a new definition', () => {
  it.each<[string, Json, (type: (price: number) => void) => void, Json]>([
    ['the typed text', price, (type) => type(15), { price: 10 }],
    ['the `defaultValue`', kind, () => undefined, {}],
  ])(
    'do not keep %s of a removed column, also with a new row',
    (_what, column, change, recordValue) => {
      const { surface, form } = openSurface([lines(column)]);
      surface.fill({ lines: [{ id: 1, name: 'a', ...recordValue }] });
      change((value) => form.type('price[0]', value));
      form.addRow('lines');

      surface.replaceDefinition(compiled(lines()), {});

      const newRow = { name: null };
      expect(surface.data()).toEqual({ lines: [{ id: 1, name: 'a', ...recordValue }, newRow] });
    },
  );

  it('get the `defaultValue` of a column that comes back, also the new row', () => {
    const { surface, form } = openSurface([lines(kind)]);
    surface.fill({ lines: [{ id: 1, name: 'a' }] });
    form.addRow('lines');

    surface.replaceDefinition(compiled(lines()), {});
    surface.replaceDefinition(compiled(lines(kind)), {});

    expect(surface.data()).toEqual({
      lines: [
        { id: 1, name: 'a', kind: 'x' },
        { name: null, kind: 'x' },
      ],
    });
  });

  it('keep the value of a removed column when a column with a `defaultValue` comes', () => {
    const { surface } = openSurface([lines(price)]);
    surface.fill({ lines: [{ name: 'a', price: 10 }] });

    surface.replaceDefinition(compiled(lines(kind)), {});

    expect(surface.data()).toEqual({ lines: [{ name: 'a', price: 10, kind: 'x' }] });
  });

  it('are the ones of a `defaultValue` when a save sent one of them', () => {
    const list = { ...lines(), defaultValue: [{ name: 'a' }, { name: 'b' }] };
    const { surface, form } = openSurface([list, note]);
    surface.fill({});
    form.type('name[1]', 'c');
    save(surface, 'lines.1.name');

    surface.replaceDefinition(compiled(note), {});

    expect(surface.data()).toEqual({ lines: [{ name: 'a' }, { name: 'c' }], note: null });
  });

  it('are not unsaved when the user takes a new row away again', () => {
    const { surface, form } = openSurface([lines(secret('lines.items.code'))]);
    surface.fill({ lines: [{ id: 1, name: 'a', code: '1234' }] });
    form.addRow('lines');

    surface.replaceDefinition(compiled(lines()), {});
    form.removeRow('lines', 1);

    expect(surface.hasUnsavedChanges()).toBe(false);
  });

  it('are the ones of the record for a list that the user emptied', () => {
    const { surface, form } = openSurface([input('lines', { type: 'tags' }), note]);
    surface.fill({ lines: ['a', 'b'], note: 'n' });
    form.type('lines', null);
    expect(surface.data()).toEqual({ lines: null, note: 'n' });

    surface.replaceDefinition(compiled(note), {});

    expect(surface.data()).toEqual({ lines: ['a', 'b'], note: 'n' });
  });

  it('are none after a save of a list with no value', () => {
    const { surface, form } = openSurface([lines(), note]);
    surface.fill({ note: 'n' });
    form.type('note', 'typed');
    surface.markSaved(surface.data());

    surface.replaceDefinition(compiled(input('lines', { type: 'tags' }), note), {});

    expect(surface.data()).toEqual({ lines: null, note: 'typed' });
    expect(surface.hasUnsavedChanges()).toBe(false);
  });

  it('are followed after another type of a date in each row, also with no `id`', () => {
    const { surface } = openSurface([lines(picker('lines.items.at'))]);
    surface.fill({
      lines: [
        { name: 'a', at: '2026-01-01T09:00:00Z' },
        { name: 'b', at: '2026-01-02T09:00:00Z' },
      ],
    });
    const second = { index: 1, indexes: [1], path: 'lines.1' };
    const row = surface.rows.follow(second, 'owner');

    surface.replaceDefinition(compiled(lines(input('lines.items.at'))), {});

    expect(row.now()).toEqual(second);
  });

  it('stay with no value of a removed row of the record, also with no `id`', () => {
    const { surface, form } = openSurface([lines()]);
    surface.fill({ lines: [{ name: 'a' }, { name: 'b' }] });
    form.removeRow('lines', 1);
    form.addRow('lines');
    form.addRow('lines');
    const row = surface.rows.follow({ index: 1, indexes: [1], path: 'lines.1' }, 'owner');

    surface.replaceDefinition(compiled(repeater('lines', [price], { uid: 'lines' })), {});

    expect(JSON.stringify(surface.data())).not.toContain('"b"');
    expect(row.now()).toMatchObject({ index: 1 });
  });

  it('do not keep a removed column when the record has no rows', () => {
    const { surface, form } = openSurface([lines(price)]);
    surface.fill({ lines: [] });
    form.addRow('lines');
    form.type('price[0]', 15);

    surface.replaceDefinition(compiled(lines()), {});

    expect(surface.data()).toEqual({ lines: [{ name: null }] });
  });

  it('do not keep the empty object of a removed column in a new row', () => {
    const { surface, form } = openSurface([lines(input('lines.items.size.width'))]);
    surface.fill({ lines: null });
    form.addRow('lines');

    surface.replaceDefinition(compiled(lines()), {});

    expect(surface.data()).toEqual({ lines: [{ name: null }] });
  });

  it.each<[string, Json, string | null]>([
    ['another `defaultValue`', input('lines.items.kind', { uid: 'kind', defaultValue: 'y' }), 'y'],
    ['no `defaultValue` any more', input('lines.items.kind', { uid: 'kind' }), null],
  ])('have no old `defaultValue` after %s, also beside a new row', (_what, column, value) => {
    const { surface, form } = openSurface([lines(kind)]);
    surface.fill({ lines: [{ id: 1, name: 'a' }] });
    form.addRow('lines');

    surface.replaceDefinition(compiled(lines(column)), {});

    expect(surface.data()).toEqual({
      lines: [
        { id: 1, name: 'a', kind: value },
        { name: null, kind: value },
      ],
    });
  });

  it.each<[string, Json[]]>([
    ['another `defaultValue`', [lines(input('lines.items.kind', { defaultValue: 'y' }))]],
    ['no `defaultValue`', [lines(input('lines.items.kind'))]],
  ])(
    'keep the typed text of an old `defaultValue` that the record does not have, with %s',
    (_what, body) => {
      const { surface, form } = openSurface([lines(kind)]);
      surface.fill({ lines: [{ id: 1, name: 'a', kind: 'a' }] });
      form.type('kind[0]', 'x');

      surface.replaceDefinition(compiled(...body), {});

      expect(surface.data()).toEqual({ lines: [{ id: 1, name: 'a', kind: 'x' }] });
    },
  );

  it('do not get a value again that a step removed', () => {
    const { surface, form } = openSurface([lines(), note]);
    surface.fill({ lines: [{ id: 1, name: 'a', price: 10 }], note: 'n' });
    form.type('lines', [{ id: 1, name: 'a' }]);

    surface.replaceDefinition(compiled(lines(), input('note', { label: 'Note' })), {});

    expect(surface.data()).toEqual({ lines: [{ id: 1, name: 'a' }], note: 'n' });
    expect(surface.hasUnsavedChanges()).toBe(true);
  });

  const first = { id: 1, name: 'a', price: 1 };
  const second = { id: 1, name: 'b', price: 2 };
  it.each<[string, Json[], Json[]]>([
    [
      'the record has one `id` two times',
      [first, second],
      [first, { ...second, price: 9 }, { name: 'c' }],
    ],
    ['the form has one `id` two times', [first], [first, { ...second, price: 9 }]],
    [
      'the record and the form have one row with no `id`',
      [first, { name: 'b', price: 2 }],
      [{ name: 'c', price: 9 }],
    ],
    [
      'the form has rows with no `id`',
      [{ name: 'a', price: 1 }],
      [{ name: 'b', price: 9 }, { name: 'c' }],
    ],
  ])('keep the values of a removed column when %s', (_what, recordRows, rows) => {
    const { surface, form } = openSurface([lines(price)]);
    surface.fill({ lines: recordRows });
    form.type('lines', rows);

    surface.replaceDefinition(compiled(lines()), {});

    expect(surface.data()).toEqual({ lines: rows });
  });

  it('follow their `id` to another place in a new `defaultValue`', () => {
    const list = (...rows: Json[]) =>
      repeater('lines', [input('lines.items.name', { uid: 'name' })], {
        uid: 'lines',
        defaultValue: rows,
      });
    const one = { id: 1, name: 'a' };
    const two = { id: 2, name: 'b' };
    const { surface } = openSurface([list(one, two)]);
    surface.fill({});
    const follow = (index: number) =>
      surface.rows.follow({ index, indexes: [index], path: `lines.${index}` }, 'owner');
    const rows = [follow(0), follow(1)];

    surface.replaceDefinition(compiled(list(two, { id: 3, name: 'c' })), {});

    expect(isGoneRow(rows[0].now())).toBe(true);
    expect(rows[1].now()).toEqual({ index: 0, indexes: [0], path: 'lines.0' });
  });

  it('are followed when they come from a `defaultValue`', () => {
    const list = (label: string) =>
      repeater('lines', [input('lines.items.name', { uid: 'name', label })], {
        uid: 'lines',
        defaultValue: [{ name: 'a' }, { name: 'b' }],
      });
    const { surface } = openSurface([list('Name')]);
    surface.fill({});
    const second = { index: 1, indexes: [1], path: 'lines.1' };
    const row = surface.rows.follow(second, 'owner');

    surface.replaceDefinition(compiled(list('Your name')), {});

    expect(row.now()).toEqual(second);
  });

  it('have the value of the record in a removed column, also with no `id`', () => {
    const { surface, form } = openSurface([lines(price)]);
    surface.fill({ lines: [{ name: 'a', price: 10 }] });
    form.type('price[0]', 15);

    surface.replaceDefinition(compiled(lines()), {});

    expect(surface.data()).toEqual({ lines: [{ name: 'a', price: 10 }] });
    expect(surface.hasUnsavedChanges()).toBe(false);
  });

  it('do not get the `defaultValue` in a column that the user emptied', () => {
    const { surface, form } = openSurface([lines(kind)]);
    surface.fill({ lines: [{ id: 1, name: 'a', kind: 'y' }] });
    form.type('kind[0]', undefined);
    form.addRow('lines');

    surface.replaceDefinition(compiled(lines(kind), note), {});

    expect(surface.data()).toMatchObject({ lines: [{ id: 1, kind: null }, { kind: 'x' }] });
  });

  const list = input('lines', { type: 'tags', uid: 'list' });
  it.each<[string, Json, string, Json]>([
    ['rows in place of one input', list, 'list', lines()],
    ['one input in place of rows', lines(), 'name[0]', list],
    ['one input in place of rows that the user added', lines(), 'lines', list],
  ])('are the ones of the record with %s', (_what, before, uid, after) => {
    const { surface, form } = openSurface([before]);
    surface.fill({ lines: [{ id: 1, name: 'a' }] });
    form.type(uid, uid === 'lines' ? [{ id: 1, name: 'a' }, { name: 'b' }] : 'typed');

    surface.replaceDefinition(compiled(after), {});

    expect(surface.data()).toEqual({ lines: [{ id: 1, name: 'a' }] });
    expect(surface.hasUnsavedChanges()).toBe(false);
  });
});

describe('the dates after a new definition', () => {
  const START = '2026-01-01T09:00:00Z';
  const END = '2026-01-02T09:00:00Z';

  it.each<[string, Json[], Json[]]>([
    [
      'one range in place of two inputs',
      [picker('visit.start'), picker('visit.end')],
      [input('visit', { type: 'rangePicker' })],
    ],
    [
      'two inputs in place of one range',
      [input('visit', { type: 'rangePicker' })],
      [picker('visit.start'), picker('visit.end')],
    ],
  ])('are the same moments with %s, beside another value', (_what, before, after) => {
    const data = { visit: { start: START, end: END, room: 'A' } };
    const { surface } = openSurface(before);
    surface.fill(data);

    surface.replaceDefinition(compiled(...after), {});

    expect(surface.data()).toEqual(data);
    expect(surface.hasUnsavedChanges()).toBe(false);
  });

  // The form shows local times, so only the text of the server has the zone and the milliseconds.
  const EXACT = '2026-01-01T09:00:00.250Z';
  const at = picker('lines.items.at', 'at');

  it('are no change of the user in rows with no `id`, with an input or with none', () => {
    const { surface } = openSurface([lines(at)]);
    surface.fill({ lines: [{ name: 'a', at: EXACT }] });

    for (const body of [lines(), lines(at), lines()]) {
      surface.replaceDefinition(compiled(body), {});

      expect(surface.data()).toEqual({ lines: [{ name: 'a', at: EXACT }] });
      expect(surface.hasUnsavedChanges()).toBe(false);
    }
  });

  it('are the ones of the record in a new column, beside rows that the user changed', () => {
    const { surface, form } = openSurface([lines()]);
    const second = { id: 2, name: 'b', at: EXACT };
    surface.fill({ lines: [{ id: 1, name: 'a', at: START }, second] });
    form.removeRow('lines', 0);

    surface.replaceDefinition(compiled(lines(at)), {});

    expect(surface.data()).toEqual({ lines: [second] });
  });

  it.each<[string, Json[], Json[]]>([
    ['a new input', [], [picker('lines.items.visit.start'), picker('lines.items.visit.end')]],
    ['a new range', [], [input('lines.items.visit', { type: 'rangePicker' })]],
    ['no range any more', [input('lines.items.visit', { type: 'rangePicker' })], []],
  ])('are the same moments with %s in rows that nothing names', (_what, before, after) => {
    const visit = { start: START, end: END };
    const { surface, form } = openSurface([lines(...before)]);
    surface.fill({ lines: [{ name: 'a', visit }] });
    form.addRow('lines');

    surface.replaceDefinition(compiled(lines(...after)), {});

    const { data } = surface.store.getState();
    const isLocal = after.length > 0;
    const shown = isLocal ? { start: localTimeOf(START), end: localTimeOf(END) } : visit;
    expect(data).toMatchObject({ lines: [{ visit: shown }, {}] });
    expect(surface.data()).toMatchObject({ lines: [{ visit }, {}] });
  });

  it('are exact in rows of the record in place of an input that the user emptied', () => {
    const dates = repeater('lines.items.dates', [picker('lines.items.dates.items.at')]);
    const tags = input('lines.items.dates', { uid: 'dates', type: 'tags' });
    const { surface, form } = openSurface([lines(tags)]);
    const second = { id: 2, name: 'b', dates: [{ at: EXACT }] };
    surface.fill({ lines: [{ id: 1, name: 'a', dates: [{ at: START }] }, second] });
    form.removeRow('lines', 0);
    form.type('dates[0]', null);

    surface.replaceDefinition(compiled(lines(dates)), {});

    expect(surface.data()).toEqual({ lines: [second] });
  });

  it('are no change when a range and one of its ends have an input', () => {
    const range = input('visit', { type: 'rangePicker' });
    const { surface } = openSurface([range, picker('visit.start')]);
    const data = { visit: { start: '2026-07-01T00:00:00+02:00', end: END } };
    surface.fill(data);

    surface.replaceDefinition(compiled(range), {});

    expect(surface.data()).toEqual(data);
    expect(surface.hasUnsavedChanges()).toBe(false);
  });

  it('are the ones of the record in the input for the start when the range around it goes', () => {
    const { surface } = openSurface([
      input('visit', { type: 'rangePicker' }),
      picker('visit.start'),
    ]);
    const data = { visit: { start: EXACT, end: END } };
    surface.fill(data);

    surface.replaceDefinition(compiled(picker('visit.start')), {});

    const shown = { visit: { start: localTimeOf(EXACT), end: END } };
    expect(surface.store.getState().data).toEqual(shown);
    expect(surface.data()).toMatchObject(data);
    expect(surface.hasUnsavedChanges()).toBe(false);
  });

  it('are the ones of a step in the input for the start when a range around it comes', () => {
    const start = picker('visit.start');
    const { surface } = openSurface([start]);
    surface.fill({});
    surface.setData({ 'visit.start': EXACT });

    surface.replaceDefinition(compiled(input('visit', { type: 'rangePicker' }), start), {});

    expect(surface.data()).toMatchObject({ visit: { start: EXACT } });
  });

  it('stay empty at an end that a step cleared when a range comes', () => {
    const fields = [picker('visit.start'), { ...picker('visit.end'), defaultValue: END }];
    const { surface } = openSurface(fields);
    surface.fill({});
    surface.setData({ 'visit.end': null });

    surface.replaceDefinition(compiled(input('visit', { type: 'rangePicker' }), ...fields), {});

    expect(surface.data()).toMatchObject({ visit: { end: null } });
    expect(surface.hasUnsavedChanges()).toBe(true);
  });

  it.each<[string, Json[], Json, string | null]>([
    ['the new `defaultValue` at an end with no value', [picker('visit.end')], {}, END],
    ['the new `defaultValue` at an end that had no input', [], {}, END],
    ['no `defaultValue` at the empty end of a record', [], { visit: { start: END } }, null],
  ])('have %s when a range comes', (_name, oldEnd, record, sentEnd) => {
    const start = picker('visit.start');
    const { surface } = openSurface([start, ...oldEnd]);
    surface.fill(record);
    surface.setData({ 'visit.start': EXACT });
    const end = { ...picker('visit.end'), defaultValue: END };

    surface.replaceDefinition(compiled(input('visit', { type: 'rangePicker' }), start, end), {});

    expect(surface.data()).toMatchObject({ visit: { start: EXACT, end: sentEnd } });
  });

  it('have no trace of an old `defaultValue`', () => {
    const { surface } = openSurface([input('at', { type: 'dateTimePicker', defaultValue: START })]);
    surface.fill({});

    surface.replaceDefinition(compiled(input('at', { defaultValue: 'soon' })), {});

    expect(surface.data()).toEqual({ at: 'soon' });
    expect(surface.hasUnsavedChanges()).toBe(false);
  });

  it('keep the half of a date that the user typed, also with a new `defaultValue`', () => {
    const { surface, form } = openSurface([picker('at')]);
    surface.fill({});
    form.type('at', undefined);
    const issue = { path: 'at', issues: ['Incomplete date'], reportedByWidget: true };
    surface.store.dispatch({ type: 'INJECT_VALIDATION_ISSUES', payload: issue });

    const withDefault = input('at', { type: 'dateTimePicker', defaultValue: START });
    surface.replaceDefinition(compiled(withDefault), {});

    expect(surface.data()).toEqual({ at: null });
    expect(form.messages('at')).toEqual(['Incomplete date']);
  });

  it('keep a value that its component refuses', () => {
    const { surface, form } = openSurface([input('code')]);
    form.type('code', 'x');
    const issue = { path: 'code', issues: ['Wrong code'], reportedByWidget: true };
    surface.store.dispatch({ type: 'INJECT_VALIDATION_ISSUES', payload: issue });

    surface.replaceDefinition(compiled(input('code'), input('note')), {});

    expect(surface.data()).toEqual({ code: 'x', note: null });
    expect(form.messages('code')).toEqual(['Wrong code']);
  });

  it('are no change after a save that ends after another order of the rows around them', () => {
    const visits = (...columns: Json[]) =>
      repeater('lines.items.visits', [input('lines.items.visits.items.room'), ...columns]);
    const time = picker('lines.items.visits.items.at');
    const first = { id: 1, name: 'a', visits: [{ room: 'A', at: START }] };
    const second = { id: 2, name: 'b', visits: [{ room: 'B', at: EXACT }] };
    const { surface } = openSurface([lines(visits(time))]);
    surface.fill({ lines: [first] });
    const sent = surface.data();
    surface.fill({ lines: [second, first] });
    surface.markSaved(sent);

    surface.replaceDefinition(compiled(lines(visits())), {});

    expect(surface.data()).toEqual({ lines: [second, first] });
    expect(surface.hasUnsavedChanges()).toBe(false);
  });

  it('are the ones of their own row when a save ends after another order of the rows', () => {
    const first = { id: 1, name: 'a', at: EXACT };
    const second = { id: 2, name: 'b', at: '2026-01-01T09:00:00.750Z' };
    const { surface, form } = openSurface([lines(picker('lines.items.at')), note]);
    surface.fill({ lines: [first] });
    form.type('name[0]', 'typed');
    const sent = surface.data();
    surface.fill({ lines: [second, first] });
    surface.markSaved(sent);

    surface.replaceDefinition(compiled(note), {});

    expect(surface.data()).toMatchObject({ lines: [second, { ...first, name: 'typed' }] });
  });

  it('are the ones of an earlier visit when the page gets its data during the wait', () => {
    const at = '2026-02-02T09:00:00.750Z';
    const { surface } = openSurface([input('at')], { typedText: { at: { value: at } } });

    duringError(surface, () => {
      surface.replaceDefinition(compiled(picker('at')), {});
      surface.fill({ at: START });
    });

    expect(surface.data()).toEqual({ at });
    expect(surface.typedPaths()).toEqual(['at']);
  });
});

describe('a value whose input changes', () => {
  it('has the value of the record at each place of a list that loses one input', () => {
    const { surface, form } = openSurface([input('codes.0'), input('codes.1')]);
    surface.fill({ codes: ['a', 'b'] });
    form.type('codes.1', 'typed');

    surface.replaceDefinition(compiled(input('codes.0')), {});

    expect(surface.data()).toEqual({ codes: ['a', 'b'] });
  });

  it('keeps the typed text of the other items when the record has no list', () => {
    const { surface, form } = openSurface(['0', '1', '2'].map((key) => input(`codes.${key}`)));
    surface.fill({ note: 'n' });
    form.type('codes.0', 'a');
    form.type('codes.1', 'b');
    form.type('codes.2', 'c');

    surface.replaceDefinition(compiled(input('codes.0'), input('codes.2')), {});

    const { codes } = surface.data() as { codes: Json[] };
    expect([codes.length, codes[0], codes[2]]).toEqual([3, 'a', 'c']);
    expect(codes[1] ?? null).toBeNull();
  });

  it('has the value of the record with an input for a part of it', () => {
    const { surface, form } = openSurface([input('address')]);
    surface.fill({ address: { city: 'Paris', zip: '1' } });
    form.type('address', { city: 'Rome' });

    surface.replaceDefinition(compiled(input('address.city')), {});

    expect(surface.data()).toEqual({ address: { city: 'Paris', zip: '1' } });
    expect(surface.hasUnsavedChanges()).toBe(false);
  });

  it.each<[string, Json[], string, Json[], Json]>([
    [
      'an input for the complete object comes',
      [input('address.city')],
      'address.city',
      [input('address'), input('address.city')],
      { address: { city: 'typed', zip: '1' }, emails: [{ name: 'a' }] },
    ],
    [
      'the input for the complete object goes',
      [input('address'), input('address.city')],
      'address.city',
      [input('address.city')],
      { address: { city: 'typed', zip: '1' }, emails: [{ name: 'a' }] },
    ],
    [
      'a repeater for the complete list comes',
      [input('emails.0.name')],
      'emails.0.name',
      [repeater('emails', [input('emails.items.name')]), input('emails.0.name')],
      { address: { city: 'Paris', zip: '1' }, emails: [{ name: 'typed' }] },
    ],
  ])('keeps the typed text of an input that stays when %s', (_what, before, uid, after, data) => {
    const { surface, form } = openSurface(before);
    surface.fill({ address: { city: 'Paris', zip: '1' }, emails: [{ name: 'a' }] });
    form.type(uid, 'typed');

    surface.replaceDefinition(compiled(...after), {});

    expect(surface.data()).toEqual(data);
    expect(surface.hasUnsavedChanges()).toBe(true);
  });
});

describe('a change while a new definition waits', () => {
  it('gives a new input the value of the record, also when the data comes again', () => {
    const { surface, form } = openSurface([input('name')]);
    surface.fill({ name: 'Ada' });
    form.type('name', 'Grace');

    duringError(surface, () => {
      surface.replaceDefinition(compiled(input('city')), {});
      surface.fill({ name: 'Ada' });
      surface.replaceDefinition(compiled(input('name'), input('city')), {});
    });

    expect(surface.data()).toEqual({ name: 'Ada', city: null });
    expect(surface.typedPaths()).toEqual([]);
  });

  it('does not count the `defaultValue` that the form wrote after the wait', () => {
    const { surface } = openSurface([note]);
    surface.fill({ note: 'n' });
    const withDefault = compiled(note, input('kind', { defaultValue: 'x' }));

    duringError(surface, () => surface.replaceDefinition(withDefault, {}));
    expect(surface.data()).toEqual({ note: 'n', kind: 'x' });
    surface.replaceDefinition(compiled(note, input('kind')), {});

    expect(surface.data()).toEqual({ note: 'n', kind: null });
    expect(surface.hasUnsavedChanges()).toBe(false);
  });

  it('has no `defaultValue` of a definition that the form never showed', () => {
    const { surface } = openSurface([note]);
    surface.fill({ note: 'n' });

    duringError(surface, () => {
      surface.replaceDefinition(compiled(input('kind', { defaultValue: 'x' })), {});
      surface.replaceDefinition(compiled(input('kind', { defaultValue: 'y' })), {});
    });

    expect(surface.data()).toEqual({ note: 'n', kind: 'y' });
    expect(surface.hasUnsavedChanges()).toBe(false);
  });

  it('is not saved when a step writes into an input that only the new definition has', () => {
    const { surface } = openSurface([input('name')]);
    surface.fill({ name: 'Ada' });

    duringError(surface, () => {
      surface.replaceDefinition(compiled(input('name'), note), {});
      surface.setData({ note: 'step' });
    });

    expect(surface.typedPaths()).toEqual(['note']);
    expect(surface.hasUnsavedChanges()).toBe(true);
  });

  it('sends the time zone of a new date input before the form shows it', () => {
    const { surface } = openSurface([note]);
    surface.fill({ note: 'n', visit: { start: '2026-01-01T09:00:00+02:00' } });

    duringError(surface, () => {
      surface.replaceDefinition(compiled(note, picker('visit.start'), picker('visit.end')), {});

      const visit = { start: '2026-01-01T09:00:00+02:00', end: null };
      expect(surface.data()).toEqual({ note: 'n', visit });
    });
  });

  it('sends no rows for a new empty repeater before the form shows it', () => {
    const { surface } = openSurface([note]);
    surface.fill({ note: 'n' });

    duringError(surface, () => {
      surface.replaceDefinition(compiled(note, lines(price)), {});

      expect(surface.data()).toEqual({ note: 'n', lines: null });
    });

    expect(surface.data()).toEqual({ note: 'n', lines: null });
  });
});

describe('a secret value after a new definition with no input for it', () => {
  const users = (...columns: Json[]) =>
    repeater('users', [input('users.items.name', { uid: 'name' }), ...columns], { uid: 'users' });
  const code = secret('users.items.code', 'code');
  const RECORD = { users: [{ id: 1, name: 'a', code: '1234' }] };

  it('is in no part of the typed text, also not in the first rows', () => {
    const { surface, form } = openSurface([users(code)]);
    surface.fill(RECORD);
    form.addRow('users');

    surface.replaceDefinition(compiled(users()), {});

    expect(Object.keys(surface.typedText())).toEqual(['users']);
    expect(JSON.stringify(surface.typedText())).not.toContain('1234');
  });

  it('is not in the typed text while the definition waits', () => {
    const { surface, form } = openSurface([users(code)]);
    surface.fill(RECORD);
    form.type('name[0]', 'typed');
    form.type('code[0]', '5678');

    duringError(surface, () => {
      surface.replaceDefinition(compiled(users()), {});

      expect(surface.typedPaths()).toEqual(['users.0.name']);
      expect(JSON.stringify(surface.typedText())).not.toMatch('1234|5678');
    });
  });

  it('goes away from each row when its input has the index of one row', () => {
    const { surface, form } = openSurface([users(), secret('users.0.code', 'first')]);
    surface.fill({
      users: [
        { id: 1, name: 'a', code: '1234' },
        { id: 2, name: 'b', code: '5678' },
      ],
    });
    form.removeRow('users', 0);

    surface.replaceDefinition(compiled(users()), {});

    expect(surface.data()).toEqual({ users: [{ id: 2, name: 'b' }] });
    expect(JSON.stringify(surface.typedText())).not.toMatch('1234|5678');
  });

  it.each<[string, Json[]]>([
    ['a repeater comes in place of an input for one row', []],
    ['an input for one row of a repeater goes away', [lines()]],
  ])('goes away when %s', (_what, before) => {
    const { surface, form } = openSurface([...before, secret('lines.0.pin', 'pin')]);
    surface.fill({ lines: [{ name: 'a', pin: '1234' }] });
    form.type('pin', '5678');

    surface.replaceDefinition(compiled(lines()), {});

    expect(surface.data()).toEqual({ lines: [{ name: 'a' }] });
    expect(JSON.stringify(surface.typedText() ?? {})).not.toMatch('1234|5678');
  });

  it('goes away in the other rows when only an input for one row comes in place of its column', () => {
    const pin = (path: string) => secret(path, 'pin');
    const row = (id: number) => ({ id, name: 'a', pin: `secret-${id}` });
    const { surface } = openSurface([lines(pin('lines.items.pin')), note]);
    surface.fill({ lines: [row(1), row(2)], note: 'n' });

    surface.replaceDefinition(compiled(lines(), pin('lines.0.pin'), note), {});

    expect(surface.data()).toEqual({ lines: [row(1), { id: 2, name: 'a' }], note: 'n' });
  });

  it('stays in the other rows when a secret input for one row stays', () => {
    const rows = [
      { id: 1, name: 'a', pin: 'S1' },
      { id: 2, name: 'b', pin: 'S2' },
    ];
    const secret = input('lines.0.pin', { props: { autocomplete: 'current-password' } });
    const { surface } = openSurface([lines(), secret, note]);
    surface.fill({ lines: rows, note: 'n' });

    surface.replaceDefinition(compiled(lines(), secret, input('note', { label: 'Note' })), {});

    expect(surface.data()).toEqual({ lines: rows, note: 'n' });
  });

  it('is not in the text of an earlier visit that waits for its data', () => {
    const typedText = { pass: { value: 'typed-secret' } };
    const { surface } = openSurface([input('pass'), note], { typedText });
    const pass = input('pass', { props: { autocomplete: 'current-password' } });

    surface.replaceDefinition(compiled(pass, note), {});
    surface.replaceDefinition(compiled(note), {});
    expect(JSON.stringify(surface.typedText() ?? {})).not.toContain('typed-secret');
    expect(surface.hasUnsavedChanges()).toBe(false);
    surface.replaceDefinition(compiled(input('pass'), note), {});
    surface.fill({ note: 'n' });

    expect(surface.data()).toEqual({ pass: null, note: 'n' });
    expect(surface.hasUnsavedChanges()).toBe(false);
  });

  it('leaves the other text of an earlier visit for the inputs of a later definition', () => {
    const typedText = {
      pass: { value: 'typed-secret' },
      title: { value: 'typed' },
      'lines.0.name': { value: 'typed' },
    };
    const pass = input('pass', { props: { autocomplete: 'current-password' } });
    const { surface } = openSurface([pass], { typedText });

    surface.replaceDefinition(compiled(input('title'), lines()), {});
    surface.fill({ title: 'old', lines: [{ id: 1, name: 'a' }] });

    expect(surface.data()).toEqual({ title: 'typed', lines: [{ id: 1, name: 'typed' }] });
  });

  it('leaves the rows of the text of an earlier visit for a list that goes and comes back', () => {
    const first = openSurface([lines(price), note]);
    first.surface.fill({ lines: [{ id: 1, name: 'a', price: 1 }], note: 'n' });
    first.form.type('name[0]', 'typed');
    const { surface } = openSurface([lines(price), note], {
      typedText: first.surface.typedText(),
    });

    surface.replaceDefinition(compiled(note), {});
    surface.replaceDefinition(compiled(note, lines(price)), {});
    surface.fill({
      lines: [
        { id: 1, name: 'a', price: 5 },
        { id: 2, name: 'b', price: 6 },
      ],
      note: 'n',
    });

    expect(surface.data()['lines']).toEqual([
      { id: 1, name: 'typed', price: 5 },
      { id: 2, name: 'b', price: 6 },
    ]);
    expect(surface.typedPaths()).toEqual(['lines.0.name']);
  });

  it('goes away with a repeater that has only secret values', () => {
    const codes = repeater('codes', [secret('codes.items')]);
    const { surface } = openSurface([codes, note]);
    surface.fill({ codes: ['1234', '5678'], note: 'n' });

    surface.replaceDefinition(compiled(note), {});

    expect(surface.data()).toEqual({ note: 'n' });
  });

  it('does not come back after two definitions with no input for it', () => {
    const { surface } = openSurface([secret('code'), note]);
    surface.fill({ code: '1234', note: 'n' });

    surface.replaceDefinition(compiled(note), {});
    surface.replaceDefinition(compiled(note, input('name')), {});
    surface.replaceDefinition(compiled(note, input('code')), {});

    expect(surface.data()).toEqual({ note: 'n', code: null });
  });

  it.each([false, true])(
    'goes away when a step made its input secret, while a definition waits: %s',
    (isWaiting) => {
      const { surface } = openSurface([input('code'), note]);
      surface.fill({ code: '1234', note: 'n' });
      const change = () => {
        if (isWaiting) {
          surface.replaceDefinition(compiled(input('code'), note, input('name')), {});
        }
        surface.setProp('code', 'autocomplete', 'one-time-code');
        surface.replaceDefinition(compiled(note), {});
      };

      if (isWaiting) {
        duringError(surface, change);
      } else {
        change();
      }

      expect(surface.data()).toEqual({ note: 'n' });
    },
  );
});
