/**
 * Tells if an object has a key of its own. The operator `in` also finds the names that every object
 * inherits, such as `toString`, and a property of a schema can have such a name.
 *
 * @param object - The object to read.
 * @param key - The name of the key.
 * @returns True for a key of the object itself. False for an inherited name.
 *
 * @example
 * ```ts
 * hasOwnKey({ toString: true }, 'toString'); // true
 * hasOwnKey({}, 'toString'); // false
 * ```
 */
export function hasOwnKey(object: object, key: string): boolean {
  return Object.prototype.hasOwnProperty.call(object, key);
}
