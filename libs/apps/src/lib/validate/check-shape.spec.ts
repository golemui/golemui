import Ajv2020 from 'ajv/dist/2020';
import { describe, expect, it } from 'vitest';
import type { AppPropShape } from '../catalog/app-catalog';
import type { NamedShapes, ShapeProblem } from './check-shape';
import {
  allowsSomeText,
  fitsShape,
  reportShapeProblems,
  reportShapeProblemsOfData,
  shapeReader,
} from './check-shape';

const MENU_ITEM: AppPropShape = {
  type: 'object',
  properties: {
    label: { type: 'string' },
    items: { type: 'array', items: { $ref: '#/$defs/menuItem' } },
  },
  required: ['label'],
};

/** A node of a tree. The two kinds of a node have the same key for the nodes below them. */
function nodeOf(kind: string): AppPropShape {
  return {
    type: 'object',
    properties: { child: { $ref: '#/$defs/node' }, kind: { const: kind } },
    required: ['kind'],
    additionalProperties: false,
  };
}

const NAMED_SHAPES: NamedShapes = {
  menuItem: MENU_ITEM,
  text: { type: 'string' },
  textOrMenu: { anyOf: [{ $ref: '#/$defs/text' }, { $ref: '#/$defs/menuItem' }] },
  node: { anyOf: [nodeOf('row'), nodeOf('column')] },
  otherNameOfNode: { $ref: '#/$defs/node' },
  textOrNode: { anyOf: [{ $ref: '#/$defs/text' }, { $ref: '#/$defs/otherNameOfNode' }] },
  size: { anyOf: [{ const: 'auto' }, { type: 'number', minimum: 1 }] },
  objectWithSize: { type: 'object', properties: { a: { $ref: '#/$defs/size' } } },
  // A shape that adds a key to another shape. Both shapes name the key `child`.
  item: { type: 'object', properties: { child: { $ref: '#/$defs/labeledItem' } } },
  labeledItem: {
    $ref: '#/$defs/item',
    properties: { label: { type: 'string' }, child: { $ref: '#/$defs/labeledItem' } },
  },
};

const OPTION: AppPropShape = {
  type: 'object',
  properties: { label: { type: 'string' }, value: {} },
  required: ['label'],
  additionalProperties: false,
};

const OBJECT_WITH_A: AppPropShape = { type: 'object', properties: { a: { type: 'integer' } } };

function problemsOf(
  value: unknown,
  shape: AppPropShape,
  namedShapes: NamedShapes = NAMED_SHAPES,
): ShapeProblem[] {
  const problems: ShapeProblem[] = [];
  const fits = reportShapeProblems(value, shape, namedShapes, new Map(), (problemOf) => {
    problems.push(problemOf());
  });
  // The result says the same as the number of the problems.
  expect(fits).toBe(problems.length === 0);
  return problems;
}

/** A value with objects inside objects, and the number of times that a check read a `child`. */
function nestedValue(levels: number, otherKeys: object) {
  const reads = { count: 0 };
  let value: object = otherKeys;
  for (let level = 0; level < levels; level += 1) {
    const child = value;
    // `child` is the first key, so a check reads it before the key that tells two shapes apart.
    value = Object.defineProperty({}, 'child', {
      enumerable: true,
      get: () => {
        reads.count += 1;
        return child;
      },
    });
    Object.assign(value, otherKeys);
  }
  return { value, reads };
}

/**
 * Two shapes for each level, `left` and `right`. Each one is a union of the two shapes of the next
 * level, and the two shapes of the last level are one object. `reads` counts how often a check
 * reads the branches of a union or the type of the last shape.
 */
function shapesWithManyWays(levels: number, otherKeywords: AppPropShape) {
  const reads = { count: 0 };
  const last: AppPropShape = {
    get type(): 'string' {
      reads.count += 1;
      return 'string';
    },
  };
  const shapes: { [name: string]: AppPropShape } = {
    [`left${levels}`]: last,
    [`right${levels}`]: last,
  };
  const unionOf = (branches: readonly AppPropShape[]): AppPropShape => ({
    get anyOf() {
      reads.count += 1;
      return branches;
    },
  });
  for (let level = levels - 1; level >= 0; level -= 1) {
    const branches: AppPropShape[] = [
      { ...otherKeywords, $ref: `#/$defs/left${level + 1}` },
      { ...otherKeywords, $ref: `#/$defs/right${level + 1}` },
    ];
    shapes[`left${level}`] = unionOf(branches);
    shapes[`right${level}`] = unionOf(branches);
  }
  return { shapes, reads };
}

/**
 * The shapes of a formula with levels of precedence. Each level is an operation of that level or
 * the next level, and the last level can hold a formula in a group.
 */
function formulaShapes(levels: number): NamedShapes {
  const shapes: { [name: string]: AppPropShape } = {};
  for (let level = 0; level < levels; level += 1) {
    const nextLevel: AppPropShape = { $ref: `#/$defs/level${level + 1}` };
    const operation: AppPropShape = {
      type: 'object',
      properties: { operator: { const: `operator${level}` }, left: nextLevel, right: nextLevel },
      required: ['operator', 'left', 'right'],
    };
    shapes[`level${level}`] = { anyOf: [operation, nextLevel] };
  }
  const group: AppPropShape = {
    type: 'object',
    properties: { group: { $ref: '#/$defs/level0' } },
    required: ['group'],
  };
  shapes[`level${levels}`] = { anyOf: [{ type: 'number' }, group] };
  return shapes;
}

function wrongType(pointer: string, expected: string, got: string): ShapeProblem {
  return { cause: 'wrongType', pointer, expected, got, hint: '' };
}

function wrongValue(pointer: string, expected: string, got: string, hint = ''): ShapeProblem {
  return { cause: 'wrongValue', pointer, expected, got, hint };
}

