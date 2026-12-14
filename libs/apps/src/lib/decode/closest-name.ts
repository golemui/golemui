const MOST_CHANGES_FOR_A_HINT = 2;

/**
 * Counts the characters to add, to remove or to change so that one text becomes the other (the
 * Levenshtein distance).
 *
 * @param from The first text.
 * @param to The second text.
 * @returns The number of changes. `0` for equal texts.
 */
export function editDistance(from: string, to: string): number {
  // `previousRow[column]` is the distance between the first `row - 1` characters of `from` and
  // the first `column` characters of `to`.
  let previousRow = Array.from({ length: to.length + 1 }, (_unused, column) => column);
  for (let row = 1; row <= from.length; row += 1) {
    const currentRow = [row];
    for (let column = 1; column <= to.length; column += 1) {
      const changeCost = from[row - 1] === to[column - 1] ? 0 : 1;
      currentRow.push(
        Math.min(
          previousRow[column] + 1,
          currentRow[column - 1] + 1,
          previousRow[column - 1] + changeCost,
        ),
      );
    }
    previousRow = currentRow;
  }
  return previousRow[to.length];
}

/**
 * Finds the allowed name that an author most likely meant, for a "Did you mean" hint.
 *
 * A name counts only when it needs at most two changes, and fewer changes than the written text
 * has characters. A name that differs only in upper and lower case needs no change.
 *
 * @param written The text that is not an allowed name.
 * @param names The allowed names. The first one wins when two need the same number of changes.
 * @returns The closest name, or `undefined` when no name is close.
 *
 * @example
 * ```ts
 * closestName('titel', ['path', 'title']); // 'title'
 * closestName('theme', ['path', 'title']); // undefined
 * ```
 */
export function closestName(written: string, names: readonly string[]): string | undefined {
  let closest: string | undefined;
  let fewestChanges = Math.min(MOST_CHANGES_FOR_A_HINT + 1, written.length);
  for (const name of names) {
    const changes = name.toLowerCase() === written.toLowerCase() ? 0 : editDistance(written, name);
    if (changes < fewestChanges) {
      closest = name;
      fewestChanges = changes;
    }
  }
  return closest;
}
