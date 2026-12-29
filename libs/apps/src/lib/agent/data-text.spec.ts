import { describe, expect, it } from 'vitest';
import { withoutQuotedParts } from '../issues/quoted-parts.spec.utils.js';
import {
  describeData,
  keyOfTexts,
  LONGEST_DATA_TEXT,
  messageText,
  MOST_DATA_LEVELS,
  quotedText,
} from './data-text.js';

const character = (code: number): string => String.fromCodePoint(code);
/** The escapes of a character, as a text has them. */
const escaped = (...codes: string[]): string => codes.map((code) => `\\u${code}`).join('');

/** A character of two halves. */
const FACE = character(0x1f600);
const FACE_ESCAPED = escaped('d83d', 'de00');
const VISIBLE_ASCII = /^[\x20-\x7E]*$/;

/** Characters that no reader sees, or that change the order or the line of a text. */
const NOT_VISIBLE: readonly [string, string, string][] = [
  ['a line break', '\n', '\\n'],
  ['a tab', '\t', '\\t'],
  ['the character 0', character(0), escaped('0000')],
  ['the delete character', character(0x7f), escaped('007f')],
  ['a control character after ASCII', character(0x85), escaped('0085')],
  ['a no-break space', character(0xa0), escaped('00a0')],
  ['a soft hyphen', character(0xad), escaped('00ad')],
  ['a Hangul filler', character(0x3164), escaped('3164')],
  ['a zero width space', character(0x200b), escaped('200b')],
  ['a mark for the direction', character(0x202e), escaped('202e')],
  ['a line separator', character(0x2028), escaped('2028')],
  ['a paragraph separator', character(0x2029), escaped('2029')],
  ['an ideographic space', character(0x3000), escaped('3000')],
  ['a variation selector', character(0xfe0f), escaped('fe0f')],
  ['a byte order mark', character(0xfeff), escaped('feff')],
  ['a private character', character(0xe000), escaped('e000')],
  ['a character with no meaning yet', character(0x378), escaped('0378')],
  ['an empty Braille pattern', character(0x2800), escaped('2800')],
  ['a Khitan filler', character(0x16fe4), escaped('d81b', 'dfe4')],
  ['an empty note', character(0x1d159), escaped('d834', 'dd59')],
  ['a blank hieroglyph', character(0x13441), escaped('d80d', 'dc41')],
  ['a half blank hieroglyph', character(0x13442), escaped('d80d', 'dc42')],
  ['a tag character', character(0xe0041), escaped('db40', 'dc41')],
  ['a variation selector of two halves', character(0xe0100), escaped('db40', 'dd00')],
  ['a lone first half', '\ud83d', escaped('d83d')],
  ['a lone second half', '\ude00', escaped('de00')],
];

/** Letters that a reader sees: Spanish, Greek, Cyrillic, Chinese, and an emoji. */
const VISIBLE_LETTERS = [0xf1, 0x3b1, 0x430, 0x4e2d, 0x1f600].map(character);

describe('quotedText', () => {
  it('gives a normal text in double quotes', () => {
    expect(quotedText('pages.home', 40)).toBe('"pages.home"');
  });

  it('escapes a double quote, a backslash and a line break', () => {
    expect(quotedText('a"b\\c\nd', 40)).toBe('"a\\"b\\\\c\\nd"');
  });

  it.each(NOT_VISIBLE)('escapes %s', (_name, text, escape) => {
    expect(quotedText(`a${text}b`, 40)).toBe(`"a${escape}b"`);
  });

  it.each(VISIBLE_LETTERS)('escapes the letter %s, which is not in ASCII', (letter) => {
    const text = quotedText(letter, 40);

    expect(text).toMatch(VISIBLE_ASCII);
    expect(JSON.parse(text)).toBe(letter);
  });

  it('keeps a text of the limit, and cuts one with one character more', () => {
    expect(quotedText('a'.repeat(40), 40)).toBe(`"${'a'.repeat(40)}"`);
    expect(quotedText('a'.repeat(41), 40)).toBe(`"${'a'.repeat(40)}..."`);
  });

  it('counts the characters after the escapes', () => {
    expect(quotedText('\n'.repeat(20), 40)).toBe(`"${'\\n'.repeat(20)}"`);
    expect(quotedText('\n'.repeat(21), 40)).toBe(`"${'\\n'.repeat(20)}..."`);
  });

  it.each([39, 38, 37, 36, 35, 34, 33, 32, 31, 30, 29, 28])(
    'cuts no escape and no character of two halves after %i letters',
    (count) => {
      const text = quotedText(`${'a'.repeat(count)}${FACE.repeat(3)}`, 40);
      const faceCount = Math.floor((40 - count) / FACE_ESCAPED.length);

      expect(text).toBe(`"${'a'.repeat(count)}${FACE_ESCAPED.repeat(faceCount)}..."`);
    },
  );

  it.each([39, 38, 37])('keeps an escaped quote complete after %i letters', (count) => {
    const text = quotedText(`${'a'.repeat(count)}""`, 40);

    expect(withoutQuotedParts(text)).toBe('');
    expect(text.length).toBeLessThanOrEqual(45);
  });
});