describe('reportShapeProblems', () => {
  it('gives no problem for every value when the shape is empty', () => {
    for (const value of [null, true, 0, 'a', [], {}, [{ a: [1] }]]) {
      expect(problemsOf(value, {})).toStrictEqual([]);
    }
  });

  describe('type', () => {
    it.each<[AppPropShape, unknown]>([
      [{ type: 'string' }, ''],
      [{ type: 'number' }, 1.5],
      [{ type: 'integer' }, 2],
      [{ type: 'integer' }, -0],
      [{ type: 'boolean' }, false],
      [{ type: 'null' }, null],
      [{ type: 'array' }, []],
      [{ type: 'object' }, {}],
      [{ type: ['string', 'number'] }, 1],
      [{ type: ['integer', 'null'] }, null],
    ])('accepts a value of the type: %j with %j', (shape, value) => {
      expect(problemsOf(value, shape)).toStrictEqual([]);
    });

    it.each<[AppPropShape, unknown, ShapeProblem]>([
      [{ type: 'string' }, 5, wrongType('', 'a string', 'the number 5')],
      [{ type: 'number' }, '1', wrongType('', 'a number', 'the string "1"')],
      [{ type: 'integer' }, 'x', wrongType('', 'an integer', 'the string "x"')],
      [{ type: 'boolean' }, 0, wrongType('', 'a boolean', 'the number 0')],
      [{ type: 'null' }, 0, wrongType('', 'null', 'the number 0')],
      [{ type: 'array' }, {}, wrongType('', 'an array', 'an object')],
      [{ type: 'object' }, [], wrongType('', 'an object', 'an array of 0 items')],
      [{ type: 'object' }, null, wrongType('', 'an object', 'null')],
      [
        { type: ['string', 'number'] },
        true,
        wrongType('', 'a string or a number', 'the boolean true'),
      ],
    ])('reports a value of another type: %j with %j', (shape, value, problem) => {
      expect(problemsOf(value, shape)).toStrictEqual([problem]);
    });

    it('reports a number with a fraction for an integer as a wrong value', () => {
      expect(problemsOf(1.5, { type: 'integer' })).toStrictEqual([
        wrongValue('', 'an integer', 'the number 1.5'),
      ]);
      expect(problemsOf(1.5, { type: ['integer', 'null'] })).toStrictEqual([
        wrongValue('', 'an integer or null', 'the number 1.5'),
      ]);
    });
  });

  describe('const and enum', () => {
    it('accepts an allowed value', () => {
      expect(problemsOf('a', { const: 'a' })).toStrictEqual([]);
      expect(problemsOf(null, { const: null })).toStrictEqual([]);
      expect(problemsOf(false, { const: false })).toStrictEqual([]);
      expect(problemsOf('auto', { enum: [1, 2, 'auto'] })).toStrictEqual([]);
      expect(problemsOf(2, { enum: [1, 2, 'auto'] })).toStrictEqual([]);
    });

    it('reports another value of the same type as a wrong value', () => {
      expect(problemsOf('b', { const: 'a' })).toStrictEqual([
        wrongValue('', '"a"', 'the string "b"'),
      ]);
      expect(problemsOf(3, { enum: [1, 2, 'auto'] })).toStrictEqual([
        wrongValue('', 'one of 1, 2, "auto"', 'the number 3'),
      ]);
      expect(problemsOf(true, { const: false })).toStrictEqual([
        wrongValue('', 'false', 'the boolean true'),
      ]);
    });

    it('reports a value of a type that no allowed value has as a wrong type', () => {
      expect(problemsOf(0, { const: null })).toStrictEqual([wrongType('', 'null', 'the number 0')]);
      expect(problemsOf(5, { enum: ['road', 'satellite'] })).toStrictEqual([
        wrongType('', 'one of "road", "satellite"', 'the number 5'),
      ]);
    });

    it('suggests the nearest text of an enum', () => {
      expect(problemsOf('rod', { enum: ['road', 'satellite'] })).toStrictEqual([
        wrongValue('', 'one of "road", "satellite"', 'the string "rod"', ' Did you mean "road"?'),
      ]);
      expect(problemsOf('x', { enum: ['road', 1] })).toStrictEqual([
        wrongValue('', 'one of "road", 1', 'the string "x"'),
      ]);
    });

    it('names the allowed values for a value of another type than `type`', () => {
      expect(problemsOf(5, { type: 'string', enum: ['a', 'b'] })).toStrictEqual([
        wrongType('', 'one of "a", "b"', 'the number 5'),
      ]);
    });

    it.each([
      [100, ''],
      [101, ', and 1 more'],
    ])('names the first 100 allowed values of %i', (valueCount, end) => {
      const values = Array.from({ length: valueCount }, (_item, index) => index);
      const listed = values.slice(0, 100).join(', ');
      expect(problemsOf(-1, { enum: values })).toStrictEqual([
        wrongValue('', `one of ${listed}${end}`, 'the number -1'),
      ]);
    });

    it('needs both `const` and `enum` when a shape has both', () => {
      expect(problemsOf('a', { const: 'a', enum: ['a', 'b'] })).toStrictEqual([]);
      expect(problemsOf('b', { const: 'a', enum: ['a', 'b'] })).toHaveLength(1);
      expect(problemsOf('a', { const: 'a', enum: ['b'] })).toHaveLength(1);
    });
  });

  describe('the limits of a text', () => {
    it('counts characters and not UTF-16 code units', () => {
      const face = '\u{1F600}';
      expect(problemsOf(face + face, { maxLength: 2 })).toStrictEqual([]);
      expect(problemsOf(face, { minLength: 2 })).toStrictEqual([
        wrongValue('', 'a string of at least 2 characters', '1 character'),
      ]);
    });

    it.each<[AppPropShape, string, string, string]>([
      [{ minLength: 1 }, '', 'a string of at least 1 character', '0 characters'],
      [{ maxLength: 3 }, 'abcd', 'a string of at most 3 characters', '4 characters'],
      [{ maxLength: 1 }, 'ab', 'a string of at most 1 character', '2 characters'],
      [{ minLength: 2, maxLength: 3 }, 'a', 'a string of 2 to 3 characters', '1 character'],
      [{ minLength: 0, maxLength: 3 }, 'abcd', 'a string of at most 3 characters', '4 characters'],
    ])('reports a text outside %j', (shape, value, expected, got) => {
      expect(problemsOf(value, shape)).toStrictEqual([wrongValue('', expected, got)]);
    });

    it('accepts a text at each limit', () => {
      expect(problemsOf('ab', { minLength: 2, maxLength: 3 })).toStrictEqual([]);
      expect(problemsOf('abc', { minLength: 2, maxLength: 3 })).toStrictEqual([]);
    });

    it('matches a pattern anywhere in the text, with the unicode flag', () => {
      expect(problemsOf('abc', { pattern: 'b' })).toStrictEqual([]);
      expect(problemsOf('\u{1F600}', { pattern: '^.$' })).toStrictEqual([]);
      expect(problemsOf('#00ff00', { pattern: '^#[0-9a-f]{6}$' })).toStrictEqual([]);
    });

    it('reports a text that does not match the pattern', () => {
      expect(problemsOf('red', { type: 'string', pattern: '^#[0-9a-f]{6}$' })).toStrictEqual([
        wrongValue('', 'a string that matches the pattern "^#[0-9a-f]{6}$"', 'the string "red"'),
      ]);
      expect(problemsOf('a', { minLength: 1, pattern: '^b' })).toStrictEqual([
        wrongValue(
          '',
          'a string of at least 1 character that matches the pattern "^b"',
          'the string "a"',
        ),
      ]);
    });

    it('applies no limit of a text to a value of another type', () => {
      expect(problemsOf(5, { minLength: 2, maxLength: 3, pattern: '^a' })).toStrictEqual([]);
    });
  });

  describe('the limits of a number', () => {
    it.each<[AppPropShape, number, string]>([
      [{ minimum: 1 }, 0, 'a number of 1 or more'],
      [{ maximum: 10 }, 11, 'a number of 10 or less'],
      [{ exclusiveMinimum: 0 }, 0, 'a number above 0'],
      [{ exclusiveMaximum: 1 }, 1, 'a number below 1'],
      [{ type: 'integer', minimum: 1, maximum: 12 }, 13, 'an integer from 1 to 12'],
      [{ type: 'integer', minimum: 1, maximum: 12 }, 0, 'an integer from 1 to 12'],
      [{ exclusiveMinimum: 0, maximum: 1 }, 2, 'a number above 0 and of 1 or less'],
      [{ minimum: 0, exclusiveMaximum: 1 }, 1, 'a number of 0 or more and below 1'],
      [{ type: ['number', 'null'], minimum: 1 }, 0, 'a number of 1 or more'],
      [{ type: ['integer', 'null'], minimum: 1 }, 0, 'an integer of 1 or more'],
    ])('reports a number outside %j', (shape, value, expected) => {
      expect(problemsOf(value, shape)).toStrictEqual([
        wrongValue('', expected, `the number ${value}`),
      ]);
    });

    it('accepts a number at each limit that includes its value', () => {
      expect(problemsOf(1, { minimum: 1, maximum: 1 })).toStrictEqual([]);
      expect(problemsOf(0.5, { exclusiveMinimum: 0, exclusiveMaximum: 1 })).toStrictEqual([]);
    });

    it('applies no limit of a number to a value of another type', () => {
      expect(problemsOf('0', { minimum: 1, exclusiveMaximum: 0 })).toStrictEqual([]);
    });
  });

  describe('a list', () => {
    it('reports each wrong item at its index', () => {
      expect(problemsOf(['a', 5, 'b', null], { items: { type: 'string' } })).toStrictEqual([
        wrongType('/1', 'a string', 'the number 5'),
        wrongType('/3', 'a string', 'null'),
      ]);
    });

    it.each<[AppPropShape, unknown[], string]>([
      [{ minItems: 1 }, [], 'an array of at least 1 item'],
      [{ maxItems: 2 }, [1, 2, 3], 'an array of at most 2 items'],
      [{ type: 'array', minItems: 2, maxItems: 3 }, [1], 'an array of 2 to 3 items'],
    ])('reports a list outside %j', (shape, value, expected) => {
      const items = value.length === 1 ? 'item' : 'items';
      expect(problemsOf(value, shape)).toStrictEqual([
        wrongValue('', expected, `an array of ${value.length} ${items}`),
      ]);
    });

    it('reports the number of the items and each wrong item', () => {
      expect(problemsOf([5], { minItems: 2, items: { type: 'string' } })).toStrictEqual([
        wrongValue('', 'an array of at least 2 items', 'an array of 1 item'),
        wrongType('/0', 'a string', 'the number 5'),
      ]);
    });

    it('applies no rule of a list to a value of another type', () => {
      expect(problemsOf('x', { minItems: 1, items: { type: 'number' } })).toStrictEqual([]);
    });
  });

  describe('an object', () => {
    it('checks each named key, and accepts every other key with no rule for them', () => {
      const shape: AppPropShape = { properties: { lat: { type: 'number' } } };
      expect(problemsOf({ lat: 1, other: 'x' }, shape)).toStrictEqual([]);
      expect(problemsOf({ lat: 'x' }, shape)).toStrictEqual([
        wrongType('/lat', 'a number', 'the string "x"'),
      ]);
    });

    it('reports every wrong key and every missing key of one object', () => {
      const shape: AppPropShape = {
        type: 'object',
        properties: { a: { type: 'integer' }, b: { type: 'integer' } },
        required: ['c'],
      };
      expect(problemsOf({ a: 'x', b: 'y' }, shape)).toStrictEqual([
        wrongType('/a', 'an integer', 'the string "x"'),
        wrongType('/b', 'an integer', 'the string "y"'),
        { cause: 'missingKey', pointer: '', key: 'c' },
      ]);
    });

    it('reports each missing key after the keys of the value', () => {
      const shape: AppPropShape = {
        properties: { lat: { type: 'number' }, lng: { type: 'number' } },
        required: ['lat', 'lng', 'zoom'],
      };
      expect(problemsOf({ lng: 'x' }, shape)).toStrictEqual([
        wrongType('/lng', 'a number', 'the string "x"'),
        { cause: 'missingKey', pointer: '', key: 'lat' },
        { cause: 'missingKey', pointer: '', key: 'zoom' },
      ]);
    });

    // The comparison with Ajv has no such shape. With its default options, Ajv accepts an object
    // with no key "" when `required` has that key. With `allErrors`, Ajv refuses the object.
    it('reports a missing key whose name is the empty text', () => {
      expect(problemsOf({}, { required: [''] })).toStrictEqual([
        { cause: 'missingKey', pointer: '', key: '' },
      ]);
      expect(problemsOf({ '': 1 }, { required: [''] })).toStrictEqual([]);
    });

    it('reports a key that a closed object does not name', () => {
      expect(problemsOf({ label: 'a', lable: 'b' }, OPTION)).toStrictEqual([
        { cause: 'unknownKey', pointer: '', key: 'lable', allowedKeys: ['label', 'value'] },
      ]);
      expect(problemsOf({ a: 1 }, { additionalProperties: false })).toStrictEqual([
        { cause: 'unknownKey', pointer: '', key: 'a', allowedKeys: [] },
      ]);
    });

    it('checks every other key against the shape of `additionalProperties`', () => {
      const shape: AppPropShape = {
        properties: { name: { type: 'string' } },
        additionalProperties: { type: 'number' },
      };
      expect(problemsOf({ name: 'a', width: 1 }, shape)).toStrictEqual([]);
      expect(problemsOf({ name: 'a', width: 'x' }, shape)).toStrictEqual([
        wrongType('/width', 'a number', 'the string "x"'),
      ]);
    });

    it('accepts every other key with `additionalProperties: true`', () => {
      expect(problemsOf({ a: 1 }, { properties: {}, additionalProperties: true })).toStrictEqual(
        [],
      );
    });

    it('reads only the own keys of the shape and of the value', () => {
      const closed: AppPropShape = { properties: {}, additionalProperties: false };
      expect(problemsOf({ toString: 1 }, closed)).toStrictEqual([
        { cause: 'unknownKey', pointer: '', key: 'toString', allowedKeys: [] },
      ]);
      expect(problemsOf({}, { required: ['toString'] })).toStrictEqual([
        { cause: 'missingKey', pointer: '', key: 'toString' },
      ]);
      expect(problemsOf({ constructor: 'x' }, { properties: { label: {} } })).toStrictEqual([]);
    });

    it.each<[AppPropShape, object, string, string]>([
      [{ minProperties: 1 }, {}, 'an object with at least 1 key', 'an object with 0 keys'],
      [
        { maxProperties: 1 },
        { a: 1, b: 2 },
        'an object with at most 1 key',
        'an object with 2 keys',
      ],
      [
        { type: 'object', minProperties: 2, maxProperties: 3 },
        { a: 1 },
        'an object with 2 to 3 keys',
        'an object with 1 key',
      ],
    ])('reports an object outside %j', (shape, value, expected, got) => {
      expect(problemsOf(value, shape)).toStrictEqual([wrongValue('', expected, got)]);
    });

    it('escapes a key in the pointer of a problem', () => {
      const shape: AppPropShape = { additionalProperties: { type: 'number' } };
      expect(problemsOf({ 'a/b~c': 'x' }, shape)).toStrictEqual([
        wrongType('/a~1b~0c', 'a number', 'the string "x"'),
      ]);
    });

    it('applies no rule of an object to a list or to another value', () => {
      const shape: AppPropShape = {
        required: ['a'],
        minProperties: 1,
        additionalProperties: false,
      };
      expect(problemsOf(['a'], shape)).toStrictEqual([]);
      expect(problemsOf('a', shape)).toStrictEqual([]);
    });
  });

  describe('anyOf', () => {
    const textOrOption: AppPropShape = { anyOf: [{ type: 'string' }, OPTION] };

    it('accepts a value that fits one branch or more', () => {
      expect(problemsOf('a', textOrOption)).toStrictEqual([]);
      expect(problemsOf({ label: 'a' }, textOrOption)).toStrictEqual([]);
      expect(problemsOf(1, { anyOf: [{ type: 'number' }, { type: 'integer' }] })).toStrictEqual([]);
    });

    it('reports the names of all branches for a value of a type that no branch has', () => {
      expect(problemsOf(5, textOrOption)).toStrictEqual([
        wrongType('', 'a string or an object', 'the number 5'),
      ]);
    });

    it('reports the problems of the one branch that has the type of the value', () => {
      expect(problemsOf({ lable: 'a' }, textOrOption)).toStrictEqual([
        { cause: 'unknownKey', pointer: '', key: 'lable', allowedKeys: ['label', 'value'] },
        { cause: 'missingKey', pointer: '', key: 'label' },
      ]);
      expect(problemsOf([{ label: 5 }], { items: textOrOption })).toStrictEqual([
        wrongType('/0/label', 'a string', 'the number 5'),
      ]);
    });

    it('reports one problem when several branches have the type of the value', () => {
      const shape: AppPropShape = {
        anyOf: [{ enum: ['a', 'b'] }, { type: 'string', pattern: '^#' }, { type: 'number' }],
      };
      expect(problemsOf('c', shape)).toStrictEqual([
        wrongValue(
          '',
          'one of "a", "b" or a string that matches the pattern "^#" or a number',
          'the string "c"',
        ),
      ]);
    });

    it('names a branch one time when two branches have the same words', () => {
      const shape: AppPropShape = {
        anyOf: [
          { type: 'object', required: ['a'] },
          { type: 'object', required: ['b'] },
        ],
      };
      expect(problemsOf(5, shape)).toStrictEqual([wrongType('', 'an object', 'the number 5')]);
    });

    it('names the branches of a branch that is an `anyOf`', () => {
      const shape: AppPropShape = {
        anyOf: [{ anyOf: [{ type: 'string' }, { type: 'null' }] }, { type: 'boolean' }],
      };
      expect(problemsOf(5, shape)).toStrictEqual([
        wrongType('', 'a string or null or a boolean', 'the number 5'),
      ]);
    });

    it('counts a branch with a list of types as a branch of each of its types', () => {
      const shape: AppPropShape = {
        anyOf: [{ type: ['string', 'null'], minLength: 3 }, { type: 'boolean' }],
      };
      expect(problemsOf('ab', shape)).toStrictEqual([
        wrongValue('', 'a string of at least 3 characters or a boolean', '2 characters'),
      ]);
    });

    it('counts a `const` branch only for the type of its value', () => {
      const shape: AppPropShape = { anyOf: [{ const: 'none' }, OBJECT_WITH_A] };
      expect(problemsOf({ a: 'x' }, shape)).toStrictEqual([
        wrongType('/a', 'an integer', 'the string "x"'),
      ]);
    });

    it('counts an `enum` branch only for the types of its values', () => {
      const textOrNumber: AppPropShape = {
        anyOf: [{ enum: ['auto', 0] }, { type: 'integer', minimum: 1 }],
      };
      const textOrObject: AppPropShape = { anyOf: [{ enum: ['auto', 'none'] }, OBJECT_WITH_A] };
      expect(problemsOf('x', textOrNumber)).toStrictEqual([
        wrongValue('', 'one of "auto", 0 or an integer of 1 or more', 'the string "x"'),
      ]);
      expect(problemsOf({ a: 'x' }, textOrObject)).toStrictEqual([
        wrongType('/a', 'an integer', 'the string "x"'),
      ]);
    });

    it('counts a branch that is an `anyOf` for the types of its own branches', () => {
      const objectInside: AppPropShape = {
        anyOf: [{ type: 'string' }, { anyOf: [OBJECT_WITH_A, { type: 'null' }] }],
      };
      const noObjectInside: AppPropShape = {
        anyOf: [OBJECT_WITH_A, { anyOf: [{ type: 'string' }, { type: 'null' }] }],
      };
      expect(problemsOf({ a: 'x' }, objectInside)).toStrictEqual([
        wrongType('/a', 'an integer', 'the string "x"'),
      ]);
      expect(problemsOf({ a: 'x' }, noObjectInside)).toStrictEqual([
        wrongType('/a', 'an integer', 'the string "x"'),
      ]);
    });

    it('checks the other keywords of the shape too', () => {
      const shape: AppPropShape = { type: 'string', anyOf: [{ minLength: 2 }, { const: 'a' }] };
      expect(problemsOf('a', shape)).toStrictEqual([]);
      expect(problemsOf('ab', shape)).toStrictEqual([]);
      expect(problemsOf('b', shape)).toStrictEqual([
        wrongValue('', 'a string of at least 2 characters or "a"', 'the string "b"'),
      ]);
      expect(problemsOf(5, shape)).toStrictEqual([wrongType('', 'a string', 'the number 5')]);
    });

    it('reports the problems of a branch inside a union inside a union', () => {
      const shape: AppPropShape = { anyOf: [{ type: 'null' }, { $ref: '#/$defs/textOrMenu' }] };
      expect(problemsOf({ label: 5 }, shape)).toStrictEqual([
        wrongType('/label', 'a string', 'the number 5'),
      ]);
      expect(problemsOf(true, shape)).toStrictEqual([
        wrongType('', 'null or a string or an object', 'the boolean true'),
      ]);
    });

    it('names two branches with equal words one time, also in an inner union', () => {
      const shape: AppPropShape = {
        anyOf: [{ type: 'string' }, { $ref: '#/$defs/textOrMenu' }, { type: ['null', 'object'] }],
      };
      expect(problemsOf(5, shape)).toStrictEqual([
        wrongType('', 'a string or an object or null', 'the number 5'),
      ]);
    });

    it('names the other branches in a problem of the value itself', () => {
      const autoOrCount: AppPropShape = {
        anyOf: [{ const: 'auto' }, { type: 'integer', minimum: 1 }],
      };
      expect(problemsOf('3', autoOrCount)).toStrictEqual([
        wrongValue('', '"auto" or an integer of 1 or more', 'the string "3"'),
      ]);
      expect(problemsOf(0, autoOrCount)).toStrictEqual([
        wrongValue('', 'an integer of 1 or more or "auto"', 'the number 0'),
      ]);
    });

    it('names the other branches of each union around the one branch of the type', () => {
      const shape: AppPropShape = {
        anyOf: [{ type: 'null' }, { anyOf: [{ const: 'auto' }, { type: 'boolean' }] }],
      };
      expect(problemsOf('3', shape)).toStrictEqual([
        wrongValue('', '"auto" or null or a boolean', 'the string "3"'),
      ]);
    });

    it('names a type one time when the branch of the type and another branch have it', () => {
      const shape: AppPropShape = { anyOf: [{ type: ['integer', 'null'] }, { type: 'null' }] };
      expect(problemsOf(1.5, shape)).toStrictEqual([
        wrongValue('', 'an integer or null', 'the number 1.5'),
      ]);
    });

    it('names no other branch when another keyword also limits the value', () => {
      const size: AppPropShape = { anyOf: [{ const: 'auto' }, { type: 'number', minimum: 1 }] };
      const problems = [wrongValue('', 'a number of 1 or more', 'the number 0')];
      expect(problemsOf(0, { ...size, type: 'integer' })).toStrictEqual(problems);
      expect(problemsOf(0, { type: 'integer', $ref: '#/$defs/size' })).toStrictEqual(problems);
      // A key inside the value has no such keyword.
      expect(
        problemsOf({ a: 0 }, { minProperties: 1, $ref: '#/$defs/objectWithSize' }),
      ).toStrictEqual([wrongValue('/a', 'a number of 1 or more or "auto"', 'the number 0')]);
    });

    it('names the other branches of the union around a union with another keyword', () => {
      const shape: AppPropShape = {
        anyOf: [{ type: 'integer', $ref: '#/$defs/size' }, { type: 'null' }],
      };
      expect(problemsOf(0, shape)).toStrictEqual([
        wrongValue('', 'a number of 1 or more or null', 'the number 0'),
      ]);
    });

    it('names no other branch in a problem inside the value, or for a missing key', () => {
      expect(problemsOf({ label: 5 }, textOrOption)).toStrictEqual([
        wrongType('/label', 'a string', 'the number 5'),
      ]);
      expect(problemsOf({}, textOrOption)).toStrictEqual([
        { cause: 'missingKey', pointer: '', key: 'label' },
      ]);
    });

    describe('for an object or a list, with several branches of its type', () => {
      const separator: AppPropShape = {
        type: 'object',
        properties: { separator: { const: true } },
        required: ['separator'],
        additionalProperties: false,
      };
      const optionOrSeparator: AppPropShape = { anyOf: [OPTION, separator] };
      const noShape = 'an object that fits none of the 2 object shapes';

      it.each<[string, unknown, string]>([
        [
          'a key with a typing mistake',
          { lable: 'Edit', value: 'edit' },
          ' Shape 1: unknown key "lable", missing key "label".' +
            ' Shape 2: unknown key "lable", unknown key "value", missing key "separator".',
        ],
        [
          'a wrong constant',
          { separator: false },
          ' Shape 1: unknown key "separator", missing key "label".' +
            ' Shape 2: wrong value at "/separator" (expected true, got the boolean false).',
        ],
        [
          'a wrong value inside',
          { label: 5 },
          ' Shape 1: wrong value at "/label" (expected a string, got the number 5).' +
            ' Shape 2: unknown key "label", missing key "separator".',
        ],
      ])('lists the problems of the value against each branch: %s', (_name, value, hint) => {
        expect(problemsOf(value, optionOrSeparator)).toStrictEqual([
          wrongValue('', 'an object', noShape, hint),
        ]);
      });

      it('gives the pointer of the union, and pointers from the value in the list', () => {
        expect(
          problemsOf([{ label: 'a' }, { label: 5 }], { items: optionOrSeparator }),
        ).toStrictEqual([
          wrongValue(
            '/1',
            'an object',
            noShape,
            ' Shape 1: wrong value at "/label" (expected a string, got the number 5).' +
              ' Shape 2: unknown key "label", missing key "separator".',
          ),
        ]);
      });

      it('lists the problems of each list branch', () => {
        const textsOrNumbers: AppPropShape = {
          anyOf: [
            { type: 'array', items: { type: 'string' } },
            { type: 'array', items: { type: 'number' } },
            { type: 'null' },
          ],
        };
        expect(problemsOf(['a', 1], textsOrNumbers)).toStrictEqual([
          wrongValue(
            '',
            'an array or null',
            'an array of 2 items that fits none of the 2 array shapes',
            ' Shape 1: wrong value at "/1" (expected a string, got the number 1).' +
              ' Shape 2: wrong value at "/0" (expected a number, got the string "a").',
          ),
        ]);
      });

      it('lists the first 3 problems of a branch and counts the other ones', () => {
        const value = { a: 1, b: 2, c: 3, d: 4 };
        expect(problemsOf(value, optionOrSeparator)).toStrictEqual([
          wrongValue(
            '',
            'an object',
            noShape,
            ' Shape 1: unknown key "a", unknown key "b", unknown key "c", and 2 more.' +
              ' Shape 2: unknown key "a", unknown key "b", unknown key "c", and 2 more.',
          ),
        ]);
        expect(problemsOf({ a: 1, b: 2 }, optionOrSeparator)).toStrictEqual([
          wrongValue(
            '',
            'an object',
            noShape,
            ' Shape 1: unknown key "a", unknown key "b", missing key "label".' +
              ' Shape 2: unknown key "a", unknown key "b", missing key "separator".',
          ),
        ]);
      });

      it('counts the branches of an inner union, and names the branches of other types', () => {
        const shape: AppPropShape = { $ref: '#/$defs/textOrNode' };
        expect(problemsOf({ kind: 'grid' }, shape)).toStrictEqual([
          wrongValue(
            '',
            'a string or an object',
            noShape,
            ' Shape 1: wrong value at "/kind" (expected "row", got the string "grid").' +
              ' Shape 2: wrong value at "/kind" (expected "column", got the string "grid").',
          ),
        ]);
      });

      it('numbers the branches of an inner union at the place of that union', () => {
        const withCount = (count: number): AppPropShape => ({
          type: 'object',
          minProperties: count,
        });
        const shape: AppPropShape = {
          anyOf: [{ anyOf: [withCount(2), { anyOf: [withCount(3), withCount(4)] }] }, withCount(5)],
        };
        const got = 'an object with 1 key';
        expect(problemsOf({ a: 1 }, shape)).toStrictEqual([
          wrongValue(
            '',
            'an object with at least 2 keys or an object with at least 3 keys or ' +
              'an object with at least 4 keys or an object with at least 5 keys',
            'an object that fits none of the 4 object shapes',
            ` Shape 1: wrong value (expected an object with at least 2 keys, got ${got}).` +
              ` Shape 2: wrong value (expected an object with at least 3 keys, got ${got}).` +
              ` Shape 3: wrong value (expected an object with at least 4 keys, got ${got}).` +
              ` Shape 4: wrong value (expected an object with at least 5 keys, got ${got}).`,
          ),
        ]);
      });

      it.each([
        [10, ''],
        [11, ' The union has 1 more shape.'],
        [12, ' The union has 2 more shapes.'],
      ])('lists the problems of the first 10 branches of %i', (shapeCount, end) => {
        const anyOf = Array.from(
          { length: shapeCount },
          (_item, index): AppPropShape => ({
            type: 'object',
            required: [`key${index}`],
          }),
        );
        const sentences = Array.from({ length: 10 }, (_item, index) => {
          return ` Shape ${index + 1}: missing key "key${index}".`;
        });
        expect(problemsOf({}, { anyOf })).toStrictEqual([
          wrongValue(
            '',
            'an object',
            `an object that fits none of the ${shapeCount} object shapes`,
            `${sentences.join('')}${end}`,
          ),
        ]);
      });

      it.each([
        [20, '', ''],
        [21, ', and 1 more', ' or 1 more'],
        [1_500, ', and 1480 more', ' or 1480 more'],
      ])('lists 20 allowed values and words of %i in a branch', (count, moreValues, moreWords) => {
        const icons = Array.from({ length: count }, (_item, index) => `icon${index}`);
        const block = (name: string): AppPropShape => ({
          type: 'object',
          properties: {
            icon: { enum: icons },
            size: { anyOf: icons.map((icon) => ({ const: icon })) },
          },
          required: [name],
        });
        const texts = icons.slice(0, 20).map((icon) => JSON.stringify(icon));
        const problems =
          ` wrong value at "/icon" (expected one of ${texts.join(', ')}${moreValues}, ` +
          'got the string "ico"), wrong value at "/size" (expected ' +
          `${texts.join(' or ')}${moreWords}, got the string "ico")`;
        expect(
          problemsOf({ icon: 'ico', size: 'ico' }, { anyOf: [block('a'), block('b')] }),
        ).toStrictEqual([
          wrongValue(
            '',
            'an object',
            noShape,
            ` Shape 1:${problems}, missing key "a". Shape 2:${problems}, missing key "b".`,
          ),
        ]);
      });

      it('names no shape of an outer union in the problem of a branch', () => {
        const withKeys = (minProperties: number): AppPropShape => ({
          type: 'object',
          minProperties,
        });
        const twoShapes: AppPropShape = { type: 'object', anyOf: [withKeys(2), withKeys(3)] };
        const got = 'an object with 0 keys';
        expect(problemsOf({}, { anyOf: [{ const: 'auto' }, twoShapes] })).toStrictEqual([
          wrongValue(
            '',
            'an object with at least 2 keys or an object with at least 3 keys or "auto"',
            noShape,
            ` Shape 1: wrong value (expected an object with at least 2 keys, got ${got}).` +
              ` Shape 2: wrong value (expected an object with at least 3 keys, got ${got}).`,
          ),
        ]);
      });

      it('names the other shapes of an inner union when a keyword stands beside the outer one', () => {
        const size: AppPropShape = { anyOf: [{ type: 'number', minimum: 1 }, { const: 'auto' }] };
        const block = (name: string): AppPropShape => ({
          type: 'object',
          properties: { box: size },
          required: [name],
        });
        const shape: AppPropShape = {
          type: 'object',
          properties: { box: { $ref: '#/$defs/blocks', minProperties: 1 } },
        };
        const problem =
          ' wrong value at "/box" (expected a number of 1 or more or "auto", got the number 0)';
        expect(
          problemsOf({ box: { box: 0 } }, shape, {
            blocks: { anyOf: [block('a'), block('b')] },
          }),
        ).toStrictEqual([
          wrongValue(
            '/box',
            'an object',
            noShape,
            ` Shape 1:${problem}, missing key "a". Shape 2:${problem}, missing key "b".`,
          ),
        ]);
      });

      it('reports the problems of the shape when two branches lead to one named shape', () => {
        const shape: AppPropShape = {
          anyOf: [{ $ref: '#/$defs/menuItem' }, { $ref: '#/$defs/textOrMenu' }],
        };
        expect(problemsOf({ label: 5 }, shape)).toStrictEqual([
          wrongType('/label', 'a string', 'the number 5'),
        ]);
      });

      it('gives a union inside a listed branch a problem with no list of its own', () => {
        const group: AppPropShape = {
          type: 'object',
          properties: { first: optionOrSeparator },
          required: ['first'],
        };
        const shape: AppPropShape = { anyOf: [group, separator] };
        expect(problemsOf({ first: {} }, shape)).toStrictEqual([
          wrongValue(
            '',
            'an object',
            noShape,
            ` Shape 1: wrong value at "/first" (expected an object, got ${noShape}).` +
              ' Shape 2: unknown key "first", missing key "separator".',
          ),
        ]);
      });

      it('reads a deep value only a few times for the message', () => {
        const { value, reads } = nestedValue(12, { kind: 'grid' });
        const problems: ShapeProblem[] = [];

        reportShapeProblems(
          value,
          { $ref: '#/$defs/node' },
          NAMED_SHAPES,
          new Map(),
          (problemOf) => {
            problems.push(problemOf());
          },
        );

        expect(problems).toHaveLength(1);
        // Two branches that each list the problems inside the value would read it 2 ** 12 times.
        expect(reads.count).toBeLessThan(100);
      });
    });

    it.each([
      ['fits', 'column', true],
      ['does not fit', 'grid', false],
    ])('reads the inside of a nested value that %s only a few times', (_name, kind, fits) => {
      const { value, reads } = nestedValue(12, { kind });

      expect(fitsShape(value, { $ref: '#/$defs/node' }, NAMED_SHAPES, new Map())).toBe(fits);
      // Two branches that each read the value inside them would read it 2 ** 12 times.
      expect(reads.count).toBeLessThan(100);
    });

    it.each<[string, AppPropShape]>([
      ['shapes that are only a union', {}],
      ['shapes with a keyword beside each reference', { minLength: 1 }],
    ])('reads a shape only a few times when many ways lead to it: %s', (_name, otherKeywords) => {
      const { shapes, reads } = shapesWithManyWays(12, otherKeywords);
      const problems: ShapeProblem[] = [];

      reportShapeProblems(5, shapes['left0'], shapes, new Map(), (problemOf) => {
        problems.push(problemOf());
      });

      expect(problems).toStrictEqual([wrongType('', 'a string', 'the number 5')]);
      // Two ways at each of the 12 levels are 2 ** 12 ways.
      expect(reads.count).toBeLessThan(1000);
    });

    it.each([
      ['a value that fits', 1, true],
      ['a value that does not fit', 'x', false],
    ])('checks %s against many levels of named unions', (_name, innermost, fits) => {
      let value: unknown = innermost;
      for (let level = 0; level < 94; level += 1) {
        value = { group: value };
      }
      const shape: AppPropShape = { $ref: '#/$defs/level0' };

      // With a call for each union of each level, this value fills the call stack.
      expect(fitsShape(value, shape, formulaShapes(50), new Map())).toBe(fits);
    });

    it('finds the problem inside a deep value whose shape has many unions at each level', () => {
      const unionCount = 200;
      const shapes: { [name: string]: AppPropShape } = {
        node: { type: 'object', properties: { child: { $ref: '#/$defs/union0' } } },
      };
      for (let index = 0; index < unionCount; index += 1) {
        const next = index === unionCount - 1 ? 'node' : `union${index + 1}`;
        shapes[`union${index}`] = { anyOf: [{ $ref: `#/$defs/${next}` }, { type: 'null' }] };
      }
      let value: unknown = 5;
      for (let level = 0; level < 94; level += 1) {
        value = { child: value };
      }
      const problems: ShapeProblem[] = [];
      reportShapeProblems(value, { $ref: '#/$defs/union0' }, shapes, new Map(), (problemOf) => {
        problems.push(problemOf());
      });

      // With a call for each union of each level, this value fills the call stack.
      expect(problems).toStrictEqual([
        wrongType('/child'.repeat(94), 'an object or null', 'the number 5'),
      ]);
    });
  });

  it('finds the problem inside a deep value whose shape has 8 shapes with other keywords', () => {
    const shapes: { [name: string]: AppPropShape } = {
      shape4: { type: 'object', properties: { child: { $ref: '#/$defs/shape0' } } },
    };
    for (let index = 0; index < 4; index += 1) {
      const next: AppPropShape = { $ref: `#/$defs/shape${index + 1}` };
      shapes[`shape${index}`] = { maxProperties: 5, $ref: `#/$defs/union${index}` };
      shapes[`union${index}`] = { maxProperties: 5, anyOf: [next, { type: 'null' }] };
    }
    let value: unknown = 5;
    for (let level = 0; level < 94; level += 1) {
      value = { child: value };
    }
    const problems: ShapeProblem[] = [];
    reportShapeProblems(value, { $ref: '#/$defs/shape0' }, shapes, new Map(), (problemOf) => {
      problems.push(problemOf());
    });

    // The option `catalog` documents this chain as the longest one. A longer one can fill the stack.
    expect(problems).toStrictEqual([
      wrongType('/child'.repeat(94), 'an object or null', 'the number 5'),
    ]);
  });

  describe('$ref', () => {
    it('checks the value against the named shape, also when the shape contains itself', () => {
      const shape: AppPropShape = { $ref: '#/$defs/menuItem' };
      const menu = { label: 'a', items: [{ label: 'b', items: [{ label: 'c' }, {}] }, 'x'] };
      expect(problemsOf({ label: 'a', items: [{ label: 'b' }] }, shape)).toStrictEqual([]);
      expect(problemsOf(menu, shape)).toStrictEqual([
        { cause: 'missingKey', pointer: '/items/0/items/1', key: 'label' },
        wrongType('/items/1', 'an object', 'the string "x"'),
      ]);
    });

    it('checks the keywords that stand beside the reference', () => {
      const shape: AppPropShape = { $ref: '#/$defs/text', minLength: 3 };
      expect(problemsOf('abc', shape)).toStrictEqual([]);
      expect(problemsOf('ab', shape)).toStrictEqual([
        wrongValue('', 'a string of at least 3 characters', '2 characters'),
      ]);
      expect(problemsOf(5, shape)).toStrictEqual([wrongType('', 'a string', 'the number 5')]);
    });

    it('names the branches of a union of references', () => {
      const shape: AppPropShape = { $ref: '#/$defs/textOrMenu' };
      expect(problemsOf(5, shape)).toStrictEqual([
        wrongType('', 'a string or an object', 'the number 5'),
      ]);
      expect(problemsOf({}, shape)).toStrictEqual([
        { cause: 'missingKey', pointer: '', key: 'label' },
      ]);
    });

    it('follows a long chain of shapes that are only a reference', () => {
      const shapes: { [name: string]: AppPropShape } = { last: { type: 'string' } };
      let first: AppPropShape = { $ref: '#/$defs/last' };
      for (let index = 0; index < 10_000; index += 1) {
        shapes[`shape${index}`] = first;
        first = { $ref: `#/$defs/shape${index}` };
      }

      expect(fitsShape('a', first, shapes, new Map())).toBe(true);
      expect(fitsShape(5, first, shapes, new Map())).toBe(false);
    });

    it('reads a nested value a few times when a shape and its reference have the same key', () => {
      const { value, reads } = nestedValue(12, { label: 'a' });

      expect(problemsOf(value, { $ref: '#/$defs/labeledItem' })).toStrictEqual([]);
      // Two reads at each level would read the innermost value 2 ** 12 times.
      expect(reads.count).toBeLessThan(100);
    });

    it('reports a wrong value one time when a shape and its reference have the same key', () => {
      const value = { label: 'a', child: { label: 'b', child: { label: 5 } } };

      expect(problemsOf(value, { $ref: '#/$defs/labeledItem' })).toStrictEqual([
        wrongType('/child/child/label', 'a string', 'the number 5'),
      ]);
    });
  });
});

