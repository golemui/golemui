import { describe, expect, it, vi } from 'vitest';
import { errorCodes } from '../errors';
import { ComputationTooLargeError, currentBudget, runComputation } from './computation-budget';
import { countPlaces, ValueTooLargeError, withinPlaces } from './value-places';

/**
 * The size of one value of a widget.
 *
 * Run: npx vitest run --config libs/core/vite.config.ts src/lib/utils/value-places.spec.ts
 */

// -----------------------------------------------------------------------------
// Test helpers
// -----------------------------------------------------------------------------

/** Counts each item and each key that is read from the lists and the objects of a value. */
const makeReadCounter = () => {
  let reads = 0;
  const counted = <Value extends object>(value: Value): Value =>
    new Proxy(value, {
      get: () => {
        throw new Error('The count must not run code of the host');
      },
      getOwnPropertyDescriptor: (target, key) => {
        if (key !== 'length') {
          reads += 1;
        }
        return Reflect.getOwnPropertyDescriptor(target, key);
      },
    });
  return { counted, readCount: () => reads };
};

/** A list that holds one list two times, in `levels` levels. */
const doubledList = (levels: number, wrap = <Value extends object>(value: Value) => value) => {
  let list: unknown[] = wrap([]);
  for (let level = 0; level < levels; level += 1) {
    list = wrap([list, list]);
  }
  return list;
};

const table = (rowCount: number, columnCount: number) =>
  Array.from({ length: rowCount }, (_row, row) =>
    Object.fromEntries(
      Array.from({ length: columnCount }, (_cell, column) => [
        `column${column}`,
        `cell ${row} ${column}`,
      ]),
    ),
  );

// -----------------------------------------------------------------------------
// Specs
// -----------------------------------------------------------------------------

describe('countPlaces', () => {
  it.each<[string, unknown, number]>([
    ['nothing', undefined, 1],
    ['null', null, 1],
    ['a number', 12, 1],
    ['a function', () => [1, 2, 3], 1],
    ['an empty text', '', 1],
    ['a text of 1 character', 'a', 2],
    ['a text of 100 characters', 'a'.repeat(100), 2],
    ['a text of 101 characters', 'a'.repeat(101), 3],
    ['an empty list', [], 1],
    ['a list of numbers', [1, 2, 3], 4],
    ['a list of texts', ['a', 'b'], 5],
    ['a list with empty places', new Array(5), 6],
    ['an object', { a: 1, b: 2 }, 3],
    ['an object without a prototype', Object.assign(Object.create(null), { a: 1 }), 2],
    ['a list in an object', { rows: [1, 2] }, 4],
    ['rows', [{ name: 'Ada' }, { name: 'Linus' }], 7],
  ])('counts %s', (_, value, places) => {
    expect(countPlaces(value, 1_000)).toBe(places);
  });

  it('counts a list two times when the value holds it two times', () => {
    const list = [1, 2, 3];

    expect(countPlaces([list], 1_000)).toBe(5);
    expect(countPlaces([list, list], 1_000)).toBe(9);
  });

  it('accepts a table of 1,000 rows and 20 columns with the limit of 100,000 places', () => {
    expect(countPlaces(table(1_000, 20), 100_000)).toBe(41_001);
  });

  it.each<[string, () => unknown]>([
    ['a Date', () => new Date(0)],
    ['a File', () => new File(['content'], 'notes.txt')],
    ['a Map', () => new Map([['a', 1]])],
    ['a typed array', () => new Uint8Array(1_000)],
    [
      'an object of a class',
      () =>
        new (class Money {
          amount = [1, 2, 3];
        })(),
    ],
  ])('counts one place for %s', (_, makeValue) => {
    expect(countPlaces(makeValue(), 1_000)).toBe(1);
    expect(countPlaces([makeValue()], 1_000)).toBe(2);
  });

  it('calls no getter of an object or of a list', () => {
    const getter = vi.fn(() => [1, 2, 3]);
    const object = Object.defineProperty({ a: 1 }, 'rows', { get: getter, enumerable: true });
    const list = Object.defineProperty([1, 2], 1, { get: getter, enumerable: true });

    expect(countPlaces(object, 1_000)).toBe(3);
    expect(countPlaces(list, 1_000)).toBe(3);
    expect(getter).not.toHaveBeenCalled();
  });

  describe('the end of the count', () => {
    it('gives the limit plus one for each value above the limit', () => {
      expect(countPlaces([1, 2, 3], 4)).toBe(4);
      expect(countPlaces([1, 2, 3], 3)).toBe(4);
      expect(countPlaces([1, 2, 3], 1)).toBe(2);
      expect(countPlaces('a'.repeat(1_000), 5)).toBe(6);
    });

    it('reads at most as many places as the limit in a list that is doubled 28 times', () => {
      const { counted, readCount } = makeReadCounter();

      expect(countPlaces(doubledList(28, counted), 1_000)).toBe(1_001);
      expect(readCount()).toBeGreaterThan(900);
      expect(readCount()).toBeLessThanOrEqual(1_001);
    });

    it('reads at most as many places as the limit in 3,000 rows with one list of 3,000 numbers', () => {
      const { counted, readCount } = makeReadCounter();
      const numbers = counted(Array.from({ length: 3_000 }, (_, index) => index));
      const rows = counted(Array.from({ length: 3_000 }, () => numbers));

      expect(countPlaces(rows, 100_000)).toBe(100_001);
      expect(readCount()).toBeLessThanOrEqual(100_001);
    });

    it('reads no item of a list that is longer than the limit', () => {
      const { counted, readCount } = makeReadCounter();

      expect(countPlaces(counted(new Array(5_000_000)), 100_000)).toBe(100_001);
      expect(readCount()).toBe(0);
    });

    it('gives the number of all the keys for an object with more keys than the limit', () => {
      const object = Object.fromEntries(Array.from({ length: 50 }, (_, index) => [index, 0]));

      expect(countPlaces(object, 10)).toBe(51);
      expect(countPlaces([object], 10)).toBe(52);
    });

    it('is above the limit of 100,000 places for a text of 10,000,000 characters', () => {
      expect(countPlaces('a'.repeat(10_000_000), 100_000)).toBe(100_001);
    });

    it('ends for a list that holds itself, and for a very deep list', () => {
      const cycle: unknown[] = [];
      cycle.push(cycle);
      let deep: unknown[] = [];
      for (let level = 0; level < 200_000; level += 1) {
        deep = [deep];
      }

      expect(countPlaces(cycle, 1_000)).toBe(1_001);
      expect(countPlaces(deep, 100_000)).toBe(100_001);
      expect(countPlaces(deep, 300_000)).toBe(200_001);
    });
  });
});

