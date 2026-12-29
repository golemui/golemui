import {
  describeValue,
  hasKey,
  isPlainObject,
  kindOfValue,
  quoteText,
  valueOfKey,
} from './describe-value';

class Customer {
  name = 'Ada';
}

describe('quoteText', () => {
  it('writes a text in double quotes', () => {
    expect(quoteText('titel')).toBe('"titel"');
    expect(quoteText('')).toBe('""');
  });

  it('escapes a quote and a line break inside the text', () => {
    expect(quoteText('say "hi"')).toBe('"say \\"hi\\""');
    expect(quoteText('a\nb')).toBe('"a\\nb"');
  });

  it('keeps a text of 40 characters and cuts a longer one', () => {
    const fortyCharacters = 'a'.repeat(40);

    expect(quoteText(fortyCharacters)).toBe(`"${fortyCharacters}"`);
    expect(quoteText(`${fortyCharacters}b`)).toBe(`"${fortyCharacters}..."`);
  });

  it('cuts before a character of two code units that the 40th code unit starts', () => {
    const thirtyNineCharacters = 'a'.repeat(39);
    const emoji = String.fromCodePoint(0x1f600);

    expect(quoteText(`${thirtyNineCharacters}${emoji}tail`)).toBe(`"${thirtyNineCharacters}..."`);
    expect(quoteText(`${'a'.repeat(38)}${emoji}tail`)).toBe(`"${'a'.repeat(38)}${emoji}..."`);
  });

  it('cuts before the first and the last character outside the first 65536 code points', () => {
    const thirtyNineCharacters = 'a'.repeat(39);
    const firstOutside = String.fromCodePoint(0x10000);
    const lastOutside = String.fromCodePoint(0x10ffff);

    expect(quoteText(`${thirtyNineCharacters}${firstOutside}b`)).toBe(
      `"${thirtyNineCharacters}..."`,
    );
    expect(quoteText(`${thirtyNineCharacters}${lastOutside}b`)).toBe(
      `"${thirtyNineCharacters}..."`,
    );
  });

  it('keeps a 40th character that is one code unit just below the first half of a pair', () => {
    const thirtyNineCharacters = 'a'.repeat(39);
    const lastBeforePairs = String.fromCharCode(0xd7ff);

    expect(quoteText(`${thirtyNineCharacters}${lastBeforePairs}b`)).toBe(
      `"${thirtyNineCharacters}${lastBeforePairs}..."`,
    );
  });
});

describe('describeValue', () => {
  it('names a value that JSON can hold', () => {
    expect(describeValue(null)).toBe('null');
    expect(describeValue('ask')).toBe('the string "ask"');
    expect(describeValue(5)).toBe('the number 5');
    expect(describeValue(true)).toBe('the boolean true');
    expect(describeValue(false)).toBe('the boolean false');
    expect(describeValue({ a: 1 })).toBe('an object');
    expect(describeValue(Object.create(null))).toBe('an object');
  });

  it('counts the items of an array', () => {
    expect(describeValue([])).toBe('an array of 0 items');
    expect(describeValue(['a'])).toBe('an array of 1 item');
    expect(describeValue(['a', 'b'])).toBe('an array of 2 items');
  });

  it('names a value that JSON cannot hold', () => {
    expect(describeValue(undefined)).toBe('nothing');
    expect(describeValue(Number.NaN)).toBe('the number NaN');
    expect(describeValue(Number.POSITIVE_INFINITY)).toBe('the number Infinity');
    expect(describeValue(() => 1)).toBe('a function');
    expect(describeValue(10n)).toBe('a bigint');
    expect(describeValue(Symbol('a'))).toBe('a symbol');
  });

  it('names the class of an object that is not plain', () => {
    expect(describeValue(new Date(0))).toBe('an object of the class "Date"');
    expect(describeValue(new Map())).toBe('an object of the class "Map"');
    expect(describeValue(new Customer())).toBe('an object of the class "Customer"');
  });

  it('gives no name of a `constructor` that is no class, because it can be a typed text', () => {
    const value: object = Object.create({ constructor: { name: 'typed text' } });

    expect(describeValue(value)).toBe('an object that is not plain');
  });

  it('names an object whose class has no name', () => {
    const withoutClassName = Object.create(Object.create({ a: 1 }));
    const ofClassWithNoName = new (class {})();

    expect(describeValue(withoutClassName)).toBe('an object that is not plain');
    expect(describeValue(ofClassWithNoName)).toBe('an object that is not plain');
  });

  it('names an object that is not plain and has no constructor', () => {
    const withoutConstructor = Object.create(Object.create(Object.create(null)));

    expect(describeValue(withoutConstructor)).toBe('an object that is not plain');
  });
});

describe('isPlainObject', () => {
  it('accepts an object literal and an object with no prototype', () => {
    expect(isPlainObject({})).toBe(true);
    expect(isPlainObject(JSON.parse('{"a":1}'))).toBe(true);
    expect(isPlainObject(Object.create(null))).toBe(true);
  });

  it('rejects an array, null, a text and an instance of a class', () => {
    expect(isPlainObject([])).toBe(false);
    expect(isPlainObject(null)).toBe(false);
    expect(isPlainObject('a')).toBe(false);
    expect(isPlainObject(new Date(0))).toBe(false);
    expect(isPlainObject(new Customer())).toBe(false);
    expect(isPlainObject(() => 1)).toBe(false);
  });

  it('rejects an object that only inherits from a plain object', () => {
    expect(isPlainObject(Object.create({ a: 1 }))).toBe(false);
  });
});

describe('hasKey and valueOfKey', () => {
  it('find an own key and give its value', () => {
    expect(hasKey({ a: 1 }, 'a')).toBe(true);
    expect(valueOfKey({ a: 1 }, 'a')).toBe(1);
    expect(hasKey({ a: null }, 'a')).toBe(true);
    expect(valueOfKey({ a: null }, 'a')).toBeNull();
  });

  it('find a key of an object with no prototype', () => {
    const withoutPrototype = Object.assign(Object.create(null), { a: 1 });

    expect(hasKey(withoutPrototype, 'a')).toBe(true);
    expect(valueOfKey(withoutPrototype, 'a')).toBe(1);
  });

  it('count a key that the object lacks as absent', () => {
    expect(hasKey({ a: 1 }, 'b')).toBe(false);
    expect(valueOfKey({ a: 1 }, 'b')).toBeUndefined();
  });

  it('count a key that the object inherits as absent', () => {
    const child = Object.create({ a: 1 });

    expect(child.a).toBe(1);
    expect(hasKey(child, 'a')).toBe(false);
    expect(valueOfKey(child, 'a')).toBeUndefined();
    expect(hasKey({}, 'toString')).toBe(false);
    expect(valueOfKey({}, 'toString')).toBeUndefined();
  });

  it('count an own key that is not enumerable as absent, as `Object.keys` does', () => {
    const object = Object.defineProperty({}, 'a', { value: 1, enumerable: false });

    expect(Object.keys(object)).toEqual([]);
    expect(hasKey(object, 'a')).toBe(false);
    expect(valueOfKey(object, 'a')).toBeUndefined();
  });
});

describe('kindOfValue', () => {
  it.each([
    ['ask', 'a string'],
    [5, 'a number'],
    [true, 'a boolean'],
    [undefined, 'nothing'],
    [null, 'null'],
    [{ a: 1 }, 'an object'],
    [['a', 'b'], 'an array of 2 items'],
    [new Date(0), 'an object of the class "Date"'],
  ])('names the kind of %j with no text or number of it', (value, words) => {
    expect(kindOfValue(value)).toBe(words);
  });
});