const PARITY_SHAPES: readonly AppPropShape[] = [
  {},
  { type: 'string' },
  { type: 'number' },
  { type: 'integer' },
  { type: 'boolean' },
  { type: 'null' },
  { type: 'array' },
  { type: 'object' },
  { type: ['string', 'number'] },
  { type: ['integer', 'null'] },
  { const: 'a' },
  { const: null },
  { const: 0 },
  { const: false },
  { enum: ['road', 'satellite'] },
  { enum: [1, 2, 'auto', null, true] },
  { type: 'string', enum: ['a', 'b'] },
  { const: 'a', enum: ['a', 'b'] },
  { minLength: 2 },
  { maxLength: 3 },
  { type: 'string', minLength: 1, maxLength: 2 },
  { pattern: 'b' },
  { pattern: '^.$' },
  { type: 'string', pattern: '^#[0-9a-f]{6}$' },
  { minimum: 1 },
  { maximum: 10 },
  { exclusiveMinimum: 0 },
  { exclusiveMaximum: 1 },
  { type: 'integer', minimum: 1, maximum: 12 },
  { items: { type: 'string' } },
  { minItems: 1 },
  { maxItems: 2 },
  { type: 'array', items: { type: 'integer', minimum: 0 }, minItems: 1, maxItems: 3 },
  { properties: { lat: { type: 'number' } } },
  { required: ['lat', 'lng'] },
  { required: ['toString'] },
  { properties: {}, additionalProperties: false },
  { properties: { name: { type: 'string' } }, additionalProperties: { type: 'number' } },
  { properties: { name: { type: 'string' } }, additionalProperties: true },
  { minProperties: 1 },
  { maxProperties: 1 },
  OPTION,
  { anyOf: [{ type: 'string' }, OPTION] },
  { type: 'array', items: { anyOf: [{ type: 'string' }, OPTION] } },
  { anyOf: [{ enum: ['a', 'b'] }, { type: 'string', pattern: '^#' }, { type: 'number' }] },
  { type: 'string', anyOf: [{ minLength: 2 }, { const: 'a' }] },
  { anyOf: [{ type: ['string', 'null'], minLength: 3 }, { type: 'boolean' }] },
  { anyOf: [{ const: 'none' }, OBJECT_WITH_A] },
  { anyOf: [{ enum: ['auto', 0] }, { type: 'integer', minimum: 1 }] },
  { anyOf: [{ enum: ['auto', 'none'] }, OBJECT_WITH_A] },
  { anyOf: [{ type: 'string' }, { anyOf: [OBJECT_WITH_A, { type: 'null' }] }] },
  { anyOf: [OBJECT_WITH_A, { anyOf: [{ type: 'string' }, { type: 'null' }] }] },
  {
    type: 'object',
    properties: { a: { type: 'integer' }, b: { type: 'integer' } },
    required: ['c'],
  },
  { $ref: '#/$defs/menuItem' },
  { $ref: '#/$defs/text', minLength: 3 },
  { $ref: '#/$defs/textOrMenu' },
  { type: 'array', items: { $ref: '#/$defs/textOrMenu' }, maxItems: 2 },
  { exclusiveMinimum: 0, exclusiveMaximum: 3 },
  { type: ['integer', 'string'], minimum: 1, maxLength: 1 },
  { minimum: 1, maximum: 1 },
  { enum: ['1', 1] },
  { enum: [{}.toString(), '', 0] },
  { pattern: '^$' },
  { pattern: '^\\p{L}+$' },
  { maxLength: 1, pattern: '^[^a]' },
  { items: { items: { type: 'integer' } } },
  { type: 'array', maxItems: 1, items: { maxLength: 1 } },
  { minItems: 2, maxItems: 2 },
  { minProperties: 2, maxProperties: 2 },
  { type: 'object', maxProperties: 1, required: ['a'] },
  { properties: { a: {} }, additionalProperties: { maxLength: 0 } },
  { properties: { '': { type: 'number' }, 'a/b': { type: 'number' } } },
  { additionalProperties: { additionalProperties: false } },
  { anyOf: [{ required: ['a'] }, { required: ['label'] }] },
  { anyOf: [{ anyOf: [{ anyOf: [{ const: 1 }] }, { const: 'a' }] }, { const: null }] },
  { anyOf: [{ $ref: '#/$defs/textOrMenu', minLength: 2 }, { type: 'null' }] },
  { anyOf: [{ anyOf: [{ minItems: 1 }, { const: 1 }], type: ['array', 'number'] }, { const: '' }] },
  { anyOf: [{ maxItems: 0 }, { items: { $ref: '#/$defs/text' } }], type: ['array', 'null'] },
  { $ref: '#/$defs/node' },
  { $ref: '#/$defs/otherNameOfNode' },
  { $ref: '#/$defs/textOrNode' },
  { $ref: '#/$defs/labeledItem' },
  { type: 'object', $ref: '#/$defs/textOrNode', minProperties: 2 },
  { anyOf: [{ $ref: '#/$defs/node' }, { $ref: '#/$defs/otherNameOfNode' }, { type: 'null' }] },
];

