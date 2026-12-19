import { type DotPath } from '../shared.js';

/**
 * Retrieves a value from a nested object using a dot-separated path.
 *
 * This function safely navigates through nested objects and arrays using a dot notation
 * path string. It handles both object properties and array indices.
 *
 * @param obj - The object to retrieve the value from
 * @param path - A dot-separated string path to the desired value (e.g., "user.profile.name" or "items.0.title")
 * @returns The value at the specified path, or undefined if the path doesn't exist, a parent
 *   on the path is `null` or a primitive, or the key is not an own key of its object
 *
 * @example
 * Basic object navigation:
 * ```typescript
 * const user = { profile: { name: "John", age: 30 } };
 * get(user, "profile.name"); // Returns "John"
 * get(user, "profile.age");  // Returns 30
 * ```
 *
 * @example
 * Array access with indices:
 * ```typescript
 * const data = { users: [{ name: "Alice" }, { name: "Bob" }] };
 * get(data, "users.0.name"); // Returns "Alice"
 * get(data, "users.1.name"); // Returns "Bob"
 * ```
 *
 * @example
 * Mixed object and array navigation:
 * ```typescript
 * const complex = {
 *   teams: [
 *     { name: "Engineering", members: [{ role: "Lead" }, { role: "Dev" }] },
 *     { name: "Design", members: [{ role: "Senior" }] }
 *   ]
 * };
 * get(complex, "teams.0.name");           // Returns "Engineering"
 * get(complex, "teams.0.members.1.role"); // Returns "Dev"
 * ```
 *
 * @example
 * Handling non-existent paths:
 * ```typescript
 * const obj = { a: { b: "value" } };
 * get(obj, "a.b");     // Returns "value"
 * get(obj, "a.c");     // Returns undefined
 * get(obj, "x.y.z");   // Returns undefined
 * ```
 */
export const get = <T = any>(obj: Record<string, any>, path: DotPath): T => {
  if (obj === undefined || obj === null) {
    throw new Error('obj is null or undefined');
  }

  return path.split('.').reduce((acc, prop) => {
    // A null, primitive or function parent cannot hold the rest of the path.
    if (acc === null || typeof acc !== 'object') {
      return undefined;
    }

    if (prop === '') {
      return acc;
    }

    if (Array.isArray(acc)) {
      return acc[parseInt(prop, 10)];
    }

    // Own keys only, so a path like "toString" does not find a method of Object.prototype.
    return Object.prototype.hasOwnProperty.call(acc, prop) ? acc[prop] : undefined;
  }, obj) as T;
};

/**
 * Tells whether every segment of a dot-separated path is present in the object.
 *
 * Unlike `get`, a leaf that is present but holds `undefined` counts as existing, which is
 * what distinguishes "the value was never written" from "the value was cleared".
 *
 * @param object - The object to look the path up in
 * @param path - A dot-separated path (e.g. "user.profile.name" or "users.0.name").
 *   An empty path returns false.
 * @returns True when every segment exists, false otherwise
 *
 * @example
 * ```typescript
 * pathExists({ user: { name: undefined } }, 'user.name'); // true
 * pathExists({ user: {} }, 'user.name');                  // false
 * pathExists({ users: [{ name: 'Alice' }] }, 'users.1');  // false
 * ```
 */
export const pathExists = (object: Record<string, any>, path: DotPath): boolean => {
  if (path === '') {
    return false;
  }

  let current: any = object;
  for (const segment of path.split('.')) {
    if (current === null || typeof current !== 'object') {
      return false;
    }
    if (Array.isArray(current)) {
      const index = parseInt(segment, 10);
      if (!(index in current)) {
        return false;
      }
      current = current[index];
    } else {
      if (!Object.prototype.hasOwnProperty.call(current, segment)) {
        return false;
      }
      current = current[segment];
    }
  }
  return true;
};