describe('messageText', () => {
  const quote = (text: string): string => JSON.stringify(text);

  it('keeps a normal message', () => {
    const message = 'Unknown page "home". Pages: "orders". Did you mean "orders"?';

    expect(messageText(message, 500)).toBe(message);
  });

  it.each(NOT_VISIBLE)('escapes %s outside of the quotes too', (_name, text) => {
    const result = messageText(`a${text}b`, 500);

    expect(result).toMatch(VISIBLE_ASCII);
    expect(JSON.parse(`"${result}"`)).toBe(`a${text}b`);
  });

  it('keeps an escape that the message has already', () => {
    const message = `Unknown page ${quote('a"\n')}.`;

    expect(messageText(message, 500)).toBe(message);
  });

  it('escapes a double quote that has no partner', () => {
    const result = messageText('Unknown page "home". It is 5" long.', 500);

    expect(result).toBe(`Unknown page "home". It is 5${escaped('0022')} long.`);
    expect(withoutQuotedParts(result)).not.toContain('"');
  });

  it('keeps a message of the limit, and shortens one with one character more', () => {
    const words = 'word '.repeat(100);

    expect(messageText(words, 500)).toBe(words);
    expect(messageText(`${words}s`, 500)).toContain(' [...] ');
  });

  it('counts the characters after the escapes', () => {
    const spaces = ' '.repeat(100);
    const lineBreaks = '\n'.repeat(66);

    // Six characters for each line break, and four letters.
    expect(messageText(`${spaces}${lineBreaks}abcd`, 500)).toHaveLength(500);
    expect(messageText(`${spaces}${lineBreaks}abcde`, 500)).toContain('...');
  });

  it('keeps the start and the end of a long message', () => {
    const middle = Array.from({ length: 200 }, (_item, index) => quote(`page${index}`)).join(', ');
    const message = `Unknown page "hom". Pages: ${middle}. Did you mean "home"?`;
    const result = messageText(message, 500);

    expect(result).toMatch(
      /^Unknown page "hom"\. Pages: "page0", .* \[\.\.\.\] .*"\. Did you mean "home"\?$/,
    );
    expect(result.length).toBeLessThanOrEqual(500);
    expect(result.length).toBeGreaterThan(450);
  });

  it('shortens one long quoted text and closes its quote', () => {
    const result = messageText(`Unknown page ${quote('x'.repeat(600))}. Did you mean "home"?`, 500);

    expect(result).toBe(`Unknown page "${'x'.repeat(100)}...". Did you mean "home"?`);
  });

  it('shortens one long word', () => {
    expect(messageText(`${'x'.repeat(600)} end`, 500)).toBe(`${'x'.repeat(100)}... end`);
  });

  it('gives a third of the space to the end, with one space beside the mark', () => {
    const result = messageText('bb '.repeat(200), 500);

    expect(result).toBe(`${'bb '.repeat(108)}bb [...] ${'bb '.repeat(55)}`);
  });

  it('leaves nothing out when the message fits after one long word is short', () => {
    // The long word has 103 characters after the cut.
    const messageWith = (length: number) => `${'x'.repeat(600)} ${'b '.repeat(200).slice(-length)}`;

    expect(messageText(messageWith(396), 500)).toHaveLength(500);
    expect(messageText(messageWith(396), 500)).not.toContain('[...]');
    expect(messageText(messageWith(397), 500)).toContain('[...]');
  });

  it('keeps a word and a quoted text of 100 characters in a long message', () => {
    const end = ` ${'y'.repeat(600)}`;
    const wordOf = (length: number) => messageText(`${'x'.repeat(length)}${end}`, 500);
    const textOf = (length: number) => messageText(`${quote('x'.repeat(length))}${end}`, 500);

    expect(wordOf(100)).toBe(`${'x'.repeat(100)} ${'y'.repeat(100)}...`);
    expect(wordOf(101)).toBe(`${'x'.repeat(100)}... ${'y'.repeat(100)}...`);
    expect(textOf(100)).toBe(`"${'x'.repeat(100)}" ${'y'.repeat(100)}...`);
    expect(textOf(101)).toBe(`"${'x'.repeat(100)}..." ${'y'.repeat(100)}...`);
  });

  it('closes each quote for every length of the text before a long name', () => {
    const name = quote(`${'"\\\n'.repeat(30)}${FACE.repeat(30)}`);
    const texts = Array.from({ length: 300 }, (_item, count) =>
      messageText(`${'a '.repeat(count)}${name} ${name} ${name} end`, 500),
    );

    for (const text of texts) {
      expect(text.length).toBeLessThanOrEqual(500);
      expect(withoutQuotedParts(text)).not.toContain('"');
      expect(text).toMatch(/ end$/);
    }
    // The cases reach both cuts: one inside a name, and one between the parts.
    expect(texts.filter((text) => text.includes(' [...] ')).length).toBeGreaterThan(100);
    expect(texts.filter((text) => text.includes('..."')).length).toBeGreaterThan(100);
  });
});

