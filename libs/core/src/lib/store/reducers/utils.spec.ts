import { describe, expect, it } from 'vitest';
import { deepEqual, deepEqualWithin, isSameComputedValue } from './utils';

describe('deepEqual', () => {
  it('compares arrays by their elements, at any depth', () => {
    expect(deepEqual([1, { a: [2] }], [1, { a: [2] }])).toBe(true);
    expect(deepEqual([1, 2], [2, 1])).toBe(false);
    expect(deepEqual([1], [1, 2])).toBe(false);
  });

  it('compares plain objects by their properties, and counts the keys', () => {
    expect(deepEqual({ a: 1, b: { c: 'x' } }, { b: { c: 'x' }, a: 1 })).toBe(true);
    expect(deepEqual({ a: 1 }, { a: 1, b: undefined })).toBe(false);
    expect(deepEqual({ a: 1 }, { a: 2 })).toBe(false);
  });

  it('compares everything else by reference', () => {
    const fn = () => undefined;
    expect(deepEqual(fn, fn)).toBe(true);
    expect(deepEqual(fn, () => undefined)).toBe(false);
    expect(deepEqual(new Date(0), new Date(0))).toBe(false);
  });

  it('does not treat an array and an object with the same entries as equal', () => {
    expect(deepEqual([1], { 0: 1 })).toBe(false);
  });
});

