import { describe, expect, it } from 'vitest';
import { shapeOfSurface, type ValueShape } from '../compile/surface-shape.js';
import { CATALOG } from '../testing/spec-catalog.js';
import { input, type Json, repeater } from '../testing/widgets.js';
import { hasSameRows, isSameValue, olderVersionsOf, rowFinder } from './compare-values.js';

const shapeOf = (...body: Json[]) => shapeOfSurface(body, CATALOG).data;
const PAGE = shapeOf(
  input('name'),
  input('address.city', { defaultValue: 'Vic' }),
  input('slots.0'),
  input('at', { type: 'dateTimePicker' }),
  input('stay', { type: 'rangePicker' }),
  repeater('lines', [input('lines.items.qty'), input('lines.items.place.city')]),
  repeater('tags', [input('tags.items')]),
);
const rowOf = (path: string) => PAGE.keys.get(path)?.row as ValueShape;

describe('isSameValue', () => {
  it.each<[string, Json, Json, boolean]>([
    ['two empty inputs', { name: '' }, { name: null }, true],
    ['an empty text and a text', { name: '' }, { name: 'Ada' }, false],
    ['a text and an empty text', { name: 'Ada' }, {}, false],
    ['a list and a value with a length', { name: ['a'] }, { name: { length: 1, 0: 'a' } }, false],
    ['two lists with one other item', { name: ['a', 'b'] }, { name: ['a', 'c'] }, false],
    ['two equal lists', { name: ['a', { b: 1 }] }, { name: ['a', { b: 1 }] }, true],
    ['a list with an empty place', { name: Array(1) }, { name: ['a'] }, false],
    ['two equal objects with other keys first', { x: { a: 1, b: 2 } }, { x: { b: 2, a: 1 } }, true],
    ['an object with one key more', { x: { a: 1 } }, { x: { a: 1, b: 2 } }, false],
    ['a missing parent of an empty input', {}, { address: { city: 'Vic' } }, true],
    ['a parent with no value', { address: null }, { address: { city: 'Vic' } }, true],
    ['a missing parent and another value', {}, { address: { city: 'Olot' } }, false],
    ['a text in the place of a parent', { address: 'x' }, { address: { city: 'Vic' } }, false],
    ['a parent and a text', { address: { city: 'Vic' } }, { address: 'x' }, false],
    ['two texts in the place of a parent', { address: 'x' }, { address: 'y' }, false],
    ['two texts of one time', { at: '2026-11-26T10:00' }, { at: '2026-11-26T10:00:00' }, true],
    [
      'two texts of one time in a value with no time',
      { name: '2026-11-26T10:00' },
      { name: '2026-11-26T10:00:00' },
      false,
    ],
    ['a missing list and an empty one', {}, { lines: [] }, true],
    ['a list with more rows', { lines: [{}] }, { lines: [{}, {}] }, false],
    [
      'two rows with one other cell',
      { lines: [{}, { qty: '1' }] },
      { lines: [{}, { qty: '2' }] },
      false,
    ],
    ['a value with no input that is not a number', { x: Number.NaN }, { x: Number.NaN }, true],
    ['a number and its text', { x: 1 }, { x: '1' }, false],
    ['`null` and an empty text at a value with no input', { x: null }, { x: '' }, false],
  ])('compares %s', (_name, first, second, isSame) => {
    expect(isSameValue(first, second, PAGE)).toBe(isSame);
    expect(isSameValue(second, first, PAGE)).toBe(isSame);
  });
});

describe('hasSameRows', () => {
  it.each<[string, Json, Json, boolean]>([
    ['the same ids and other cells', [{ id: 1, qty: '1' }], [{ id: 1, qty: '2', rate: 3 }], true],
    ['a number and its text as the id', [{ id: 1 }], [{ id: '1' }], true],
    ['another order', [{ id: 1 }, { id: 2 }], [{ id: 2 }, { id: 1 }], false],
    ['one other id at the end', [{ id: 1 }, { id: 2 }], [{ id: 1 }, { id: 3 }], false],
    ['an empty id and another rate', [{ id: '', rate: 1 }], [{ id: '', rate: 2 }], false],
    ['no id and another rate', [{ rate: 1 }], [{ rate: 2 }], false],
    ['no id and the same rate', [{ rate: 1, qty: '1' }], [{ qty: '2', rate: 1 }], true],
    ['no id and an object with no value', [{ place: { city: 'Vic' } }], [{}], true],
    ['no id and a rate with no value', [{ rate: null }], [{}], true],
    ['an id only in one of them', [{ id: 1 }], [{}], false],
    [
      'one id two times and another rate',
      [
        { id: 1, rate: 1 },
        { id: 1, rate: 2 },
      ],
      [
        { id: 1, rate: 2 },
        { id: 1, rate: 1 },
      ],
      false,
    ],
    ['a list and no list', [{}], null, false],
  ])('compares %s', (_name, first, second, isSame) => {
    expect(hasSameRows(first, second, rowOf('lines'))).toBe(isSame);
  });

  it('does not read the id that the user can edit as the name of a record', () => {
    const row = shapeOf(repeater('lines', [input('lines.items.id')])).keys.get('lines')?.row;

    expect(hasSameRows([{ id: '1' }], [{ id: '2' }], row as ValueShape)).toBe(true);
  });
});

describe('rowFinder', () => {
  it.each<[string, string, Json[], Json[], (number | undefined)[]]>([
    ['the row with the same id', 'lines', [{ id: 1 }, { id: 2 }], [{ id: 2 }, { id: 1 }], [1, 0]],
    ['no row for an id that is gone', 'lines', [{ id: 1 }], [{ id: 2 }], [undefined]],
    ['the same row with no id at its index', 'lines', [{ qty: '1' }], [{ qty: '1' }], [0]],
    [
      'no row with no id that has another cell',
      'lines',
      [{ qty: '1' }],
      [{ qty: '2' }],
      [undefined],
    ],
    [
      'no row with no id at another index',
      'lines',
      [{ qty: '1' }],
      [{}, { qty: '1' }],
      [undefined],
    ],
    ['no row behind the end of the list', 'lines', [{}, {}], [{}], [0, undefined]],
    ['the same text of a list of texts', 'tags', ['a', 'b'], ['a', 'c'], [0, undefined]],
  ])('finds %s', (_name, path, rows, others, indexes) => {
    const indexOf = rowFinder(rows, others, rowOf(path));

    expect(rows.map((_row, index) => indexOf(index))).toEqual(indexes);
  });
});

describe('olderVersionsOf', () => {
  const LINES = PAGE.keys.get('lines')?.row as ValueShape;
  const first = { id: 1, qty: '1' };
  const second = { id: 2, qty: '2' };

  it.each<[string, Json[], Json[], unknown[]]>([
    [
      'the row with the same id at another index',
      [second, first],
      [first, second],
      [second, first],
    ],
    ['nothing for a row whose id is new', [{ id: 3 }], [first], [undefined]],
    ['nothing for a row with no id, when the older one has an id', [{}], [first], [undefined]],
    ['nothing for a row with an id, when the older one has none', [first], [{}], [undefined]],
    [
      'the row at the same index, when two older rows have its id',
      [first],
      [{ ...first, qty: 'older' }, first],
      [{ ...first, qty: 'older' }],
    ],
  ])('gives %s', (_name, rows, olderRows, expected) => {
    expect(olderVersionsOf(rows, olderRows, LINES)).toEqual(expected);
  });
});
