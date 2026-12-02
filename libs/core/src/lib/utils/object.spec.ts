import { afterEach, describe, expect, it } from 'vitest';
import {
  cloneObject,
  copyOnWriteSet,
  copyOnWriteUnsetPaths,
  forbiddenPathSegmentIssue,
  get,
  pathExists,
  set,
  unset,
} from './object';

describe('object.set', () => {
  it('sets dot notation paths', () => {
    const obj = {};
    set(obj, 'a.b.c', 'value');
    expect(obj).toEqual({ a: { b: { c: 'value' } } });
  });

  it('creates arrays for numeric indices', () => {
    const obj = {};
    set(obj, 'items.0.name', 'test');
    expect(obj).toEqual({ items: [{ name: 'test' }] });
  });

  it('overwrites existing values', () => {
    const obj = { a: { b: 'old' } };
    set(obj, 'a.b', 'new');
    expect(obj.a.b).toBe('new');
  });

  it('handles null/undefined objects', () => {
    expect(() => set(null as any, 'a.b', 'value')).toThrow();
    expect(() => set(undefined as any, 'a.b', 'value')).toThrow();
  });

  it('handles empty paths', () => {
    expect(() => set({ test: 'value' }, '', 'ignored')).toThrow();
  });

  it('overrides non-object values in path', () => {
    const obj = { a: 'string' };
    set(obj, 'a.b.c', 'nested');
    expect(obj).toEqual({ a: { b: { c: 'nested' } } });
  });

  it('returns the original object', () => {
    const obj = {};
    expect(set(obj, 'a', 'value')).toBe(obj);
  });

  describe('tsdoc examples', () => {
    it('basic property setting', () => {
      const obj = { a: 1 };
      set(obj, 'b', 2);

      expect(obj).toEqual({ a: 1, b: 2 });
    });

    it('nested property creation', () => {
      const obj = {};
      set(obj, 'user.name', 'John');

      expect(obj).toEqual({ user: { name: 'John' } });
    });

    it('deep nested path creation', () => {
      const obj = {};
      set(obj, 'config.api.endpoints.users', '/api/v1/users');

      expect(obj).toEqual({
        config: {
          api: {
            endpoints: {
              users: '/api/v1/users',
            },
          },
        },
      });
    });

    it('array index creation', () => {
      const obj = {};
      set(obj, 'items.0', 'first item');
      set(obj, 'items.2', 'third item');

      expect(obj).toEqual({
        items: ['first item', undefined, 'third item'],
      });
    });

    it('mixed object and array paths', () => {
      const obj = {};
      set(obj, 'users.0.name', 'Alice');
      set(obj, 'users.0.age', 25);
      set(obj, 'users.1.name', 'Bob');

      expect(obj).toEqual({
        users: [{ name: 'Alice', age: 25 }, { name: 'Bob' }],
      });
    });

    it('overwriting existing values', () => {
      const obj = { user: { name: 'John', age: 30 } };
      set(obj, 'user.name', 'Jane');
      set(obj, 'user.email', 'jane@example.com');

      expect(obj).toEqual({
        user: {
          name: 'Jane',
          age: 30,
          email: 'jane@example.com',
        },
      });
    });

    it('working with existing arrays', () => {
      const obj = { items: ['a', 'b'] };
      set(obj, 'items.5', 'f');

      expect(obj).toEqual({
        items: ['a', 'b', undefined, undefined, undefined, 'f'],
      });
    });
  });
});

