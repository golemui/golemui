import { describe, expect, it } from 'vitest';
import type { AppCatalog, AppCatalogEntry, AppPropShape } from '../catalog/app-catalog';
import { describeValue } from '../decode/describe-value';
import type { AppIssue, AppIssueCode } from '../issues/app-issue';
import { decodeCatalog } from './decode-catalog';

const SHAPE_KEYS =
  'type, enum, const, anyOf, $ref, minLength, maxLength, pattern, format, minimum, maximum, ' +
  'exclusiveMinimum, exclusiveMaximum, items, minItems, maxItems, properties, required, ' +
  'additionalProperties, minProperties, maxProperties';
const BOOLEAN_HINT = ' A shape is always an object, and {} allows every value.';
const NAME_HINT = ' A name has only the characters A-Z, a-z, 0-9, "_", "." and "-".';
const REFERENCE_EXPECTED = '"#/$defs/<name>" with the name of a shape of the entry';

function issue(code: AppIssueCode, path: string, message: string): AppIssue {
  return { code, severity: 'error', message, path };
}

/** The issues of a catalog with the one entry `x`. */
function issuesOfEntry(entry: unknown): AppIssue[] {
  const result = decodeCatalog({ x: entry });
  return result.issues;
}

/** The issues of a catalog whose entry `x` has the one prop `zoom` with a shape. */
function issuesOfShape(shape: unknown, namedShapes?: unknown): AppIssue[] {
  const entry = { kind: 'input', events: [], props: { zoom: shape }, $defs: namedShapes };
  return issuesOfEntry(entry);
}

const MAP_PICKER: AppCatalogEntry = {
  kind: 'input',
  events: ['load', 'change', 'blur'],
  props: {
    zoom: { type: 'integer', minimum: 1, maximum: 20, exclusiveMinimum: 0, exclusiveMaximum: 21 },
    mode: { enum: ['road', 'satellite', 1, true, null] },
    fixed: { const: null },
    name: { type: ['string', 'null'], minLength: 0, maxLength: 40, pattern: '^[a-z]+$' },
    center: {
      type: 'object',
      properties: { lat: { type: 'number' }, lng: { type: 'number' } },
      required: ['lat', 'lng'],
      additionalProperties: false,
      minProperties: 2,
      maxProperties: 2,
    },
    layers: {
      type: 'array',
      items: { anyOf: [{ type: 'string' }, { $ref: '#/$defs/layer' }] },
      minItems: 0,
      maxItems: 8,
    },
    extra: { additionalProperties: { type: 'boolean' } },
    open: { additionalProperties: true },
    any: {},
    marker: { type: 'string', format: 'image-url' },
  },
  required: ['zoom'],
  dependentRequired: { fixed: ['zoom', 'mode'], name: [] },
  defaultValue: { anyOf: [{ $ref: '#/$defs/layer' }, { type: 'null' }] },
  $defs: {
    layer: {
      type: 'object',
      properties: {
        id: { type: 'string' },
        children: { type: 'array', items: { $ref: '#/$defs/layer' } },
      },
    },
    'layer.v2_a-b': { anyOf: [{ $ref: '#/$defs/layer' }, { type: 'null' }] },
  },
};

// A constant with a type: in an object literal, TypeScript reads the key `toString` with the type
// of the method of every object, and then the kind is a plain string.
const BUTTON: AppCatalogEntry = { kind: 'action', events: ['load', 'click'] };

