import { describe, expect, it, vi } from 'vitest';
import type { TemplatePart } from './template-parts';
import { canHoldTemplate, templatePartsOf } from './template-parts';

function partsOf(text: string): TemplatePart[] {
  return [...templatePartsOf(text)];
}

describe('templatePartsOf', () => {
  it('gives no part for a text with no braces', () => {
    expect(partsOf('Hello')).toEqual([]);
    expect(partsOf('')).toEqual([]);
    expect(partsOf('a } b }} c { d')).toEqual([]);
  });

  it('gives each part with its trimmed expression and its place', () => {
    expect(partsOf('Hello {{ $form.name }}, {{$form.age}}!')).toEqual([
      { expression: '$form.name', start: 6, end: 22 },
      { expression: '$form.age', start: 24, end: 37 },
    ]);
  });

  it('gives an empty expression for braces with nothing or with white space between them', () => {
    expect(partsOf('{{}}')).toEqual([{ expression: '', start: 0, end: 4 }]);
    expect(partsOf('{{ \n }}')).toEqual([{ expression: '', start: 0, end: 7 }]);
  });

  it('ends a part at the first "}}", also inside an object of the expression', () => {
    expect(partsOf('{{ { a: { b: 1 }}.a }}')).toEqual([
      { expression: '{ a: { b: 1', start: 0, end: 17 },
    ]);
  });

  it('reads the braces after a part as text', () => {
    expect(partsOf('{{ a }} }} {{ b }}').map((part) => part.expression)).toEqual(['a', 'b']);
    expect(partsOf('{{{ a }}}')).toEqual([{ expression: '{ a', start: 0, end: 8 }]);
  });

  it('gives a "{{" that no "}}" follows as the last part, with no expression', () => {
    expect(partsOf('a {{ b')).toEqual([{ expression: undefined, start: 2, end: 6 }]);
    expect(partsOf('{{ a }} and {{ b } } {{')).toEqual([
      { expression: 'a', start: 0, end: 7 },
      { expression: undefined, start: 12, end: 23 },
    ]);
    expect(partsOf('{{')).toEqual([{ expression: undefined, start: 0, end: 2 }]);
  });

  it('reads a text of 200,000 parts', () => {
    expect(partsOf('{{ a }}'.repeat(200_000))).toHaveLength(200_000);
  });

  it('reads a part only when the caller asks for it', () => {
    const text = '{{ a }}'.repeat(1000);
    const indexOf = vi.spyOn(String.prototype, 'indexOf');
    let callCount: number;
    try {
      templatePartsOf(text)[Symbol.iterator]().next();
      callCount = indexOf.mock.calls.length;
    } finally {
      indexOf.mockRestore();
    }

    // A list of the parts of a text of 10 MB needs more than 100 MB.
    expect(callCount).toBeLessThan(10);
  });
});

describe('canHoldTemplate', () => {
  it.each([['a {{'], ['{{ a }}'], [{}], [[]], [{ a: 1 }]])('says yes for %j', (value) => {
    expect(canHoldTemplate(value)).toBe(true);
  });

  it.each([['a { b }}'], [''], [1], [true], [null], [undefined]])('says no for %j', (value) => {
    expect(canHoldTemplate(value)).toBe(false);
  });
});
