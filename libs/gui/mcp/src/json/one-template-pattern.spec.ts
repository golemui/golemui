import { isOneTemplate } from '@golemui/core/internals';
import { describe, expect, it } from 'vitest';
import { COMMON_SCHEMA } from './schemas/index';

// The schemas accept a text that matches the pattern of the shared definition `oneTemplate`. The
// form decides with `isOneTemplate`. When the two differ for a text, the validator accepts a form
// whose widget gets a text and not the result of the expression, or it rejects a form that works.
describe('the pattern of a value that is exactly one {{ }}', () => {
  const { oneTemplate } = COMMON_SCHEMA['$defs'] as { oneTemplate: { pattern: string } };
  // ajv compiles a pattern with the flag `u`.
  const pattern = new RegExp(oneTemplate.pattern, 'u');

  it('matches the same texts as the form: every text of 0 to 8 characters of { } a, a space and a line break', () => {
    const alphabet = ['{', '}', 'a', ' ', '\n'];
    const differences: string[] = [];
    let textsOfOneLength = [''];

    for (let length = 0; length <= 8; length += 1) {
      for (const text of textsOfOneLength) {
        if (pattern.test(text) !== isOneTemplate(text)) {
          differences.push(JSON.stringify(text));
        }
      }
      if (length < 8) {
        textsOfOneLength = textsOfOneLength.flatMap((text) =>
          alphabet.map((character) => text + character),
        );
      }
    }

    expect(differences).toEqual([]);
  });

  it.each([
    ['a tab', '\t'],
    ['a carriage return', '\r'],
    ['the line separator U+2028', String.fromCharCode(0x2028)],
    ['a character outside the basic plane', String.fromCodePoint(0x1f600)],
    ['a quoted }', "'}'"],
  ])('matches the same texts as the form with %s inside and outside the {{ }}', (_case, part) => {
    const texts = [`{{${part}}}`, `{{ ${part} }}`, `${part}{{ a }}`, `{{ a }}${part}`];

    for (const text of texts) {
      expect(pattern.test(text), JSON.stringify(text)).toBe(isOneTemplate(text));
    }
  });
});