/**
 * Sets the value at path of object by mutation.
 * If a portion of path doesn't exist, it's created.
 * Arrays are created for missing index properties while objects are created for all other missing properties.
 *
 * @param object - The object to modify
 * @param path - The path of the property to set (dot notation)
 * @param value - The value to set
 * @returns The modified object (mutates the original object)
 * @throws When a segment of the path is `__proto__`, `constructor` or `prototype`.
 *
 * @example
 * Basic property setting:
 * ```typescript
 * const obj = { a: 1 };
 * set(obj, 'b', 2);
 * // Result: { a: 1, b: 2 }
 * ```
 *
 * @example
 * Nested property creation:
 * ```typescript
 * const obj = {};
 * set(obj, 'user.name', 'John');
 * // Result: { user: { name: 'John' } }
 * ```
 *
 * @example
 * Deep nested path creation:
 * ```typescript
 * const obj = {};
 * set(obj, 'config.api.endpoints.users', '/api/v1/users');
 * // Result: { config: { api: { endpoints: { users: '/api/v1/users' } } } }
 * ```
 *
 * @example
 * Array index creation:
 * ```typescript
 * const obj = {};
 * set(obj, 'items.0', 'first item');
 * set(obj, 'items.2', 'third item');
 * // Result: { items: ['first item', undefined, 'third item'] }
 * ```
 *
 * @example
 * Mixed object and array paths:
 * ```typescript
 * const obj = {};
 * set(obj, 'users.0.name', 'Alice');
 * set(obj, 'users.0.age', 25);
 * set(obj, 'users.1.name', 'Bob');
 * // Result: { users: [{ name: 'Alice', age: 25 }, { name: 'Bob' }] }
 * ```
 *
 * @example
 * Overwriting existing values:
 * ```typescript
 * const obj = { user: { name: 'John', age: 30 } };
 * set(obj, 'user.name', 'Jane');
 * set(obj, 'user.email', 'jane@example.com');
 * // Result: { user: { name: 'Jane', age: 30, email: 'jane@example.com' } }
 * ```
 *
 * @example
 * Working with existing arrays:
 * ```typescript
 * const obj = { items: ['a', 'b'] };
 * set(obj, 'items.5', 'f');
 * // Result: { items: ['a', 'b', undefined, undefined, undefined, 'f'] }
 * ```
 */
export const set = (object: Record<string, any>, path: DotPath, value: any) => {
  if (object === null) {
    throw new Error('object is null');
  }
  if (object === undefined) {
    throw new Error('object is undefined');
  }
  if (path === '') {
    throw new Error('path cannot be empty');
  }

  const pathArray = path.split('.');
  assertNoForbiddenSegment(path, pathArray);

  let current = object;
  for (let i = 0; i < pathArray.length - 1; i++) {
    const key = pathArray[i];
    const nextKey = pathArray[i + 1];

    // If the current key doesn't exist or isn't an object/array
    if (current[key] == null || typeof current[key] !== 'object') {
      // Create array if next key is numeric, otherwise create object
      current[key] = isIndex(nextKey) ? [] : {};
    }

    current = current[key];
  }

  // Set the final value
  const lastKey = pathArray[pathArray.length - 1];
  current[lastKey] = value;

  return object;
};

/**
 * Returns a copy of `object` with `value` set at `path`, copying only the containers along
 * the path. Untouched siblings keep their references and `object` is never modified, so the
 * result can be compared to the input by reference at any level. Missing containers are
 * created like {@link set}: an array when the next key is an index, an object otherwise.
 * @param object - The object to copy and write into.
 * @param path - Dot-separated path, array indexes as numeric segments.
 * @param value - The value to set at the path.
 * @returns A new root object with the value set.
 * @throws When a segment of the path is `__proto__`, `constructor` or `prototype`.
 * @example
 * const next = copyOnWriteSet({ a: { b: 1 }, c: { d: 2 } }, 'a.b', 3);
 * next.a.b;           // 3
 * next.c;             // the input's c, by reference
 */
export const copyOnWriteSet = (
  object: Record<string, any>,
  path: DotPath,
  value: any,
): Record<string, any> => {
  if (object === null) {
    throw new Error('object is null');
  }
  if (object === undefined) {
    throw new Error('object is undefined');
  }
  if (path === '') {
    throw new Error('path cannot be empty');
  }

  const pathArray = path.split('.');
  assertNoForbiddenSegment(path, pathArray);
  const root = copyContainer(object);

  let current = root;
  for (let i = 0; i < pathArray.length - 1; i++) {
    const key = pathArray[i];
    const nextKey = pathArray[i + 1];

    if (current[key] == null || typeof current[key] !== 'object') {
      current[key] = isIndex(nextKey) ? [] : {};
    } else {
      current[key] = copyContainer(current[key]);
    }

    current = current[key];
  }

  current[pathArray[pathArray.length - 1]] = value;
  return root;
};

