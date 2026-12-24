import { describe, expect, it } from 'vitest';
import { MOST_NESTING_LEVELS } from '../decode/decoders.js';
import { jsonCopyOf } from './json-copy.js';
import type { Json } from './testing/widgets.js';

describe('jsonCopyOf', () => {
  it('copies each level of a value', () => {
    const value = { rows: [{ name: 'Ada', tags: [] }], total: 0, note: null, isNew: false };

    const copy = jsonCopyOf(value, 'refuse') as Json;

    expect(copy).toEqual({ ok: true, value });
    expect(copy.value).not.toBe(value);
    expect(copy.value.rows[0]).not.toBe(value.rows[0]);
    expect(copy.value.rows[0].tags).not.toBe(value.rows[0].tags);
  });

  it('leaves out a key that is undefined, or names it as a fault', () => {
    const value = { rows: [{ name: undefined, city: 'Girona' }] };

    expect(jsonCopyOf(value, 'leaveOut')).toEqual({
      ok: true,
      value: { rows: [{ city: 'Girona' }] },
    });
    expect((jsonCopyOf(value, 'leaveOut') as Json).value.rows[0]).not.toHaveProperty('name');
    expect(jsonCopyOf(value, 'refuse')).toEqual({
      ok: false,
      faults: [{ path: '/rows/0/name', found: 'nothing' }],
    });
  });

  it.each([
    ['undefined', undefined],
    ['a function', () => 1],
    ['an infinite number', Infinity],
    ['a symbol', Symbol('x')],
    ['a set', new Set()],
    ['an object of a class', new (class Money {})()],
  ])('gives a fault for %s, also in a list', (_name, value) => {
    for (const undefinedKeys of ['leaveOut', 'refuse'] as const) {
      expect(jsonCopyOf(value, undefinedKeys)).toMatchObject({ faults: [{ path: '' }] });
      expect(jsonCopyOf([1, value], undefinedKeys)).toMatchObject({ faults: [{ path: '/1' }] });
    }
  });

  it('gives a fault for an empty place in a list', () => {
    const list: unknown[] = [1];
    list[2] = 3;

    expect(jsonCopyOf(list, 'leaveOut')).toMatchObject({ faults: [{ path: '/1' }] });
  });

  it('ends for an object that contains itself', () => {
    const loop: Json = {};
    loop.self = loop;

    expect(jsonCopyOf(loop, 'leaveOut')).toMatchObject({ ok: false });
  });

  it('ends at once for many objects that name the object around them', () => {
    const node: Json = {};
    node.children = Array.from({ length: 50 }, () => ({ parent: node }));

    const copy = jsonCopyOf(node, 'leaveOut') as Json;

    expect(copy.ok).toBe(false);
    expect(copy.faults).toHaveLength(50);
    expect(copy.faults[0]).toEqual({
      path: '/children/0/parent',
      found: 'an object that contains itself',
    });
  });

  it('copies an object one time that is many times in the value', () => {
    let reads = 0;
    const shared = {
      get name() {
        reads += 1;
        return 'Ada';
      },
    };

    const copy = jsonCopyOf([shared, { deep: shared }, shared], 'refuse') as Json;

    expect(copy.value).toEqual([{ name: 'Ada' }, { deep: { name: 'Ada' } }, { name: 'Ada' }]);
    expect(reads).toBe(1);
  });

  it('refuses a small value that has too many values with its shared lists', () => {
    const nested = (levels: number) => {
      let list: Json = [1];
      for (let level = 0; level < levels; level += 1) {
        list = [list, list];
      }
      return list;
    };

    expect(jsonCopyOf(nested(10), 'refuse')).toMatchObject({ ok: true });
    expect(jsonCopyOf(nested(40), 'refuse')).toEqual({
      ok: false,
      faults: [{ path: '', found: 'more than 10000000 values' }],
    });
  });

  it('counts the levels of a shared object at each of its places', () => {
    const nested = (value: Json, levels: number): Json =>
      levels === 0 ? value : [nested(value, levels - 1)];
    const shared = nested(1, MOST_NESTING_LEVELS - 10);

    expect(jsonCopyOf([shared, nested(shared, 5)], 'refuse')).toMatchObject({ ok: true });
    expect(jsonCopyOf([shared, nested(shared, 20)], 'refuse')).toMatchObject({ ok: false });
    expect(jsonCopyOf([nested(shared, 5), nested(1, 5)], 'refuse')).toMatchObject({ ok: true });
  });

  it('names the place of the first level that is too deep', () => {
    let value: Json = 1;
    for (let level = 0; level <= MOST_NESTING_LEVELS + 1; level += 1) {
      value = level % 2 === 0 ? [value] : { a: value };
    }

    expect(jsonCopyOf(value, 'refuse')).toEqual({
      ok: false,
      faults: [
        {
          path: expect.stringMatching(/^(?:\/a|\/0)+$/),
          found: `more than ${MOST_NESTING_LEVELS} levels`,
        },
      ],
    });
    expect(jsonCopyOf(Object.values(value)[0], 'refuse')).toMatchObject({ ok: true });
  });

  it('keeps a key `__proto__` as a normal key', () => {
    const value = JSON.parse('{ "__proto__": { "polluted": true } }');

    const copy = (jsonCopyOf(value, 'refuse') as Json).value;

    expect(Object.keys(copy)).toEqual(['__proto__']);
    expect(copy.polluted).toBeUndefined();
  });
});
