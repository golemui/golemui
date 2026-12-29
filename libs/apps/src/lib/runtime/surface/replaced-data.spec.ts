import type { State } from '@golemui/core';
import { describe, expect, it } from 'vitest';
import type { ValueShape } from '../compile/surface-shape.js';
import type { EnteredTimes } from './entered-times.js';
import {
  joinedShapeOf,
  secretValuesOfNewShape,
  withoutLostInputs,
  withoutRemovedSecrets,
  withRecordAtLostInputs,
  withTimesOfNewShape,
} from './replaced-data.js';

const shapeOf = (keys: { [key: string]: Partial<ValueShape> }): ValueShape => ({
  keys: new Map(
    Object.entries(keys).map(([key, shape]) => [key, { keys: new Map(), isInput: true, ...shape }]),
  ),
  isInput: false,
});

describe('the times of a new definition', () => {
  const MOMENT = '2026-01-05T09:00:00Z';
  const pickers = shapeOf({ at: { dateTime: 'value' }, until: { dateTime: 'value' } });
  const picker = shapeOf({ at: {}, until: { dateTime: 'value' } });
  const texts = shapeOf({ at: {}, until: {} });

  it('has the text of the server for a normal input, and forgets the text that entered', () => {
    const times: EnteredTimes = new Map();
    const data = withTimesOfNewShape(
      { at: MOMENT, until: MOMENT },
      { before: texts, after: pickers },
      new Map(),
      times,
    );
    expect([...times.keys()]).toEqual(['at', 'until']);
    expect(data).not.toEqual({ at: MOMENT, until: MOMENT });

    const newTimes: EnteredTimes = new Map(times);
    const shapes = { before: pickers, after: picker };

    expect(withTimesOfNewShape(data, shapes, times, newTimes)).toEqual({ ...data, at: MOMENT });
    expect([...newTimes.keys()]).toEqual(['until']);
  });

  it('is the same object when no input with a time changed', () => {
    const data = { at: MOMENT, list: [{ name: 'a' }] };
    const shape = shapeOf({ at: {}, list: { row: shapeOf({ name: {} }) } });

    expect(withTimesOfNewShape(data, { before: shape, after: shape }, new Map(), new Map())).toBe(
      data,
    );
  });
});

describe('the data without the secret values of removed inputs', () => {
  const secret = { isSecret: true };
  const listOf = (row: ValueShape) => ({ isInput: true, row });
  const code = listOf(shapeOf({ name: {}, code: secret }));
  const plain = listOf(shapeOf({ name: {} }));

  it.each<[string, ValueShape, ValueShape, State['data'], State['data']]>([
    ['the key of an input', shapeOf({ code: secret }), shapeOf({}), { code: '1', a: 1 }, { a: 1 }],
    [
      'the key in each row',
      shapeOf({ list: code }),
      shapeOf({ list: plain }),
      { list: [{ name: 'a', code: '1' }] },
      { list: [{ name: 'a' }] },
    ],
    [
      'the complete list of plain values',
      shapeOf({ codes: listOf({ keys: new Map(), isInput: true, ...secret }) }),
      shapeOf({}),
      { codes: ['1', '2'] },
      {},
    ],
  ])('does not have %s', (_what, before, after, data, expected) => {
    expect(withoutRemovedSecrets(data, { before, after }, new Set())).toStrictEqual(expected);
  });

  it('is the same object when no value goes away, also for the number `NaN`', () => {
    const data = { list: [Number.NaN, { name: 'a' }], code: '1' };
    const before = shapeOf({ list: code, code: secret });
    const after = shapeOf({ list: plain, code: secret });

    expect(withoutRemovedSecrets(data, { before, after }, new Set())).toBe(data);
  });
});

describe('the secret values of a new definition', () => {
  const namesOf = (before: ValueShape, after: ValueShape) => {
    const secretValues = secretValuesOfNewShape({ before, after }, new Set());
    const namesIn = ({ keys, row }: ValueShape, path: string): string[] =>
      [...keys, ...(row === undefined ? [] : [['*', row] as const])].flatMap(([key, below]) => [
        ...(secretValues.has(below) ? [`${path}${key}`] : []),
        ...namesIn(below, `${path}${key}.`),
      ]);
    return namesIn(after, '');
  };
  const secret = { isSecret: true };
  const card = (pin: Partial<ValueShape>) => ({ ...shapeOf({ pin, name: {} }), isInput: false });

  it.each<[string, ValueShape, ValueShape, string[]]>([
    [
      'each part of an object that was secret',
      shapeOf({ card: secret, note: {} }),
      shapeOf({ card: card({}), note: {} }),
      ['card', 'card.pin', 'card.name'],
    ],
    [
      'an object with a secret part',
      shapeOf({ card: card(secret) }),
      shapeOf({ card: {} }),
      ['card'],
    ],
    ['the same part', shapeOf({ card: card(secret) }), shapeOf({ card: card({}) }), ['card.pin']],
    [
      'each row, for a secret input at one index',
      shapeOf({ codes: { ...shapeOf({ 0: secret }), isInput: false } }),
      shapeOf({ codes: { row: { keys: new Map(), isInput: true } } }),
      ['codes.*'],
    ],
  ])('are %s', (_what, before, after, names) => {
    expect(namesOf(before, after)).toEqual(names);
  });
});

