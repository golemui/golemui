import { describe, expect, it } from 'vitest';
import type { AppSource } from '../../format/app-document.js';
import type { JsonObject } from '../../format/json-value.js';
import { stepFailure } from '../requests/step-failure.js';
import { keyOfSource, withSortedKeys } from './source-key.js';

const SOURCE: AppSource = { request: 'requests.orders.list' };

function keyOf(args: JsonObject, source = SOURCE): string {
  return keyOfSource(source, { args });
}

describe('withSortedKeys', () => {
  it('keeps the text of an object of the host, such as a `Date`', () => {
    const textOf = (day: string) =>
      JSON.stringify(withSortedKeys({ day: new Date(day) as unknown as string }));

    expect(textOf('2026-01-05')).toBe('{"day":"2026-01-05T00:00:00.000Z"}');
    expect(textOf('2026-01-05')).not.toBe(textOf('2026-01-06'));
  });
});

describe('keyOfSource', () => {
  it('is the same for the same args in another order, at each depth', () => {
    const first = { a: 1, b: { c: [{ d: 1, e: 2 }], f: null } };
    const second = { b: { f: null, c: [{ e: 2, d: 1 }] }, a: 1 };

    expect(keyOf(first)).toBe(keyOf(second));
  });

  it('is another one for another request, another arg and another `pick`', () => {
    const keys = [
      keyOf({}),
      keyOf({ a: 1 }),
      keyOf({ a: '1' }),
      keyOf({ a: [1, 2] }),
      keyOf({ a: [2, 1] }),
      keyOf({ a: null }),
      keyOf({ a: { b: 1 } }),
      keyOf({ a: [['b', 1]] }),
      keyOf({}, { request: 'requests.orders.get' }),
      keyOf({}, { ...SOURCE, pick: [] }),
      keyOf({}, { ...SOURCE, pick: ['id'] }),
    ];

    expect(new Set(keys).size).toBe(keys.length);
  });

  it('is one key for each failure with the same code, and never the key of args', () => {
    const failed = (message: string) =>
      keyOfSource(SOURCE, { failure: stepFailure('VALUE_TOO_LARGE', message) });

    expect(failed('one')).toBe(failed('two'));
    expect(failed('one')).not.toBe(keyOf({}));
    expect(failed('one')).not.toBe(
      keyOfSource(SOURCE, { failure: stepFailure('INVALID_REQUEST_ARGS', 'one') }),
    );
  });

  it('reads an arg with the name `__proto__`', () => {
    const args = (value: number) => JSON.parse(`{"__proto__":${value}}`) as JsonObject;

    expect(keyOf(args(1))).not.toBe(keyOf(args(2)));
    expect(keyOf(args(1))).not.toBe(keyOf({}));
  });
});
