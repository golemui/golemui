import { MOST_NESTING_LEVELS } from '../decode/decoders.js';
import type { PlainObject } from '../decode/describe-value.js';
import { isPlainObject, valueOfKey } from '../decode/describe-value.js';
import { childPointer } from '../decode/json-pointer.js';
import { OperationFault } from './operation-fault.js';

/** An object or a list of a document. An instance of a class is none, because JSON has none. */
export type Container = PlainObject | unknown[];

/** The key of a value in an object, or its position in a list. */
type KeyOfValue = string | number;

/**
 * The most places that the operations of one batch visit. Each call of `countPlaces` counts one
 * kind of work whose cost can grow with the size of the document or of the batch.
 */
export const MOST_PLACES = 1_000_000;

/** The work of one batch until now. */
export type BatchWork = { placeCount: number };

/** What is different between two values. */
export type Difference = {
  /** The JSON Pointer of the first different place. It starts at the compared value. */
  place: string;
  expected: unknown;
  got: unknown;
};

/** To read so many characters of a text costs as much time as one place. */
const CHARACTERS_OF_ONE_PLACE = 256;

/** The place in a copy that holds one value. */
type Slot = { container: Container; key: KeyOfValue };

/** Position 0, or digits with no 0 before them. */
const POSITION_PATTERN = /^(?:0|[1-9][0-9]*)$/;

/**
 * Starts the count of the work of one batch.
 *
 * @returns A count of 0 places.
 */
export function newBatchWork(): BatchWork {
  return { placeCount: 0 };
}

/**
 * Counts places that an operation visits. Call it before the work.
 *
 * @param work - The work of the batch.
 * @param count - The number of the places.
 * @throws An `OperationFault` when the batch visits more places than the limit.
 */
export function countPlaces(work: BatchWork, count: number): void {
  work.placeCount += count;
  if (work.placeCount > MOST_PLACES) {
    const message =
      `The batch causes too much work: its operations visit more than ${MOST_PLACES} places. ` +
      'Send smaller batches. In place of a "copy" of a very large value, use an "add" with the ' +
      'value.';
    throw new OperationFault('LIMIT_EXCEEDED', undefined, message);
  }
}

/**
 * Counts the characters of a path, of a name or of a compared text. A batch that code built can
 * hold one long text many times, so the size of the batch is not enough.
 *
 * @param work - The work of the batch.
 * @param text - The text that an operation reads.
 * @throws An `OperationFault` when the batch visits more places than the limit.
 */
export function countCharacters(work: BatchWork, text: string): void {
  countPlaces(work, Math.floor(text.length / CHARACTERS_OF_ONE_PLACE));
}

/**
 * Checks the level of an object or of a list. Between two operations, a `move` can put one value
 * into another one, so the working copy can have more levels than a document.
 *
 * @param levelCount - The number of the objects and lists around it.
 * @throws An `OperationFault` for a value with too many levels.
 */
export function checkLevel(levelCount: number): void {
  if (levelCount >= MOST_NESTING_LEVELS) {
    const message =
      `The operation reads a value with more than ${MOST_NESTING_LEVELS} levels of nesting. ` +
      'Use a value with fewer levels.';
    throw new OperationFault('LIMIT_EXCEEDED', undefined, message);
  }
}

/**
 * Says if a value is an object or a list of a document.
 *
 * @param value - Any value.
 * @returns `false` for a text, a number, `null` and an instance of a class.
 */
export function isContainer(value: unknown): value is Container {
  return Array.isArray(value) || isPlainObject(value);
}

/**
 * Gives the position that a part of a path names.
 *
 * @param part - The part.
 * @returns `undefined` for a text that is no position, such as `01` or `-1`.
 */
export function positionOfPart(part: string): number | undefined {
  return POSITION_PATTERN.test(part) ? Number(part) : undefined;
}

/**
 * Reads the value that a part of a path names in a value.
 *
 * @param value - The value that the parts before it name.
 * @param part - A key of an object or a position in a list.
 * @returns `undefined` when the part names nothing. A key that an object inherits names nothing,
 * and so does each part below a text.
 */
export function valueOfPart(value: unknown, part: string): unknown {
  if (Array.isArray(value)) {
    const position = positionOfPart(part);
    return position === undefined ? undefined : value[position];
  }
  return isPlainObject(value) ? valueOfKey(value, part) : undefined;
}

/**
 * Writes a value into a container of the batch.
 *
 * @param container - An object or a list that belongs to the batch.
 * @param key - A key, which is not `__proto__` unless the container has it as an own key.
 * @param value - The new value.
 */
export function setValue(container: Container, key: KeyOfValue, value: unknown): void {
  (container as { [key: KeyOfValue]: unknown })[key] = value;
}

/**
 * Copies one object or list, and not the values inside it.
 *
 * @param container - An object or a list of the document.
 * @returns The copy. An own key `__proto__` stays an own key, so that the validator can report it.
 */
export function shallowCopyOf(container: Container): Container {
  return Array.isArray(container) ? container.slice() : { ...container };
}

