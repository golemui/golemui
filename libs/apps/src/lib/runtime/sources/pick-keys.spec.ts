import { describe, expect, it } from 'vitest';
import type { JsonValue } from '../../format/json-value.js';
import { pickKeys } from './pick-keys.js';

describe('pickKeys', () => {
  it('keeps the keys of an object', () => {
    expect(pickKeys({ id: 1, name: 'Ada', notes: 'long' }, ['id', 'name'])).toEqual({
      id: 1,
      name: 'Ada',
    });
  });

  it('keeps the keys of each row of a list, and a row that is no object stays', () => {
    const rows: JsonValue = [{ id: 1, notes: 'long' }, 'text', null, [2], { notes: 'long' }];

    expect(pickKeys(rows, ['id'])).toEqual([{ id: 1 }, 'text', null, [2], {}]);
  });

  it.each([7, 'text', null])('gives the answer %j as it is', (answer) => {
    expect(pickKeys(answer, ['id'])).toBe(answer);
  });

  it('gives the same object with no `pick`', () => {
    const answer = { id: 1 };

    expect(pickKeys(answer, undefined)).toBe(answer);
  });

  it('gives an empty object for an empty `pick`', () => {
    expect(pickKeys({ id: 1 }, [])).toEqual({});
  });

  it('reads own keys only', () => {
    const answer = JSON.parse('{"__proto__":{"a":1},"id":1}') as JsonValue;

    expect(pickKeys({ id: 1 }, ['constructor', '__proto__'])).toStrictEqual({});
    expect(JSON.stringify(pickKeys(answer, ['__proto__']))).toBe('{"__proto__":{"a":1}}');
  });
});