describe('deepEqualWithin', () => {
  /**
   * A list in a list, `depth` times. Each list holds the list below it two times, and the last
   * list holds `innermost` two times.
   */
  const listThatDoubles = (depth: number, innermost: unknown = []): unknown =>
    Array.from({ length: depth }).reduce<unknown>((inner) => [inner, inner], innermost);

  /** A new text object at each call, so two results are equal and are two objects. */
  const textOf = (length: number): string => 'a'.repeat(length);

  it.each([
    ['two equal lists', [1, { a: [2] }], [1, { a: [2] }]],
    ['two lists in another order', [1, 2], [2, 1]],
    ['two lists of another length', [1], [1, 2]],
    ['two equal objects with another key order', { a: 1, b: { c: 'x' } }, { b: { c: 'x' }, a: 1 }],
    ['an object with one more key', { a: 1 }, { a: 1, b: undefined }],
    ['two objects with one key each, of another name', { a: undefined }, { b: undefined }],
    ['two objects with another value', { a: 1 }, { a: 2 }],
    ['two dates', new Date(0), new Date(0)],
    ['a list and an object with the same entries', [1], { 0: 1 }],
    [
      'a list and an object with the same entries and the same length',
      ['a', 'b'],
      { 0: 'a', 1: 'b', length: 2 },
    ],
    ['a list of characters and the text of them', ['a', 'b'], 'ab'],
    ['two lists with texts of another length', ['a'], ['ab']],
    ['two lists with texts of the same length and another character', ['ab'], ['ac']],
    ['a list with a text and a list with the number of it', ['1'], [1]],
    ['a list with a text and a list with null', ['a'], [null]],
    ['a list with a text and a list with a list of it', ['a'], [['a']]],
    ['an object with a text and an object with the number of it', { a: '1' }, { a: 1 }],
    ['an object with a text and an object with no value', { a: 'x' }, { a: undefined }],
    ['two empty lists', [], []],
    ['two empty objects', {}, {}],
    ['a list and null', [1], null],
    ['two numbers', 1, 2],
    ['two objects without a prototype', Object.create(null), Object.create(null)],
  ])('gives the result of deepEqual for %s, within the limit', (_case, first, second) => {
    expect(deepEqualWithin(first, second, 100)).toBe(deepEqual(first, second));
    expect(deepEqualWithin(second, first, 100)).toBe(deepEqual(second, first));
  });

  it('gives true for NaN and NaN, also as an item and as the value of a key, where deepEqual gives false', () => {
    expect(deepEqualWithin(NaN, NaN, 100)).toBe(true);
    expect(deepEqualWithin([1, NaN], [1, NaN], 100)).toBe(true);
    expect(deepEqualWithin({ a: NaN }, { a: NaN }, 100)).toBe(true);
    expect(deepEqual(NaN, NaN)).toBe(false);
  });

  it('gives false for NaN and a value that is not NaN', () => {
    expect(deepEqualWithin(NaN, 1, 100)).toBe(false);
    expect(deepEqualWithin(1, NaN, 100)).toBe(false);
    expect(deepEqualWithin(NaN, undefined, 100)).toBe(false);
    expect(deepEqualWithin(NaN, 'NaN', 100)).toBe(false);
    expect(deepEqualWithin([NaN], [0], 100)).toBe(false);
  });

  it('gives false for an empty place and a value in both orders, where deepEqual reads no empty place of its first list', () => {
    // eslint-disable-next-line no-sparse-arrays
    expect(deepEqualWithin([, 1], [5, 1], 100)).toBe(false);
    // eslint-disable-next-line no-sparse-arrays
    expect(deepEqualWithin([5, 1], [, 1], 100)).toBe(false);
    // eslint-disable-next-line no-sparse-arrays
    expect(deepEqual([, 1], [5, 1])).toBe(true);
  });

  it('gives false for an empty place and undefined, in both orders', () => {
    // eslint-disable-next-line no-sparse-arrays
    expect(deepEqualWithin([, 1], [undefined, 1], 100)).toBe(false);
    // eslint-disable-next-line no-sparse-arrays
    expect(deepEqualWithin([undefined, 1], [, 1], 100)).toBe(false);
  });

  it('gives true for two lists with an empty place at the same index', () => {
    // eslint-disable-next-line no-sparse-arrays
    expect(deepEqualWithin([, 1], [, 1], 100)).toBe(true);
  });

  it('gives false for an own key __proto__ and an object without it, where deepEqual reads the prototype', () => {
    // `JSON.parse` writes `__proto__` as an own key. Each object has one key.
    const withOwnProtoKey: unknown = JSON.parse('{"__proto__": {}}');

    expect(deepEqualWithin(withOwnProtoKey, { required: true }, 100)).toBe(false);
    expect(deepEqualWithin({ required: true }, withOwnProtoKey, 100)).toBe(false);
    expect(deepEqual(withOwnProtoKey, { required: true })).toBe(true);
  });

  it('compares the values of two own keys __proto__', () => {
    const first: unknown = JSON.parse('{"__proto__": {"a": 1}}');

    expect(deepEqualWithin(first, JSON.parse('{"__proto__": {"a": 1}}'), 100)).toBe(true);
    expect(deepEqualWithin(first, JSON.parse('{"__proto__": {"a": 2}}'), 100)).toBe(false);
  });

  it('gives false for a key that the other object has only as a key that is not enumerable', () => {
    const withHiddenKey = Object.defineProperty({ b: 1 }, 'a', { value: 1, enumerable: false });

    expect(deepEqualWithin({ a: 1 }, withHiddenKey, 100)).toBe(false);
  });

  it('counts each item of two lists and each key of two objects as one comparison', () => {
    // The 2 items of the lists, and the 1 key of each of the 2 pairs of objects.
    const first = [{ a: 1 }, { b: 2 }];
    const second = [{ a: 1 }, { b: 2 }];

    expect(deepEqualWithin(first, second, 4)).toBe(true);
    expect(deepEqualWithin(first, second, 3)).toBe(false);
  });

  it('counts the keys of an object in an object', () => {
    // The 2 keys of the objects, and the 1 key of each of the 2 pairs of inner objects.
    const first = { a: { x: 1 }, b: { y: 2 } };
    const second = { a: { x: 1 }, b: { y: 2 } };

    expect(deepEqualWithin(first, second, 4)).toBe(true);
    expect(deepEqualWithin(first, second, 3)).toBe(false);
  });

  it('counts an item that is the same object in both lists as one comparison', () => {
    const shared = { a: [1, 2, 3] };

    expect(deepEqualWithin([shared, 1, 'a'], [shared, 1, 'a'], 3)).toBe(true);
    expect(deepEqualWithin([shared, 1, 'a'], [shared, 1, 'a'], 2)).toBe(false);
  });

  it('needs no comparison for one object, for two equal values that are no object, and for two empty values', () => {
    const shared = { a: [1, 2, 3] };

    expect(deepEqualWithin(shared, shared, 0)).toBe(true);
    expect(deepEqualWithin(5, 5, 0)).toBe(true);
    expect(deepEqualWithin([], [], 0)).toBe(true);
    expect(deepEqualWithin({}, {}, 0)).toBe(true);
  });

  it('counts each place of a list that two values hold many times', () => {
    // A list of 3 levels has 2 items at the first level, 4 at the second and 8 at the third
    // one, in 1, 2 and 4 pairs of lists. The 8 lists of the last level are empty.
    expect(deepEqualWithin(listThatDoubles(3), listThatDoubles(3), 14)).toBe(true);
    expect(deepEqualWithin(listThatDoubles(3), listThatDoubles(3), 13)).toBe(false);
  });

  it('ends for two values that would need 2^28 comparisons', () => {
    expect(deepEqualWithin(listThatDoubles(28), listThatDoubles(28), 1_000_000)).toBe(false);
  });

  it('counts 1 more comparison for each 500 characters of a text that is an item of a list', () => {
    // The 1 item of the lists, and 2 more for the 1000 characters of the text.
    expect(deepEqualWithin([textOf(1000)], [textOf(1000)], 3)).toBe(true);
    expect(deepEqualWithin([textOf(1000)], [textOf(1000)], 2)).toBe(false);
  });

  it('counts 1 more comparison for each 500 characters of a text that is the value of a key', () => {
    // The 1 key of the objects, and 2 more for the 1000 characters of the text.
    expect(deepEqualWithin({ a: textOf(1000) }, { a: textOf(1000) }, 3)).toBe(true);
    expect(deepEqualWithin({ a: textOf(1000) }, { a: textOf(1000) }, 2)).toBe(false);
  });

  it('counts nothing more for a text of 499 characters, and 1 more for 500 to 999 characters', () => {
    expect(deepEqualWithin([textOf(499)], [textOf(499)], 1)).toBe(true);
    expect(deepEqualWithin([textOf(500)], [textOf(500)], 1)).toBe(false);
    expect(deepEqualWithin([textOf(500)], [textOf(500)], 2)).toBe(true);
    expect(deepEqualWithin([textOf(999)], [textOf(999)], 2)).toBe(true);
    expect(deepEqualWithin([textOf(1000)], [textOf(1000)], 2)).toBe(false);
  });

  it('counts the characters of a text that is the same object in both lists too', () => {
    // No code can tell one text object from two equal ones.
    const shared = textOf(1000);

    expect(deepEqualWithin([shared], [shared], 3)).toBe(true);
    expect(deepEqualWithin([shared], [shared], 2)).toBe(false);
  });

  it('counts the texts of a list one after the other', () => {
    // The 3 items of the lists, and 1 more for each of the 3 texts.
    const texts = (): string[] => [textOf(500), textOf(500), textOf(500)];

    expect(deepEqualWithin(texts(), texts(), 6)).toBe(true);
    expect(deepEqualWithin(texts(), texts(), 5)).toBe(false);
  });

  it('does not count the characters of a text that is the whole value', () => {
    expect(deepEqualWithin(textOf(1000), textOf(1000), 0)).toBe(true);
    expect(deepEqualWithin(textOf(1000), `${textOf(999)}b`, 0)).toBe(false);
  });

  it('gives false for two long texts with one other character, within the limit', () => {
    expect(deepEqualWithin([textOf(1000)], [`${textOf(999)}b`], 100)).toBe(false);
    expect(deepEqualWithin([`${textOf(999)}b`], [textOf(1000)], 100)).toBe(false);
    expect(deepEqualWithin({ a: textOf(1000) }, { a: `${textOf(999)}b` }, 100)).toBe(false);
  });

  it('ends for one long text at 2^18 places, where every pair of texts has 2^20 characters', () => {
    // The comparison of every pair would read 2^38 characters.
    const first = listThatDoubles(18, textOf(2 ** 20));
    const second = listThatDoubles(18, textOf(2 ** 20));

    expect(deepEqualWithin(first, second, 1_000_000)).toBe(false);
  });
});

