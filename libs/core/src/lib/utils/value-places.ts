import { errorCodes } from '../errors.js';
import { assertBuiltSizeIsLeft, chargeBuiltSize } from './computation-budget.js';
import { isPlainObject } from './object.js';

/** The characters of a text that count as one place. */
const CHARACTERS_PER_PLACE = 100;

/** Thrown for a value of a widget that has more places than the limit, see {@link countPlaces}. */
export class ValueTooLargeError extends Error {
  readonly code = errorCodes.valueTooLargeError;
  override name = 'ValueTooLargeError';

  constructor(maxPlaces: number) {
    super(
      `The value has more than ${maxPlaces} places. The value itself, each item of a list, each key of an object, and each started ${CHARACTERS_PER_PLACE} characters of a text count as one place. A list that is two times in the value counts two times. Give the widget a smaller value, for example a part of the list.`,
    );
  }
}

/**
 * Counts the places of a value: 1 for the value itself, 1 for each item of a list, 1 for each key
 * of an object, and 1 for each started 100 characters of a text. A list or an object that is two
 * times in the value counts two times, because a widget reads it two times.
 *
 * It reads the values of at most `maxPlaces` items and keys, so it also ends for a value that holds
 * itself. Only the list of the keys of one object is always complete. It calls no getter: a key
 * with a getter counts, and its value does not. An object that is no plain object and no array,
 * such as a `Date` or a `File`, is one place, and nothing inside it counts.
 *
 * @param value - Any value.
 * @param maxPlaces - A finite number. The count stops when it is above this number.
 * @returns The number of places. For a value with more than `maxPlaces` it is a number above
 *   `maxPlaces`, and not the number of all its places.
 *
 * @example
 * ```ts
 * countPlaces([{ name: 'Ada' }, { name: 'Linus' }], 100); // 7
 * // 1 for the list, 2 items, 2 keys, and 2 short texts
 * ```
 */
export function countPlaces(value: unknown, maxPlaces: number): number {
  let places = 1 + placesOfText(value);
  // A list of what is still to count, and no recursion, because a value can be very deep.
  const pending: object[] = [];
  let container = containerOf(value);
  while (container !== undefined && places <= maxPlaces) {
    const keys = Array.isArray(container) ? undefined : Reflect.ownKeys(container);
    const size = keys === undefined ? lengthOf(container) : keys.length;
    places += size;
    if (keys !== undefined && places > maxPlaces) {
      // The form listed all the keys, so the budget of the computation must get all of them.
      return places;
    }
    for (let position = 0; position < size && places <= maxPlaces; position += 1) {
      const key = keys === undefined ? position : keys[position];
      const item = valueWithoutGetter(container, key);
      places += placesOfText(item);
      const inner = containerOf(item);
      if (inner !== undefined) {
        pending.push(inner);
      }
    }
    container = pending.pop();
  }
  return Math.min(places, maxPlaces + 1);
}

/**
 * Checks the size of one value. The counted places are a part of the built size of the computation
 * that runs now, see {@link chargeBuiltSize}.
 *
 * @param value - The value of a prop or of another field of a widget, as the form computed it.
 * @param maxPlaces - The largest number of places, see {@link countPlaces}. `undefined` and
 *   `Infinity` give no limit and no count.
 * @returns `value` itself.
 * @throws {@link ValueTooLargeError} when the value has more places, and `ComputationTooLargeError`
 *   when the computation has no built size left.
 */
export function withinPlaces<Value>(value: Value, maxPlaces: number | undefined): Value {
  if (maxPlaces === undefined || maxPlaces === Infinity) {
    // With no limit, the count of a value that holds itself would not end.
    return value;
  }
  assertBuiltSizeIsLeft();
  // `NaN` and a negative number are a limit of 0.
  const limit = Math.max(0, maxPlaces || 0);
  const places = countPlaces(value, limit);
  chargeBuiltSize(places);
  if (places > limit) {
    throw new ValueTooLargeError(limit);
  }
  return value;
}

function placesOfText(value: unknown): number {
  return typeof value === 'string' ? Math.ceil(value.length / CHARACTERS_PER_PLACE) : 0;
}

/** @returns The value when it is a list or a plain object, whose content counts. */
function containerOf(value: unknown): object | undefined {
  return Array.isArray(value) || isPlainObject(value) ? value : undefined;
}

function lengthOf(list: object): number {
  return valueWithoutGetter(list, 'length') as number;
}

function valueWithoutGetter(container: object, key: PropertyKey): unknown {
  return Object.getOwnPropertyDescriptor(container, key)?.value;
}
