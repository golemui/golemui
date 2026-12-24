import { describe, expect, it } from 'vitest';
import { childPointer } from '../decode/json-pointer';
import { faultOfPointer, partsOfPointer, startsWithParts } from './parse-pointer';

describe('partsOfPointer', () => {
  it('gives no part for the whole document', () => {
    expect(partsOfPointer('')).toEqual([]);
  });

  it('gives one text for each part, also for an empty key', () => {
    expect(partsOfPointer('/pages/customer/body/0')).toEqual(['pages', 'customer', 'body', '0']);
    expect(partsOfPointer('/app/')).toEqual(['app', '']);
    expect(partsOfPointer('/')).toEqual(['']);
  });

  it('reads `~1` as `/`, and `~0` as `~`, in that order', () => {
    expect(partsOfPointer('/app/a~1b/c~0d')).toEqual(['app', 'a/b', 'c~d']);
    expect(partsOfPointer('/~01')).toEqual(['~1']);
    expect(partsOfPointer('/~00~1~10')).toEqual(['~0//0']);
  });

  it('gives back the keys that `childPointer` wrote', () => {
    const keys = ['a/b', '~', '~1', '~0', '', '//~~', 'a.b', '-', '01'];
    const pointer = keys.reduce((parent, key) => childPointer(parent, key), '');

    expect(partsOfPointer(pointer)).toEqual(keys);
  });
});

describe('faultOfPointer', () => {
  it.each(['', '/', '/app', '/app/', '/app/a~0b~1c', '/pages/customer/body/0', '/a//b'])(
    'accepts %j',
    (pointer) => {
      expect(faultOfPointer(pointer)).toBeUndefined();
    },
  );

  it.each(['pages/customer', 'pages.customer', '#/pages', ' /pages', '~0/app'])(
    'refuses %j, which does not start with `/`',
    (pointer) => {
      expect(faultOfPointer(pointer)).toBe('a JSON Pointer such as "/pages/customer/title"');
    },
  );

  it.each(['/app/a~', '/app/a~2', '/app/~~0'])('refuses the wrong escape of %j', (pointer) => {
    expect(faultOfPointer(pointer)).toBe(
      'a JSON Pointer with "~0" for each "~" of a key and "~1" for each "/" of a key',
    );
  });

  it('accepts 100 parts and refuses 101 parts', () => {
    expect(faultOfPointer('/a'.repeat(100))).toBeUndefined();
    expect(faultOfPointer('/a'.repeat(101))).toBe('a JSON Pointer with at most 100 parts');
    expect(faultOfPointer('/'.repeat(100_000))).toBe('a JSON Pointer with at most 100 parts');
  });
});

describe('startsWithParts', () => {
  it('is true for the same place and for a place inside', () => {
    expect(startsWithParts(['a', 'b'], ['a', 'b'])).toBe(true);
    expect(startsWithParts(['a', 'b', 'c'], ['a', 'b'])).toBe(true);
    expect(startsWithParts(['a'], [])).toBe(true);
  });

  it('is false for the parent and for another place', () => {
    expect(startsWithParts(['a'], ['a', 'b'])).toBe(false);
    expect(startsWithParts(['a', 'bc'], ['a', 'b'])).toBe(false);
  });
});
