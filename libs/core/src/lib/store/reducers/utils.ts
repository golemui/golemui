import { isPlainObject } from '../../utils/object.js';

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
 * Compares two values as {@link deepEqual} does, with a limit for the work of the call. Three
 * results differ. `NaN` is equal to `NaN`. An empty place of a list is equal only to an empty
 * place, where `deepEqual` does not read an empty place of its first list. Each key of an object
 * must be a key that `Object.keys` gives for the other object, where `deepEqual` also accepts a
 * key of its prototype, such as `__proto__`.
 *
 * @param a - A value.
 * @param b - The value to compare with `a`.
 * @param maxComparisons - The most comparisons of the call. Each item of two arrays that are
 *   compared is one comparison, and so is each key of two plain objects. An item or the value of
 *   a key that is a text is one more comparison for each 500 characters of the text. A text that
 *   is the whole value has no count.
 * @returns True when the values are equal and the call needed no more than `maxComparisons`
 *   comparisons. Two values that need more count as not equal.
 *
 * @example
 * ```ts
 * deepEqualWithin([1, { a: 2 }], [1, { a: 2 }], 3); // true: 2 items and 1 key
 * deepEqualWithin([1, { a: 2 }], [1, { a: 2 }], 2); // false
 * deepEqualWithin(['a'.repeat(1000)], ['a'.repeat(1000)], 3); // true: 1 item and 1000 characters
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
    return areEqualListsWithin(a, b, count);
  }
  if (isPlainObject(a) && isPlainObject(b)) {
    return areEqualObjectsWithin(a, b, count);
  }
  return false;
}

function areEqualListsWithin(a: unknown[], b: unknown[], count: ComparisonCount): boolean {
  const length = a.length;
  if (length !== b.length) {
    return false;
  }
  // Before the read of the items, so that a list over the limit is not read.
  count.left -= length;
  if (count.left < 0) {
    return false;
  }
  for (let index = 0; index < length; index += 1) {
    // An empty place reads as `undefined`, so only `in` tells it from a value.
    if (index in a !== index in b || !isEqualPartWithin(a[index], b[index], count)) {
      return false;
    }
  }
  return true;
}

function areEqualObjectsWithin(
  a: Record<string, unknown>,
  b: Record<string, unknown>,
  count: ComparisonCount,
): boolean {
  const keys = Object.keys(a);
  if (keys.length !== Object.keys(b).length) {
    return false;
  }
  count.left -= keys.length;
  if (count.left < 0) {
    return false;
  }
  for (const key of keys) {
    // `key in b` also finds a key of the prototype. `b.__proto__` is then the prototype, which
    // is equal to `{}`.
    if (
      !Object.prototype.propertyIsEnumerable.call(b, key) ||
      !isEqualPartWithin(a[key], b[key], count)
    ) {
      return false;
    }
  }
  return true;
}

const CHARACTERS_OF_ONE_COMPARISON = 500;

/**
 * Compares an item of two lists, or the value of a key of two objects.
 *
 * `===` reads two equal texts that are two objects character by character. So a text counts by
 * its length, before `===` reads it.
 */
function isEqualPartWithin(a: unknown, b: unknown, count: ComparisonCount): boolean {
  if (typeof a !== 'string') {
    return isEqualWithin(a, b, count);
  }
  count.left -= Math.floor(a.length / CHARACTERS_OF_ONE_COMPARISON);
  // `===` gives false at once for a `b` that is no text, or a text of another length.
  return count.left >= 0 && a === b;
}

// The result of an expression can hold one list or one long text in many places, and an
// expression builds such a result in few steps. A comparison of every place of two such results
// takes too long.
const MAX_COMPARISONS_OF_A_COMPUTED_VALUE = 1_000_000;

/**
 * Compares a computed value of a widget with the value that the derive before gave.
 *
 * @param previous - The value that the derive before gave.
 * @param current - The value of this derive.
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
