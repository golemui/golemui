import { parse } from 'subscript/justin';
import { describe, expect, it } from 'vitest';
import { readsOfExpression } from './expression-reads';

/** The names that the expression reads, from the syntax tree that the parser gives. */
const readsOf = (expression: string): readonly string[] => readsOfExpression(parse(expression));

describe('readsOfExpression', () => {
  describe('a name of the scope', () => {
    it.each([
      ['$form.a', ['$form']],
      ['$form.a + $meta.b', ['$form', '$meta']],
      ['$form.a + $form.b', ['$form']],
      ['$sources.customers.data', ['$sources']],
      ['$form.items[$index]', ['$form', '$index']],
      ['$form.items[0]', ['$form']],
      ['$form?.user?.name', ['$form']],
      ['$form.items?.[$index]', ['$form', '$index']],
      ['$fn.pick?.($meta.rows)', ['$fn', '$meta']],
      ['$fn.pick($meta.rows, $form.search)', ['$fn', '$meta', '$form']],
      ['$log($item)', ['$log', '$item']],
      ['$formIsInvalid ? $errors : $item', ['$formIsInvalid', '$errors', '$item']],
      ['!$form.done', ['$form']],
      ['[$form.a, $meta.b]', ['$form', '$meta']],
      ['[...$form.items, $item]', ['$form', '$item']],
      ['`${$form.first} ${$meta.last}`', ['$form', '$meta']],
      ['($form.a)', ['$form']],
    ])('lists each name of %s one time, in the order of the first read', (expression, reads) => {
      expect(readsOf(expression)).toEqual(reads);
    });

    it('lists a name that is no value of the scope', () => {
      expect(readsOf('Math.max($form.a, 1)')).toEqual(['Math', '$form']);
    });

    it.each(['42', "'text'", '[1, 2]', '{ a: 1 }', ''])('lists no name for "%s"', (expression) => {
      expect(readsOf(expression)).toEqual([]);
    });
  });

  describe('a property name', () => {
    it.each([
      ['$form.user.name', ['$form']],
      ['$form.$meta', ['$form']],
      ['$form.items.length', ['$form']],
      ['$form.items.includes($item)', ['$form', '$item']],
      ['$form?.$item', ['$form']],
    ])('is no read in %s', (expression, reads) => {
      expect(readsOf(expression)).toEqual(reads);
    });
  });

  describe('a key of an object literal', () => {
    it.each([
      ['{ id: $item.id }', ['$item']],
      ['{ $form: 1 }', []],
      ["{ 'name': $meta.name }", ['$meta']],
      ['{ ...$form.a, b: 1 }', ['$form']],
    ])('is no read in %s', (expression, reads) => {
      expect(readsOf(expression)).toEqual(reads);
    });

    it('is a read when the key is the short form of a name', () => {
      expect(readsOf('{ $item }')).toEqual(['$item']);
    });

    it('is a read when the key is computed', () => {
      expect(readsOf('{ [$meta.key]: $form.value }')).toEqual(['$meta', '$form']);
    });
  });

  describe('a parameter of an arrow function', () => {
    it.each([
      ['$form.items.filter(item => item.id === $meta.id)', ['$form', '$meta']],
      ['$form.items.map((item, position) => item.id + position)', ['$form']],
      ['$form.items.map((...all) => all.length)', ['$form']],
      ['$form.rows.map(row => row.cells.map(cell => cell + row.offset))', ['$form']],
      ['$form.items.map(item => ({ id: item.id, item }))', ['$form']],
      ['$form.items.map(id => id + 1)', ['$form']],
      ['(item => item.id)($form.first)', ['$form']],
    ])('is no read inside its function in %s', (expression, reads) => {
      expect(readsOf(expression)).toEqual(reads);
    });

    it('lists the reads of a function with no parameter', () => {
      expect(readsOf('$form.items.map(() => $meta.one)')).toEqual(['$form', '$meta']);
    });

    it('is a read outside its function', () => {
      expect(readsOf('$form.items.map(item => item.id).concat(item)')).toEqual(['$form', 'item']);
    });

    it('hides a name of the scope only inside its function', () => {
      expect(readsOf('$sources.map($sources => $sources.id)')).toEqual(['$sources']);
      expect(readsOf('$form.items.map($sources => $sources.id)')).toEqual(['$form']);
    });

    // The expression engine binds only a plain name, and a rest parameter that is the last one.
    it.each([
      ['$form.rows.map((row = $meta.fallback) => row)', ['$form', 'row', '$meta']],
      ['$form.rows.map(({ id }) => id)', ['$form', 'id']],
      ['$form.rows.map(([first]) => first)', ['$form', 'first']],
      ['$form.rows.map((...rest, last) => rest)', ['$form', 'rest']],
      ['$form.rows.map((...[first, second]) => first)', ['$form', 'first', 'second']],
      ['$form.rows.map([first] => first)', ['$form', 'first']],
      ['$form.rows.map({ id } => id)', ['$form', 'id']],
    ])('counts as a read when the engine does not bind it in %s', (expression, reads) => {
      expect(readsOf(expression)).toEqual(reads);
    });
  });
});