// `slice` keeps array holes, a spread would turn them into own `undefined` entries and
// `pathExists` would then report a hole as an existing path.
const copyContainer = (container: any): any =>
  Array.isArray(container) ? container.slice() : { ...container };

/**
 * Removes the property at the given dot-path from object by mutation.
 * After deletion, any ancestor plain objects that become empty are also removed.
 * Ancestor arrays that become empty are left in place, upward pruning stops as
 * soon as an array boundary is encountered.
 * An array element is deleted and leaves an empty slot, so the array keeps its length and every
 * later element keeps its index.
 *
 * @param object - The object to modify
 * @param path - The dot-separated path of the property to remove (e.g. "user.profile.name").
 *   Pass an empty string to return the object unchanged.
 * @returns The modified object (mutates the original object). Returns unchanged if path is
 *   empty or does not exist.
 * @throws When a segment of the path is `__proto__`, `constructor` or `prototype`.
 *
 * @example
 * Basic property removal with sibling preserved:
 * ```typescript
 * const obj = { user: { name: 'John', age: 30 } };
 * unset(obj, 'user.name');
 * // Result: { user: { age: 30 } }
 * ```
 *
 * @example
 * Recursive pruning of empty ancestors:
 * ```typescript
 * const obj = { a: { b: { c: 1 } } };
 * unset(obj, 'a.b.c');
 * // Result: {} ('b' and 'a' are pruned because they became empty objects)
 * ```
 *
 * @example
 * Pruning stops at array boundaries:
 * ```typescript
 * const obj = { items: [{ name: 'Alice' }] };
 * unset(obj, 'items.0.name');
 * // Result: { items: [{}] } (the empty object is kept inside the array)
 * ```
 *
 * @example
 * An array element keeps its position:
 * ```typescript
 * const obj = { tags: ['a', 'b', 'c'] };
 * unset(obj, 'tags.1');
 * // Result: { tags: ['a', <empty slot>, 'c'] }, and tags[1] reads undefined
 * ```
 */
export const unset = <T extends Record<string, any>>(object: T, path: DotPath): T => {
  if (path === '') {
    return object;
  }

  const segments = path.split('.');
  assertNoForbiddenSegment(path, segments);
  const containers: Array<any> = [object];

  // Collect each intermediate container along the path
  for (let i = 0; i < segments.length - 1; i++) {
    const current = containers[i];
    if (current === null || current === undefined || typeof current !== 'object') {
      return object;
    }
    const segment = segments[i];
    const next = Array.isArray(current) ? current[parseInt(segment, 10)] : current[segment];
    if (next === null || next === undefined || typeof next !== 'object') {
      return object;
    }
    containers.push(next);
  }

  // Delete the target property from its direct container
  const targetContainer = containers[containers.length - 1];
  const targetSegment = segments[segments.length - 1];
  if (Array.isArray(targetContainer)) {
    // No splice: it moves the later elements, so a later path into the same array would name a
    // different element. A segment that is not an index, such as `length`, is left alone.
    if (isIndex(targetSegment)) {
      delete targetContainer[Number(targetSegment)];
    }
  } else {
    delete targetContainer[targetSegment];
  }

  // Walk up, pruning ancestor plain objects that became empty.
  // Stop when hitting a non-empty container or an array.
  for (let i = containers.length - 1; i >= 1; i--) {
    const child = containers[i];
    if (Array.isArray(child) || !isEmptyPlainObject(child)) {
      break;
    }
    const parent = containers[i - 1];
    const segment = segments[i - 1];
    if (Array.isArray(parent)) {
      break;
    } else {
      delete parent[segment];
    }
  }

  return object;
};