const PARITY_VALUES: readonly unknown[] = [
  null,
  true,
  false,
  0,
  -0,
  1,
  1.5,
  -1,
  2,
  3,
  10,
  12,
  13,
  '',
  'a',
  'b',
  'ab',
  'abc',
  'abcd',
  'road',
  'auto',
  'none',
  '#00ff00',
  '#',
  '\u{1F600}',
  '\u{1F600}\u{1F600}',
  [],
  ['a'],
  ['a', 5],
  [1, 2, 3],
  [0, 1, 2, 3],
  [1.5],
  [[]],
  ['a', { label: 'b' }],
  ['a', { label: 'b' }, 'c'],
  [{ lable: 'b' }],
  {},
  { lat: 1 },
  { lat: 'x' },
  { lat: 1, lng: 2 },
  { name: 'a', width: 1 },
  { name: 'a', width: 'x' },
  { name: 1 },
  { label: 'a' },
  { label: 'a', value: null },
  { label: 5 },
  { lable: 'x' },
  { label: 'a', other: 1 },
  { label: 'a', items: [{ label: 'b', items: [] }] },
  { label: 'a', items: [{ label: 'b', items: [{}] }] },
  { label: 'a', items: 'x' },
  { toString: 1 },
  { a: 1, b: 2 },
  { a: 'x' },
  { a: 'x', b: 'y' },
  { a: 1, b: 2, c: 3 },
  '1',
  '\u00e9',
  'e\u0301',
  '\ud83d',
  'a\nb',
  '[object Object]',
  1e21,
  5e-324,
  [[1], [2, 3]],
  [[1], ['a']],
  ['a', 'b'],
  { '': 1 },
  { '': 'a', 'a/b': 1 },
  { a: '', b: '' },
  { a: {}, b: {} },
  { kind: 'row' },
  { child: { kind: 'row' }, kind: 'column' },
  { child: { kind: 'grid' }, kind: 'column' },
  { child: { child: {}, kind: 'row' }, kind: 'row' },
  { label: 'a', child: { label: 'b', child: {} } },
  { label: 'a', child: { label: 5 } },
  { label: 'a', child: 'b' },
];

