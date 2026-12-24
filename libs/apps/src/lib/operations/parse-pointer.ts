import { MOST_NESTING_LEVELS } from '../decode/decoders.js';

/** The most parts of a path. A document has the same limit of levels, so no place is deeper. */
const MOST_PATH_PARTS = MOST_NESTING_LEVELS;
const WRONG_ESCAPE = /~(?![01])/;

/**
 * Says what a text needs to be the path of an operation.
 *
 * @param pointer - The written text.
 * @returns The words for what the format allows, or `undefined` for a text with no fault.
 */
export function faultOfPointer(pointer: string): string | undefined {
  if (pointer !== '' && !pointer.startsWith('/')) {
    return 'a JSON Pointer such as "/pages/customer/title"';
  }
  if (WRONG_ESCAPE.test(pointer)) {
    return 'a JSON Pointer with "~0" for each "~" of a key and "~1" for each "/" of a key';
  }
  // The text before the first `/` is no part. The limit stops the split of a very long text.
  const partCount = pointer.split('/', MOST_PATH_PARTS + 2).length - 1;
  return partCount > MOST_PATH_PARTS
    ? `a JSON Pointer with at most ${MOST_PATH_PARTS} parts`
    : undefined;
}

/**
 * Splits a JSON Pointer (RFC 6901) into its keys and positions.
 *
 * @param pointer - A pointer with no fault.
 * @returns One text for each part. The whole document has none.
 * @example
 * partsOfPointer('/app/a~1b/0'); // ['app', 'a/b', '0']
 */
export function partsOfPointer(pointer: string): string[] {
  // `~1` first: the `~` that `~0` gives must not become a part of another escape.
  return pointer
    .split('/')
    .slice(1)
    .map((part) => part.replaceAll('~1', '/').replaceAll('~0', '~'));
}

/**
 * Says if a path starts with every part of another path, also when both are equal.
 *
 * @param parts - The parts of the path.
 * @param start - The parts of the other path.
 * @returns `true` for a place inside the other one, and for the same place.
 */
export function startsWithParts(parts: readonly string[], start: readonly string[]): boolean {
  return start.length <= parts.length && start.every((part, index) => parts[index] === part);
}
