import { jsonOfText } from './data-text.js';

const SIMPLE_NAME = /^[A-Za-z_$][A-Za-z0-9_$-]{0,39}$/;

/**
 * Writes a name of a catalog or of a JSON Schema, such as the key of an object.
 *
 * @param name - The name.
 * @returns The name itself when it has at most 40 characters, only A-Z, a-z, 0-9, `_`, `$` and `-`,
 * and no digit and no `-` at its start. Each other one is a complete JSON text, because nobody can
 * use a name that was cut.
 * @example
 * nameText('caption'); // 'caption'
 * nameText('first name'); // '"first name"'
 */
export function nameText(name: string): string {
  return SIMPLE_NAME.test(name) ? name : jsonOfText(name);
}

/**
 * Writes the limits of a number, of a text or of a list.
 *
 * @param least - The smallest number, or `undefined`.
 * @param most - The largest number, or `undefined`.
 * @param unit - The word for what the numbers count, with a space before it.
 * @returns The limits in parentheses after a space. It is empty with no limit.
 * @example
 * limitsText(1, 12); // ' (1 to 12)'
 * limitsText(2, undefined, ' items'); // ' (2 or more items)'
 * limitsText(1, undefined, ' items'); // ' (not empty)'
 */
export function limitsText(least?: number, most?: number, unit = ''): string {
  if (least === undefined && most === undefined) {
    return '';
  }
  if (least === most) {
    return ` (${least}${unit})`;
  }
  if (most === undefined) {
    if (least === 1 && unit !== '') {
      return ' (not empty)';
    }
    return ` (${least} or more${unit})`;
  }
  return least === undefined ? ` (at most ${most}${unit})` : ` (${least} to ${most}${unit})`;
}

/** The limits of a number, with the words of JSON Schema. */
export type NumberLimits = {
  readonly minimum?: number;
  readonly maximum?: number;
  readonly exclusiveMinimum?: number;
  readonly exclusiveMaximum?: number;
};

/**
 * Writes the limits of a number.
 *
 * @param limits - The limits.
 * @returns The limits in parentheses after a space. It is empty with no limit.
 * @example
 * numberLimitsText({ exclusiveMinimum: 0, maximum: 9 }); // ' (at most 9) (more than 0)'
 */
export function numberLimitsText(limits: NumberLimits): string {
  const { minimum, maximum, exclusiveMinimum, exclusiveMaximum } = limits;
  const above = exclusiveMinimum === undefined ? '' : ` (more than ${exclusiveMinimum})`;
  const below = exclusiveMaximum === undefined ? '' : ` (less than ${exclusiveMaximum})`;
  return `${limitsText(minimum, maximum)}${above}${below}`;
}

/**
 * Writes the type of a list.
 *
 * @param item - The text of the type of one item.
 * @returns The text, such as `string[]`. A union, and an object with an object inside, stand in
 * parentheses.
 * @example
 * listText('string|number'); // '(string|number)[]'
 */
export function listText(item: string): string {
  const isOneWord = /^[\w$-]+(\[\])*$/.test(item) || /^\{[^{}]*\}$/.test(item);
  return isOneWord ? `${item}[]` : `(${item})[]`;
}

/**
 * Writes a value that has one of several types, each one time.
 *
 * @param types - The texts of the types.
 * @returns The text, such as `string|null`.
 */
export function unionText(types: readonly string[]): string {
  return [...new Set(types)].join('|');
}

/**
 * Writes the type of an object.
 *
 * @param keys - The texts of its keys, such as `id: string`.
 * @param otherKeys - The text of the type of each other key. `undefined` for no other key.
 * @returns The text, such as `{id: string, [key]: number}`. An object with no key at all is
 * `object`.
 */
export function objectText(keys: readonly string[], otherKeys: string | undefined): string {
  const all = otherKeys === undefined ? keys : [...keys, `[key]: ${otherKeys}`];
  return all.length === 0 ? 'object' : `{${all.join(', ')}}`;
}