describe('object.copyOnWriteSet', () => {
  it('sets the value without modifying the input', () => {
    const obj = { a: { b: 'old' } };
    const next = copyOnWriteSet(obj, 'a.b', 'new');
    expect(next).toEqual({ a: { b: 'new' } });
    expect(obj).toEqual({ a: { b: 'old' } });
  });

  it('copies the containers along the path and keeps siblings by reference', () => {
    const obj = { a: { b: 1 }, c: { d: 2 } };
    const next = copyOnWriteSet(obj, 'a.b', 3);
    expect(next).not.toBe(obj);
    expect(next['a']).not.toBe(obj.a);
    expect(next['c']).toBe(obj.c);
  });

  it('copies an array container and keeps the untouched entries by reference', () => {
    const obj = { items: [{ name: 'a' }, { name: 'b' }] };
    const next = copyOnWriteSet(obj, 'items.1.name', 'c');
    expect(next['items']).not.toBe(obj.items);
    expect(next['items'][0]).toBe(obj.items[0]);
    expect(next['items'][1]).toEqual({ name: 'c' });
    expect(obj.items[1]).toEqual({ name: 'b' });
  });

  it('creates missing containers like set does', () => {
    expect(copyOnWriteSet({}, 'a.b.c', 'value')).toEqual({ a: { b: { c: 'value' } } });
    expect(copyOnWriteSet({}, 'items.0.name', 'test')).toEqual({ items: [{ name: 'test' }] });
    expect(copyOnWriteSet({ a: 'string' }, 'a.b.c', 'nested')).toEqual({
      a: { b: { c: 'nested' } },
    });
  });

  it('keeps array holes as holes, so pathExists still reports them as absent', () => {
    const obj: Record<string, any> = { items: [] };
    obj['items'][2] = 'c';
    const next = copyOnWriteSet(obj, 'items.2', 'x');
    expect(pathExists(next, 'items.0')).toBe(false);
    expect(next['items'][2]).toBe('x');
  });

  it('throws like set on a null object, an undefined object and an empty path', () => {
    expect(() => copyOnWriteSet(null as any, 'a', 'value')).toThrow();
    expect(() => copyOnWriteSet(undefined as any, 'a', 'value')).toThrow();
    expect(() => copyOnWriteSet({}, '', 'value')).toThrow();
  });
});

describe('object.get', () => {
  const testObj = {
    user: {
      name: 'John',
      age: 30,
      addresses: [
        { street: '123 Main St', city: 'Boston', zipCode: '02101' },
        { street: '456 Oak Ave', city: 'NYC', zipCode: '10001' },
        null,
        { street: '789 Pine Rd', city: 'LA' },
      ],
      profile: {
        preferences: {
          theme: 'dark',
          notifications: true,
        },
        social: {
          twitter: '@johndoe',
          linkedin: null,
        },
      },
      hobbies: ['reading', 'coding', 'hiking'],
      metadata: {
        createdAt: '2023-01-01',
        tags: [],
      },
    },
    settings: {
      app: {
        version: '1.2.3',
      },
    },
    emptyObject: {},
    nullValue: null,
    undefinedValue: undefined,
    zeroValue: 0,
    emptyString: '',
    falseValue: false,
  };

  describe('basic object property access', () => {
    it('should get simple property', () => {
      expect(get(testObj, 'user.name')).toBe('John');
      expect(get(testObj, 'user.age')).toBe(30);
    });

    it('should get nested object properties', () => {
      expect(get(testObj, 'user.profile.preferences.theme')).toBe('dark');
      expect(get(testObj, 'user.profile.preferences.notifications')).toBe(true);
      expect(get(testObj, 'settings.app.version')).toBe('1.2.3');
    });

    it('should get deeply nested properties', () => {
      expect(get(testObj, 'user.profile.social.twitter')).toBe('@johndoe');
    });
  });

  describe('array access', () => {
    it('should access array elements by index', () => {
      expect(get(testObj, 'user.addresses.0.street')).toBe('123 Main St');
      expect(get(testObj, 'user.addresses.1.city')).toBe('NYC');
      expect(get(testObj, 'user.hobbies.0')).toBe('reading');
      expect(get(testObj, 'user.hobbies.2')).toBe('hiking');
    });

    it('should handle array of primitives', () => {
      expect(get(testObj, 'user.hobbies.1')).toBe('coding');
    });

    it('should handle empty arrays', () => {
      expect(get(testObj, 'user.metadata.tags.0')).toBeUndefined();
    });

    it('should handle null elements in arrays', () => {
      expect(get(testObj, 'user.addresses.2')).toBeNull();
      expect(get(testObj, 'user.addresses.2.city')).toBeUndefined();
    });
  });

  describe('falsy values', () => {
    it('should return falsy values correctly', () => {
      expect(get(testObj, 'nullValue')).toBeNull();
      expect(get(testObj, 'undefinedValue')).toBeUndefined();
      expect(get(testObj, 'zeroValue')).toBe(0);
      expect(get(testObj, 'emptyString')).toBe('');
      expect(get(testObj, 'falseValue')).toBe(false);
    });

    it('should handle null values in nested paths', () => {
      expect(get(testObj, 'user.profile.social.linkedin')).toBeNull();
    });
  });

  describe('edge cases', () => {
    it('should throw when null/undefined object', () => {
      expect(() => get(null as any, 'any.path')).toThrow();
      expect(() => get(undefined as any, 'any.path')).toThrow();
    });

    it('should handle empty path', () => {
      expect(get(testObj, '')).toBe(testObj);
    });

    it('should handle single property path', () => {
      expect(get(testObj, 'user')).toBe(testObj.user);
      expect(get(testObj, 'zeroValue')).toBe(0);
    });

    it('should return undefined when a parent on the path is null', () => {
      expect(get(testObj, 'nullValue.child')).toBeUndefined();
      expect(get(testObj, 'user.profile.social.linkedin.url')).toBeUndefined();
      // Positive control: the same path with a real parent still reads the value.
      expect(get(testObj, 'user.profile.social.twitter')).toBe('@johndoe');
    });

    it('should return undefined when a parent on the path is a primitive', () => {
      expect(get(testObj, 'zeroValue.child')).toBeUndefined();
      expect(get(testObj, 'emptyString.length')).toBeUndefined();
      expect(get({ fn: () => 1 }, 'fn.name')).toBeUndefined();
    });

    it('should read own keys only', () => {
      expect(get({}, 'toString')).toBeUndefined();
      expect(get({ a: {} }, 'a.constructor')).toBeUndefined();
      expect(get({}, '__proto__')).toBeUndefined();
      // Positive control: an own key with the same name is read.
      expect(get({ toString: 'mine' }, 'toString')).toBe('mine');
    });
  });

  describe('complex scenarios', () => {
    it('should handle mixed object and array access', () => {
      expect(get(testObj, 'user.addresses.0.zipCode')).toBe('02101');
      expect(get(testObj, 'user.addresses.3.zipCode')).toBeUndefined();
    });

    it('should handle arrays of arrays', () => {
      const nestedArrayObj = {
        matrix: [
          [1, 2, 3],
          [4, 5, 6],
          [7, 8, 9],
        ],
      };
      expect(get(nestedArrayObj, 'matrix.0.0')).toBe(1);
      expect(get(nestedArrayObj, 'matrix.1.2')).toBe(6);
      expect(get(nestedArrayObj, 'matrix.2.1')).toBe(8);
      expect(get(nestedArrayObj, 'matrix.3.0')).toBeUndefined();
    });

    it('should handle numeric string properties', () => {
      const numericPropObj = {
        '0': 'zero',
        '1': { nested: 'value' },
        normal: 'property',
      };
      expect(get(numericPropObj, '0')).toBe('zero');
      expect(get(numericPropObj, '1.nested')).toBe('value');
      expect(get(numericPropObj, 'normal')).toBe('property');
    });
  });
});