describe('withinPlaces', () => {
  it('gives the same value back for a value within the limit, and for no limit', () => {
    const value = [1, 2, 3];

    expect(withinPlaces(value, 4)).toBe(value);
    expect(withinPlaces(value, undefined)).toBe(value);
  });

  it('throws an error with a code of its own, whose message names the limit', () => {
    const tooLarge = () => withinPlaces([1, 2, 3], 3);

    expect(tooLarge).toThrow(ValueTooLargeError);
    expect(tooLarge).toThrow(/more than 3 places/);
    expect(errorCodes.valueTooLargeError).toBe(52);
    expect(new ValueTooLargeError(3)).toMatchObject({ code: 52, name: 'ValueTooLargeError' });
  });

  it('accepts no value for a limit that is no number', () => {
    expect(() => withinPlaces(1, NaN)).toThrow(ValueTooLargeError);
    runComputation({ steps: 5, builtSize: 5 }, () => {
      expect(() => withinPlaces(1, NaN)).toThrow(ValueTooLargeError);
    });
  });

  it('gives a value that holds itself back for a limit of Infinity', () => {
    const node: Record<string, unknown> = {};
    node['parent'] = node;

    runComputation({ steps: 0, builtSize: 1 }, () => {
      // This line fails when `Infinity` starts a count. For `node` such a count has no end.
      expect(withinPlaces([1, 2, 3], Infinity)).toEqual([1, 2, 3]);
      expect(withinPlaces(node, Infinity)).toBe(node);
    });
  });

  it.each([-1, -5, -Infinity])(
    'accepts no value for the limit %s, and gives the budget nothing back',
    (limit) => {
      runComputation({ steps: 0, builtSize: 100 }, () => {
        expect(() => withinPlaces([1, 2, 3], limit)).toThrow(ValueTooLargeError);
        expect(currentBudget()?.builtSizeLeft).toBe(99);
      });
    },
  );

  it('takes the places that it counted from the budget of the computation', () => {
    runComputation({ steps: 0, builtSize: 100 }, () => {
      withinPlaces([1, 2, 3], 10);
      expect(currentBudget()?.builtSizeLeft).toBe(96);

      expect(() => withinPlaces([1, 2, 3], 0)).toThrow(ValueTooLargeError);
      expect(currentBudget()?.builtSizeLeft).toBe(95);

      // The count stops at 11 places.
      expect(() => withinPlaces(Array(50).fill(0), 10)).toThrow(ValueTooLargeError);
      expect(currentBudget()?.builtSizeLeft).toBe(84);

      withinPlaces([1, 2, 3], undefined);
      expect(currentBudget()?.builtSizeLeft).toBe(84);

      // The 30 keys are all listed.
      expect(() => withinPlaces({ ...Array(30).fill(0) }, 10)).toThrow(ValueTooLargeError);
      expect(currentBudget()?.builtSizeLeft).toBe(53);
    });
  });

  it('does not read a value when the computation used all its built size after a limit', () => {
    const { counted, readCount } = makeReadCounter();
    const list = counted([1, 2, 3]);

    runComputation({ steps: 10, builtSize: 4 }, () => {
      withinPlaces(list, 10);
      // The second count passes the limit. The third one uses the size after the limit, and the
      // fourth one passes it.
      expect(() => withinPlaces(list, 10)).toThrow(ComputationTooLargeError);
      expect(withinPlaces(list, 10)).toBe(list);
      expect(() => withinPlaces(list, 10)).toThrow(ComputationTooLargeError);
      expect(readCount()).toBe(12);

      expect(() => withinPlaces(list, 10)).toThrow(ComputationTooLargeError);
      expect(readCount()).toBe(12);
    });
  });
});
