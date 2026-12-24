import { isPlainObject } from '../../decode/describe-value.js';

/**
 * Copies the lists and the plain objects of a value. Each other object, such as a file, stays the
 * same one, because nothing else can copy it.
 *
 * @param value - A computed value, also one with a loop in it.
 * @param visit - Gets each list and each plain object before its copy.
 * @returns The copy. An object has no key with the value `undefined`, as in JSON.
 */
export function plainCopyOf(value: unknown, visit?: (original: object) => void): unknown {
  const copies = new Map<unknown, unknown>();

  function copyOf(original: unknown): unknown {
    const known = copies.get(original);
    if (known !== undefined) {
      return known;
    }
    if (!Array.isArray(original) && !isPlainObject(original)) {
      return original;
    }
    visit?.(original);
    if (Array.isArray(original)) {
      const list: unknown[] = [];
      copies.set(original, list);
      for (const item of original) {
        list.push(copyOf(item));
      }
      return list;
    }
    const entries = Object.entries(original).filter(([, item]) => item !== undefined);
    const object: { [key: string]: unknown } = {};
    copies.set(original, object);
    for (const [key, item] of entries) {
      // An assignment to the key "__proto__" would change the prototype.
      Object.defineProperty(object, key, {
        value: copyOf(item),
        configurable: true,
        enumerable: true,
        writable: true,
      });
    }
    return object;
  }

  return copyOf(value);
}
