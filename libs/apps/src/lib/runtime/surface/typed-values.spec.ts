import { describe, expect, it } from 'vitest';
import { shapeOfSurface } from '../compile/surface-shape.js';
import { CATALOG } from '../testing/spec-catalog.js';
import { input, type Json, repeater } from '../testing/widgets.js';
import { hasPath, typedValuesOf, withSavedValues, withTypedValues } from './typed-values.js';

const shapeOf = (...body: Json[]) => shapeOfSurface(body, CATALOG).data;

describe('hasPath', () => {
  const data = { name: null, address: { city: undefined }, lines: [{ qty: '1' }], text: 'abc' };

  it.each([
    ['name', true],
    ['age', false],
    ['address.city', true],
    ['address.zip', false],
    ['lines.0.qty', true],
    ['lines.1.qty', false],
    ['name.first', false],
    ['text.0', false],
    ['toString', false],
  ])('says if the data has the key %s', (path, isThere) => {
    expect(hasPath(data, path)).toBe(isThere);
  });
});

describe('typedValuesOf', () => {
  const LINES = shapeOf(
    repeater('lines', [
      input('lines.items.qty'),
      input('lines.items.at', { type: 'datePicker' }),
      repeater('lines.items.taxes', [input('lines.items.taxes.items.rate')]),
    ]),
  );
  const pathsOf = (current: Json[], start: Json[], incoming: Json[], refusedPaths: string[] = []) =>
    typedValuesOf({
      shape: LINES,
      current: { lines: current },
      start: { lines: start },
      incoming: { lines: incoming },
      refusedPaths,
    }).map(({ path, target }) => `${path} -> ${target}`);

  it('gives one complete list after a new row, also with a changed cell in another row', () => {
    const start = [{ id: 1, qty: '1' }];

    expect(pathsOf([{ id: 1, qty: '2' }, {}], start, start)).toEqual(['lines -> lines']);
  });

  it('gives one cell of a repeater in a row that moved', () => {
    const line = (rate: string) => ({ id: 1, taxes: [{ id: 'a', rate }] });
    const incoming = [{ id: 2 }, { id: 1, taxes: [{ id: 'b' }, { id: 'a', rate: '1' }] }];

    expect(pathsOf([line('5')], [line('1')], incoming)).toEqual([
      'lines.0.taxes.0.rate -> lines.1.taxes.1.rate',
    ]);
  });

  it('gives the cell of a row that moved beside a row with half a date that did not move', () => {
    const start = [{ id: 1 }, { id: 2, qty: '1' }];
    const incoming = [{ id: 1 }, { id: 3 }, { id: 2, qty: '1' }];

    expect(pathsOf([{ id: 1 }, { id: 2, qty: '5' }], start, incoming, ['lines.0.at'])).toEqual([
      'lines.0.at -> lines.0.at',
      'lines.1.qty -> lines.2.qty',
    ]);
  });

  it('gives the complete list of dates when a row with half a date moved', () => {
    const shape = shapeOf(repeater('days', [input('days.items', { type: 'datePicker' })]));
    const typed = (incoming: Json[]) =>
      typedValuesOf({
        shape,
        current: { days: ['2026-01-01', null] },
        start: { days: ['2026-01-01', null] },
        incoming: { days: incoming },
        refusedPaths: ['days.1'],
      }).map(({ path }) => path);

    expect(typed(['2026-01-01', null])).toEqual(['days.1']);
    expect(typed(['2026-01-01', '2026-02-02'])).toEqual(['days']);
  });
});