describe('object.pathExists', () => {
  it('finds a leaf that holds a value', () => {
    expect(pathExists({ user: { name: 'Alice' } }, 'user.name')).toBe(true);
  });

  it('finds a leaf that is present but undefined', () => {
    expect(pathExists({ user: { name: undefined } }, 'user.name')).toBe(true);
    expect(pathExists({ user: { name: null } }, 'user.name')).toBe(true);
  });

  it('does not find a missing segment', () => {
    expect(pathExists({ user: {} }, 'user.name')).toBe(false);
    expect(pathExists({}, 'user.name')).toBe(false);
  });

  it('reads array indexes, including the holes a sparse set leaves', () => {
    const sparse: any[] = [];
    sparse[1] = { name: 'Bob' };
    expect(pathExists({ users: sparse }, 'users.1.name')).toBe(true);
    expect(pathExists({ users: sparse }, 'users.0')).toBe(false);
    expect(pathExists({ users: sparse }, 'users.2')).toBe(false);
    expect(pathExists({ users: sparse }, 'users.name')).toBe(false);
  });

  it('stops at a value that cannot hold the rest of the path', () => {
    expect(pathExists({ user: 'Alice' }, 'user.name')).toBe(false);
    expect(pathExists({ user: null }, 'user.name')).toBe(false);
  });

  it('returns false for an empty path', () => {
    expect(pathExists({ user: {} }, '')).toBe(false);
  });

  it('does not find names that objects inherit', () => {
    expect(pathExists({}, 'toString')).toBe(false);
    expect(pathExists({ user: {} }, 'user.constructor')).toBe(false);
    expect(pathExists({}, '__proto__')).toBe(false);
    // Positive control: an own key with the same name exists.
    expect(pathExists({ toString: 'mine' }, 'toString')).toBe(true);
  });
});

