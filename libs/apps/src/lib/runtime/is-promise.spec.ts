import { describe, expect, it } from 'vitest';
import { isPromise } from './is-promise.js';

describe('isPromise', () => {
  const callable = Object.assign(() => undefined, { then: () => undefined });

  it.each<[string, unknown, boolean]>([
    ['a promise', Promise.resolve(), true],
    ['an object with a method `then`', { then: () => undefined }, true],
    ['a function with a method `then`', callable, true],
    ['an object with another `then`', { then: 1 }, false],
    ['a function', () => undefined, false],
    ['`null`', null, false],
    ['nothing', undefined, false],
    ['a text', 'then', false],
  ])('knows %s', (_name, value, isOne) => {
    expect(isPromise(value)).toBe(isOne);
  });
});