describe('withTypedValues', () => {
  const write = (shape: ReturnType<typeof shapeOf>, path: string, value: Json, incoming: Json) =>
    withTypedValues(
      [{ path, target: path, value, start: value, shape: shape.keys.get(path) as typeof shape }],
      { data: incoming, times: new Map() },
      new Map(),
    );

  it('takes a value that the row has no key for from the same record, also inside an object', () => {
    const lines = shapeOf(
      repeater('lines', [
        input('lines.items.card.name'),
        input('lines.items.card.number'),
        input('lines.items.qty'),
      ]),
    );
    const typed = [
      { id: 2, card: { name: 'Typed' } },
      { id: 9, card: null, qty: '' },
    ];
    const incoming = {
      lines: [
        { id: 9, card: { name: 'Linus', number: '1' }, qty: '4' },
        { id: 2, card: { name: 'Ada', number: '2' }, qty: '3', rate: 21 },
      ],
    };

    expect(write(lines, 'lines', typed, incoming).data).toEqual({
      lines: [
        { id: 2, card: { name: 'Typed', number: '2' }, qty: '3', rate: 21 },
        { id: 9, card: null, qty: '' },
      ],
    });
    expect(typed[0]).toEqual({ id: 2, card: { name: 'Typed' } });
  });

  it('takes the missing values of all rows, and of a row that has only them', () => {
    const lines = shapeOf(repeater('lines', [input('lines.items.name')]));
    const incoming = {
      lines: [
        { id: 1, name: 'Ada', rate: 21 },
        { id: 2, name: 'Bob', rate: 4 },
      ],
    };

    const { data } = write(lines, 'lines', [{ id: 2, name: 'Bob 2' }, { id: 1 }], incoming);

    expect(data).toEqual({
      lines: [
        { id: 2, name: 'Bob 2', rate: 4 },
        { id: 1, name: 'Ada', rate: 21 },
      ],
    });
  });

  it('moves only the texts of times that the form had', () => {
    const shape = shapeOf(input('name'), input('at', { type: 'dateTimePicker' }));
    const typed = ['name', 'at'].map((path) => ({
      path,
      target: path,
      value: 'x',
      start: undefined,
      shape: shape.keys.get(path) as typeof shape,
    }));
    const texts = [{ start: { entered: '2026-11-26T09:00:00Z', local: 'x' } }];

    const { times } = withTypedValues(
      typed,
      { data: {}, times: new Map() },
      new Map([['at', texts]]),
    );

    expect([...times]).toEqual([['at', texts]]);
  });

  it.each<[string, Json, Json]>([
    ['a list of texts', ['a', 'b'], { tags: ['c', 'b', 'd'] }],
    ['a list that the new data does not have', ['a'], {}],
    ['a list that the user emptied', null, { tags: ['a'] }],
  ])('writes %s as it is', (_name, value, incoming) => {
    const tags = shapeOf(repeater('tags', [input('tags.items')]));

    expect(write(tags, 'tags', value, incoming)).toEqual({
      data: { tags: value },
      times: new Map(),
    });
  });
});

describe('withSavedValues', () => {
  const SHAPE = shapeOf(
    input('stay', { type: 'rangePicker' }),
    input('address.zip'),
    input('slots.0'),
    input('slots.1'),
    repeater('lines', [input('lines.items.qty'), input('lines.items.note')]),
  );

  it.each<[string, Json, Json, Json]>([
    [
      'keeps a value that was not sent in the row of the same record',
      {
        lines: [
          { id: 1, qty: '1', note: 'a' },
          { id: 2, qty: '2', note: 'b' },
        ],
      },
      {
        lines: [
          { id: 2, qty: '5' },
          { id: 1, qty: '1' },
        ],
      },
      {
        lines: [
          { id: 2, qty: '5', note: 'b' },
          { id: 1, qty: '1', note: 'a' },
        ],
      },
    ],
    [
      'keeps a value that was not sent in a changed row with no id',
      { lines: [{ qty: '1', note: 'a' }] },
      { lines: [{ qty: '5' }] },
      { lines: [{ qty: '5', note: 'a' }] },
    ],
    [
      'replaces a value with no input, with no key of the old one',
      { extra: { old: 1 } },
      { extra: { fresh: 2 } },
      { extra: { fresh: 2 } },
    ],
    [
      'keeps the hidden value of an object that has no other input',
      { address: { zip: '1' } },
      { address: {} },
      { address: { zip: '1' } },
    ],
    [
      'takes an object in the place of a text',
      { address: 'Vic' },
      { address: { zip: '2' } },
      { address: { zip: '2' } },
    ],
    [
      'takes a text in the place of an object',
      { address: { zip: '1' } },
      { address: 'Vic' },
      { address: 'Vic' },
    ],
    [
      'replaces the value of a range, also when the sent one has no end',
      { stay: { start: '2026-01-01', end: '2026-01-02' } },
      { stay: { start: '2026-02-01' } },
      { stay: { start: '2026-02-01' } },
    ],
    [
      'takes a sent value at a path with an index',
      { slots: ['a', 'b'] },
      { slots: ['c', 'd'] },
      { slots: ['c', 'd'] },
    ],
    [
      'keeps a hidden value at a path with an index',
      { slots: ['a', 'b'] },
      // eslint-disable-next-line no-sparse-arrays
      { slots: [, 'd'] },
      { slots: ['a', 'd'] },
    ],
  ])('%s', (_name, start, saved, expected) => {
    expect(withSavedValues(start, saved, saved, SHAPE)).toEqual(expected);
  });
});