describe('messageText for a message that it reads only in part', () => {
  const MOST_READ = 20_000;
  const wordsOf = (length: number): string => 'word '.repeat(length).slice(0, length);

  it('reads 20,000 characters, and nothing after them', () => {
    expect(messageText(`${wordsOf(MOST_READ - 3)}end`, 500)).toMatch(/end$/);
    expect(messageText(`${wordsOf(MOST_READ - 2)}end`, 500)).toMatch(/en$/);
  });

  it('closes the quoted text at the cut, and keeps its start', () => {
    const name = 'MARKER '.repeat(MOST_READ);
    const result = messageText(`Unknown page "${name}". Did you mean "home"?`, 500);

    expect(result).toBe(`Unknown page "${name.slice(0, 100)}..."`);
  });

  it.each<[string, string]>([
    ['a line break', '\n'],
    ['a double quote', '"'],
    ['a backslash', '\\'],
    ['a control character', character(0)],
    ['a character of two halves', FACE],
  ])('cuts no escape, for a name with %s', (_name, text) => {
    // Each start moves the cut by one character, so the cut stands at each place of an escape.
    for (let length = 0; length < 30; length += 1) {
      const start = wordsOf(MOST_READ - length);
      const result = messageText(`${start}${JSON.stringify(text.repeat(40))}`, 500);

      // `withoutQuotedParts` throws for a quoted text that is no JSON text.
      expect(withoutQuotedParts(result), `${length}`).toMatch(/^[a-z [\].\\]+$/);
    }
  });
});

describe('keyOfTexts', () => {
  it('is equal for equal lists only', () => {
    expect(keyOfTexts(['a', 'b'])).toBe(keyOfTexts(['a', 'b']));
    expect(keyOfTexts(['a', 'b'])).not.toBe(keyOfTexts(['ab', '']));
    expect(keyOfTexts(['a","b'])).not.toBe(keyOfTexts(['a', 'b']));
  });
});