describe('object.unset', () => {
  it('removes a leaf key while preserving siblings', () => {
    const obj = { a: { b: { c: 1, d: 2 } } };
    unset(obj, 'a.b.c');
    expect(obj).toEqual({ a: { b: { d: 2 } } });
  });

  it('prunes empty plain object ancestors recursively', () => {
    const obj = { a: { b: { c: 1 } } };
    unset(obj, 'a.b.c');
    expect(obj).toEqual({});
  });

  it('prunes only the empty branch, leaving non-empty siblings intact', () => {
    const obj = { a: { b: { c: 1 }, keep: true } };
    unset(obj, 'a.b.c');
    expect(obj).toEqual({ a: { keep: true } });
  });

  it('removes a root-level key', () => {
    const obj = { username: 'john' };
    unset(obj, 'username');
    expect(obj).toEqual({});
  });

  it('keeps the empty object in the array when its only property is removed', () => {
    const obj = { items: [{ name: 'Alice' }] };
    unset(obj, 'items.0.name');
    expect(obj).toEqual({ items: [{}] });
  });

  it('keeps the empty object in the array at its original index when siblings remain', () => {
    const obj = { items: [{ name: 'Alice' }, { name: 'Bob' }] };
    unset(obj, 'items.0.name');
    expect(obj).toEqual({ items: [{}, { name: 'Bob' }] });
  });

  // `toEqual` reads an empty slot as `undefined`, so these specs check the slot with `pathExists`.
  it('leaves an empty slot at an array index and keeps the array length', () => {
    const obj = { tags: ['a', 'b', 'c'] };
    unset(obj, 'tags.1');
    expect(obj).toEqual({ tags: ['a', undefined, 'c'] });
    expect(pathExists(obj, 'tags.1')).toBe(false);
  });

  it('keeps every later element at its index when two indexes are removed', () => {
    const obj = { tags: ['a', 'b', 'c', 'd'] };
    unset(obj, 'tags.1');
    unset(obj, 'tags.2');
    expect(obj).toEqual({ tags: ['a', undefined, undefined, 'd'] });
    expect(pathExists(obj, 'tags.1')).toBe(false);
    expect(pathExists(obj, 'tags.2')).toBe(false);
  });

  it('is a no-op for a segment that is not an index of the array', () => {
    const obj = { tags: ['a', 'b'] };
    unset(obj, 'tags.2');
    unset(obj, 'tags.-1');
    unset(obj, 'tags.1abc');
    unset(obj, 'tags.length');
    expect(obj).toStrictEqual({ tags: ['a', 'b'] });
  });

  it('is a no-op when the path does not exist', () => {
    const obj = { a: 1 };
    unset(obj, 'a.b.c');
    expect(obj).toEqual({ a: 1 });
  });

  it('returns the object unchanged when path is empty', () => {
    const obj = { a: 1 };
    unset(obj, '');
    expect(obj).toEqual({ a: 1 });
  });

  it('mutates and returns the original object reference', () => {
    const obj = { a: { b: 1 } };
    const result = unset(obj, 'a.b');
    expect(result).toBe(obj);
  });
});