/**
 * Returns a copy of `object` without the values at the given paths, copying only the containers
 * along the paths. Every other part keeps its reference, and `object` is never modified. An
 * object key is removed, together with each parent object that becomes empty, as {@link unset}
 * does. An array item is set to `undefined`, so every other item keeps its index.
 *
 * A path has no value to remove when a container on it is no array and no plain object, such as
 * a `Date` or a class instance: a copy of such a container would lose its type. The same is true
 * for a path through a key that a copy does not keep: a key of an object that is not enumerable,
 * or a key of an array that is not an index.
 *
 * @param object - The object to remove the values from.
 * @param paths - Dot-separated paths, array indexes as numeric segments.
 * @param isKeptWhenEmpty - Called with the path of each parent object that becomes empty and is
 *   not an item of a list. When it returns true, that object stays as an empty object. Without it,
 *   each such object is removed.
 * @returns The input itself when no path has a value to remove, otherwise a new root object.
 * @throws When a segment of a path is `__proto__`, `constructor` or `prototype`.
 * @example
 * ```ts
 * const input = { tags: ['a', 'b'], name: { first: 'Ada' }, d: { e: 3 } };
 * const next = copyOnWriteUnsetPaths(input, ['tags.0', 'name.first']);
 * // next is { tags: [undefined, 'b'], d: { e: 3 } }, and next.d is the object input.d
 *
 * copyOnWriteUnsetPaths(input, ['name.first'], (objectPath) => objectPath === 'name');
 * // { tags: ['a', 'b'], name: {}, d: { e: 3 } }
 * ```
 */
export const copyOnWriteUnsetPaths = <T extends Record<string, any>>(
  object: T,
  paths: Iterable<DotPath>,
  isKeptWhenEmpty?: (objectPath: DotPath) => boolean,
): T => {
  // The input itself until the first value is removed.
  let root: Record<string, any> = object;
  // The containers of the result that are copies, so a container on several paths is copied once.
  const copies = new Set<object>();

  for (const path of paths) {
    const segments = path.split('.');
    assertNoForbiddenSegment(path, segments);
    // The result is read, because an earlier path can have removed a container of this path.
    if (path === '' || !hasValueToUnset(root, segments)) {
      continue;
    }
    if (root === object) {
      root = copyContainer(object);
      copies.add(root);
    }

    const containers: any[] = [root];
    for (let depth = 0; depth < segments.length - 1; depth++) {
      const parent = containers[depth];
      const segment = segments[depth];
      if (!copies.has(parent[segment])) {
        parent[segment] = copyContainer(parent[segment]);
        copies.add(parent[segment]);
      }
      containers.push(parent[segment]);
    }

    const target = containers[containers.length - 1];
    const lastSegment = segments[segments.length - 1];
    if (Array.isArray(target)) {
      // No splice: it would move every later item to the index of another item.
      target[Number(lastSegment)] = undefined;
    } else {
      delete target[lastSegment];
    }
    removeEmptyParentObjects(containers, segments, isKeptWhenEmpty);
  }

  return root as T;
};

/**
 * @returns True when the path leads through arrays and plain objects to an own key of an object,
 *   or to an array item that is not `undefined`. The path must go through keys that a copy of a
 *   container keeps: the enumerable keys of an object and the indexes of an array.
 */
function hasValueToUnset(root: Record<string, any>, segments: string[]): boolean {
  let container: unknown = root;
  for (let depth = 0; depth < segments.length - 1; depth++) {
    if (!isArrayOrPlainObject(container) || !isKeptByCopy(container, segments[depth])) {
      return false;
    }
    container = container[segments[depth]];
  }
  if (!isArrayOrPlainObject(container)) {
    return false;
  }
  const lastSegment = segments[segments.length - 1];
  if (Array.isArray(container)) {
    return isIndex(lastSegment) && container[Number(lastSegment)] !== undefined;
  }
  return hasOwnKey(container, lastSegment);
}

function isArrayOrPlainObject(value: unknown): value is Record<string, unknown> {
  return Array.isArray(value) || isPlainObject(value);
}

// An inherited key such as `toString` is no value of the data.
function hasOwnKey(container: object, key: string): boolean {
  return Object.prototype.hasOwnProperty.call(container, key);
}

// `copyContainer` copies an array with `slice` and an object with a spread.
function isKeptByCopy(container: object, key: string): boolean {
  if (Array.isArray(container)) {
    return isIndex(key) && hasOwnKey(container, key);
  }
  return Object.prototype.propertyIsEnumerable.call(container, key);
}

