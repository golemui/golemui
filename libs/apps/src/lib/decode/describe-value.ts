/** The most UTF-16 code units of a text of the document that a message quotes. */
export const LONGEST_QUOTED_TEXT = 40;

/** An object that JSON can hold: a set of keys with no class. */
export type PlainObject = { [key: string]: unknown };

/**
 * Says if a value is an object with no class: an object literal, the result of `JSON.parse`, or
 * an object with no prototype.
 *
 * @param value Any value.
 * @returns `true` for a plain object. `false` for an array, `null` and an instance of a class.
 */
export function isPlainObject(value: unknown): value is PlainObject {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) {
    return false;
  }
  const prototype: unknown = Object.getPrototypeOf(value);
  // The prototype of `Object.prototype` is `null` in every realm, so this also accepts an
  // object literal of another frame or of a `vm` context.
  return prototype === null || Object.getPrototypeOf(prototype) === null;
}

/**
 * Says if an object of the input has a key.
 *
 * @param object An object of the input.
 * @param key The key to look for.
 * @returns `true` for a key that `Object.keys` lists, because the decoder copies those keys.
 *   `false` for a key that the object inherits and for an own key that is not enumerable. A
 *   JSON text can hold neither.
 */
export function hasKey(object: PlainObject, key: string): boolean {
  return Object.prototype.propertyIsEnumerable.call(object, key);
}

/**
 * Reads a key of an object of the input.
 *
 * @param object An object of the input.
 * @param key The key to read.
 * @returns The value of the key, or `undefined` for a key that the object does not have (see
 *   {@link hasKey}).
 */
export function valueOfKey(object: PlainObject, key: string): unknown {
  return hasKey(object, key) ? object[key] : undefined;
}

/**
 * Writes a text of the document in double quotes, for a message.
 *
 * @param text A key, an id or a value that an author wrote.
 * @returns The quoted text. A longer text is cut after 40 UTF-16 code units, or after 39 when
 *   the 40th code unit is the first half of a character.
 *
 * @example
 * ```ts
 * quoteText('titel'); // '"titel"'
 * ```
 */
export function quoteText(text: string): string {
  if (text.length <= LONGEST_QUOTED_TEXT) {
    return JSON.stringify(text);
  }
  const lastKeptCode = text.charCodeAt(LONGEST_QUOTED_TEXT - 1);
  const isFirstHalfOfCharacter = lastKeptCode >= 0xd800 && lastKeptCode <= 0xdbff;
  const cutIndex = isFirstHalfOfCharacter ? LONGEST_QUOTED_TEXT - 1 : LONGEST_QUOTED_TEXT;
  const quotedStart = JSON.stringify(text.slice(0, cutIndex));
  return `${quotedStart.slice(0, -1)}..."`;
}

function describeObject(value: object): string {
  if (Array.isArray(value)) {
    return `an array of ${value.length} ${value.length === 1 ? 'item' : 'items'}`;
  }
  if (isPlainObject(value)) {
    return 'an object';
  }
  // An expression can make an object whose `constructor` is no class, with a typed text as its name.
  const { constructor } = value;
  const className: unknown = typeof constructor === 'function' ? constructor.name : undefined;
  if (typeof className === 'string' && className !== '' && className !== 'Object') {
    return `an object of the class ${quoteText(className)}`;
  }
  return 'an object that is not plain';
}

/**
 * Names a value in the words of a message.
 *
 * @param value Any value.
 * @returns For example `the string "ask"`, `an array of 2 items` or `nothing` for `undefined`.
 */
export function describeValue(value: unknown): string {
  if (value === undefined) {
    return 'nothing';
  }
  if (value === null) {
    return 'null';
  }
  if (typeof value === 'string') {
    return `the string ${quoteText(value)}`;
  }
  if (typeof value === 'number' || typeof value === 'boolean') {
    return `the ${typeof value} ${String(value)}`;
  }
  if (typeof value === 'object') {
    return describeObject(value);
  }
  return `a ${typeof value}`;
}

/**
 * Names only the kind of a value, for a message that cannot show a value of the user or of a
 * server.
 *
 * @param value Any value.
 * @returns For example `a string`, `an array of 2 items` or `null`.
 */
export function kindOfValue(value: unknown): string {
  return typeof value === 'object' || value === undefined
    ? describeValue(value)
    : `a ${typeof value}`;
}
