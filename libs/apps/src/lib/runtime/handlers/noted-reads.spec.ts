import { describe, expect, it } from 'vitest';
import type { JsonObject } from '../../format/json-value.js';
import type { Json } from '../testing/widgets.js';
import { noteReads } from './noted-reads.js';
import { plainCopyOf } from './plain-copy.js';

const DATA: JsonObject = {
  name: 'Ada',
  phone: null,
  address: { city: 'Berlin', zip: '10115' },
  lines: [
    { id: 1, price: 5 },
    { id: 2, price: 6 },
  ],
  tags: [],
};

const read = (data: JsonObject, use: (data: any) => unknown, rowPath?: string) => {
  const reads = noteReads(data, rowPath);
  plainCopyOf(use(reads.data), reads.noteSent);
  return reads.sent();
};

describe('noteReads', () => {
  it.each<[string, (data: any) => unknown, string[], string[]]>([
    ['nothing', () => undefined, [], []],
    ['one value', (data) => data.name, ['name'], []],
    ['a value that is `null`', (data) => data.phone, ['phone'], []],
    ['one value two times', (data) => [data.name, data.name], ['name'], []],
    ['an object that nobody reads', (data) => typeof data.address, [], []],
    ['one value of an object', (data) => data.address.city, ['address.city'], []],
    ['each value of an object', ({ address }) => [address.city, address.zip], ['address'], []],
    ['a complete object', (data) => data.address, ['address'], []],
    ['one value of a row', (data) => data.lines[1].price, ['lines.1.price'], []],
    ['a complete row', (data) => data.lines[0], ['lines.0'], []],
    ['the length of a list', (data) => data.lines.length, [], []],
    [
      'one value of each row',
      (data) => data.lines.map(({ price }: JsonObject) => price),
      ['lines.0.price', 'lines.1.price'],
      ['lines'],
    ],
    ['a complete list', (data) => data.lines, ['lines'], []],
    ['a list as a text', (data) => JSON.stringify(data.lines), ['lines'], ['lines']],
    ['an empty list', (data) => data.tags, ['tags'], []],
    ['a key that is not there', (data) => data.nmae, [], []],
    ['the complete data', (data) => ({ customer: data }), [''], []],
    ['the data as a text', (data) => JSON.stringify(data), [''], ['lines']],
    [
      'the values of the rows that a `filter` keeps',
      (data) => data.lines.filter(({ price }: Json) => price > 5).map(({ id }: Json) => id),
      ['lines.1.id'],
      [],
    ],
    [
      'the rows of a `filter` after a `map`',
      (data) => data.lines.map((row: Json) => row).filter(({ price }: Json) => price > 5),
      ['lines.1'],
      [],
    ],
    [
      'each row that a `filter` keeps',
      (data) => data.lines.filter(() => true),
      ['lines'],
      ['lines'],
    ],
    [
      'the value of the row that a `find` gives',
      (data) => data.lines.find(({ id }: Json) => id === 2).price,
      ['lines.1.price'],
      [],
    ],
    [
      'the row that a `findLast` gives',
      (data) => data.lines.findLast(({ price }: Json) => price < 6),
      ['lines.0'],
      [],
    ],
    [
      'nothing for a `find` with no result, `some`, `every` and `findIndex`',
      ({ lines }) => [
        lines.find(({ id }: Json) => id === 3),
        lines.some(({ id }: Json) => id === 2),
        lines.every(({ id }: Json) => id > 0),
        lines.findIndex(({ id }: Json) => id === 2),
      ],
      [],
      [],
    ],
  ])('notes %s', (_name, use, values, lists) => {
    expect(read(DATA, use)).toEqual({ values, lists });
  });

  it('notes the texts that a `filter` keeps, and not the ones that a search compares', () => {
    const data = { tags: ['a', 'b', 'c'] };
    expect(read(data, ({ tags }) => tags.includes('c')).values).toEqual([]);
    expect(read(data, ({ tags }) => tags.filter((tag: string) => tag !== 'b')).values).toEqual([
      'tags.0',
      'tags.2',
    ]);
  });

  it.each<[string, (tags: any) => unknown]>([
    ['every', (tags) => tags.every((tag: string) => tag !== 'd')],
    ['findIndex', (tags) => tags.findIndex((tag: string) => tag === 'c')],
    ['findLastIndex', (tags) => tags.findLastIndex((tag: string) => tag === 'a')],
    ['includes', (tags) => tags.includes('c')],
    ['indexOf', (tags) => tags.indexOf('c')],
    ['lastIndexOf', (tags) => tags.lastIndexOf('a')],
    ['some', (tags) => tags.some((tag: string) => tag === 'c')],
  ])('notes no value that only `%s` reads', (_method, use) => {
    const data = { tags: ['a', 'b', 'c'] };
    const reads = noteReads(data);
    expect(use(reads.data['tags'])).toEqual(use(data.tags));
    expect(reads.sent()).toEqual({ values: [], lists: [] });
  });

  it('notes a value that a condition read before', () => {
    const readTwice = ({ lines }: Json) => [
      lines.some(({ price }: Json) => price > 5),
      lines[1].price,
    ];
    expect(read(DATA, readTwice).values).toEqual(['lines.1.price']);
  });

  it('lets a function of the host change its copy', () => {
    const data = { tags: ['b', 'a'], address: { city: 'Berlin' } };
    const reads = noteReads(data);
    const { tags, address } = reads.data as typeof data;
    tags.sort();
    tags.push('c');
    tags.reverse();
    address.city = 'Rome';

    expect(reads.data).toEqual({ tags: ['c', 'b', 'a'], address: { city: 'Rome' } });
    expect(data).toEqual({ tags: ['b', 'a'], address: { city: 'Berlin' } });
  });

  describe('for a list with one row', () => {
    const ONE_ROW = { name: 'Ada', lines: [{ price: 5, parts: [{ name: 'pen' }] }] };
    const NONE: string[] = [];

    it('does not know from a read of the row of the event that the list was sent', () => {
      const row = (data: any) => data.lines[0];
      const ofPart = (data: any) => data.lines[0].parts[0].name;
      expect(read(ONE_ROW, row, 'lines.0')).toEqual({ values: ['lines.0'], lists: NONE });
      expect(read(ONE_ROW, ofPart, 'lines.0.parts.0')).toEqual({
        values: ['lines.0.parts.0'],
        lists: NONE,
      });
    });

    it('knows it for the complete list, and for the event of a widget outside of it', () => {
      const prices = (data: any) => data.lines.map(({ price }: JsonObject) => price);
      expect(read(ONE_ROW, (data) => data, 'lines.0')).toEqual({ values: [''], lists: NONE });
      expect(read(ONE_ROW, ({ lines }) => lines, 'lines.0')).toEqual({
        values: ['lines'],
        lists: NONE,
      });
      expect(read(ONE_ROW, prices)).toEqual({ values: ['lines.0.price'], lists: ['lines'] });
      expect(read(ONE_ROW, prices, 'lines2.0')).toEqual({
        values: ['lines.0.price'],
        lists: ['lines'],
      });
      expect(read(DATA, prices, 'lines.0').lists).toEqual(['lines']);
    });
  });

  it('gives the same values', () => {
    const file = new Date(0);
    const data = { ...DATA, file } as unknown as JsonObject;
    const reads = noteReads(data);

    expect(reads.data).toEqual(data);
    expect(reads.data['file']).toBe(file);
    expect(reads.data['address']).toBe(reads.data['address']);
    expect(Array.isArray(reads.data['lines'])).toBe(true);
  });

  it('gives no path for a key that a path cannot name', () => {
    const data = JSON.parse(
      '{ "name": "Ada", "a.b": 1, "__proto__": { "x": 1 }, "deep": { "c.d": 1 } }',
    );
    const reads = noteReads(data);
    void reads.data['a.b'];
    JSON.stringify((reads.data as any).deep);
    expect(reads.sent().values).toEqual([]);

    JSON.stringify(reads.data);
    expect(reads.sent().values).toEqual(['name']);
    expect(Object.getPrototypeOf(reads.data)).toBe(Object.prototype);
  });
});