describe('describeData', () => {
  it.each([
    ['a text', 'Open "orders"'],
    ['an empty text', ''],
    ['a number', -1.5e30],
    ['true', true],
    ['false', false],
    ['null', null],
    ['an empty list', []],
    ['an empty object', {}],
    [
      'a document',
      { pages: { home: { path: '/', body: [{ kind: 'display' }, null] } }, list: [[1], []] },
    ],
    ['a key with a quote', { 'a"b\n': 1, '': 2 }],
    ['an object with the key "__proto__"', JSON.parse('{"__proto__":{"a":1}}')],
    ['an object with no prototype', Object.assign(Object.create(null), { a: 1 })],
  ])('writes %s as JSON on one line', (_name, value) => {
    const text = describeData(value);

    expect(text).toBe(JSON.stringify(value));
    expect(text).not.toContain('\n');
    expect(JSON.parse(text)).toEqual(value);
  });

  it.each(NOT_VISIBLE)('escapes %s in a value and in a key', (_name, text, escape) => {
    const value = { [`k${text}`]: [`v${text}`] };
    const result = describeData(value);

    expect(result).toBe(`{"k${escape}":["v${escape}"]}`);
    expect(JSON.parse(result)).toEqual(value);
  });

  it.each(VISIBLE_LETTERS)('keeps the letter %s', (letter) => {
    expect(describeData({ [letter]: letter })).toBe(`{"${letter}":"${letter}"}`);
  });

  it('keeps the normal space', () => {
    expect(describeData('a b')).toBe('"a b"');
  });

  it('leaves out a key with the value undefined', () => {
    expect(describeData({ a: undefined, b: 1, c: undefined, d: 2 })).toBe('{"b":1,"d":2}');
  });

  it('accepts one object at two places', () => {
    const row = { id: 1 };

    expect(describeData([row, row, { row }])).toBe('[{"id":1},{"id":1},{"row":{"id":1}}]');
  });

  const ownObject: { [key: string]: unknown } = {};
  ownObject['a'] = [ownObject];
  const ownList: unknown[] = [];
  ownList.push(ownList);
  const listWithHole: unknown[] = [1, 2, 3];
  delete listWithHole[1];

  it.each<[string, unknown, string]>([
    ['undefined', undefined, 'got nothing.'],
    ['a function', () => 1, 'a function'],
    ['a symbol', Symbol('a'), 'a symbol'],
    ['a bigint', BigInt(1), 'a bigint'],
    ['NaN', NaN, 'the number NaN'],
    ['Infinity', Infinity, 'the number Infinity'],
    ['a Date', new Date(0), 'an object of the class "Date"'],
    ['a Map', new Map(), 'an object of the class "Map"'],
    ['an object that contains itself', ownObject, 'an object that contains itself at "/a/0"'],
    ['a list that contains itself', ownList, 'a list that contains itself at "/0"'],
    ['undefined in a list', [1, undefined], 'nothing at "/1"'],
    ['an empty place of a list', listWithHole, 'nothing at "/1"'],
    ['a function in a key with a "/"', { 'a/b': () => 1 }, 'a function at "/a~1b"'],
  ])('throws a TypeError for %s', (_name, value, words) => {
    expect(() => describeData(value)).toThrow(TypeError);
    expect(() => describeData(value)).toThrow(/^describeData takes a JSON value, and it got /);
    expect(() => describeData(value)).toThrow(words);
  });

  it('calls no function `toJSON` of the value', () => {
    const value = { toJSON: () => 'other' };

    expect(() => describeData(value)).toThrow('a function at "/toJSON"');
  });

  describe('the limit of the characters', () => {
    /** Two characters stand for the quotes. */
    const longest = LONGEST_DATA_TEXT - 2;

    /** A list of the number 1. Its first number is 11 for an even length. */
    const numbersOfLength = (length: number): number[] => {
      const count = Math.floor((length - 1) / 2);
      return Array.from({ length: count }, (_item, index) =>
        index === 0 && length % 2 === 0 ? 11 : 1,
      );
    };

    it('is 200,000', () => {
      expect(LONGEST_DATA_TEXT).toBe(200_000);
    });

    // Each function makes a value whose JSON text has the given length.
    it.each<[string, (length: number) => unknown]>([
      ['a text', (length) => 'a'.repeat(length - 2)],
      ['a list', (length) => ['a'.repeat(length - 4)]],
      ['an object', (length) => ({ a: 'a'.repeat(length - 8) })],
      ['a key', (length) => ({ ['a'.repeat(length - 6)]: 1 })],
      ['the commas of a list', (length) => numbersOfLength(length)],
      ['the commas of an object', (length) => ({ a: 1, b: 2, c: 'a'.repeat(length - 20) })],
    ])('holds for %s', (_name, valueOfLength) => {
      const longest = valueOfLength(LONGEST_DATA_TEXT);
      const tooLong = valueOfLength(LONGEST_DATA_TEXT + 1);

      expect(JSON.stringify(longest)).toHaveLength(LONGEST_DATA_TEXT);
      expect(JSON.stringify(tooLong)).toHaveLength(LONGEST_DATA_TEXT + 1);
      expect(describeData(longest)).toHaveLength(LONGEST_DATA_TEXT);
      expect(() => describeData(tooLong)).toThrow(RangeError);
    });

    it('accepts exactly 200,000 characters and refuses one more', () => {
      expect(describeData('a'.repeat(longest))).toHaveLength(LONGEST_DATA_TEXT);
      expect(() => describeData('a'.repeat(longest + 1))).toThrow(
        'The text of the value has more than 200000 characters. describeData cuts no value, so ' +
          'give it a smaller part of the data.',
      );
    });

    it('counts the characters after the escapes', () => {
      const lineBreaks = '\n'.repeat(longest / 2);

      expect(describeData(lineBreaks)).toHaveLength(LONGEST_DATA_TEXT);
      expect(() => describeData(`${lineBreaks}a`)).toThrow(RangeError);
    });
  });

  describe('the limit of the levels', () => {
    /** `JSON.stringify` cannot write a value with so many levels. */
    const nested = (levels: number): unknown =>
      JSON.parse(`${'['.repeat(levels)}${']'.repeat(levels)}`);

    it('accepts 1,000 levels and refuses one more', () => {
      expect(describeData(nested(MOST_DATA_LEVELS))).toHaveLength(2 * MOST_DATA_LEVELS);
      expect(() => describeData(nested(MOST_DATA_LEVELS + 1))).toThrow(
        new RangeError('The value has more than 1000 levels of nesting.'),
      );
    });

    it('refuses 200,000 levels with the same error', () => {
      expect(() => describeData(nested(200_000))).toThrow(
        new RangeError('The value has more than 1000 levels of nesting.'),
      );
    });
  });
});