describe('the joined shape of two definitions', () => {
  const list = (...columns: string[]) => ({
    row: shapeOf(Object.fromEntries(columns.map((column) => [column, {}]))),
  });
  const columnsOf = ({ keys }: ValueShape) => [...(keys.get('list')?.row?.keys.keys() ?? [])];

  it.each<[string, Partial<ValueShape>, Partial<ValueShape>, string[]]>([
    ['the rows of both', list('name'), list('code'), ['code', 'name']],
    // An input at one index, such as `list.0`, makes a list with no repeater.
    ['the rows of the first one', list('name'), { isInput: false }, ['name']],
    ['the rows of the second one', { isInput: false }, list('code'), ['code']],
  ])('has %s', (_what, first, second, columns) => {
    const joined = joinedShapeOf(shapeOf({ list: first }), shapeOf({ list: second }));

    expect(columnsOf(joined)).toEqual(columns);
    expect(joined.isInput).toBe(false);
  });

  it('has the first input at a place where the second definition has a repeater', () => {
    const tags = shapeOf({ list: {} });

    expect(joinedShapeOf(tags, shapeOf({ list: list('name') })).keys.get('list')).toBe(
      tags.keys.get('list'),
    );
  });
});

describe('the saved data without the places of lost inputs', () => {
  it('has the values that no widget describes', () => {
    const saved = { note: 'a', phone: '1', more: { version: 2 }, version: 7 };
    const before = shapeOf({ note: {}, phone: {} });

    expect(withoutLostInputs(saved, { before, after: shapeOf({ note: {} }) }, {})).toEqual({
      note: 'a',
      more: { version: 2 },
      version: 7,
    });
  });

  it('has the other columns of each row, also when the record has no list', () => {
    const listOf = (...columns: string[]) =>
      shapeOf({ list: { row: shapeOf(Object.fromEntries(columns.map((key) => [key, {}]))) } });
    const shapes = { before: listOf('name', 'price'), after: listOf('name') };

    expect(withoutLostInputs({ list: [{ name: 'a', price: 1 }, {}] }, shapes, {})).toEqual({
      list: [{ name: 'a' }, {}],
    });
  });
});

describe('the values of the record at the places of lost inputs', () => {
  const filled = (data: State['data']) => ({ data, times: new Map() });
  const group = (...keys: string[]) => ({
    ...shapeOf(Object.fromEntries(keys.map((key) => [key, {}]))),
    isInput: false,
  });

  it('are there again when the form has a shorter list or an object with fewer keys', () => {
    const before = shapeOf({ address: group('city', 'zip'), codes: group('0', '1') });
    const after = shapeOf({ address: group('city'), codes: group('0') });
    const current = filled({ address: { city: 'Rome' }, codes: ['typed'] });
    const record = filled({ address: { city: 'Paris', zip: '1' }, codes: ['a', 'b'] });

    expect(withRecordAtLostInputs(current, record, { before, after }).data).toEqual({
      address: { city: 'Rome', zip: '1' },
      codes: ['typed', 'b'],
    });
  });

  it('give no data for a lost input when the record has none', () => {
    const before = shapeOf({ address: group('city'), codes: group('0', '1') });
    const current = filled({ address: { city: 'Rome', zip: '1' }, codes: ['a', 'b'] });
    const record = filled({ codes: ['x'] });

    const { data } = withRecordAtLostInputs(current, record, {
      before,
      after: shapeOf({ codes: group('0') }),
    });

    expect(data).toEqual({ address: { zip: '1' }, codes: ['a'] });
  });

  it.each(['b', null])('leave the value %j that no input showed when a range comes', (end) => {
    const current = filled({ visit: { start: 'a', end } });
    const shapes = {
      before: shapeOf({ visit: group('start') }),
      after: shapeOf({ visit: { dateTime: 'range' } }),
    };

    const { data } = withRecordAtLostInputs(current, filled({}), shapes);

    expect(data).toEqual({ visit: { end } });
  });

  it('is the same object when no input is lost', () => {
    const shape = shapeOf({ address: group('city'), codes: group('0') });
    const data = { address: { city: 'Rome', zip: '1' }, codes: ['a', undefined], note: null };

    const shapes = { before: shape, after: shape };
    expect(withRecordAtLostInputs(filled(data), filled({}), shapes).data).toBe(data);
  });
});