describe('reportShapeProblemsOfData', () => {
  function problemsOfData(value: unknown, shape: AppPropShape): ShapeProblem[] {
    const problems: ShapeProblem[] = [];
    reportShapeProblemsOfData(value, shape, NAMED_SHAPES, new Map(), (problemOf) => {
      problems.push(problemOf());
    });
    return problems;
  }

  it.each<[unknown, AppPropShape]>([
    ['{{ 1 }}', { type: 'number' }],
    ['a {{', { type: 'string', pattern: '^[0-9]*$' }],
    [{ size: '{{ 1 }}' }, { properties: { size: { type: 'number' } } }],
    [['{{ 1 }}', 2], { items: { type: 'number' } }],
    ['{{ 1 }}', { $ref: '#/$defs/size' }],
    [
      { a: '{{ 1 }}' },
      { anyOf: [{ type: 'null' }, { type: 'object', properties: { a: { type: 'integer' } } }] },
    ],
  ])('reports no problem for %j, because the text has a `{{`', (value, shape) => {
    expect(problemsOfData(value, shape)).toEqual([]);
    // The check of a prop reports the same value.
    expect(problemsOf(value, shape)).not.toEqual([]);
  });

  it('reports the problems beside a text with a `{{`', () => {
    const shape: AppPropShape = {
      properties: { a: { type: 'number' }, b: { type: 'number' } },
    };

    expect(problemsOfData({ a: '{{ 1 }}', b: 'x' }, shape)).toEqual(
      problemsOf({ a: 1, b: 'x' }, shape),
    );
  });
});

