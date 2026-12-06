import { isPlainObject } from '../../utils/object';

export const hasWhen = (val: unknown): val is { when: string } => {
  return val !== undefined && typeof val === 'object' && val !== null && 'when' in val;
};

// -----------------------------------------------------------------------------
// Structural comparsion
// -----------------------------------------------------------------------------

/**
 * Compares arrays by their elements and plain objects by their properties,
 * everything else is comppared by reference using `===`.
 */
export function deepEqual(a: unknown, b: unknown): boolean {
  if (a === b) {
    return true;
  }

  if (Array.isArray(a) && Array.isArray(b)) {
    return a.length === b.length && a.every((item, index) => deepEqual(item, b[index]));
  }

  if (isPlainObject(a) && isPlainObject(b)) {
    const keys = Object.keys(a);
    if (keys.length !== Object.keys(b).length) {
      return false;
    }
    return keys.every((key) => key in b && deepEqual(a[key], b[key]));
  }

  return false;
}

/** The comparisons that one call of {@link deepEqualWithin} can still make. */
type ComparisonCount = { left: number };

/**
 * Compares two values as {@link deepEqual} does, with a limit for the work of the call. One
 * result differs: `NaN` is equal to `NaN`.
 *
 * @param maxComparisons - The most comparisons of the call. Each item of two arrays that are
 *   compared is one comparison, and so is each key of two plain objects.
 * @returns True when the values are equal and the call needed no more than `maxComparisons`
 *   comparisons. Two values that need more count as not equal.
 *
 * @example
 * ```ts
 * deepEqualWithin([1, { a: 2 }], [1, { a: 2 }], 3); // true: 2 items and 1 key
 * deepEqualWithin([1, { a: 2 }], [1, { a: 2 }], 2); // false
 * ```
 */
export function deepEqualWithin(a: unknown, b: unknown, maxComparisons: number): boolean {
  // Most calls compare a value with itself, and they need no count.
  return a === b || isEqualWithin(a, b, { left: maxComparisons });
}

function isEqualWithin(a: unknown, b: unknown, count: ComparisonCount): boolean {
  // Only `NaN` is not equal to itself, and a value that is `NaN` again did not change. With
  // `Number.isNaN` in this place, the derive of a form with many widgets was 1% to 2% slower.
  if (a === b || (a !== a && b !== b)) {
    return true;
  }

  if (Array.isArray(a) && Array.isArray(b)) {
    if (a.length !== b.length) {
      return false;
    }
    // Before the read of the items, so that a list over the limit is not read.
    count.left -= a.length;
    return count.left >= 0 && a.every((item, index) => isEqualWithin(item, b[index], count));
  }

  if (isPlainObject(a) && isPlainObject(b)) {
    const keys = Object.keys(a);
    if (keys.length !== Object.keys(b).length) {
      return false;
    }
    count.left -= keys.length;
    return count.left >= 0 && keys.every((key) => key in b && isEqualWithin(a[key], b[key], count));
  }

  return false;
}

// The result of an expression can hold one list in many places, and an expression builds such
// a result in few steps. A comparison of every place of two such results takes too long.
const MAX_COMPARISONS_OF_A_COMPUTED_VALUE = 1_000_000;

/**
 * Compares a computed value of a widget with the value that the derive before gave.
 *
 * @returns True when the two values are equal, also for `NaN` and `NaN`. Two values count as
 *   not equal when their comparison needs more than 1,000,000 comparisons of
 *   {@link deepEqualWithin}, or when they cannot be compared: a read of them throws, or a value
 *   holds itself.
 */
export function isSameComputedValue(previous: unknown, current: unknown): boolean {
  try {
    return deepEqualWithin(previous, current, MAX_COMPARISONS_OF_A_COMPUTED_VALUE);
  } catch {
    return false;
  }
}
