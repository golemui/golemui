import { describe, expect, it } from 'vitest';
import type { BatchWork } from './walk-value';
import {
  checkLevel,
  copyOfValue,
  countCharacters,
  countPlaces,
  differenceOf,
  MOST_PLACES,
  newBatchWork,
  walkValue,
} from './walk-value';

/** Runs a function with a new count, and gives the number of the places that it visited. */
function placesOfRun(run: (work: BatchWork) => unknown): number {
  const work = newBatchWork();
  run(work);
  return work.placeCount;
}

/** Puts a value into a number of lists. */
function nested(value: unknown, levels: number): unknown {
  let result = value;
  for (let level = 0; level < levels; level += 1) {
    result = [result];
  }
  return result;
}

const FAULT_OF_LIMIT = expect.objectContaining({ code: 'LIMIT_EXCEEDED' });

function faultOfRun(run: () => unknown): unknown {
  try {
    run();
  } catch (error) {
    return error;
  }
  return undefined;
}

describe('countPlaces', () => {
  it('accepts exactly 1,000,000 places, and refuses one more', () => {
    const work = newBatchWork();

    expect(MOST_PLACES).toBe(1_000_000);
    expect(faultOfRun(() => countPlaces(work, 999_999))).toBeUndefined();
    expect(faultOfRun(() => countPlaces(work, 1))).toBeUndefined();
    expect(faultOfRun(() => countPlaces(work, 1))).toEqual(FAULT_OF_LIMIT);
  });
});

describe('countCharacters', () => {
  it('counts one place for each 256 characters', () => {
    for (const [length, places] of [
      [0, 0],
      [255, 0],
      [256, 1],
      [1_000, 3],
    ]) {
      expect(placesOfRun((work) => countCharacters(work, 'x'.repeat(length)))).toBe(places);
    }
  });
});

describe('checkLevel', () => {
  it('accepts 99 levels around a container, and refuses 100', () => {
    expect(faultOfRun(() => checkLevel(99))).toBeUndefined();
    expect(faultOfRun(() => checkLevel(100))).toEqual(FAULT_OF_LIMIT);
  });
});

describe('walkValue', () => {
  it('visits a value before the values inside it, each one time', () => {
    const visited: unknown[] = [];
    const value = { a: [1, 'x'], b: null };

    walkValue(newBatchWork(), value, undefined, (part) => {
      visited.push(part);
      return () => undefined;
    });

    expect(visited).toEqual([value, value.a, 1, 'x', null]);
  });

  it('leaves out the values inside a value when the visit says so', () => {
    const visited: unknown[] = [];
    const value = { a: [1, [2]], b: 3 };

    const isComplete = walkValue(newBatchWork(), value, undefined, (part) => {
      visited.push(part);
      return Array.isArray(part) ? 'skip' : () => undefined;
    });

    expect(visited).toEqual([value, value.a, 3]);
    expect(isComplete).toBe(true);
  });

  it('skips a key with the value `undefined`', () => {
    const value = Object.assign(Object.create(null), { a: undefined, b: 1 });

    expect(placesOfRun((work) => copyOfValue(work, value))).toBe(3);
  });

  it('accepts a value with 100 levels, and refuses one with 101 levels', () => {
    expect(faultOfRun(() => copyOfValue(newBatchWork(), nested(1, 100)))).toBeUndefined();
    expect(faultOfRun(() => copyOfValue(newBatchWork(), nested(1, 101)))).toEqual(FAULT_OF_LIMIT);
    expect(faultOfRun(() => copyOfValue(newBatchWork(), nested([], 100)))).toEqual(FAULT_OF_LIMIT);
  });

  it('stops for a value that contains itself', () => {
    const itself: { [key: string]: unknown } = {};
    itself['left'] = itself;
    itself['right'] = itself;

    expect(faultOfRun(() => copyOfValue(newBatchWork(), itself))).toEqual(FAULT_OF_LIMIT);
  });
});

describe('copyOfValue', () => {
  it('gives an equal value with no shared object', () => {
    const value = { a: [{ b: 1 }, []], c: 'x', d: null, e: false };
    const copy = copyOfValue(newBatchWork(), value) as typeof value;

    expect(copy).toEqual(value);
    expect(copy).not.toBe(value);
    expect(copy.a).not.toBe(value.a);
    expect(copy.a[0]).not.toBe(value.a[0]);
    expect(copy.a[1]).not.toBe(value.a[1]);
  });

  it('gives a text, a number and `null` as they are', () => {
    expect(copyOfValue(newBatchWork(), 'text')).toBe('text');
    expect(copyOfValue(newBatchWork(), 7)).toBe(7);
    expect(copyOfValue(newBatchWork(), null)).toBeNull();
  });

  it('keeps an own key `__proto__` as an own key, so that the validator can refuse it', () => {
    const copy = copyOfValue(newBatchWork(), JSON.parse('{ "__proto__": { "x": 1 } }')) as object;

    expect(Object.keys(copy)).toEqual(['__proto__']);
    expect(Object.getPrototypeOf(copy)).toBe(Object.prototype);
    expect('x' in copy).toBe(false);
  });

  it('gives each object and each list with its copy', () => {
    const value = { a: [{ b: 1 }], c: 'x' };
    const pairs: [unknown, unknown][] = [];

    const copy = copyOfValue(newBatchWork(), value, (container, itsCopy) => {
      pairs.push([container, itsCopy]);
    }) as typeof value;

    expect(pairs.map(([container]) => container)).toEqual([value, value.a, value.a[0]]);
    const copies = [copy, copy.a, copy.a[0]];
    expect(pairs.every(([, itsCopy], index) => itsCopy === copies[index])).toBe(true);
  });

  it('counts each value, each character of a text and each character of a key', () => {
    // The object, its key of 3 characters, the text of 5 characters.
    expect(placesOfRun((work) => copyOfValue(work, { abc: 'title' }))).toBe(1 + 3 + 1 + 5);
    expect(placesOfRun((work) => copyOfValue(work, [1, [2, 3]]))).toBe(5);
    expect(placesOfRun((work) => copyOfValue(work, ''))).toBe(1);
  });
});