describe('object.copyOnWriteUnsetPaths', () => {
  it('removes the property and keeps by reference the parts that it does not change', () => {
    const input = { a: { b: 1, c: 2 }, d: { e: 3 } };

    const next = copyOnWriteUnsetPaths(input, ['a.b']);

    expect(next).toEqual({ a: { c: 2 }, d: { e: 3 } });
    expect(next.d).toBe(input.d);
    expect(input).toEqual({ a: { b: 1, c: 2 }, d: { e: 3 } });
  });

  it('removes a property of an array item without changing the input array', () => {
    const input = { users: [{ name: 'Ada', age: 36 }, { name: 'Linus' }] };

    const next = copyOnWriteUnsetPaths(input, ['users.0.age']);

    expect(next).toEqual({ users: [{ name: 'Ada' }, { name: 'Linus' }] });
    expect(next.users).not.toBe(input.users);
    expect(next.users[1]).toBe(input.users[1]);
    expect(input.users[0]).toEqual({ name: 'Ada', age: 36 });
  });

  // `toEqual` reads an empty slot as `undefined`, so this spec checks the entries with `pathExists`.
  it('sets an array item to undefined, so every other item keeps its index', () => {
    const input = { tags: ['a', 'b', 'c'], coords: [1, 2] };

    const next = copyOnWriteUnsetPaths(input, ['tags.0', 'tags.1', 'tags.2', 'coords.0']);

    expect(next.tags).toEqual([undefined, undefined, undefined]);
    expect(next.coords).toEqual([undefined, 2]);
    expect(pathExists(next, 'tags.1')).toBe(true);
    expect(pathExists(next, 'coords.0')).toBe(true);
    expect(input).toEqual({ tags: ['a', 'b', 'c'], coords: [1, 2] });
  });

  it('removes the parent objects that become empty, as unset does', () => {
    expect(copyOnWriteUnsetPaths({ a: { b: { c: 1 } }, d: 1 }, ['a.b.c'])).toEqual({ d: 1 });
    expect(copyOnWriteUnsetPaths({ a: { b: 1, c: 2 } }, ['a.b', 'a.c'])).toEqual({});
  });

  it('keeps an empty object inside an array, as unset does', () => {
    const next = copyOnWriteUnsetPaths({ items: [{ name: 'Alice' }, { name: 'Bob' }] }, [
      'items.0.name',
    ]);

    expect(next).toEqual({ items: [{}, { name: 'Bob' }] });
  });

  it('keeps an object that becomes empty when isKeptWhenEmpty returns true for its path', () => {
    const input = { a: { b: { c: 1 } }, d: 1 };

    const next = copyOnWriteUnsetPaths(input, ['a.b.c'], (objectPath) => objectPath === 'a.b');

    expect(next).toEqual({ a: { b: {} }, d: 1 });
    expect(input).toEqual({ a: { b: { c: 1 } }, d: 1 });
  });

  it('removes an empty object inside an object that stays', () => {
    const next = copyOnWriteUnsetPaths(
      { a: { b: { c: 1 } }, d: 1 },
      ['a.b.c'],
      (objectPath) => objectPath === 'a',
    );

    expect(next).toEqual({ a: {}, d: 1 });
  });

  it('calls isKeptWhenEmpty only for an object that becomes empty and is not inside an array', () => {
    const calledPaths: string[] = [];
    const removeAndRecord = (objectPath: string): boolean => {
      calledPaths.push(objectPath);
      return false;
    };

    const next = copyOnWriteUnsetPaths(
      { a: { b: { c: 1 }, e: 2 }, items: [{ name: 'Alice' }], f: { g: 3 } },
      ['a.b.c', 'items.0.name', 'f.g'],
      removeAndRecord,
    );

    expect(next).toEqual({ a: { e: 2 }, items: [{}] });
    expect(calledPaths).toEqual(['a.b', 'f']);
  });

  it('skips a path whose parent an earlier path removed', () => {
    const next = copyOnWriteUnsetPaths({ a: { b: { c: 1 } }, d: 1 }, ['a.b.c', 'a.b.c.x', 'a.b']);

    expect(next).toEqual({ d: 1 });
  });

  it('removes a key that holds undefined', () => {
    const next = copyOnWriteUnsetPaths({ name: undefined, age: 36 }, ['name']);

    expect(next).toEqual({ age: 36 });
    expect('name' in next).toBe(false);
  });

  it('returns the input itself when no path has a value', () => {
    const input = { a: { b: 1 }, list: [undefined, 1] };

    expect(copyOnWriteUnsetPaths(input, ['a.x', 'a.b.c', '', 'list.0', 'list.5'])).toBe(input);
    expect(copyOnWriteUnsetPaths(input, ['a.toString', 'list.length'])).toBe(input);
    expect(copyOnWriteUnsetPaths(input, [])).toBe(input);
  });

  it('returns the input itself when a container on the path is missing', () => {
    const input = { a: { b: 1 }, list: [{ name: 'Ada' }] };

    expect(copyOnWriteUnsetPaths(input, ['x.y', 'a.x.y', 'list.5.name'])).toBe(input);
    expect(input).toEqual({ a: { b: 1 }, list: [{ name: 'Ada' }] });
  });

  it('leaves an empty slot of an array as it is', () => {
    const list: unknown[] = ['a'];
    list[2] = 'c';
    const input = { list };

    expect(copyOnWriteUnsetPaths(input, ['list.1'])).toBe(input);
    expect(pathExists(input, 'list.1')).toBe(false);
  });

  it('does not remove a value inside an object that is not a plain object', () => {
    class Booking {
      constructor(public room: string) {}
    }
    const input = { booking: new Booking('12'), createdAt: new Date('2026-01-01') };

    const next = copyOnWriteUnsetPaths(input, ['booking.room', 'createdAt.getTime']);

    expect(next).toBe(input);
    expect(input.booking.room).toBe('12');
    expect(input.booking).toBeInstanceOf(Booking);
  });

  it('does not remove a value behind a key of an object that is not enumerable', () => {
    // A copy of an object keeps only its enumerable keys.
    const user: Record<string, unknown> = { name: 'Ada' };
    Object.defineProperty(user, 'address', {
      value: { city: 'Vic', zip: '08500' },
      enumerable: false,
      writable: true,
      configurable: true,
    });
    const input = { user };

    const next = copyOnWriteUnsetPaths(input, ['user.address.city']);

    expect(next).toBe(input);
    expect(Object.getOwnPropertyDescriptor(user, 'address')?.value).toEqual({
      city: 'Vic',
      zip: '08500',
    });
  });

  it('does not remove a value behind a key of an array that is not an index', () => {
    // A copy of an array keeps only its indexes.
    const list: unknown[] & { extra?: Record<string, number> } = [{ a: 1 }];
    list.extra = { b: 2, c: 3 };
    const input = { list };

    const next = copyOnWriteUnsetPaths(input, ['list.extra.b']);

    expect(next).toBe(input);
    expect(list.extra).toEqual({ b: 2, c: 3 });
  });
});