/**
 * Gives the keys of an object that have a value. A key with `undefined` counts as missing, because
 * JSON has no such value.
 *
 * @param object - An object of the document or of the batch.
 * @returns The keys in the order of the object.
 */
export function keysWithValue(object: PlainObject): string[] {
  return Object.keys(object).filter((key) => object[key] !== undefined);
}

/**
 * Visits a value and every value inside it, a value before the ones inside it. Each deep copy
 * and each comparison of a batch uses this function, so the count and the limit of the levels hold
 * for both.
 *
 * @param work - The work of the batch. Each visited value counts.
 * @param value - The value.
 * @param partner - What the caller holds for the value, such as the value to compare it with.
 * @param visit - Gets a value and its partner. It returns the function that gives the partner of
 * each value inside, `'skip'` to leave out the values inside, or `undefined` to end the walk.
 * @param trail - The keys from the first value to the visited one. At the end of a walk that
 * `visit` ended, it has the keys of the last visited value.
 * @returns `true` when the walk visited everything.
 * @throws An `OperationFault` for a value with too many levels, and for a batch above its limit.
 */
export function walkValue<Partner>(
  work: BatchWork,
  value: unknown,
  partner: Partner,
  visit: (value: unknown, partner: Partner) => ((key: KeyOfValue) => Partner) | 'skip' | undefined,
  trail: KeyOfValue[] = [],
): boolean {
  countPlaces(work, 1);
  const partnerOf = visit(value, partner);
  if (partnerOf === undefined) {
    return false;
  }
  if (partnerOf === 'skip' || !isContainer(value)) {
    return true;
  }
  checkLevel(trail.length);
  for (const key of Array.isArray(value) ? value.keys() : keysWithValue(value)) {
    trail.push(key);
    const valueInside = (value as { [key: KeyOfValue]: unknown })[key];
    if (!walkValue(work, valueInside, partnerOf(key), visit, trail)) {
      return false;
    }
    trail.pop();
  }
  return true;
}

/**
 * Copies a value at every level. Each character of a text and of a key counts too, because many
 * copies of one long text make a very large document.
 *
 * @param work - The work of the batch.
 * @param value - The value to copy.
 * @param onCopy - Gets each object and each list with its copy.
 * @returns A value that shares no object and no list with the original.
 * @throws An `OperationFault` for a value above a limit.
 */
export function copyOfValue(
  work: BatchWork,
  value: unknown,
  onCopy: (container: Container, itsCopy: Container) => void = () => undefined,
): unknown {
  const result = [value];
  walkValue<Slot>(work, value, { container: result, key: 0 }, (part, slot) => {
    if (typeof part === 'string') {
      countPlaces(work, part.length);
    }
    if (!isContainer(part)) {
      return 'skip';
    }
    const copy = shallowCopyOf(part);
    setValue(slot.container, slot.key, copy);
    onCopy(part, copy);
    return (key) => {
      if (typeof key === 'string') {
        countPlaces(work, key.length);
      }
      return { container: copy, key };
    };
  });
  return result[0];
}

/**
 * Compares two JSON values.
 *
 * @param work - The work of the batch.
 * @param value - The expected value. Only visited values count, so it comes from the batch: the
 * same value of the document could be compared again and again.
 * @param other - The value to compare with it.
 * @param keyOrder - `compared` when another order of the keys of an object is a difference.
 * @returns The first difference, or `undefined` for two equal values.
 * @throws An `OperationFault` for a value above a limit.
 */
export function differenceOf(
  work: BatchWork,
  value: unknown,
  other: unknown,
  keyOrder: 'compared' | 'ignored',
): Difference | undefined {
  const trail: KeyOfValue[] = [];
  let difference: Omit<Difference, 'place'> | undefined;
  walkValue(
    work,
    value,
    other,
    (part, otherPart) => {
      if (typeof part === 'string') {
        // The next line reads each character of two equal texts.
        countCharacters(work, part);
      }
      if (part === otherPart) {
        // One object at both places has no difference inside.
        return 'skip';
      }
      if (isPlainObject(part) && isPlainObject(otherPart)) {
        const keys = keysWithValue(part);
        const otherKeys = keysWithValue(otherPart);
        if (otherKeys.length > keys.length) {
          // The walk compares the keys of `part` only, so it does not find this key.
          countPlaces(work, otherKeys.length);
          const isMissing = (key: string) => valueOfKey(part, key) === undefined;
          const missingKey = otherKeys.find(isMissing) as string;
          trail.push(missingKey);
          difference = { expected: undefined, got: otherPart[missingKey] };
          return undefined;
        }
        if (keyOrder === 'compared' && keys.some((key, index) => key !== otherKeys[index])) {
          difference = { expected: part, got: otherPart };
          return undefined;
        }
        return (key) => valueOfKey(otherPart, String(key));
      }
      const areLists = Array.isArray(part) && Array.isArray(otherPart);
      if (areLists && part.length === otherPart.length) {
        return (key) => otherPart[Number(key)];
      }
      difference = { expected: part, got: otherPart };
      return undefined;
    },
    trail,
  );
  return difference && { place: trail.reduce<string>(childPointer, ''), ...difference };
}