describe('differenceOf', () => {
  it.each([
    [1, 1],
    ['a', 'a'],
    [null, null],
    [[], []],
    [{}, {}],
    [
      { a: 1, b: [{ c: 2 }] },
      { b: [{ c: 2 }], a: 1 },
    ],
    [{ a: 1 }, { a: 1, b: undefined }],
  ])('gives nothing for %j and %j', (value, other) => {
    expect(differenceOf(newBatchWork(), value, other, 'ignored')).toBeUndefined();
    expect(differenceOf(newBatchWork(), other, value, 'ignored')).toBeUndefined();
  });

  it.each([
    [1, '1', '', 1, '1'],
    [0, false, '', 0, false],
    [null, undefined, '', null, undefined],
    [{}, [], '', {}, []],
    [[1, 2], [1], '', [1, 2], [1]],
    [[1, 2], [1, 3], '/1', 2, 3],
    [{ a: 1 }, {}, '/a', 1, undefined],
    [{}, { a: 1 }, '/a', undefined, 1],
    [{ a: 1 }, { a: 1, b: null }, '/b', undefined, null],
    [{ a: 1 }, { b: 1 }, '/a', 1, undefined],
    [{ 'a/b': [{ c: 'x' }] }, { 'a/b': [{ c: 'y' }] }, '/a~1b/0/c', 'x', 'y'],
    [{ toString: 1 }, {}, '/toString', 1, undefined],
    [{ b: {} }, { b: { c: 1 } }, '/b/c', undefined, 1],
    [['a', 'b'], 'ab', '', ['a', 'b'], 'ab'],
    ['ab', ['a', 'b'], '', 'ab', ['a', 'b']],
    [[1], { 0: 1 }, '', [1], { 0: 1 }],
    [{ 0: 1 }, [1], '', { 0: 1 }, [1]],
  ])('gives the first place where %j and %j differ', (value, other, place, expected, got) => {
    expect(differenceOf(newBatchWork(), value, other, 'ignored')).toEqual({ place, expected, got });
  });

  it('finds another order of the keys only when the caller asks for it', () => {
    const value = { a: 1, b: { c: 1, d: 2 } };
    const other = { a: 1, b: { d: 2, c: 1 } };

    expect(differenceOf(newBatchWork(), value, other, 'ignored')).toBeUndefined();
    expect(differenceOf(newBatchWork(), value, other, 'compared')).toEqual({
      place: '/b',
      expected: value.b,
      got: other.b,
    });
    expect(differenceOf(newBatchWork(), value, structuredClone(value), 'compared')).toBeUndefined();
    // The first key has the same place in both.
    expect(
      differenceOf(newBatchWork(), { a: 1, b: 2, c: 3 }, { a: 1, c: 3, b: 2 }, 'compared'),
    ).toMatchObject({ place: '' });
    expect(
      differenceOf(newBatchWork(), { a: 1, c: 2 }, { a: 1, b: undefined, c: 2 }, 'compared'),
    ).toBeUndefined();
  });

  it('counts each value that it compares, and stops at the first difference', () => {
    expect(placesOfRun((work) => differenceOf(work, { a: [1, 2] }, { a: [1, 2] }, 'ignored'))).toBe(
      4,
    );
    expect(placesOfRun((work) => differenceOf(work, [1, 2, 3], [9, 2, 3], 'ignored'))).toBe(2);
    expect(placesOfRun((work) => differenceOf(work, [], new Array(1_000).fill(0), 'ignored'))).toBe(
      1,
    );
  });

  it('visits no value inside one object that stands at both places', () => {
    const shared = { list: new Array(1_000).fill(0) };

    expect(
      placesOfRun((work) => differenceOf(work, { a: shared }, { a: shared }, 'compared')),
    ).toBe(2);
  });

  it('counts the characters of a long text', () => {
    const text = 'x'.repeat(2_560);

    expect(placesOfRun((work) => differenceOf(work, [text], ['y'], 'ignored'))).toBe(2 + 10);
    // The comparison of two equal texts reads every character.
    expect(placesOfRun((work) => differenceOf(work, [text], [text], 'ignored'))).toBe(2 + 10);
  });

  it('counts the keys of the other object when it has more of them', () => {
    const manyKeys = Object.fromEntries(Array.from({ length: 1_000 }, (_item, key) => [key, 0]));

    expect(placesOfRun((work) => differenceOf(work, {}, manyKeys, 'ignored'))).toBe(1_001);
  });
});