describe('isSameComputedValue', () => {
  it('gives true for two equal values, and false for two values that are not equal', () => {
    expect(isSameComputedValue([{ a: 1 }], [{ a: 1 }])).toBe(true);
    expect(isSameComputedValue([{ a: 1 }], [{ a: 2 }])).toBe(false);
    expect(isSameComputedValue('a', 'a')).toBe(true);
    expect(isSameComputedValue(undefined, null)).toBe(false);
  });

  it('gives true for a value that is NaN again', () => {
    expect(isSameComputedValue(NaN, NaN)).toBe(true);
    expect(isSameComputedValue({ minimum: NaN }, { minimum: NaN })).toBe(true);
    expect(isSameComputedValue(NaN, 0)).toBe(false);
  });

  it('gives false for a list that got a value at an empty place', () => {
    // eslint-disable-next-line no-sparse-arrays
    expect(isSameComputedValue([, 1], [5, 1])).toBe(false);
  });

  it('gives false for an object with an own key __proto__ and another object with one key', () => {
    expect(isSameComputedValue(JSON.parse('{"__proto__": {}}'), { required: true })).toBe(false);
  });

  it('compares two lists of 1000000 items, and gives false for two equal lists with one more', () => {
    const numbers = (length: number): number[] => Array.from({ length }, (_unused, index) => index);

    expect(isSameComputedValue(numbers(1_000_000), numbers(1_000_000))).toBe(true);
    expect(isSameComputedValue(numbers(1_000_001), numbers(1_000_001))).toBe(false);
  });

  it('compares two lists of 999 texts of 500000 characters, and gives false for two equal lists with one more', () => {
    // Each text counts 1 as an item and 1000 for its characters: 999999 and 1001000.
    const text = 'a'.repeat(500_000);
    const texts = (length: number): string[] => Array.from({ length }, () => text);

    expect(isSameComputedValue(texts(999), texts(999))).toBe(true);
    expect(isSameComputedValue(texts(1000), texts(1000))).toBe(false);
  });

  it('gives false for two values that hold themselves', () => {
    const nodeThatHoldsItself = (): Record<string, unknown> => {
      const node: Record<string, unknown> = { name: 'node' };
      node['self'] = node;
      return node;
    };

    expect(isSameComputedValue(nodeThatHoldsItself(), nodeThatHoldsItself())).toBe(false);
  });

  it('gives false for two values whose read throws', () => {
    const valueThatThrows = (): Record<string, unknown> =>
      Object.defineProperty({}, 'a', {
        enumerable: true,
        get: () => {
          throw new Error('no read');
        },
      });

    expect(isSameComputedValue(valueThatThrows(), valueThatThrows())).toBe(false);
  });
});
