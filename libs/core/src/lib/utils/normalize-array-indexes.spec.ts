import { describe, expect, it } from 'vitest';
import { compileExpression } from './justin';
import { normalizeArrayIndexes } from './normalize-array-indexes';

describe('normalizeArrayIndexes and the text of an expression', () => {
  it.each([
    ['a text in single quotes', "$errors['users.0.name']"],
    ['a text in double quotes', '$errors["users.0.name"]'],
    ['a template literal', '$errors[`users.0.name`]'],
    ['a version number', "$form.version === 'v1.0'"],
    ['an IP address', "$form.host === '192.168.0.1'"],
    ['a text with an escaped quote of its own kind', String.raw`'it\'s a.0' + "say \"a.0\""`],
    ['a text that ends with an escaped backslash', String.raw`'a.0\\'`],
    ['a text with the other quotes in it', `'"a.0' + "'a.0"`],
    ['a template literal with an escaped backtick', '`a\\`b.0`'],
    ['a template literal with an escaped slot', '`a\\${b.0`'],
    ['a template literal with a dollar sign and a brace that start no slot', '`$5.0 {v1.0}`'],
    ['the text between two slots', '`a.0 ${$form.b} c.0 ${$form.d} e.0`'],
    ['a line comment', '$form.a // see b.0'],
    ['a block comment', '$form.a /* see b.0 */ + 1'],
    ['a quote in a comment', "$form.a /* it's b.0 */ + 1"],
    ['a block comment that starts with a slash', '$form.a /*/ b.0 */ + 1'],
  ])('keeps the dots of %s', (_case, expression) => {
    expect(normalizeArrayIndexes(expression)).toBe(expression);
  });

  it.each([
    ['after a text', "$form.name === 'v1.0' && $form.users.0.on", '$form.users[0].on'],
    ['between two texts', "'a.0' + $form.users.0.name + 'b.0'", '$form.users[0].name'],
    [
      'after a text that ends with an escaped backslash',
      String.raw`'a\\' + $form.b.0`,
      '$form.b[0]',
    ],
    [
      'in a slot of a template literal',
      '`a.0 ${$form.users.0.name} b.0`',
      '${$form.users[0].name}',
    ],
    [
      'in a slot after an object literal of the slot',
      '`${({ a: { b: 1 } }).a.b + $form.c.0} d.0`',
      '$form.c[0]} d.0`',
    ],
    [
      'in a template literal inside a slot',
      '`a.0 ${`b.0 ${$form.c.0}`} d.0`',
      '`a.0 ${`b.0 ${$form.c[0]}`} d.0`',
    ],
    [
      'after a template literal with a slot',
      '`${$form.a}` + $form.b.0',
      '`${$form.a}` + $form.b[0]',
    ],
    ['after a line comment', "$form.a // it's\n + $form.b.0", '$form.b[0]'],
    ['after a block comment', "$form.a /* it's */ + $form.b.0", '$form.b[0]'],
    ['after a decimal number at the start', '.5 * $form.b.0', '.5 * $form.b[0]'],
    [
      'after a text in an object literal of a slot',
      "`${({ a: 'b' }).a + $form.c.0} d.0`",
      '$form.c[0]} d.0`',
    ],
    [
      'after a template literal in an object literal of a slot',
      '`${({ a: `b` }).a + $form.c.0} d.0`',
      '$form.c[0]} d.0`',
    ],
    [
      'after a template literal with a slot in an object literal of a slot',
      '`${({ a: `${$form.b}` }).a + $form.c.0} d.0`',
      '$form.c[0]} d.0`',
    ],
    ['after a division', '$form.a / $form.b.0', '$form.a / $form.b[0]'],
    ['in an object literal outside a template literal', '({ a: $form.b.0 }).a', '$form.b[0]'],
  ])('converts an index %s', (_case, expression, converted) => {
    expect(normalizeArrayIndexes(expression)).toContain(converted);
    // Only the index outside the text is another one.
    expect(normalizeArrayIndexes(expression).match(/\[0\]/g)).toHaveLength(1);
  });

  it('keeps a text that is not closed, and the text does not parse', () => {
    expect(normalizeArrayIndexes("$form.a.0 + 'b.0")).toBe("$form.a[0] + 'b.0");
    expect(() => compileExpression("$form.a + 'b.0")).toThrow('Bad string');
    expect(normalizeArrayIndexes('`a.0 ${$form.b.0')).toBe('`a.0 ${$form.b[0]');
    expect(normalizeArrayIndexes('$form.a.0 /* b.0')).toBe('$form.a[0] /* b.0');
  });

  it('reads a long text one time', () => {
    const expression = `${"'a.0' + `b.0 ${$form.c.0}` + ".repeat(20_000)}1`;
    const startedAt = performance.now();

    expect(normalizeArrayIndexes(expression).match(/c\[0\]/g)).toHaveLength(20_000);
    // A scan with a time that is linear needs a few milliseconds. The limit is for a slow machine.
    expect(performance.now() - startedAt).toBeLessThan(5_000);
  });

  it('gives the text of an expression to the comparison', () => {
    const scope = { $form: { version: 'v1.0', users: [{ name: 'Ada' }] } };

    expect(compileExpression("$form.version === 'v1.0'")(scope)).toBe(true);
    expect(compileExpression("$form.users.0.name + ' 1.0'")(scope)).toBe('Ada 1.0');
    expect(compileExpression('`${$form.users.0.name} 1.0`')(scope)).toBe('Ada 1.0');
  });

  it('reads the errors of an input of a row with the quoted path', () => {
    const scope = { $errors: { 'users.0.name': ['required'] }, $index: 0 };

    expect(compileExpression("$errors['users.0.name']")(scope)).toEqual(['required']);
    expect(compileExpression("$errors['users.' + $index + '.name']")(scope)).toEqual(['required']);
    expect(compileExpression('$errors[`users.${$index}.name`]')(scope)).toEqual(['required']);
    expect(compileExpression("$errors['users.0.name'].0")(scope)).toBe('required');
  });
});
