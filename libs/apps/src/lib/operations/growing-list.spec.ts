import { describe, expect, it } from 'vitest';
import { longestGrowingList } from './growing-list';
import { growingListByTrial } from './plain-changes.spec.utils';

function permutationsOf(numbers: number[]): number[][] {
  if (numbers.length === 0) {
    return [[]];
  }
  return numbers.flatMap((number, index) =>
    permutationsOf(numbers.filter((_other, position) => position !== index)).map((rest) => [
      number,
      ...rest,
    ]),
  );
}

describe('longestGrowingList', () => {
  it('gives the longest list of numbers that grows', () => {
    expect(longestGrowingList([])).toEqual([]);
    expect(longestGrowingList([7])).toEqual([7]);
    expect(longestGrowingList([3, 0, 1, 2])).toEqual([0, 1, 2]);
  });

  it('gives the list with the smaller number at the first difference', () => {
    expect(longestGrowingList([1, 0])).toEqual([0]);
    expect(longestGrowingList([2, 3, 0, 1])).toEqual([0, 1]);
    expect(longestGrowingList([0, 3, 2, 1])).toEqual([0, 1]);
  });

  it('gives the list of a trial of every part, for every order of 7 numbers', () => {
    const orders = permutationsOf([0, 2, 3, 5, 6, 8, 9]);

    const wrongOrders = orders.filter(
      (numbers) => String(longestGrowingList(numbers)) !== String(growingListByTrial(numbers)),
    );

    expect(orders).toHaveLength(5_040);
    expect(wrongOrders).toEqual([]);
  });
});
