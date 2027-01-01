import { describe, expect, it } from 'vitest';
import { isSameJson } from './same-json.js';

/** An object with no keys of its own, such as a file. */
const FILE = new Date(0);

describe('isSameJson', () => {
  it.each([
    ['two equal texts', 'a', 'a'],
    ['two objects with their keys in another order', { a: 1, b: [2] }, { b: [2], a: 1 }],
    ['two empty lists', [], []],
    ['one file in two objects', { file: FILE }, { file: FILE }],
    ['a key "__proto__"', JSON.parse('{"__proto__":1}'), JSON.parse('{"__proto__":1}')],
  ])('is true for %s', (_name, first, second) => {
    expect(isSameJson(first, second)).toBe(true);
  });

  it('does not read a value to compare it with itself', () => {
    const rows = [
      {
        get id(): number {
          throw new Error('The comparison reads each row.');
        },
      },
    ];

    expect(isSameJson({ rows }, { rows })).toBe(true);
  });

  it.each([
    ['a number and its text', 1, '1'],
    ['null and an object', null, {}],
    ['an object and null', {}, null],
    ['a list and an object with the same keys', ['a'], { 0: 'a' }],
    ['two lists in another order', [1, 2], [2, 1]],
    ['a list with one more item', [1], [1, 2]],
    ['an object with one more key', { a: 1 }, { a: 1, b: null }],
    ['another key with the same number of keys', { a: 1 }, { b: 1 }],
    ['a deeper value', { row: { id: 3 } }, { row: { id: 4 } }],
    ['two files, because their keys say nothing', { file: new Date(0) }, { file: new Date(0) }],
    ['an own key and an inherited one', JSON.parse('{"__proto__":{}}'), { a: 1 }],
  ])('is false for %s', (_name, first, second) => {
    expect(isSameJson(first, second)).toBe(false);
  });
});
