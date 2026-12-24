/**
 * Finds the longest list of numbers that grows from the first one to the last one, with the numbers
 * in their order. Of several lists with this length, it is the one with the smaller number at the
 * first difference.
 *
 * @param numbers - Different numbers.
 * @returns The numbers of the list. The time grows with n log n.
 * @example
 * longestGrowingList([3, 0, 1, 2]); // [0, 1, 2]
 */
export function longestGrowingList(numbers: readonly number[]): number[] {
  // For each length, the largest number that starts a growing list of this length in the numbers
  // read until now. The loop reads from the end, and a longer list starts with a smaller number.
  const largestStarts: number[] = [];
  const indexesByLength: number[][] = [];
  for (let index = numbers.length - 1; index >= 0; index -= 1) {
    let low = 0;
    let high = largestStarts.length;
    while (low < high) {
      const middle = Math.floor((low + high) / 2);
      if (largestStarts[middle] > numbers[index]) {
        low = middle + 1;
      } else {
        high = middle;
      }
    }
    largestStarts[low] = numbers[index];
    (indexesByLength[low] ??= []).push(index);
  }
  const list: number[] = [];
  let lastIndex = -1;
  for (const indexes of indexesByLength.reverse()) {
    // Of two numbers that start lists of one length, the later one is smaller. The indexes stand
    // from the last one to the first one, so the first one that fits has the smallest number.
    const fits = (index: number) =>
      index > lastIndex && (lastIndex === -1 || numbers[index] > numbers[lastIndex]);
    lastIndex = indexes.find(fits) as number;
    list.push(numbers[lastIndex]);
  }
  return list;
}