// The same rule as the upward pass of `unset`: it stops at the first container that is not empty
// and at an array. It also stops at an empty object for which `isKeptWhenEmpty` returns true.
function removeEmptyParentObjects(
  containers: any[],
  segments: string[],
  isKeptWhenEmpty: ((objectPath: DotPath) => boolean) | undefined,
): void {
  for (let depth = containers.length - 1; depth >= 1; depth--) {
    const child = containers[depth];
    const parent = containers[depth - 1];
    if (Array.isArray(child) || !isEmptyPlainObject(child) || Array.isArray(parent)) {
      return;
    }
    const childPath = segments.slice(0, depth).join('.');
    if (isKeptWhenEmpty?.(childPath)) {
      return;
    }
    delete parent[segments[depth - 1]];
  }
}

// A write through `__proto__` changes a prototype that every object of the realm shares.
// `constructor.prototype` gives the same access to code that walks into a function value.
const forbiddenPathSegments = new Set(['__proto__', 'constructor', 'prototype']);

/**
 * Checks a dot path for a segment that the path writers reject: `__proto__`, `constructor` or
 * `prototype`.
 * @param path - Dot-separated path.
 * @returns The error message for the first forbidden segment, or `undefined` when there is none.
 * @example
 * forbiddenPathSegmentIssue('user.name');             // undefined
 * forbiddenPathSegmentIssue('user.__proto__.isAdmin'); // 'Path "user.__proto__.isAdmin" has the segment "__proto__". ...'
 */
export function forbiddenPathSegmentIssue(path: DotPath): string | undefined {
  return forbiddenSegmentIssue(path, path.split('.'));
}

function assertNoForbiddenSegment(path: DotPath, segments: string[]): void {
  const issue = forbiddenSegmentIssue(path, segments);
  if (issue !== undefined) {
    throw new Error(issue);
  }
}

function forbiddenSegmentIssue(path: DotPath, segments: string[]): string | undefined {
  const forbidden = segments.find((segment) => forbiddenPathSegments.has(segment));
  if (forbidden === undefined) {
    return undefined;
  }
  return `Path "${path}" has the segment "${forbidden}". A path cannot contain the segments __proto__, constructor or prototype.`;
}

function isIndex(value: string) {
  const num = Number(value);
  return Number.isInteger(num) && num >= 0 && num.toString() === value;
}

function isEmptyPlainObject(value: any): boolean {
  return (
    value !== null &&
    value !== undefined &&
    typeof value === 'object' &&
    !Array.isArray(value) &&
    Object.keys(value).length === 0
  );
}

/**
 * Tells if a value is a plain object: its prototype is `Object.prototype` or `null`.
 *
 * @param value - Any value.
 * @returns `true` for `{}` and `Object.create(null)`, `false` for arrays, `Date`, `Map` and class
 *   instances.
 */
export function isPlainObject(value: unknown): value is Record<string, unknown> {
  if (typeof value !== 'object' || value === null) {
    return false;
  }
  const prototype = Object.getPrototypeOf(value);
  return prototype === Object.prototype || prototype === null;
}

/**
 * Sets an own key of an object, also when the key is `__proto__`.
 *
 * @param target - The object to write to.
 * @param key - The key. `__proto__` becomes an own key and never changes the prototype.
 * @param value - The value to write.
 */
export function setOwnKey(target: Record<string, unknown>, key: string, value: unknown): void {
  // A plain assignment to `__proto__` sets the prototype of the object instead of adding a key.
  if (key === '__proto__') {
    Object.defineProperty(target, key, {
      value,
      enumerable: true,
      writable: true,
      configurable: true,
    });
  } else {
    target[key] = value;
  }
}

/**
 * Deep-clones plain objects and arrays. Every other object (`Date`, `Map`, `File`, a class
 * instance) and every function is kept as the same reference, because a copy of its own keys
 * loses its type.
 *
 * @param value - The value to clone.
 * @returns A copy of the plain objects and arrays in `value`, with the other values unchanged.
 */
export function cloneObject<T>(value: T): T {
  if (Array.isArray(value)) {
    return value.map((item) => cloneObject(item)) as unknown as T;
  }
  if (!isPlainObject(value)) {
    return value;
  }
  const out: Record<string, unknown> = {};
  for (const key of Object.keys(value)) {
    setOwnKey(out, key, cloneObject(value[key]));
  }
  return out as T;
}