describe('object path writers - forbidden segments', () => {
  const writers = {
    set: (object: Record<string, any>, path: string) => set(object, path, 'written'),
    copyOnWriteSet: (object: Record<string, any>, path: string) =>
      copyOnWriteSet(object, path, 'written'),
    unset: (object: Record<string, any>, path: string) => unset(object, path),
    copyOnWriteUnsetPaths: (object: Record<string, any>, path: string) =>
      copyOnWriteUnsetPaths(object, [path]),
  };

  const cases = Object.keys(writers).flatMap((writer) =>
    [
      '__proto__.written',
      '__proto__',
      'list.__proto__.written',
      'constructor.prototype.written',
      'user.constructor',
      'user.prototype',
    ].map((path) => [writer as keyof typeof writers, path] as const),
  );

  // Without the guard a failing spec pollutes the prototypes, and every later spec would see it.
  afterEach(() => {
    delete (Object.prototype as any).written;
    delete (Array.prototype as any).written;
  });

  it.each(cases)('%s throws on the path %s', (writer, path) => {
    expect(() => writers[writer]({ list: [], user: {} }, path)).toThrow(
      /has the segment "(__proto__|constructor|prototype)"/,
    );
  });

  it.each(cases)(
    '%s leaves the input and the prototypes unchanged for the path %s',
    (writer, path) => {
      const input = { list: [], user: { name: 'Ada' } };

      expect(() => writers[writer](input, path)).toThrow();

      expect(input).toEqual({ list: [], user: { name: 'Ada' } });
      expect(Object.getPrototypeOf(input)).toBe(Object.prototype);
      expect(Object.getPrototypeOf(input.user)).toBe(Object.prototype);
      expect(({} as any).written).toBeUndefined();
      expect(([] as any).written).toBeUndefined();
    },
  );

  it('unset does not delete a method of Object.prototype', () => {
    expect(() => unset({}, '__proto__.hasOwnProperty')).toThrow();

    expect(typeof Object.prototype.hasOwnProperty).toBe('function');
  });

  it.each(['__proto__x', 'user.constructorName', 'prototypes.0', 'my__proto__'])(
    'writes the path %s, whose segments only contain a forbidden word',
    (path) => {
      expect(get(set({}, path, 'written'), path)).toBe('written');
      expect(get(copyOnWriteSet({}, path, 'written'), path)).toBe('written');
      expect(pathExists(unset(set({}, path, 'written'), path), path)).toBe(false);
      expect(get(copyOnWriteUnsetPaths(set({}, path, 'written'), [path]), path)).toBeUndefined();
    },
  );

  it('copyOnWriteUnsetPaths leaves the input unchanged when a later path is forbidden', () => {
    const input = { a: 1, b: { c: 2 } };

    expect(() => copyOnWriteUnsetPaths(input, ['a', 'b.c', 'b.__proto__'])).toThrow(
      'has the segment "__proto__"',
    );

    expect(input).toEqual({ a: 1, b: { c: 2 } });
  });

  it('copyOnWriteUnsetPaths rejects an own __proto__ key of parsed JSON data', () => {
    const input = JSON.parse('{ "__proto__": { "isAdmin": true } }');

    expect(() => copyOnWriteUnsetPaths(input, ['__proto__.isAdmin'])).toThrow(
      'has the segment "__proto__"',
    );

    expect(Object.getOwnPropertyDescriptor(input, '__proto__')?.value).toEqual({ isAdmin: true });
  });

  it('forbiddenPathSegmentIssue names the first forbidden segment and the path', () => {
    expect(forbiddenPathSegmentIssue('user.name')).toBeUndefined();
    expect(forbiddenPathSegmentIssue('a.constructor.prototype')).toBe(
      'Path "a.constructor.prototype" has the segment "constructor". A path cannot contain the segments __proto__, constructor or prototype.',
    );
  });
});

