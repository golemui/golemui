import { expect, it } from 'vitest';
import { numberOf } from './number-of';

it('gives the same number for one object, and another one for an object with the same content', () => {
  const question = { page: 'customer' };

  expect(numberOf(question)).toBe(numberOf(question));
  expect(numberOf({ page: 'customer' })).not.toBe(numberOf(question));
});