describe('decodeCatalog', () => {
  it('accepts a catalog with every key of an entry and every keyword of a shape', () => {
    const catalog: AppCatalog = {
      'acme-mapPicker': MAP_PICKER,
      divider: { kind: 'display', events: [], props: {} },
      free: {
        kind: 'layout',
        events: ['change'],
        required: ['a'],
        dependentRequired: { a: ['b'] },
        minChildren: 2,
        maxChildren: 2,
      },
      toString: BUTTON,
    };
    const result = decodeCatalog(catalog);
    expect(result).toStrictEqual({ ok: true, value: catalog, issues: [] });
  });

  it('gives a copy at every level and does not change its input', () => {
    const catalog: AppCatalog = { 'acme-mapPicker': MAP_PICKER };
    const before = JSON.stringify(catalog);
    const result = decodeCatalog(catalog);
    expect(JSON.stringify(catalog)).toBe(before);
    expect(result.ok && result.value !== catalog).toBe(true);
    expect(result.ok && result.value['acme-mapPicker'] !== MAP_PICKER).toBe(true);
    expect(result.ok && result.value['acme-mapPicker'].props !== MAP_PICKER.props).toBe(true);
  });

  it('accepts a frozen catalog', () => {
    const frozen = Object.freeze({
      x: Object.freeze({ kind: 'input', events: Object.freeze([]) }),
    });
    expect(decodeCatalog(frozen).ok).toBe(true);
  });

  it('accepts the empty catalog', () => {
    expect(decodeCatalog({})).toStrictEqual({ ok: true, value: {}, issues: [] });
  });

  it.each<[string, unknown, string]>([
    ['null', null, 'null'],
    ['a list', [], 'an array of 0 items'],
    ['a text', 'catalog', 'the string "catalog"'],
    ['nothing', undefined, 'nothing'],
  ])('reports a catalog that is %s', (_name, catalog, got) => {
    expect(decodeCatalog(catalog)).toStrictEqual({
      ok: false,
      issues: [issue('INVALID_TYPE', '', `Invalid catalog: expected an object, got ${got}.`)],
    });
  });

  describe('an entry', () => {
    it('reports an entry that is no object', () => {
      expect(issuesOfEntry(5)).toStrictEqual([
        issue(
          'INVALID_TYPE',
          '/x',
          'Invalid catalog entry "x": expected a catalog entry object, got the number 5.',
        ),
      ]);
    });

    it('reports each missing key', () => {
      expect(issuesOfEntry({})).toStrictEqual([
        issue('MISSING_KEY', '/x/kind', 'Missing required key "kind" on catalog entry "x".'),
        issue('MISSING_KEY', '/x/events', 'Missing required key "events" on catalog entry "x".'),
      ]);
    });

    it('reports a kind that is no kind of a widget', () => {
      expect(issuesOfEntry({ kind: 'inputs', events: [] })).toStrictEqual([
        issue(
          'INVALID_VALUE',
          '/x/kind',
          'Invalid value of "kind" on catalog entry "x": expected one of "input", "action", "display", "layout", got the string "inputs". Did you mean "input"?',
        ),
      ]);
    });

    it('reports an unknown key and the forbidden key', () => {
      const entry = JSON.parse('{ "kind": "input", "events": [], "prop": {}, "__proto__": {} }');
      expect(issuesOfEntry(entry)).toStrictEqual([
        issue(
          'UNKNOWN_KEY',
          '/x/prop',
          'Unknown key "prop" on catalog entry "x". Allowed keys: kind, events, props, required, dependentRequired, defaultValue, dateTime, sensitive, minChildren, maxChildren, $defs. Did you mean "props"?',
        ),
        issue('FORBIDDEN_KEY', '/x/__proto__', 'The key "__proto__" is forbidden. Remove it.'),
      ]);
    });

    it('reports an entry with the forbidden name', () => {
      const catalog = JSON.parse('{ "__proto__": { "kind": "input", "events": [] } }');
      expect(decodeCatalog(catalog).issues).toStrictEqual([
        issue('FORBIDDEN_KEY', '/__proto__', 'The key "__proto__" is forbidden. Remove it.'),
      ]);
    });
  });

  describe('the events of an entry', () => {
    it.each<[string, unknown, AppIssue]>([
      [
        'no list',
        'click',
        issue(
          'INVALID_TYPE',
          '/x/events',
          'Invalid value of "events" on catalog entry "x": expected an array, got the string "click".',
        ),
      ],
      [
        'a name that is no text',
        ['click', 5],
        issue(
          'INVALID_TYPE',
          '/x/events/1',
          'Invalid event at index 1: expected a string, got the number 5.',
        ),
      ],
      [
        'an empty name',
        [''],
        issue(
          'INVALID_VALUE',
          '/x/events/0',
          'Invalid event at index 0: expected a name that is not empty and has no dot, got the string "".',
        ),
      ],
      [
        'a name with a dot',
        ['click.busy'],
        issue(
          'INVALID_VALUE',
          '/x/events/0',
          'Invalid event at index 0: expected a name that is not empty and has no dot, got the string "click.busy". A dot starts a state suffix.',
        ),
      ],
      [
        'a name two times',
        ['click', 'load', 'click'],
        issue(
          'INVALID_VALUE',
          '/x/events/2',
          'Invalid event at index 2: expected each item one time, got the string "click" a second time.',
        ),
      ],
    ])('reports %s', (_name, events, expected) => {
      expect(issuesOfEntry({ kind: 'action', events })).toStrictEqual([expected]);
    });
  });

  describe('the props of an entry', () => {
    it('reports props that are no object', () => {
      expect(issuesOfEntry({ kind: 'input', events: [], props: [] })).toStrictEqual([
        issue(
          'INVALID_TYPE',
          '/x/props',
          'Invalid value of "props" on catalog entry "x": expected an object, got an array of 0 items.',
        ),
      ]);
    });

    it('reports a prop name with a dot, an empty prop name and the forbidden name', () => {
      const props = JSON.parse('{ "hint.compact": {}, "": {}, "__proto__": {}, "hint": {} }');
      expect(issuesOfEntry({ kind: 'input', events: [], props })).toStrictEqual([
        issue(
          'INVALID_VALUE',
          '/x/props/hint.compact',
          'Invalid name of a prop: expected a name that is not empty and has no dot, got the string "hint.compact". A dot starts a state suffix.',
        ),
        issue(
          'INVALID_VALUE',
          '/x/props/',
          'Invalid name of a prop: expected a name that is not empty and has no dot, got the string "".',
        ),
        issue(
          'FORBIDDEN_KEY',
          '/x/props/__proto__',
          'The key "__proto__" is forbidden. Remove it.',
        ),
      ]);
    });

    it('reports a required prop that the entry does not have', () => {
      const entry = {
        kind: 'layout',
        events: [],
        props: { title: {}, subtitle: {} },
        required: ['title', 'titel', 'toString', 'title'],
      };
      expect(issuesOfEntry(entry)).toStrictEqual([
        issue(
          'INVALID_VALUE',
          '/x/required/3',
          'Invalid prop name at index 3: expected each item one time, got the string "title" a second time.',
        ),
      ]);
      expect(issuesOfEntry({ ...entry, required: ['title', 'titel', 'toString'] })).toStrictEqual([
        issue(
          'INVALID_VALUE',
          '/x/required/1',
          'Invalid prop name at index 1: expected the name of a prop of the entry, got the string "titel". Did you mean "title"?',
        ),
        issue(
          'INVALID_VALUE',
          '/x/required/2',
          'Invalid prop name at index 2: expected the name of a prop of the entry, got the string "toString".',
        ),
      ]);
    });

    it('reports a wrong `required` list', () => {
      expect(issuesOfEntry({ kind: 'input', events: [], required: 'title' })).toStrictEqual([
        issue(
          'INVALID_TYPE',
          '/x/required',
          'Invalid value of "required" on catalog entry "x": expected an array, got the string "title".',
        ),
      ]);
      expect(issuesOfEntry({ kind: 'input', events: [], required: [5] })).toStrictEqual([
        issue(
          'INVALID_TYPE',
          '/x/required/0',
          'Invalid prop name at index 0: expected a string, got the number 5.',
        ),
      ]);
    });

    it('reports a rule between props that names no prop of the entry', () => {
      const entry = {
        kind: 'layout',
        events: [],
        props: { title: {}, subtitle: {} },
        dependentRequired: { subtitel: ['title'], subtitle: ['title', 'titel'] },
      };
      expect(issuesOfEntry(entry)).toStrictEqual([
        issue(
          'INVALID_VALUE',
          '/x/dependentRequired/subtitel',
          'Invalid name of a prop: expected the name of a prop of the entry, got the string "subtitel". Did you mean "subtitle"?',
        ),
        issue(
          'INVALID_VALUE',
          '/x/dependentRequired/subtitle/1',
          'Invalid prop name at index 1: expected the name of a prop of the entry, got the string "titel". Did you mean "title"?',
        ),
      ]);
    });

    it('reports a wrong form of a rule between props', () => {
      const withRule = (dependentRequired: unknown) => {
        return issuesOfEntry({ kind: 'layout', events: [], dependentRequired });
      };
      expect(withRule([])).toStrictEqual([
        issue(
          'INVALID_TYPE',
          '/x/dependentRequired',
          'Invalid value of "dependentRequired" on catalog entry "x": expected an object, got an array of 0 items.',
        ),
      ]);
      expect(withRule({ subtitle: 'title' })).toStrictEqual([
        issue(
          'INVALID_TYPE',
          '/x/dependentRequired/subtitle',
          'Invalid needed props of "subtitle": expected an array, got the string "title".',
        ),
      ]);
      expect(withRule({ subtitle: ['title', 'title'] })).toStrictEqual([
        issue(
          'INVALID_VALUE',
          '/x/dependentRequired/subtitle/1',
          'Invalid prop name at index 1: expected each item one time, got the string "title" a second time.',
        ),
      ]);
    });
  });

  describe('the date with a time of an input', () => {
    it.each(['value', 'range', 'ranges'])('accepts %s on an input', (dateTime) => {
      const catalog = { x: { kind: 'input', events: [], dateTime } };

      expect(decodeCatalog(catalog)).toStrictEqual({ ok: true, value: catalog, issues: [] });
    });

    it.each(['action', 'display', 'layout'])('is a fault on an entry of the kind %s', (kind) => {
      expect(issuesOfEntry({ kind, events: [], dateTime: 'value' })).toStrictEqual([
        issue(
          'INVALID_VALUE',
          '/x/dateTime',
          `Invalid key "dateTime" on catalog entry "x": expected it only on an entry of the kind "input", got the kind "${kind}".`,
        ),
      ]);
    });

    it('refuses each other value', () => {
      for (const dateTime of ['list', true, null]) {
        const issues = issuesOfEntry({ kind: 'input', events: [], dateTime });

        expect(issues.map(({ path }) => path)).toEqual(['/x/dateTime']);
      }
    });
  });

  describe('the secret value of an input', () => {
    it.each([true, false])('accepts %s on an input', (sensitive) => {
      const catalog = { x: { kind: 'input', events: [], sensitive } };

      expect(decodeCatalog(catalog)).toStrictEqual({ ok: true, value: catalog, issues: [] });
    });

    it.each(['action', 'display', 'layout'])('is a fault on an entry of the kind %s', (kind) => {
      expect(issuesOfEntry({ kind, events: [], sensitive: true })).toStrictEqual([
        issue(
          'INVALID_VALUE',
          '/x/sensitive',
          `Invalid key "sensitive" on catalog entry "x": expected it only on an entry of the kind "input", got the kind "${kind}".`,
        ),
      ]);
    });

    it('refuses each other value', () => {
      for (const sensitive of ['true', 1, null]) {
        const issues = issuesOfEntry({ kind: 'input', events: [], sensitive });

        expect(issues.map(({ path }) => path)).toEqual(['/x/sensitive']);
      }
    });
  });

  describe('the first value of an input', () => {
    it.each(['action', 'display', 'layout'])('is a fault on an entry of the kind %s', (kind) => {
      expect(issuesOfEntry({ kind, events: [], defaultValue: {} })).toStrictEqual([
        issue(
          'INVALID_VALUE',
          '/x/defaultValue',
          `Invalid key "defaultValue" on catalog entry "x": expected it only on an entry of the kind "input", got the kind "${kind}".`,
        ),
      ]);
    });

    it('reports a fault of the shape at its place', () => {
      const withShape = (defaultValue: unknown) => {
        return issuesOfEntry({ kind: 'input', events: [], defaultValue });
      };
      expect(withShape('boolean')).toStrictEqual([
        issue(
          'INVALID_TYPE',
          '/x/defaultValue',
          'Invalid value of "defaultValue" on catalog entry "x": expected a shape object, got the string "boolean".',
        ),
      ]);
      expect(withShape({ items: { minimun: 1 } })).toStrictEqual([
        issue(
          'UNKNOWN_KEY',
          '/x/defaultValue/items/minimun',
          `Unknown key "minimun" on a shape. Allowed keys: ${SHAPE_KEYS}. Did you mean "minimum"?`,
        ),
      ]);
    });

    it('reports a reference to a name that the entry does not have, also with no props', () => {
      const entry = {
        kind: 'input',
        events: [],
        defaultValue: { items: { $ref: '#/$defs/layr' } },
        $defs: { layer: { type: 'object' } },
      };
      expect(issuesOfEntry(entry)).toStrictEqual([
        issue(
          'INVALID_VALUE',
          '/x/defaultValue/items/$ref',
          'Invalid value of "$ref" on a shape: expected the name of a shape in "$defs" of the entry, got the string "#/$defs/layr". Did you mean "layer"?',
        ),
      ]);
    });
  });

  describe('the number of children of a layout', () => {
    const withNumbers = (numbers: object) => {
      return issuesOfEntry({ kind: 'layout', events: [], ...numbers });
    };

    it.each(['minChildren', 'maxChildren'])('accepts %s alone, also 0', (key) => {
      expect(withNumbers({ [key]: 0 })).toStrictEqual([]);
      expect(withNumbers({ [key]: 3 })).toStrictEqual([]);
    });

    it.each(['minChildren', 'maxChildren'])(
      'reports a value of %s that is no whole number of 0 or more',
      (key) => {
        const wrong = (code: AppIssueCode, got: string) => {
          const message = `Invalid value of "${key}" on catalog entry "x": expected a whole number of 0 or more, got ${got}.`;
          return [issue(code, `/x/${key}`, message)];
        };
        expect(withNumbers({ [key]: '2' })).toStrictEqual(wrong('INVALID_TYPE', 'the string "2"'));
        expect(withNumbers({ [key]: -1 })).toStrictEqual(wrong('INVALID_VALUE', 'the number -1'));
        expect(withNumbers({ [key]: 1.5 })).toStrictEqual(wrong('INVALID_VALUE', 'the number 1.5'));
      },
    );

    it('reports a smallest number above the largest number, and accepts equal numbers', () => {
      expect(withNumbers({ minChildren: 2, maxChildren: 2 })).toStrictEqual([]);
      expect(withNumbers({ minChildren: 3, maxChildren: 2 })).toStrictEqual([
        issue(
          'INVALID_VALUE',
          '/x/minChildren',
          'Invalid value of "minChildren" on catalog entry "x": expected at most 2, the value of "maxChildren", got the number 3.',
        ),
      ]);
    });

    it.each(['input', 'action', 'display'])('is a fault on an entry of the kind %s', (kind) => {
      const wrongKey = (key: string) => {
        const message = `Invalid key "${key}" on catalog entry "x": expected it only on an entry of the kind "layout", got the kind "${kind}".`;
        return issue('INVALID_VALUE', `/x/${key}`, message);
      };
      const entry = { kind, events: [], minChildren: 1, maxChildren: 2 };
      expect(issuesOfEntry(entry)).toStrictEqual([
        wrongKey('minChildren'),
        wrongKey('maxChildren'),
      ]);
    });
  });

  describe('a shape', () => {
    it('accepts the format of the address of an image and of a link, and refuses each other one', () => {
      expect(issuesOfShape({ type: 'string', format: 'image-url' })).toStrictEqual([]);
      expect(issuesOfShape({ type: 'string', format: 'link-url' })).toStrictEqual([]);
      const start = 'Invalid value of "format" on a shape: expected one of "image-url", "link-url"';
      expect(issuesOfShape({ format: 'uri' })).toStrictEqual([
        issue('INVALID_VALUE', '/x/props/zoom/format', `${start}, got the string "uri".`),
      ]);
      expect(issuesOfShape({ format: 'image_url' })).toStrictEqual([
        issue(
          'INVALID_VALUE',
          '/x/props/zoom/format',
          `${start}, got the string "image_url". Did you mean "image-url"?`,
        ),
      ]);
      expect(issuesOfShape({ format: true })).toStrictEqual([
        issue('INVALID_TYPE', '/x/props/zoom/format', `${start}, got the boolean true.`),
      ]);
    });

    it('accepts the format on a text that can also be null or a number', () => {
      const types = ['string', 'null', 'number'];

      expect(issuesOfShape({ type: types, format: 'image-url' })).toStrictEqual([]);
    });

    it.each([
      ['a list', { type: 'array', items: { type: 'string' } }, 'the type "array"'],
      ['a text or a list', { type: ['string', 'array'] }, 'the types "string", "array"'],
      ['a text or an object', { type: ['string', 'object'] }, 'the types "string", "object"'],
      ['a number', { type: 'number' }, 'the type "number"'],
      ['a union', { anyOf: [{ type: 'string' }, { type: 'object' }] }, 'a shape with no "type"'],
      ['a reference', { $ref: '#/$defs/address' }, 'a shape with no "type"'],
      ['every value', {}, 'a shape with no "type"'],
    ])('reports the format on the shape of %s', (_name, shape, got) => {
      const namedShapes = { address: { type: 'string' } };
      const message = `Invalid "format" on a shape: expected it only on a shape with the type "string", and with no type "array" and no type "object" beside it, got ${got}. Write the format on the shape of the text itself, such as the shape in "items", the shape of a key, or one branch of "anyOf".`;

      expect(issuesOfShape({ ...shape, format: 'image-url' }, namedShapes)).toStrictEqual([
        issue('INVALID_VALUE', '/x/props/zoom/format', message),
      ]);
    });

    it('reports the format at each place of a shape, in a first value and in a named shape', () => {
      const wrong = { format: 'image-url' };
      const entry = {
        kind: 'input',
        events: [],
        props: { photos: { type: 'array', items: { properties: { photo: wrong } } } },
        defaultValue: { anyOf: [wrong, { type: 'null' }] },
        $defs: { photo: { additionalProperties: wrong } },
      };

      expect(issuesOfEntry(entry).map((found) => found.path)).toEqual([
        '/x/props/photos/items/properties/photo/format',
        '/x/defaultValue/anyOf/0/format',
        '/x/$defs/photo/additionalProperties/format',
      ]);
    });

    it('reports a shape that is no object', () => {
      expect(issuesOfShape('integer')).toStrictEqual([
        issue(
          'INVALID_TYPE',
          '/x/props/zoom',
          'Invalid prop "zoom": expected a shape object, got the string "integer".',
        ),
      ]);
    });

    it('reports a boolean in place of a shape, at each place of a shape', () => {
      const shapeIssue = (path: string, name: string, value: boolean) => {
        const message = `Invalid ${name}: expected a shape object, got the boolean ${value}.${BOOLEAN_HINT}`;
        return issue('INVALID_TYPE', path, message);
      };
      expect(issuesOfShape(true)).toStrictEqual([shapeIssue('/x/props/zoom', 'prop "zoom"', true)]);
      expect(
        issuesOfShape({ items: false, anyOf: [true], properties: { a: false } }),
      ).toStrictEqual([
        shapeIssue('/x/props/zoom/items', 'value of "items" on a shape', false),
        shapeIssue('/x/props/zoom/anyOf/0', 'shape at index 0', true),
        shapeIssue('/x/props/zoom/properties/a', 'key "a"', false),
      ]);
      expect(issuesOfShape({}, { any: true })).toStrictEqual([
        shapeIssue('/x/$defs/any', 'shape "any"', true),
      ]);
    });

    it.each(['minimun', '$comment', 'multipleOf', 'description', 'default', 'patternProperties'])(
      'reports the keyword %s, which a shape does not have',
      (keyword) => {
        const hint = keyword === 'minimun' ? ' Did you mean "minimum"?' : '';
        expect(issuesOfShape({ type: 'number', [keyword]: 1 })).toStrictEqual([
          issue(
            'UNKNOWN_KEY',
            `/x/props/zoom/${keyword}`,
            `Unknown key "${keyword}" on a shape. Allowed keys: ${SHAPE_KEYS}.${hint}`,
          ),
        ]);
      },
    );

    it('suggests `anyOf` for `oneOf`', () => {
      expect(issuesOfShape({ oneOf: [{ type: 'string' }] })).toStrictEqual([
        issue(
          'UNKNOWN_KEY',
          '/x/props/zoom/oneOf',
          `Unknown key "oneOf" on a shape. Allowed keys: ${SHAPE_KEYS}. Did you mean "anyOf"?`,
        ),
      ]);
    });

    it.each<[string, unknown, AppIssueCode, string, string]>([
      [
        'a type that is no type name',
        { type: 'text' },
        'INVALID_VALUE',
        '/type',
        'Invalid value of "type" on a shape: expected one of "string", "number", "integer", "boolean", "array", "object", "null", got the string "text".',
      ],
      [
        'a type name with a wrong letter',
        { type: 'strng' },
        'INVALID_VALUE',
        '/type',
        'Invalid value of "type" on a shape: expected one of "string", "number", "integer", "boolean", "array", "object", "null", got the string "strng". Did you mean "string"?',
      ],
      [
        'a type that is no text and no list',
        { type: 5 },
        'INVALID_TYPE',
        '/type',
        'Invalid value of "type" on a shape: expected a type name or a list of type names, got the number 5.',
      ],
      [
        'an empty list of types',
        { type: [] },
        'INVALID_VALUE',
        '/type',
        'Invalid value of "type" on a shape: expected a list with one item or more, got an array of 0 items.',
      ],
      [
        'a type two times',
        { type: ['string', 'string'] },
        'INVALID_VALUE',
        '/type/1',
        'Invalid type name at index 1: expected each item one time, got the string "string" a second time.',
      ],
      [
        'a wrong type name in a list',
        { type: ['string', 'text'] },
        'INVALID_VALUE',
        '/type/1',
        'Invalid type name at index 1: expected one of "string", "number", "integer", "boolean", "array", "object", "null", got the string "text".',
      ],
      [
        'an `enum` that is no list',
        { enum: 'a' },
        'INVALID_TYPE',
        '/enum',
        'Invalid value of "enum" on a shape: expected an array, got the string "a".',
      ],
      [
        'an empty `enum`',
        { enum: [] },
        'INVALID_VALUE',
        '/enum',
        'Invalid value of "enum" on a shape: expected a list with one item or more, got an array of 0 items.',
      ],
      [
        'a list as a value of an `enum`',
        { enum: ['a', [1]] },
        'INVALID_TYPE',
        '/enum/1',
        'Invalid allowed value at index 1: expected a string, a number, a boolean or null, got an array of 1 item.',
      ],
      [
        'a value two times in an `enum`',
        { enum: [1, 'a', 1] },
        'INVALID_VALUE',
        '/enum/2',
        'Invalid allowed value at index 2: expected each item one time, got the number 1 a second time.',
      ],
      [
        'an object as `const`',
        { const: { a: 1 } },
        'INVALID_TYPE',
        '/const',
        'Invalid value of "const" on a shape: expected a string, a number, a boolean or null, got an object.',
      ],
      [
        'a `const` that is no finite number',
        { const: Number.POSITIVE_INFINITY },
        'INVALID_TYPE',
        '/const',
        'Invalid value of "const" on a shape: expected a string, a number, a boolean or null, got the number Infinity.',
      ],
      [
        'a `const` that is NaN',
        { const: Number.NaN },
        'INVALID_TYPE',
        '/const',
        'Invalid value of "const" on a shape: expected a string, a number, a boolean or null, got the number NaN.',
      ],
      [
        'an `anyOf` that is no list',
        { anyOf: {} },
        'INVALID_TYPE',
        '/anyOf',
        'Invalid value of "anyOf" on a shape: expected an array, got an object.',
      ],
      [
        'an empty `anyOf`',
        { anyOf: [] },
        'INVALID_VALUE',
        '/anyOf',
        'Invalid value of "anyOf" on a shape: expected a list with one item or more, got an array of 0 items.',
      ],
      [
        'a count below 0',
        { minLength: -1 },
        'INVALID_VALUE',
        '/minLength',
        'Invalid value of "minLength" on a shape: expected a whole number of 0 or more, got the number -1.',
      ],
      [
        'a count with a fraction',
        { maxItems: 1.5 },
        'INVALID_VALUE',
        '/maxItems',
        'Invalid value of "maxItems" on a shape: expected a whole number of 0 or more, got the number 1.5.',
      ],
      [
        'a count that is no number',
        { minProperties: '1' },
        'INVALID_TYPE',
        '/minProperties',
        'Invalid value of "minProperties" on a shape: expected a whole number of 0 or more, got the string "1".',
      ],
      [
        'a pattern that is no regular expression',
        { pattern: '(' },
        'INVALID_VALUE',
        '/pattern',
        'Invalid value of "pattern" on a shape: expected a regular expression that is valid with the flag "u", got the string "(".',
      ],
      [
        'a pattern that is valid only with no flag',
        { pattern: '^\\d{2}\\-\\d{2}$' },
        'INVALID_VALUE',
        '/pattern',
        'Invalid value of "pattern" on a shape: expected a regular expression that is valid with the flag "u", got the string "^\\\\d{2}\\\\-\\\\d{2}$".',
      ],
      [
        'a pattern that is no text',
        { pattern: 5 },
        'INVALID_TYPE',
        '/pattern',
        'Invalid value of "pattern" on a shape: expected a regular expression that is valid with the flag "u", got the number 5.',
      ],
      [
        'a limit that is no number',
        { minimum: '1' },
        'INVALID_TYPE',
        '/minimum',
        'Invalid value of "minimum" on a shape: expected a finite number, got the string "1".',
      ],
      [
        '`properties` that are no object',
        { properties: [] },
        'INVALID_TYPE',
        '/properties',
        'Invalid value of "properties" on a shape: expected an object, got an array of 0 items.',
      ],
      [
        'a required key two times',
        { required: ['a', 'b', 'a'] },
        'INVALID_VALUE',
        '/required/2',
        'Invalid key name at index 2: expected each item one time, got the string "a" a second time.',
      ],
      [
        'a required key that is no text',
        { required: [5] },
        'INVALID_TYPE',
        '/required/0',
        'Invalid key name at index 0: expected a string, got the number 5.',
      ],
      [
        'a rule of the other keys that is no boolean and no shape',
        { additionalProperties: 'no' },
        'INVALID_TYPE',
        '/additionalProperties',
        'Invalid value of "additionalProperties" on a shape: expected a boolean or a shape object, got the string "no".',
      ],
      [
        'a wrong shape below `additionalProperties`',
        { additionalProperties: { type: 'text' } },
        'INVALID_VALUE',
        '/additionalProperties/type',
        'Invalid value of "type" on a shape: expected one of "string", "number", "integer", "boolean", "array", "object", "null", got the string "text".',
      ],
    ])('reports %s', (_name, shape, code, path, message) => {
      expect(issuesOfShape(shape)).toStrictEqual([issue(code, `/x/props/zoom${path}`, message)]);
    });

    it('reports a branch of `anyOf` that stands two times, in any order of its keys', () => {
      const repeated = (index: number, firstIndex: number) => {
        return issue(
          'INVALID_VALUE',
          `/x/props/zoom/anyOf/${index}`,
          `Invalid shape at index ${index}: expected each item one time, got the shape at index ${firstIndex} a second time.`,
        );
      };
      const branches = [
        { type: 'string', minLength: 1 },
        { type: 'number' },
        { minLength: 1, type: 'string' },
        { type: 'number' },
        { type: 'string', minLength: 2 },
      ];
      expect(issuesOfShape({ anyOf: branches })).toStrictEqual([repeated(2, 0), repeated(3, 1)]);
      expect(issuesOfShape({ anyOf: [{ enum: [1, '1'] }, { enum: ['1', 1] }] })).toStrictEqual([]);
      const nested = [
        { anyOf: [{ type: 'string', minLength: 1 }] },
        { anyOf: [{ minLength: 1, type: 'string' }] },
      ];
      expect(issuesOfShape({ anyOf: nested })).toStrictEqual([repeated(1, 0)]);
    });

    it('accepts two branches with the same characters split into other items or keys', () => {
      expect(issuesOfShape({ anyOf: [{ enum: [1, 2] }, { enum: [12] }] })).toStrictEqual([]);
      const branches = [
        { type: 'object', properties: { a: {}, b: {} } },
        { type: 'object', properties: { 'a:{},b': {} } },
      ];
      expect(issuesOfShape({ anyOf: branches })).toStrictEqual([]);
    });

    it.each(['minLength', 'maxLength', 'minItems', 'maxItems', 'minProperties', 'maxProperties'])(
      'accepts 0 and refuses -1 for the count %s',
      (keyword) => {
        expect(issuesOfShape({ [keyword]: 0 })).toStrictEqual([]);
        expect(issuesOfShape({ [keyword]: -1 })).toHaveLength(1);
      },
    );

    it.each(['minimum', 'maximum', 'exclusiveMinimum', 'exclusiveMaximum'])(
      'accepts a negative number and a fraction for the limit %s',
      (keyword) => {
        expect(issuesOfShape({ [keyword]: -1.5 })).toStrictEqual([]);
        expect(issuesOfShape({ [keyword]: Number.POSITIVE_INFINITY })).toHaveLength(1);
      },
    );

    it('accepts the number 0 as `const` and in an `enum`', () => {
      expect(issuesOfShape({ const: 0 })).toStrictEqual([]);
      expect(issuesOfShape({ enum: [0, 1] })).toStrictEqual([]);
    });

    it('accepts each type name', () => {
      const names = ['string', 'number', 'integer', 'boolean', 'array', 'object', 'null'];
      expect(issuesOfShape({ type: names })).toStrictEqual([]);
      for (const name of names) {
        expect(issuesOfShape({ type: name })).toStrictEqual([]);
      }
    });
  });

  describe('a reference to a named shape', () => {
    const layer = { layer: { type: 'object' } };

    it.each<[string, unknown, AppIssueCode, string]>([
      ['a name with no start', 'layer', 'INVALID_VALUE', ' Write "#/$defs/layer".'],
      ['a name with a slash', '#/$defs/map/layer', 'INVALID_VALUE', NAME_HINT],
      ['a name with an escape', '#/$defs/50%25', 'INVALID_VALUE', NAME_HINT],
      ['no name', '#/$defs/', 'INVALID_VALUE', NAME_HINT],
      ['the whole entry', '#', 'INVALID_VALUE', ''],
      ['a name of more than 40 characters and no start', 'a'.repeat(41), 'INVALID_VALUE', ''],
    ])('reports a reference with %s', (_name, reference, code, hint) => {
      expect(issuesOfShape({ $ref: reference }, layer)).toStrictEqual([
        issue(
          code,
          '/x/props/zoom/$ref',
          `Invalid value of "$ref" on a shape: expected ${REFERENCE_EXPECTED}, got ${describeValue(reference)}.${hint}`,
        ),
      ]);
    });

    it('reports a reference that is no text', () => {
      expect(issuesOfShape({ $ref: 5 }, layer)).toStrictEqual([
        issue(
          'INVALID_TYPE',
          '/x/props/zoom/$ref',
          `Invalid value of "$ref" on a shape: expected ${REFERENCE_EXPECTED}, got the number 5.`,
        ),
      ]);
    });

    it('reports a reference to a name that the entry does not have, at each place', () => {
      const missing = (path: string, name: string, hint = '') => {
        return issue(
          'INVALID_VALUE',
          path,
          `Invalid value of "$ref" on a shape: expected the name of a shape in "$defs" of the entry, got the string "#/$defs/${name}".${hint}`,
        );
      };
      const shape = {
        $ref: '#/$defs/layr',
        items: { $ref: '#/$defs/toString' },
        anyOf: [{ $ref: '#/$defs/layer' }, { $ref: '#/$defs/a' }],
        properties: { 'b/c': { $ref: '#/$defs/b' } },
        additionalProperties: { $ref: '#/$defs/c' },
      };
      expect(issuesOfShape(shape, { layer: { items: { $ref: '#/$defs/d' } } })).toStrictEqual([
        missing('/x/props/zoom/$ref', 'layr', ' Did you mean "layer"?'),
        missing('/x/props/zoom/anyOf/1/$ref', 'a'),
        missing('/x/props/zoom/items/$ref', 'toString'),
        missing('/x/props/zoom/properties/b~1c/$ref', 'b'),
        missing('/x/props/zoom/additionalProperties/$ref', 'c'),
        missing('/x/$defs/layer/items/$ref', 'd'),
      ]);
      expect(issuesOfShape({ $ref: '#/$defs/layer' })).toStrictEqual([
        missing('/x/props/zoom/$ref', 'layer'),
      ]);
    });

    it('reports a name of a shape with a character that needs an escape', () => {
      const message = (name: string) => {
        return `Invalid name of a shape: expected a name that is not empty and has only the characters A-Z, a-z, 0-9, "_", "." and "-", got the string ${JSON.stringify(name)}.`;
      };
      const namedShapes = { 'map/layer': {}, '50%': {}, 'a~b': {}, '': {}, 'a b': {} };
      expect(issuesOfShape({}, namedShapes)).toStrictEqual([
        issue('INVALID_VALUE', '/x/$defs/map~1layer', message('map/layer')),
        issue('INVALID_VALUE', '/x/$defs/50%', message('50%')),
        issue('INVALID_VALUE', '/x/$defs/a~0b', message('a~b')),
        issue('INVALID_VALUE', '/x/$defs/', message('')),
        issue('INVALID_VALUE', '/x/$defs/a b', message('a b')),
      ]);
    });

    it('reports a shape that leads back to itself through `$ref` and `anyOf` alone, and a shape that leads to one', () => {
      const itself = (name: string) => {
        return issue(
          'INVALID_VALUE',
          `/x/$defs/${name}`,
          `Invalid shape "${name}": expected a shape that does not lead back to itself through "$ref" and "anyOf" alone, got one that does, or one that leads to such a shape. No value can be checked against it.`,
        );
      };
      expect(issuesOfShape({}, { a: { $ref: '#/$defs/a' } })).toStrictEqual([itself('a')]);
      expect(
        issuesOfShape({}, { a: { $ref: '#/$defs/b' }, b: { $ref: '#/$defs/a' }, c: {} }),
      ).toStrictEqual([itself('a'), itself('b')]);
      expect(
        issuesOfShape(
          {},
          { a: { anyOf: [{ type: 'string' }, { anyOf: [{ $ref: '#/$defs/a' }] }] } },
        ),
      ).toStrictEqual([itself('a')]);
      expect(
        issuesOfShape(
          {},
          {
            a: { $ref: '#/$defs/b' },
            b: { anyOf: [{ $ref: '#/$defs/c' }] },
            c: { $ref: '#/$defs/b' },
          },
        ),
      ).toStrictEqual([itself('a'), itself('b'), itself('c')]);
      expect(
        issuesOfShape(
          {},
          { a: { $ref: '#/$defs/b', anyOf: [{ $ref: '#/$defs/b' }] }, b: { $ref: '#/$defs/b' } },
        ),
      ).toStrictEqual([itself('a'), itself('b')]);
      expect(
        issuesOfShape(
          {},
          {
            a: { $ref: '#/$defs/b' },
            b: { $ref: '#/$defs/a' },
            text: { type: 'string' },
            c: { anyOf: [{ $ref: '#/$defs/text' }, { $ref: '#/$defs/a' }] },
          },
        ),
      ).toStrictEqual([itself('a'), itself('b'), itself('c')]);
    });

    it('accepts two shapes that read one shape, and one shape that reads two shapes', () => {
      const twoReaders = {
        text: { type: 'string' },
        a: { $ref: '#/$defs/text' },
        b: { $ref: '#/$defs/text' },
      };
      const twoReadShapes = {
        text: { type: 'string' },
        number: { type: 'number' },
        c: { anyOf: [{ $ref: '#/$defs/text' }, { $ref: '#/$defs/number' }] },
      };
      expect(issuesOfShape({ $ref: '#/$defs/a' }, twoReaders)).toStrictEqual([]);
      expect(issuesOfShape({ $ref: '#/$defs/c' }, twoReadShapes)).toStrictEqual([]);
    });

    it('accepts a long list of shapes that each read the next one', () => {
      const namedShapes: { [name: string]: AppPropShape } = { 'n-0': { type: 'string' } };
      for (let index = 1; index <= 2000; index += 1) {
        namedShapes[`n-${index}`] = { $ref: `#/$defs/n-${index - 1}` };
      }
      expect(issuesOfShape({ $ref: '#/$defs/n-2000' }, namedShapes)).toStrictEqual([]);
    });

    it('accepts a shape that reaches itself through a part of the value', () => {
      const namedShapes: { [name: string]: AppPropShape } = {
        list: { items: { $ref: '#/$defs/list' } },
        tree: { properties: { child: { $ref: '#/$defs/tree' } } },
        map: { additionalProperties: { $ref: '#/$defs/map' } },
        first: { anyOf: [{ type: 'null' }, { $ref: '#/$defs/second' }] },
        second: { type: 'array', items: { $ref: '#/$defs/first' } },
      };
      expect(issuesOfShape({ $ref: '#/$defs/first' }, namedShapes)).toStrictEqual([]);
    });
  });

  it('reports the issues of every entry in the order of the catalog', () => {
    const result = decodeCatalog({
      first: { kind: 'input' },
      second: { kind: 'input', events: [], props: { a: { type: 'text' } } },
    });
    expect(result.ok).toBe(false);
    expect(result.issues.map((item) => item.path)).toStrictEqual([
      '/first/events',
      '/second/props/a/type',
    ]);
  });

  it('ends a list of more than 100 issues with the number of all issues', () => {
    const names = Array.from({ length: 150 }, (_unused, index) => `entry${index}`);
    const result = decodeCatalog(Object.fromEntries(names.map((name) => [name, 5])));

    expect(result.ok).toBe(false);
    expect(result.issues.slice(0, 100).map((item) => item.path)).toStrictEqual(
      names.slice(0, 100).map((name) => `/${name}`),
    );
    expect(result.issues.slice(100)).toStrictEqual([
      issue(
        'TOO_MANY_ISSUES',
        '',
        'The check of the catalog found 150 issues, and this list has 100 of them. A list ends at 100 issues or at 1000000 characters of paths and messages.',
      ),
    ]);
  });

  it('builds no hint after the list of issues is full', () => {
    const names = Array.from({ length: 3000 }, (_unused, index) => `name${index}`);
    const wrongNames = names.map((name) => `${name}x`);
    const shapesOf = (shapeOf: (name: string) => AppPropShape) => {
      return Object.fromEntries(names.map((name) => [name, shapeOf(name)]));
    };
    const entry = { kind: 'input', events: [], $defs: shapesOf(() => ({})) };
    const withWrongReferences = {
      ...entry,
      props: shapesOf((name) => ({ $ref: `#/$defs/${name}x` })),
    };
    const withWrongPropNames = { ...entry, props: shapesOf(() => ({})), required: wrongNames };

    for (const wrongEntry of [withWrongReferences, withWrongPropNames]) {
      const start = performance.now();
      const issues = issuesOfEntry(wrongEntry);

      // A hint compares the wrong name with each of the 3000 names.
      expect(performance.now() - start).toBeLessThan(1000);
      expect(issues[99].message).toContain('Did you mean "name99"?');
      expect(issues[100].message).toContain('found 3000 issues');
    }
  });
});