describe('shapeReader', () => {
  it('gives the answer of `fitsShape`, and accepts a text with a `{{` for every shape', () => {
    const fits = shapeReader(NAMED_SHAPES, new Map());

    expect(fits({ a: 'auto' }, { $ref: '#/$defs/objectWithSize' })).toBe(true);
    expect(fits({ a: 'x' }, { $ref: '#/$defs/objectWithSize' })).toBe(false);
    expect(fits({ a: '{{ x }}' }, { $ref: '#/$defs/objectWithSize' })).toBe(true);
    expect(fits('{{ x }}', { type: 'number' })).toBe(true);
  });

  it('keeps its answers for the values inside a value', () => {
    const { value, reads } = nestedValue(12, { kind: 'column' });
    const fits = shapeReader(NAMED_SHAPES, new Map());
    const node: AppPropShape = { $ref: '#/$defs/node' };

    expect(fits(value, node)).toBe(true);
    const readsOfFirstCall = reads.count;
    expect(fits(value, node)).toBe(true);

    expect(reads.count).toBe(readsOfFirstCall);
  });
});

describe('allowsSomeText', () => {
  const namedShapes: NamedShapes = { name: { type: 'string' }, size: { type: 'integer' } };

  it.each<[AppPropShape]>([
    [{}],
    [{ type: 'string', pattern: '^[0-9]+$', maxLength: 2 }],
    [{ type: ['number', 'string'] }],
    [{ enum: [1, 'auto'] }],
    [{ const: 'auto' }],
    [{ anyOf: [{ type: 'number' }, { enum: ['auto'] }] }],
    [{ $ref: '#/$defs/name' }],
    [{ anyOf: [{ $ref: '#/$defs/size' }, { $ref: '#/$defs/name' }] }],
  ])('says yes for %j', (shape) => {
    expect(allowsSomeText(shape, namedShapes)).toBe(true);
  });

  it.each<[AppPropShape]>([
    [{ type: 'number' }],
    [{ type: ['array', 'object', 'null'] }],
    [{ enum: [1, null] }],
    [{ const: true }],
    [{ type: 'string', enum: [1] }],
    [{ anyOf: [{ type: 'number' }, { type: 'boolean' }] }],
    [{ $ref: '#/$defs/size' }],
    [{ type: 'string', $ref: '#/$defs/size' }],
  ])('says no for %j', (shape) => {
    expect(allowsSomeText(shape, namedShapes)).toBe(false);
  });
});

