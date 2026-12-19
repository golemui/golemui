import { LONGEST_QUOTED_TEXT } from './describe-value.js';

const MOST_CHANGES_FOR_A_HINT = 2;

/**
 * Counts the characters to add, to remove or to change so that one text becomes the other (the
 * Levenshtein distance).
 *
 * @param from The first text.
 * @param to The second text.
 * @param limit The function stops when the texts need this number of changes or more. The default
 *   is no limit.
 * @returns The number of changes, and never more than `limit`. `0` for equal texts.
 */
export function editDistance(from: string, to: string, limit = Infinity): number {
  // `previousRow[column]` is the distance between the first `row - 1` characters of `from` and
  // the first `column` characters of `to`.
  let previousRow = Array.from({ length: to.length + 1 }, (_unused, column) => column);
  for (let row = 1; row <= from.length; row += 1) {
    const currentRow = [row];
    let fewestInRow = row;
    for (let column = 1; column <= to.length; column += 1) {
      const changeCost = from[row - 1] === to[column - 1] ? 0 : 1;
      const changes = Math.min(
        previousRow[column] + 1,
        currentRow[column - 1] + 1,
        previousRow[column - 1] + changeCost,
      );
      currentRow.push(changes);
      fewestInRow = Math.min(fewestInRow, changes);
    }
    // A later row never has a smaller number than this one.
    if (fewestInRow >= limit) {
      return limit;
    }
    previousRow = currentRow;
  }
  return Math.min(previousRow[to.length], limit);
}

/**
 * Finds the allowed name that an author most likely meant, for a "Did you mean" hint.
 *
 * A name counts only when it needs at most two changes, and fewer changes than the written text
 * has characters. A name that differs only in upper and lower case needs no change. A written
 * text that a message quotes only in part gets no name.
 *
 * @param written The text that is not an allowed name.
 * @param names The allowed names. When two names need the same number of changes, the function
 *   returns the first one.
 * @returns The closest name, or `undefined` when no name is close.
 *
 * @example
 * ```ts
 * closestName('titel', ['path', 'title']); // 'title'
 * closestName('theme', ['path', 'title']); // undefined
 * ```
 */
export function closestName(written: string, names: readonly string[]): string | undefined {
  // The time of a comparison is the product of the two lengths, and both texts can come from
  // the document.
  if (written.length > LONGEST_QUOTED_TEXT) {
    return undefined;
  }
  let closest: string | undefined;
  let fewestChanges = Math.min(MOST_CHANGES_FOR_A_HINT + 1, written.length);
  const writtenInLowerCase = written.toLowerCase();
  for (const name of names) {
    const isSameInLowerCase = name.toLowerCase() === writtenInLowerCase;
    // The number of changes is at least the difference of the two lengths. So a long text
    // skips the comparison of each of its characters with each name.
    if (!isSameInLowerCase && Math.abs(name.length - written.length) >= fewestChanges) {
      continue;
    }
    const changes = isSameInLowerCase ? 0 : editDistance(written, name, fewestChanges);
    if (changes < fewestChanges) {
      closest = name;
      fewestChanges = changes;
    }
  }
  return closest;
}
