import { describe, expect, it } from 'vitest';
import { templatePartsOf } from './template-parts';

describe('templatePartsOf', () => {
  it('gives no part for a text with no braces', () => {
    expect(templatePartsOf('Hello')).toEqual({ parts: [], openStart: undefined });
    expect(templatePartsOf('')).toEqual({ parts: [], openStart: undefined });
    expect(templatePartsOf('a } b }} c { d')).toEqual({ parts: [], openStart: undefined });
  });

  it('gives each part with its trimmed expression and its place', () => {
    expect(templatePartsOf('Hello {{ $form.name }}, {{$form.age}}!')).toEqual({
      parts: [
        { expression: '$form.name', start: 6, end: 22 },
        { expression: '$form.age', start: 24, end: 37 },
      ],
      openStart: undefined,
    });
  });

  it('gives an empty expression for braces with nothing or with white space between them', () => {
    expect(templatePartsOf('{{}}').parts).toEqual([{ expression: '', start: 0, end: 4 }]);
    expect(templatePartsOf('{{ \n }}').parts).toEqual([{ expression: '', start: 0, end: 7 }]);
  });

  it('ends a part at the first "}}", also inside an object of the expression', () => {
    expect(templatePartsOf('{{ { a: { b: 1 }}.a }}')).toEqual({
      parts: [{ expression: '{ a: { b: 1', start: 0, end: 17 }],
      openStart: undefined,
    });
  });

  it('reads the braces after a part as text', () => {
    expect(templatePartsOf('{{ a }} }} {{ b }}').parts.map((part) => part.expression)).toEqual([
      'a',
      'b',
    ]);
    expect(templatePartsOf('{{{ a }}}').parts).toEqual([{ expression: '{ a', start: 0, end: 8 }]);
  });

  it('gives the place of a "{{" that no "}}" follows', () => {
    expect(templatePartsOf('a {{ b')).toEqual({ parts: [], openStart: 2 });
    expect(templatePartsOf('{{ a }} and {{ b } }')).toEqual({
      parts: [{ expression: 'a', start: 0, end: 7 }],
      openStart: 12,
    });
    expect(templatePartsOf('{{')).toEqual({ parts: [], openStart: 0 });
  });

  it('reads a text of a million open braces one time', () => {
    const text = '{{ a '.repeat(200_000);

    expect(templatePartsOf(text)).toEqual({ parts: [], openStart: 0 });
  });

  it('reads a text of 200,000 parts', () => {
    const text = '{{ a }}'.repeat(200_000);

    expect(templatePartsOf(text).parts).toHaveLength(200_000);
  });
});
