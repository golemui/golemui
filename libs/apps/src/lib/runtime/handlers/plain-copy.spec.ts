import { describe, expect, it } from 'vitest';
import { plainCopyOf } from './plain-copy.js';

describe('plainCopyOf', () => {
  it('copies the lists and the objects around a value that nothing can copy', () => {
    const file = new Date(0);
    const value = { order: { id: 1 }, list: [{ file }, null, 'text'], file };

    const copy = plainCopyOf(value) as typeof value;

    expect(copy).toEqual(value);
    expect(copy.order).not.toBe(value.order);
    expect(copy.list).not.toBe(value.list);
    expect(copy.list[0]).not.toBe(value.list[0]);
    expect(copy.file).toBe(file);
  });

  it('gives an object that its reader can change', () => {
    const copy = plainCopyOf({ name: 'Ada', city: 'Berlin' }) as { name: string; city?: string };

    copy.name = 'Eve';
    delete copy.city;

    expect(copy).toEqual({ name: 'Eve' });
  });

  it('leaves out a key with no value', () => {
    expect(plainCopyOf({ a: undefined, b: { c: undefined, d: 1 } })).toStrictEqual({ b: { d: 1 } });
  });

  it('ends for an object that contains itself', () => {
    const value: { [key: string]: unknown } = { name: 'Ada' };
    value['self'] = value;
    value['list'] = [value];

    const copy = plainCopyOf(value) as typeof value;

    expect(copy).not.toBe(value);
    expect(copy['self']).toBe(copy);
    expect(copy['list']).toEqual([copy]);
  });

  it('ends for a list that contains itself', () => {
    const list: unknown[] = [1];
    list.push(list);

    const copy = plainCopyOf(list) as unknown[];

    expect(copy).not.toBe(list);
    expect(copy[1]).toBe(copy);
  });

  it('writes no prototype', () => {
    const copy = plainCopyOf(JSON.parse('{ "__proto__": { "isAdmin": true } }')) as object;
    expect(Object.getPrototypeOf(copy)).toBe(Object.prototype);
    expect(Object.keys(copy)).toEqual(['__proto__']);
  });
});
