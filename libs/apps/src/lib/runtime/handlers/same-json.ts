import { isPlainObject } from '../../decode/describe-value.js';

/**
 * Compares two JSON values.
 *
 * @param first - A JSON value.
 * @param second - Another JSON value.
 * @returns `true` for equal values. The order of the keys of an object does not count. Any other
 * object, such as a file, is equal only to itself, because its keys do not say what it holds.
 * @example
 * isSameJson({ row: { id: 3 }, index: 0 }, { index: 0, row: { id: 3 } }); // true
 */
export function isSameJson(first: unknown, second: unknown): boolean {
  if (first === second || !isListOrObject(first) || !isListOrObject(second)) {
    return first === second;
  }
  const keys = Object.keys(first);
  return (
    Array.isArray(first) === Array.isArray(second) &&
    keys.length === Object.keys(second).length &&
    keys.every((key) => Object.hasOwn(second, key) && isSameJson(first[key], second[key]))
  );
}

function isListOrObject(value: unknown): value is { readonly [key: string]: unknown } {
  return Array.isArray(value) || isPlainObject(value);
}
