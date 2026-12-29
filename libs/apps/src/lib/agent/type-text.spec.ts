import { describe, expect, it } from 'vitest';
import { limitsText, listText, nameText, numberLimitsText, unionText } from './type-text';

describe('nameText', () => {
  it.each(['a', 'aria-label', '$id', '_x9', 'x'.repeat(40)])('keeps the simple name %s', (name) => {
    expect(nameText(name)).toBe(name);
  });

  it.each([
    ['1st', '"1st"'],
    ['-a', '"-a"'],
    ['first name', '"first name"'],
    ['', '""'],
    // Nobody can use a name that was cut, so a long name is complete.
    ['x'.repeat(41), `"${'x'.repeat(41)}"`],
    ['Größe des Pakets', '"Größe des Pakets"'],
    ['a\u200b"\n', '"a\\u200b\\"\\n"'],
  ])('writes the name %j as a complete JSON text', (name, written) => {
    expect(nameText(name)).toBe(written);
  });
});

describe('limitsText', () => {
  it.each<[number | undefined, number | undefined, string, string]>([
    [undefined, undefined, ' items', ''],
    [1, undefined, '', ' (1 or more)'],
    [1, undefined, ' items', ' (not empty)'],
    [0, undefined, ' items', ' (0 or more items)'],
    [2, undefined, ' characters', ' (2 or more characters)'],
    [undefined, 3, ' items', ' (at most 3 items)'],
    [2, 2, ' items', ' (2 items)'],
    [0, 9, '', ' (0 to 9)'],
  ])('writes the limits %s and %s with the unit "%s"', (least, most, unit, written) => {
    expect(limitsText(least, most, unit)).toBe(written);
  });
});

describe('numberLimitsText', () => {
  it.each([
    [{}, ''],
    [{ minimum: 1, maximum: 9 }, ' (1 to 9)'],
    [{ exclusiveMinimum: 0 }, ' (more than 0)'],
    [{ minimum: 1, exclusiveMaximum: 10 }, ' (1 or more) (less than 10)'],
  ])('writes the limits %o', (limits, written) => {
    expect(numberLimitsText(limits)).toBe(written);
  });
});

describe('listText', () => {
  it.each([
    ['string', 'string[]'],
    ['string[][]', 'string[][][]'],
    ['my-node', 'my-node[]'],
    ['{a?: string}', '{a?: string}[]'],
    ['string|null', '(string|null)[]'],
    // With no parentheses, only the second object would be in the list.
    ['{a?: string}|{b?: string}', '({a?: string}|{b?: string})[]'],
  ])('writes a list of %s', (item, written) => {
    expect(listText(item)).toBe(written);
  });
});

describe('unionText', () => {
  it('has each type one time', () => {
    expect(unionText(['"open"', 'null', 'null'])).toBe('"open"|null');
  });
});
