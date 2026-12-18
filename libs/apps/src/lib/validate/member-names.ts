/**
 * The names of the members of every JavaScript object. Code that reads a widget, a state or an
 * entry of a document by its name from a plain object finds such a member in place of "no
 * value".
 */
export const MEMBER_NAMES: ReadonlySet<string> = new Set([
  'constructor',
  'hasOwnProperty',
  'isPrototypeOf',
  'propertyIsEnumerable',
  'toLocaleString',
  'toString',
  'valueOf',
  '__proto__',
  '__defineGetter__',
  '__defineSetter__',
  '__lookupGetter__',
  '__lookupSetter__',
]);

/** The words of a message for a name that must not be one of `MEMBER_NAMES`. */
export const NO_MEMBER_NAME = 'a name that is not a member of every JavaScript object';