describe('the shape checker and a JSON Schema validator', () => {
  // `ownProperties` makes Ajv read only the own keys of a value, as JSON Schema says. The two
  // strict rules that are off refuse a shape with a keyword for a type and no `type`, and a
  // required key that `properties` does not name. Both are valid JSON Schema.
  const ajv = new Ajv2020({
    strict: true,
    strictTypes: false,
    strictRequired: false,
    allowUnionTypes: true,
    ownProperties: true,
  });

  it.each(PARITY_SHAPES.map((shape) => [JSON.stringify(shape), shape] as const))(
    'give the same result for %s',
    (_name, shape) => {
      const validate = ajv.compile({ ...shape, $defs: NAMED_SHAPES });
      for (const value of PARITY_VALUES) {
        const place = `${JSON.stringify(value)}`;
        const fits = fitsShape(value, shape, NAMED_SHAPES, new Map());
        expect(fits, place).toBe(validate(value));
        expect(problemsOf(value, shape).length === 0, place).toBe(fits);
      }
    },
  );

  it('allow some text for each shape that a text fits', () => {
    const texts = PARITY_VALUES.filter((value) => typeof value === 'string');
    const shapesOfTexts = PARITY_SHAPES.filter((shape) => {
      return texts.some((text) => fitsShape(text, shape, NAMED_SHAPES, new Map()));
    });

    expect(shapesOfTexts.length).toBeGreaterThan(5);
    for (const shape of shapesOfTexts) {
      expect(allowsSomeText(shape, NAMED_SHAPES), JSON.stringify(shape)).toBe(true);
    }
  });

  it('has a value that fits and a value that does not fit for each shape but the empty one', () => {
    for (const shape of PARITY_SHAPES.slice(1)) {
      const results = PARITY_VALUES.map((value) =>
        fitsShape(value, shape, NAMED_SHAPES, new Map()),
      );
      expect(new Set(results).size, JSON.stringify(shape)).toBe(2);
    }
  });
});