describe('object.cloneObject', () => {
  it('returns primitives and null unchanged', () => {
    expect(cloneObject(42)).toBe(42);
    expect(cloneObject('hello')).toBe('hello');
    expect(cloneObject(true)).toBe(true);
    expect(cloneObject(null)).toBeNull();
    expect(cloneObject(undefined)).toBeUndefined();
  });

  it('deep-clones nested objects with separate references', () => {
    const source = { a: 1, b: { c: 2, d: [3, 4] } };
    const clone = cloneObject(source);
    expect(clone).toEqual(source);
    expect(clone).not.toBe(source);
    expect(clone.b).not.toBe(source.b);
    expect(clone.b.d).not.toBe(source.b.d);
  });

  it('deep-clones arrays', () => {
    const source = [{ a: 1 }, { a: 2 }];
    const clone = cloneObject(source);
    expect(clone).toEqual(source);
    expect(clone).not.toBe(source);
    expect(clone[0]).not.toBe(source[0]);
  });

  it('preserves function values by reference', () => {
    const fn = (x: number) => x + 1;
    const source = { handler: fn, nested: { callback: fn } };
    const clone = cloneObject(source);
    expect(clone.handler).toBe(fn);
    expect(clone.nested.callback).toBe(fn);
  });

  it('preserves functions nested inside arrays', () => {
    const fn = () => 'hi';
    const source = { items: [{ resolver: fn }] };
    const clone = cloneObject(source);
    expect(clone.items[0].resolver).toBe(fn);
    expect(clone.items).not.toBe(source.items);
  });

  it('keeps a Date, a Map and a class instance as the same object', () => {
    class Money {
      constructor(readonly cents: number) {}
    }
    const source = {
      createdAt: new Date('2026-01-01'),
      lookup: new Map([['a', 1]]),
      price: new Money(500),
    };
    const clone = cloneObject(source);
    expect(clone).not.toBe(source);
    expect(clone.createdAt).toBe(source.createdAt);
    expect(clone.lookup).toBe(source.lookup);
    expect(clone.price).toBe(source.price);
  });

  it('copies a __proto__ key as an own key and does not change the prototype of the copy', () => {
    const source = JSON.parse('{ "__proto__": { "a": 1 }, "b": 2 }');
    const clone = cloneObject(source);
    expect(Object.getPrototypeOf(clone)).toBe(Object.prototype);
    expect(Object.getOwnPropertyDescriptor(clone, '__proto__')?.value).toEqual({ a: 1 });
    expect(clone.a).toBeUndefined();
    expect(clone.b).toBe(2);
  });

  it('copies an object that has no prototype', () => {
    const source = Object.assign(Object.create(null), { a: { b: 1 } });
    const clone = cloneObject(source);
    expect(clone).not.toBe(source);
    expect(clone.a).not.toBe(source.a);
    expect(clone.a).toEqual({ b: 1 });
  });
});
