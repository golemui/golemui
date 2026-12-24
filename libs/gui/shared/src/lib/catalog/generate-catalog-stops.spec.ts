import { tmpdir } from 'node:os';
import { join, parse } from 'node:path';
import { describe, expect, it } from 'vitest';
import type { AddressTables } from '../../../tools/catalog/address-props';
import type { DateTimeTable } from '../../../tools/catalog/date-time-inputs';
import { formatModule } from '../../../tools/catalog/generate-catalog-module';
import { renderCatalogModule } from '../../../tools/catalog/render-catalog-module';
import { createSchemaDocuments } from '../../../tools/catalog/schema-documents';
import { guiEventTables } from '../../../tools/catalog/widget-events';
import {
  anyWidgetReference,
  baseId,
  catalogOf,
  commonSchema,
  entryOf,
  expectStop,
  inputEntry,
  oneTemplateReference,
  propPlace,
  type SchemaFile,
  widgetSchema,
} from './generate-catalog.spec.utils';

const textInputFile = 'components/textinput.schema.json';
const propsPlace = `${textInputFile}#/properties/props`;
const layoutWidgetReference = { $ref: '../layout-widget.schema.json' };

/** The schema file of a text input with one prop `hint`, with other keys at the top level. */
function textInputSchema(changes: { readonly [keyword: string]: unknown }): SchemaFile {
  return { ...widgetSchema('textinput', 'input', { hint: { type: 'string' } }), ...changes };
}

/** The schema file of a text input with one prop `hint`, with other keys in `properties`. */
function textInputSchemaWithProperties(changes: { readonly [key: string]: unknown }): SchemaFile {
  const schema = widgetSchema('textinput', 'input', { hint: { type: 'string' } }, { hasOn: false });
  return { ...schema, properties: { ...(schema['properties'] as object), ...changes } };
}

/** The schema file of a text input with one prop `hint`, with other keys in the props object. */
function textInputSchemaWithPropsObject(changes: { readonly [key: string]: unknown }): SchemaFile {
  const schema = widgetSchema('textinput', 'input', { hint: { type: 'string' } });
  const properties = schema['properties'] as { readonly props: object };
  return {
    ...schema,
    properties: { ...properties, props: { ...properties.props, ...changes } },
  };
}

function buildTextInput(schema: SchemaFile): () => unknown {
  return () => catalogOf([{ kind: 'input', types: ['textinput'] }], [schema]);
}

describe('the generator of the widget catalog', () => {
  describe('the schema files', () => {
    it('stops at a schema file with no $id', () => {
      const build = () => createSchemaDocuments([{ file: 'map.schema.json', content: {} }]);

      expectStop(build, 'map.schema.json', '"$id"');
    });

    it('stops at two schema files with the same $id', () => {
      const content = { $id: `${baseId}map.schema.json` };
      const build = () =>
        createSchemaDocuments([
          { file: 'map.schema.json', content },
          { file: 'copy/map.schema.json', content },
        ]);

      expectStop(build, 'copy/map.schema.json', 'map.schema.json');
    });

    it('stops at a schema file of another draft of JSON Schema', () => {
      const content = {
        $id: `${baseId}map.schema.json`,
        $schema: 'http://json-schema.org/draft-07/schema#',
      };
      const build = () => createSchemaDocuments([{ file: 'map.schema.json', content }]);

      expectStop(build, 'map.schema.json', '"http://json-schema.org/draft-07/schema#"');
    });

    it('stops at a $ref to a file that is no schema file of the run', () => {
      const missing = { $ref: '../missing.schema.json' };
      const atTheTop = () => inputEntry({ hint: missing });
      const inAList = () => inputEntry({ hint: { type: 'array', items: missing } });
      const inAKey = () => inputEntry({ hint: { type: 'object', properties: { name: missing } } });

      expectStop(atTheTop, propPlace('hint'), 'no schema file');
      expectStop(inAList, propPlace('hint', 'items'), 'no schema file');
      expectStop(inAKey, propPlace('hint', 'properties', 'name'), 'no schema file');
    });

    it.each(['ranges.schema.json', 'widgets.schema.json'])(
      'stops at a $ref to the root of %s, which is no list of widget types',
      (file) => {
        const build = () => inputEntry({ hint: { $ref: `../${file}` } });

        expectStop(build, `${file}#`, '"$id"');
      },
    );

    it.each(['./grid.schema.json', '../layout-widget.schema.json#/oneOf/0'])(
      'stops at the $ref %s, which leads to a component file whose rules the catalog would lose',
      (reference) => {
        const build = () =>
          catalogOf(
            [{ kind: 'input', types: ['textinput'] }],
            [
              widgetSchema('textinput', 'input', { child: { $ref: reference } }),
              widgetSchema('grid', 'layout', {}),
            ],
          );

        expectStop(build, 'components/grid.schema.json#', '"$id"');
      },
    );

    it.each(['#/$defs/hintProp ', ' #/$defs/hintProp', '#/$defs/hint\tProp', '#/$defs/hint\nProp'])(
      'stops at the $ref %j, whose white space is no part of a name',
      (reference) => {
        const $defs = { hintProp: { type: 'string' } };
        const build = () => inputEntry({ hint: { $ref: reference } }, { $defs });

        expectStop(build, propPlace('hint'), JSON.stringify(reference));
      },
    );

    it('stops at a $ref with no JSON Pointer after #', () => {
      const build = () => inputEntry({ hint: { $ref: '#hintProp' } });

      expectStop(build, propPlace('hint'), 'JSON Pointer');
    });

    it('stops at a $ref to a node that does not exist', () => {
      const missingDefinition = () => inputEntry({ hint: { $ref: '#/$defs/hintProp' } });
      const keyOfAText = () =>
        inputEntry(
          { hint: { $ref: '#/$defs/hintProp/type/0' } },
          { $defs: { hintProp: { type: 'string' } } },
        );

      expectStop(missingDefinition, propPlace('hint'), 'no node');
      expectStop(keyOfAText, propPlace('hint'), 'no node');
    });

    it.each(['', '00', '01', '2', '-1', '1.0', '0x1', 'length'])(
      'stops at a $ref to the item "%s" of a list, which is no index of an item',
      (index) => {
        const $defs = { sizes: { anyOf: [{ type: 'string' }, { type: 'number' }] } };
        const build = () =>
          inputEntry({ size: { $ref: `#/$defs/sizes/anyOf/${index}` } }, { $defs });

        expectStop(build, propPlace('size'), 'no node');
      },
    );

    describe('an $id below the top of a file', () => {
      const wrapper = {
        $id: 'https://golemui.com/schemas/gui/core/wrapper.json',
        $defs: {
          positive: { type: 'string' },
          inner: { type: 'object', properties: { a: { $ref: '#/$defs/positive' } } },
        },
        type: 'object',
        properties: { a: { $ref: '#/$defs/positive' } },
      };
      const $defs = { positive: { type: 'number', minimum: 0 }, wrapper };

      it.each([
        ['into the definition with the $id', '#/$defs/wrapper/properties/a'],
        ['into the $defs of the definition with the $id', '#/$defs/wrapper/$defs/inner'],
      ])('stops at a $ref %s', (_case, reference) => {
        const build = () => inputEntry({ n: { $ref: reference } }, { $defs });

        expectStop(build, propPlace('n'), '"$id"');
      });

      it('accepts a $ref through a key $id of properties, whose value is a schema', () => {
        const record = { type: 'object', properties: { $id: { type: 'string' } } };
        const entry = inputEntry(
          { id: { $ref: '#/$defs/record/properties/$id' }, record: { $ref: '#/$defs/record' } },
          { $defs: { record } },
        );

        expect(entry.props).toEqual({ id: { type: 'string' }, record });
      });
    });

    it.each(['toString', '__proto__'])(
      'stops at a $ref to a missing node whose name an object inherits: %s',
      (name) => {
        const build = () => inputEntry({ hint: { $ref: `#/$defs/${name}` } }, { $defs: {} });

        expectStop(build, propPlace('hint'), 'no node');
      },
    );
  });

  describe('the shape of a prop', () => {
    it.each([
      ['a list of types', [{ type: ['string', 'number'] }, { type: 'number' }]],
      ['an integer and a number', [{ type: 'integer' }, { type: 'number' }]],
      ['a const', [{ const: 1 }, { type: 'integer' }]],
      ['a const null', [{ const: null }, { type: 'null' }]],
      ['an enum', [{ enum: ['auto', 1] }, { type: 'number' }]],
      ['an enum of lists', [{ enum: [[1]] }, { type: 'array' }]],
      ['an anyOf', [{ anyOf: [{ type: 'string' }, { type: 'null' }] }, { type: 'null' }]],
      ['a oneOf', [{ oneOf: [{ type: 'string' }, { type: 'null' }] }, { type: 'null' }]],
      ['a member with no type', [{ anyOf: [{ minLength: 1 }] }, { type: 'number' }]],
      ['a branch with no type', [{ type: 'string' }, { minLength: 1 }]],
      ['a branch that is no object', [true, { type: 'string' }]],
      ['a branch that is null', [null, { type: 'string' }]],
      ['a $ref that leads back to itself', [{ $ref: '#/$defs/loop' }, { type: 'number' }]],
      [
        'a chain of $ref that leads back to its start',
        [{ $ref: '#/$defs/first' }, { type: 'number' }],
      ],
      ['an enum that is no list', [{ enum: 'road' }, { type: 'string' }]],
      ['an anyOf that is no list', [{ anyOf: {} }, { type: 'string' }]],
      ['an anyOf of objects and an object', [{ anyOf: [{ type: 'object' }] }, { type: 'object' }]],
      ['a const object and an object', [{ const: {} }, { type: 'object' }]],
      ['an enum of objects and an object', [{ enum: [{}] }, { type: 'object' }]],
    ])('stops at a oneOf whose branches can accept the same value: %s', (_case, branches) => {
      const $defs = {
        loop: { anyOf: [{ type: 'string' }, { $ref: '#/$defs/loop' }] },
        first: { anyOf: [{ type: 'string' }, { $ref: '#/$defs/second' }] },
        second: { anyOf: [{ type: 'null' }, { $ref: '#/$defs/first' }] },
      };
      const build = () => inputEntry({ value: { oneOf: branches } }, { $defs });

      expectStop(build, propPlace('value'), '"oneOf"');
    });

    it.each([
      [
        'a closed object and a required key that it allows',
        [closedObject('label'), { type: 'object', required: ['label'] }],
      ],
      [
        'two closed objects that require no key',
        [
          { type: 'object', properties: { label: {} }, additionalProperties: false },
          { type: 'object', properties: { separator: {} }, additionalProperties: false },
        ],
      ],
      [
        'an object with patternProperties',
        [
          { ...closedObject('label'), patternProperties: { '^x-': {} } },
          { type: 'object', required: ['separator'] },
        ],
      ],
      [
        'two open objects',
        [
          { type: 'object', required: ['label'] },
          { type: 'object', required: ['separator'] },
        ],
      ],
      [
        'a closed object and a required that is no list',
        [closedObject('label'), { type: 'object', required: 'separator' }],
      ],
      [
        'objects that can also be texts',
        [
          { ...closedObject('label'), type: ['object', 'string'] },
          { type: ['object', 'string'], required: ['separator'] },
        ],
      ],
    ])('stops at a oneOf of objects that can accept the same object: %s', (_case, branches) => {
      const build = () => inputEntry({ value: { oneOf: branches } });

      expectStop(build, propPlace('value'), '"oneOf"');
    });

    it.each([
      ['type', 'text'],
      ['type', []],
      ['type', ['string', 'text']],
      ['enum', 'road'],
      ['enum', ['road', { name: 'satellite' }]],
      ['const', ['road']],
      ['pattern', 5],
      ['pattern', '('],
      ['pattern', '^\\-$'],
      ['minimum', '1'],
      ['maximum', Infinity],
      ['exclusiveMinimum', null],
      ['exclusiveMaximum', 'ten'],
      ['minLength', -1],
      ['maxLength', 1.5],
      ['minItems', '2'],
      ['maxItems', -1],
      ['minProperties', 0.5],
      ['maxProperties', '3'],
      ['required', 'label'],
      ['required', ['label', 1]],
    ])('stops at a value of "%s" of the wrong type: %j', (keyword, value) => {
      const build = () => inputEntry({ value: { [keyword]: value } });

      expectStop(build, propPlace('value'), `the value of "${keyword}"`);
    });

    // `JSON.stringify` writes such a number as `null`, which is an allowed value.
    it('stops at a number that is too large or too small, and names it in the message', () => {
      const { tooLarge, tooSmall } = JSON.parse('{ "tooLarge": 1e400, "tooSmall": -1e400 }');
      const list = () => inputEntry({ value: { enum: [1, tooLarge] } });
      const constant = () => inputEntry({ value: { const: tooSmall } });

      expectStop(list, propPlace('value'), 'or null: [1,"Infinity"].');
      expectStop(constant, propPlace('value'), 'or null: "-Infinity".');
    });

    it('stops at the format of a date, also behind a $ref', () => {
      const build = () =>
        inputEntry(
          { date: { $ref: '#/$defs/dateProp' } },
          {
            $defs: {
              dateProp: { anyOf: [{ type: 'string', format: 'date' }, oneTemplateReference] },
            },
          },
        );

      expectStop(build, `${textInputFile}#/$defs/dateProp/anyOf/0`, '"format"');
    });

    it('stops at a format of a schema file, also at the one of an image address', () => {
      const build = () => inputEntry({ photo: { type: 'string', format: 'image-url' } });

      expectStop(build, propPlace('photo'), '"format"');
    });

    it('says in the message of that stop what the formats of a prop shape are', () => {
      expect(() => inputEntry({ date: { type: 'string', format: 'date' } })).toThrow(
        `${propPlace('date')}: the generator reads no "format" from a schema file. The formats of ` +
          'a prop shape are "image-url" and "link-url", and the tables of the addresses in ' +
          'tools/catalog/address-props.ts give them.',
      );
    });

    it('stops at a shape that contains itself and is no entry of $defs, or has / in its name', () => {
      const group = {
        type: 'array',
        items: { type: 'object', properties: { groups: { $ref: '#/$defs/group/items' } } },
      };
      const menuItem = { type: 'object', properties: { items: { $ref: '#/$defs/menu~1item' } } };
      const insideADefinition = () =>
        inputEntry({ groups: { $ref: '#/$defs/group/items' } }, { $defs: { group } });
      const slashInTheName = () =>
        inputEntry({ items: { $ref: '#/$defs/menu~1item' } }, { $defs: { 'menu/item': menuItem } });

      expectStop(insideADefinition, `${textInputFile}#/$defs/group/items`, '"$defs"');
      expectStop(slashInTheName, `${textInputFile}#/$defs/menu~1item`, '"$defs"');
    });

    it.each([
      ['50%', '50%25'],
      ['tree node', 'tree%20node'],
    ])('stops at a shape that contains itself in the $defs entry "%s"', (name, encodedName) => {
      const node = { type: 'object', properties: { next: { $ref: `#/$defs/${encodedName}` } } };
      const build = () =>
        inputEntry({ tree: { $ref: `#/$defs/${encodedName}` } }, { $defs: { [name]: node } });

      expectStop(build, `${textInputFile}#/$defs/${name}`, 'characters');
    });

    it('accepts a shape that contains itself in a $defs entry with each allowed character', () => {
      const name = 'menuItem_2.b-C';
      const node = { type: 'object', properties: { next: { $ref: `#/$defs/${name}` } } };
      const entry = inputEntry({ tree: { $ref: `#/$defs/${name}` } }, { $defs: { [name]: node } });

      expect(entry.props).toEqual({ tree: { $ref: `#/$defs/${name}` } });
      expect(Object.keys(entry.$defs ?? {})).toEqual([name]);
    });

    it('stops at two shapes that contain themselves with the same $defs name in one entry', () => {
      const build = () =>
        inputEntry({
          first: { $ref: '../core/common.schema.json#/$defs/node' },
          second: { $ref: '../ranges.schema.json#/$defs/node' },
        });

      expectStop(build, 'ranges.schema.json#/$defs/node', '"node"');
    });

    it.each([
      ['anyOf', {}],
      ['anyOf', []],
      ['oneOf', []],
    ])('stops at "%s" that is no list of schemas: %j', (keyword, value) => {
      const build = () => inputEntry({ value: { [keyword]: value } });

      expectStop(build, propPlace('value'), `"${keyword}"`);
    });

    it('stops at an anyOf with only the branch for a {{ }} text', () => {
      const build = () => inputEntry({ value: { anyOf: [oneTemplateReference] } });

      expectStop(build, propPlace('value'), '{{ }}');
    });

    it('stops at a keyword beside the $ref of the branch for a {{ }} text, and accepts a description', () => {
      const valueWith = (rule: object) => ({
        value: { anyOf: [{ type: 'number' }, { ...oneTemplateReference, ...rule }] },
      });
      const build = () => inputEntry(valueWith({ maxLength: 20 }));

      expectStop(build, propPlace('value', 'anyOf', '1'), '"maxLength"');
      expect(inputEntry(valueWith({ description: 'One {{ }}.' })).props).toEqual({
        value: { type: 'number' },
      });
    });

    it.each([
      ['type', { type: 'number', anyOf: [{ minimum: 1 }, oneTemplateReference] }],
      ['maxLength', { anyOf: [{ type: 'string' }, oneTemplateReference], maxLength: 20 }],
      [
        'minProperties',
        { minProperties: 1, anyOf: [{ type: 'object' }, { type: 'null' }, oneTemplateReference] },
      ],
    ])('stops at "%s" beside an anyOf with the branch for a {{ }} text', (keyword, schema) => {
      const build = () => inputEntry({ value: schema });

      expectStop(build, propPlace('value'), `"${keyword}"`);
    });

    it('stops at a $ref that is no text', () => {
      const build = () => inputEntry({ value: { $ref: 5 } });

      expectStop(build, propPlace('value'), 'is not a text');
    });

    it('stops at a keyword beside $ref', () => {
      const build = () =>
        inputEntry(
          { value: { $ref: '#/$defs/valueProp', minLength: 1 } },
          { $defs: { valueProp: { type: 'string' } } },
        );

      expectStop(build, propPlace('value'), '"minLength"');
    });

    it.each([
      [
        'in a list',
        { type: 'array', items: { anyOf: [{ type: 'number' }, oneTemplateReference] } },
        ['items', 'anyOf', '1'],
      ],
      [
        'in a key of an object',
        {
          type: 'object',
          properties: { name: { anyOf: [{ type: 'string' }, oneTemplateReference] } },
        },
        ['properties', 'name', 'anyOf', '1'],
      ],
      [
        'in the other keys of an object',
        {
          type: 'object',
          additionalProperties: { anyOf: [{ type: 'string' }, oneTemplateReference] },
        },
        ['additionalProperties', 'anyOf', '1'],
      ],
      [
        'in a member of anyOf',
        { anyOf: [{ anyOf: [{ type: 'string' }, oneTemplateReference] }, { type: 'number' }] },
        ['anyOf', '0', 'anyOf', '1'],
      ],
    ])('stops at a branch for a {{ }} text inside a prop: %s', (_case, schema, keys) => {
      const build = () => inputEntry({ value: schema });

      expectStop(build, propPlace('value', ...keys), '{{ }}');
    });

    it('stops at a branch for a {{ }} text in a shape that contains itself', () => {
      const entry = {
        anyOf: [
          { type: 'object', properties: { next: { $ref: '#/$defs/entry' } } },
          oneTemplateReference,
        ],
      };
      const build = () => inputEntry({ value: { $ref: '#/$defs/entry' } }, { $defs: { entry } });

      expectStop(build, `${textInputFile}#/$defs/entry/anyOf/1`, '{{ }}');
    });

    describe('the definition of a {{ }} text in the common file', () => {
      const commonDefinitions = commonSchema['$defs'] as { readonly oneTemplate: object };
      const buildWith = (oneTemplate: object) => () =>
        catalogOf(
          [{ kind: 'input', types: ['textinput'] }],
          [
            { ...commonSchema, $defs: { ...commonDefinitions, oneTemplate } },
            widgetSchema('textinput', 'input', {
              n: { anyOf: [{ type: 'number' }, oneTemplateReference] },
            }),
          ],
        ).catalog['textinput']?.props;

      it.each([
        ['a definition with no pattern', { type: 'string' }],
        [
          'a definition with another pattern',
          { ...commonDefinitions.oneTemplate, pattern: '^\\{\\{.*\\}\\}$' },
        ],
      ])('stops at %s', (_case, oneTemplate) => {
        expectStop(buildWith(oneTemplate), 'core/common.schema.json#/$defs/oneTemplate', 'expects');
      });

      it('accepts the definition with another description', () => {
        const oneTemplate = { ...commonDefinitions.oneTemplate, description: 'Another text.' };

        expect(buildWith(oneTemplate)()).toEqual({ n: { type: 'number' } });
      });
    });

    it.each([
      ['in a list', { type: 'array', items: layoutWidgetReference }, ['items']],
      [
        'in a member of anyOf',
        { anyOf: [layoutWidgetReference, { type: 'string' }] },
        ['anyOf', '0'],
      ],
    ])('stops at a widget schema inside a prop: %s', (_case, schema, keys) => {
      const build = () => inputEntry({ value: schema });

      expectStop(build, propPlace('value', ...keys), 'widget schema');
    });

    it.each([
      ['a prop', false, []],
      ['a list', { type: 'array', items: [{ type: 'string' }] }, ['items']],
      [
        'the other keys of an object',
        { type: 'object', additionalProperties: 'none' },
        ['additionalProperties'],
      ],
    ])('stops at a schema of %s that is no object and not true', (_case, schema, keys) => {
      const build = () => inputEntry({ value: schema });

      expectStop(build, propPlace('value', ...keys), 'cannot express');
    });

    it('stops at a node with both anyOf and oneOf', () => {
      const build = () =>
        inputEntry({ value: { anyOf: [{ type: 'string' }], oneOf: [{ type: 'number' }] } });

      expectStop(build, propPlace('value'), '"oneOf"');
    });

    it('stops at the key __proto__ in properties of a shape', () => {
      const properties = JSON.parse('{ "__proto__": { "type": "string", "minLength": 2 } }');
      const build = () =>
        inputEntry({ value: { type: 'object', properties, required: ['__proto__'] } });

      expectStop(build, propPlace('value', 'properties', '__proto__'), '"__proto__"');
    });

    it('stops at a named shape __proto__', () => {
      const $defs = JSON.parse(
        '{ "__proto__": { "type": "object", "properties": { "next": { "$ref": "#/$defs/__proto__" } } } }',
      );
      const build = () => inputEntry({ tree: { $ref: '#/$defs/__proto__' } }, { $defs });

      expectStop(build, `${textInputFile}#/$defs/__proto__`, '"__proto__"');
    });

    it('stops at properties that is no object', () => {
      const build = () => inputEntry({ value: { type: 'object', properties: [] } });

      expectStop(build, propPlace('value', 'properties'), '"properties"');
    });

    it('names a key with / or ~ in the JSON Pointer of the place', () => {
      const build = () =>
        inputEntry({ value: { type: 'object', properties: { 'a/b~c': { format: 'date' } } } });

      expectStop(build, propPlace('value', 'properties', 'a~1b~0c'), '"format"');
    });
  });

  describe('the widget schema', () => {
    it.each([
      'anyOf',
      'oneOf',
      'not',
      'if',
      'then',
      'else',
      'dependentRequired',
      'dependentSchemas',
    ])('stops at a rule across keys at the top level: %s', (keyword) => {
      const build = buildTextInput(textInputSchema({ [keyword]: {} }));

      expectStop(build, `${textInputFile}#/${keyword}`, `"${keyword}"`);
    });

    it('accepts the keywords that a widget schema has at its top level', () => {
      const schema = {
        $schema: 'https://json-schema.org/draft/2020-12/schema',
        title: 'Text input',
        description: 'A text input.',
        $comment: 'Spec schema.',
        type: 'object',
        ...widgetSchema('textinput', 'input', { hint: { type: 'string' } }, { required: ['hint'] }),
        allOf: [{ $ref: '../core/common.schema.json#/$defs/baseWidget' }],
        patternProperties: { '^label\\.[^.]+$': { type: 'string' } },
        unevaluatedProperties: false,
      };
      const { catalog } = catalogOf([{ kind: 'input', types: ['textinput'] }], [schema]);

      expect(catalog['textinput']?.required).toEqual(['hint']);
    });

    it.each([
      ['a $ref beside allOf', { $ref: '#/$defs/rule' }, '/$ref', '"$ref"'],
      [
        'a keyword that the generator does not read',
        { minProperties: 1 },
        '/minProperties',
        '"minProperties"',
      ],
      ['a type that is not object', { type: 'array' }, '/type', '"object"'],
      [
        'an unevaluatedProperties that is not false',
        { unevaluatedProperties: {} },
        '/unevaluatedProperties',
        'false',
      ],
      [
        'a missing unevaluatedProperties',
        { unevaluatedProperties: undefined },
        '/unevaluatedProperties',
        'false',
      ],
      ['a required that names on', { required: ['kind', 'type', 'on'] }, '/required', '"on"'],
      [
        'a required that names defaultValue',
        { required: ['kind', 'type', 'defaultValue'] },
        '/required',
        '"defaultValue"',
      ],
      [
        'a patternProperties key that matches on',
        { patternProperties: { '^on$': { maxProperties: 1 } } },
        '/patternProperties/^on$',
        '"on"',
      ],
      [
        'a patternProperties key that requires a prop',
        { patternProperties: { '^props$': { required: ['hint'] } } },
        '/patternProperties/^props$',
        '"props"',
      ],
      [
        'a patternProperties key that limits a prop',
        { patternProperties: { '^props$': { properties: { size: { minimum: 5 } } } } },
        '/patternProperties/^props$',
        '"props"',
      ],
      [
        'a patternProperties key that matches a part of props',
        { patternProperties: { rops: { required: ['hint'] } } },
        '/patternProperties/rops',
        '"props"',
      ],
      [
        'a patternProperties key that matches defaultValue',
        { patternProperties: { '^default': { maxLength: 5 } } },
        '/patternProperties/^default',
        '"defaultValue"',
      ],
      [
        'a patternProperties key that matches children',
        { patternProperties: { '^children$': { maxItems: 5 } } },
        '/patternProperties/^children$',
        '"children"',
      ],
      [
        'a patternProperties key that is no regular expression',
        { patternProperties: { '^\\-$': {} } },
        '/patternProperties/^\\-$',
        'regular expression',
      ],
      [
        'a patternProperties that is no object',
        { patternProperties: [] },
        '/patternProperties',
        '"patternProperties"',
      ],
    ])('stops at the top level at %s', (_case, changes, pointer, cause) => {
      const $defs = { rule: { properties: { props: { required: ['hint'] } } } };
      const build = buildTextInput(textInputSchema({ $defs, ...changes }));

      expectStop(build, `${textInputFile}#${pointer}`, cause);
    });

    it.each([
      ['no top-level required', undefined],
      ['a top-level required without props', ['kind', 'type']],
      ['a top-level required that is no list', 'props'],
    ])('stops at a required prop with %s', (_case, required) => {
      const schema = widgetSchema('textinput', 'input', { hint: {} }, { required: ['hint'] });
      const build = buildTextInput({ ...schema, required });

      expectStop(build, `${propsPlace}/required`, '"props"');
    });

    it('stops at a top-level required that names props when no prop is required', () => {
      const build = buildTextInput(textInputSchema({ required: ['kind', 'type', 'props'] }));

      expectStop(build, `${textInputFile}#/required`, 'no prop');
    });

    describe('the allOf at the top level', () => {
      const baseWidgetReference = { $ref: '../core/common.schema.json#/$defs/baseWidget' };
      const baseReference = { $ref: '#/$defs/base' };
      const propsOf = (schema: SchemaFile) =>
        catalogOf([{ kind: 'input', types: ['textinput'] }], [schema]).catalog['textinput']?.props;

      it('accepts a $ref to a schema with no rule on the props, also behind a $ref or an allOf', () => {
        const schema = textInputSchema({
          allOf: [
            { ...baseWidgetReference, description: 'The keys of every widget.' },
            baseReference,
          ],
          $defs: {
            base: { $ref: '#/$defs/sized', allOf: [baseWidgetReference] },
            sized: { $defs: { unit: { type: 'string' } } },
          },
        });

        expect(propsOf(schema)).toEqual({ hint: { type: 'string' } });
      });

      it.each([
        ['an allOf that is no list', baseWidgetReference, '/allOf', '"allOf"'],
        ['a member that is no object', [true], '/allOf/0', 'member'],
        ['a member with no $ref', [{ description: 'No rule.' }], '/allOf/0', '"$ref" text'],
        [
          'a member with a $ref and a rule',
          [{ ...baseWidgetReference, required: ['props'] }],
          '/allOf/0',
          '"required"',
        ],
        [
          'a member with a rule across keys',
          [baseWidgetReference, { if: {}, then: {} }],
          '/allOf/1',
          '"if"',
        ],
      ])('stops at %s', (_case, allOf, pointer, cause) => {
        const build = buildTextInput(textInputSchema({ allOf }));

        expectStop(build, `${textInputFile}#${pointer}`, cause);
      });

      it.each([
        ['that is no object', { base: true }, '/$defs/base', 'target'],
        [
          'with a rule across keys',
          { base: { dependentRequired: {} } },
          '/$defs/base/dependentRequired',
          '"dependentRequired"',
        ],
        [
          'with props in properties',
          { base: { properties: { props: {} } } },
          '/$defs/base/properties/props',
          '"props"',
        ],
        [
          'with props in required',
          { base: { required: ['type', 'props'] } },
          '/$defs/base/required',
          '"props"',
        ],
        [
          'with on in properties',
          { base: { properties: { on: { propertyNames: { enum: ['load'] } } } } },
          '/$defs/base/properties/on',
          '"on"',
        ],
        [
          'with on in required',
          { base: { required: ['type', 'on'] } },
          '/$defs/base/required',
          '"on"',
        ],
        [
          'with defaultValue in properties',
          { base: { properties: { defaultValue: { maxLength: 5 } } } },
          '/$defs/base/properties/defaultValue',
          '"defaultValue"',
        ],
        [
          'with defaultValue in required',
          { base: { required: ['defaultValue'] } },
          '/$defs/base/required',
          '"defaultValue"',
        ],
        [
          'with children in properties',
          { base: { properties: { children: { maxItems: 5 } } } },
          '/$defs/base/properties/children',
          '"children"',
        ],
        [
          'with children in required',
          { base: { required: ['children'] } },
          '/$defs/base/required',
          '"children"',
        ],
        [
          'with a member of its allOf that is no $ref',
          { base: { allOf: [{ not: {} }] } },
          '/$defs/base/allOf/0',
          '"not"',
        ],
        [
          'behind the allOf of a target',
          { base: { allOf: [{ $ref: '#/$defs/inner' }] }, inner: { oneOf: [] } },
          '/$defs/inner/oneOf',
          '"oneOf"',
        ],
        [
          'behind the $ref of a target',
          { base: { $ref: '#/$defs/inner' }, inner: { else: {} } },
          '/$defs/inner/else',
          '"else"',
        ],
        [
          'with patternProperties',
          { base: { patternProperties: {} } },
          '/$defs/base/patternProperties',
          '"patternProperties"',
        ],
        [
          'with additionalProperties',
          { base: { additionalProperties: false } },
          '/$defs/base/additionalProperties',
          '"additionalProperties"',
        ],
        [
          'with propertyNames',
          { base: { propertyNames: {} } },
          '/$defs/base/propertyNames',
          '"propertyNames"',
        ],
        [
          'with unevaluatedProperties',
          { base: { unevaluatedProperties: false } },
          '/$defs/base/unevaluatedProperties',
          '"unevaluatedProperties"',
        ],
        [
          'with a type that is not object',
          { base: { type: 'string' } },
          '/$defs/base/type',
          '"object"',
        ],
      ])('stops at a target of allOf %s', (_case, $defs, pointer, cause) => {
        const build = buildTextInput(textInputSchema({ allOf: [baseReference], $defs }));

        expectStop(build, `${textInputFile}#${pointer}`, cause);
      });

      it('ends a cycle of targets, and checks each target of the cycle', () => {
        const cycle = { base: { allOf: [{ $ref: '#/$defs/other' }] }, other: baseReference };
        const brokenCycle = {
          ...cycle,
          other: { allOf: [baseReference, { $ref: '#/$defs/broken' }] },
          broken: { not: {} },
        };
        const build = buildTextInput(
          textInputSchema({ allOf: [baseReference], $defs: brokenCycle }),
        );

        expect(propsOf(textInputSchema({ allOf: [baseReference], $defs: cycle }))).toEqual({
          hint: { type: 'string' },
        });
        expectStop(build, `${textInputFile}#/$defs/broken/not`, '"not"');
      });
    });

    it('stops at a widget schema with no properties', () => {
      const build = buildTextInput({
        $id: `${baseId}${textInputFile}`,
        unevaluatedProperties: false,
      });

      expectStop(build, `${textInputFile}#/properties`, '"properties"');
    });

    it('stops when the kind of the schema file is missing or is not the kind of the widget list', () => {
      const missingKind = buildTextInput(textInputSchemaWithProperties({ kind: undefined }));
      const otherKind = buildTextInput(
        textInputSchemaWithProperties({ kind: { const: 'display' } }),
      );

      expectStop(missingKind, `${textInputFile}#`, '"properties.kind.const"');
      expectStop(otherKind, `${textInputFile}#`, '"properties.kind.const"');
    });

    it('stops when the type of the schema file is not the widget type', () => {
      const build = buildTextInput(textInputSchemaWithProperties({ type: { const: 'textInput' } }));

      expectStop(build, `${textInputFile}#`, '"properties.type.const"');
    });

    it('stops at a widget schema with no props object', () => {
      const build = buildTextInput(textInputSchemaWithProperties({ props: undefined }));

      expectStop(build, propsPlace, 'props object');
    });

    it.each([
      'allOf',
      'anyOf',
      'oneOf',
      'not',
      'if',
      'dependentSchemas',
      'propertyNames',
      'minProperties',
    ])('stops at the keyword %s in the props object', (keyword) => {
      const build = buildTextInput(textInputSchemaWithPropsObject({ [keyword]: {} }));

      expectStop(build, propsPlace, `"${keyword}"`);
    });

    describe('dependentRequired of the props object', () => {
      const props = { hint: { type: 'string' }, icon: { type: 'string' } };

      it.each([
        ['an array', ['icon'], '/dependentRequired', 'is not an object'],
        ['null', null, '/dependentRequired', 'is not an object'],
        ['a text', 'icon', '/dependentRequired', 'is not an object'],
        ['a key that is no prop', { label: ['hint'] }, '/dependentRequired/label', 'is not a prop'],
        [
          'a key that is no prop, with an empty list',
          { label: [] },
          '/dependentRequired/label',
          'is not a prop',
        ],
        [
          'a key that an object inherits',
          { toString: ['hint'] },
          '/dependentRequired/toString',
          'is not a prop',
        ],
        [
          'a key that is the state key of a prop',
          { 'hint.compact': ['icon'] },
          '/dependentRequired/hint.compact',
          'is not a prop',
        ],
        [
          'the key __proto__ written as an own key',
          JSON.parse('{ "__proto__": ["hint"] }'),
          '/dependentRequired/__proto__',
          'is not a prop',
        ],
        ['a list that is no array', { hint: 'icon' }, '/dependentRequired/hint', 'is not a list'],
        ['a list that is null', { hint: null }, '/dependentRequired/hint', 'is not a list'],
        [
          'a list item that is no text',
          { hint: ['icon', 5] },
          '/dependentRequired/hint/1',
          'is not a text',
        ],
        [
          'a list item that is no prop',
          { hint: ['icon', 'label'] },
          '/dependentRequired/hint/1',
          'is not a prop',
        ],
        [
          'a list item that an object inherits',
          { hint: ['constructor'] },
          '/dependentRequired/hint/0',
          'is not a prop',
        ],
        [
          'a list item that is the state key of a prop',
          { hint: ['icon.compact'] },
          '/dependentRequired/hint/0',
          'is not a prop',
        ],
        [
          'a list item __proto__',
          { hint: ['__proto__'] },
          '/dependentRequired/hint/0',
          'is not a prop',
        ],
      ])('stops at %s', (_case, dependentRequired, pointer, cause) => {
        const build = () => inputEntry(props, { dependentRequired });

        expectStop(build, `${propsPlace}${pointer}`, cause);
      });

      it.each([
        [
          'in an object shape of a prop',
          {
            value: {
              type: 'object',
              properties: { a: { type: 'string' }, b: { type: 'string' } },
              dependentRequired: { a: ['b'] },
            },
          },
          {},
          propPlace('value'),
        ],
        [
          'in a named shape',
          { tree: { $ref: '#/$defs/node' } },
          {
            node: {
              type: 'object',
              properties: { next: { $ref: '#/$defs/node' }, name: { type: 'string' } },
              dependentRequired: { next: ['name'] },
            },
          },
          `${textInputFile}#/$defs/node`,
        ],
      ])('stops at dependentRequired %s', (_case, shapeProps, $defs, place) => {
        const build = () => inputEntry(shapeProps, { $defs });

        expectStop(build, place, '"dependentRequired"');
      });

      it('stops at a top-level required that names props when only dependentRequired is set', () => {
        const schema = widgetSchema('textinput', 'input', props, {
          dependentRequired: { hint: ['icon'] },
        });
        const build = buildTextInput({ ...schema, required: ['kind', 'type', 'props'] });

        expectStop(build, `${textInputFile}#/required`, 'no prop');
      });
    });

    it('stops when the type of the props object is not object', () => {
      const build = buildTextInput(textInputSchemaWithPropsObject({ type: 'array' }));

      expectStop(build, propsPlace, '"object"');
    });

    it('stops when additionalProperties of the props object is not false', () => {
      const build = buildTextInput(textInputSchemaWithPropsObject({ additionalProperties: true }));

      expectStop(build, propsPlace, '"additionalProperties"');
    });

    it('stops when properties or patternProperties of the props object is no object', () => {
      const properties = buildTextInput(textInputSchemaWithPropsObject({ properties: [] }));
      const patternProperties = buildTextInput(
        textInputSchemaWithPropsObject({ patternProperties: [] }),
      );

      expectStop(properties, `${propsPlace}/properties`, '"properties"');
      expectStop(patternProperties, `${propsPlace}/patternProperties`, '"patternProperties"');
    });

    it('stops when a prop has no state key, or a state key has no prop', () => {
      const missingStateKey = buildTextInput(
        textInputSchemaWithPropsObject({ patternProperties: {} }),
      );
      const stateKeyWithoutProp = buildTextInput(
        textInputSchemaWithPropsObject({
          patternProperties: { '^hint\\.[^.]+$': { type: 'string' }, '^icon\\.[^.]+$': {} },
        }),
      );

      expectStop(missingStateKey, propsPlace, '"hint"');
      expectStop(stateKeyWithoutProp, propsPlace, '^icon\\.[^.]+$');
    });

    it('stops when required of the props object is no list of its props', () => {
      const unknownProp = buildTextInput(
        textInputSchemaWithPropsObject({ required: ['hint', 'icon'] }),
      );
      const noList = buildTextInput(textInputSchemaWithPropsObject({ required: 'hint' }));

      expectStop(unknownProp, propsPlace, '"required"');
      expectStop(noList, propsPlace, '"required"');
    });

    it('stops at a prop with a dot in its name, also when no other prop has the same start', () => {
      const build = () => inputEntry({ 'size.large': { type: 'number' } });

      expectStop(build, propPlace('size.large'), 'dot');
    });

    it('stops at a prop with a dot whose name the state key of another prop matches', () => {
      const build = buildTextInput(
        textInputSchemaWithPropsObject({
          properties: { a: { type: 'number' }, 'a.b': { type: 'string' } },
          patternProperties: {
            '^a\\.[^.]+$': { type: 'number' },
            '^a\\.b\\.[^.]+$': { type: 'string' },
          },
        }),
      );

      expectStop(build, `${propsPlace}/properties/a.b`, 'dot');
    });

    it('stops at a prop __proto__', () => {
      const props = JSON.parse('{ "__proto__": { "type": "number", "minimum": 5 } }');
      const build = () => inputEntry(props, { required: ['__proto__'] });

      expectStop(build, propPlace('__proto__'), '"__proto__"');
    });

    it.each([
      ['another type', { type: 'string' }, { type: 'number' }],
      [
        'no branch for a {{ }} text',
        { anyOf: [{ type: 'number' }, oneTemplateReference] },
        { type: 'number' },
      ],
      [
        'a branch for a {{ }} text that the prop does not have',
        { type: 'number' },
        { anyOf: [{ type: 'number' }, oneTemplateReference] },
      ],
      [
        'another widget schema',
        layoutWidgetReference,
        { $ref: '../widgets.schema.json#/$defs/formWidget' },
      ],
      [
        'another named shape with the same name',
        { $ref: '../core/common.schema.json#/$defs/node' },
        { $ref: '../ranges.schema.json#/$defs/node' },
      ],
      [
        'another description below the top of the schema',
        { type: 'array', items: { type: 'string', description: 'A name.' } },
        { type: 'array', items: { type: 'string' } },
      ],
      ['no value, and the prop has any value', {}, false],
      ['the form true, and the prop has the form {}', {}, true],
    ])('stops when the schema of a state key has %s', (_case, propSchema, stateSchema) => {
      const build = () =>
        inputEntry(
          { value: propSchema },
          { patternProperties: { '^value\\.[^.]+$': stateSchema } },
        );

      expectStop(build, `${propsPlace}/patternProperties/^value\\.[^.]+$`, '"value"');
    });

    it('stops at an on whose $ref leads back to itself', () => {
      const build = buildTextInput(
        textInputSchemaWithProperties({ on: { $ref: '#/properties/on' } }),
      );

      expectStop(build, `${textInputFile}#/properties/on`, 'itself');
    });

    it('stops at an on that is no object, or has no properties', () => {
      const noObject = buildTextInput(textInputSchemaWithProperties({ on: true }));
      const noProperties = buildTextInput(
        textInputSchemaWithProperties({ on: { type: 'object' } }),
      );

      expectStop(noObject, `${textInputFile}#/properties/on`, '`on`');
      expectStop(noProperties, `${textInputFile}#/properties/on/properties`, '`on`');
    });

    it('stops at a keyword beside the $ref of on, also in the middle of a chain of $ref', () => {
      const onReference = { $ref: '../core/common.schema.json#/$defs/on' };
      const closedOn = { ...onReference, propertyNames: { enum: ['load'] } };
      const schema = textInputSchemaWithProperties({ on: { $ref: '#/$defs/closedOn' } });
      const direct = buildTextInput(textInputSchemaWithProperties({ on: closedOn }));
      const behindAReference = buildTextInput({ ...schema, $defs: { closedOn } });

      expectStop(direct, `${textInputFile}#/properties/on`, '"propertyNames"');
      expectStop(behindAReference, `${textInputFile}#/$defs/closedOn`, '"propertyNames"');
    });

    describe('the object `on`', () => {
      const textSchema = { type: 'string' };
      const onObject = {
        type: 'object',
        description: 'The events.',
        properties: { load: { ...textSchema, description: 'Sent one time.' }, blur: textSchema },
        patternProperties: {
          '^load\\.[^.]+$': textSchema,
          '^blur\\.[^.]+$': { ...textSchema, description: 'In a state.' },
        },
        additionalProperties: false,
      };
      const buildWith = (changes: { readonly [keyword: string]: unknown }) =>
        buildTextInput(textInputSchemaWithProperties({ on: { ...onObject, ...changes } }));

      it('accepts events with a text value, their state keys and annotations', () => {
        expect(buildWith({})).not.toThrow();
      });

      it('accepts an event with no state key when the widget does not send it', () => {
        // A text input sends no click, so its entry has no click.
        const properties = { ...onObject.properties, click: textSchema };

        expect(buildWith({ properties })).not.toThrow();
      });

      it.each([
        ['no patternProperties', { patternProperties: undefined }, '"load"'],
        [
          'no state key for one event of the entry',
          { patternProperties: { '^load\\.[^.]+$': textSchema } },
          '"blur"',
        ],
      ])('stops at an event of the entry with no state key: %s', (_case, changes, cause) => {
        expectStop(buildWith(changes), `${textInputFile}#/properties/on`, cause);
      });

      it('stops at an event with no state key in an on of another file, and names the widget type', () => {
        const onWithoutAStateKey = {
          type: 'object',
          properties: { load: textSchema, change: textSchema },
          patternProperties: { '^load\\.[^.]+$': textSchema },
          additionalProperties: false,
        };
        const common = {
          ...commonSchema,
          $defs: { ...(commonSchema['$defs'] as object), on: onWithoutAStateKey },
        };
        const build = () =>
          catalogOf(
            [{ kind: 'input', types: ['textinput'] }],
            [widgetSchema('textinput', 'input', {}), common],
          );

        expect(build).toThrow(
          'core/common.schema.json#/$defs/on: "patternProperties" of `on` has no state key for the ' +
            'event "change" of the widget type "textinput". The catalog cannot express an event ' +
            'with no state key, because each event of an entry is also valid with a state ' +
            'suffix ("change.<state>").',
        );
      });

      it.each([
        ['a required event', { required: ['load'] }, '/required', '"required"'],
        ['a largest number of events', { maxProperties: 1 }, '/maxProperties', '"maxProperties"'],
        ['a rule on the names', { propertyNames: {} }, '/propertyNames', '"propertyNames"'],
        ['a rule across events', { not: { required: ['blur'] } }, '/not', '"not"'],
        ['a type that is not object', { type: ['object', 'null'] }, '/type', '"object"'],
        [
          'no additionalProperties',
          { additionalProperties: undefined },
          '',
          'additionalProperties',
        ],
        ['other events', { additionalProperties: textSchema }, '', 'additionalProperties'],
        [
          'an event that is not allowed',
          { properties: { load: textSchema, blur: false } },
          '/properties/blur',
          'is not a text',
        ],
        [
          'an event with another rule',
          { properties: { load: { ...textSchema, maxLength: 3 }, blur: textSchema } },
          '/properties/load',
          'is not a text',
        ],
        [
          'a state key that is not allowed',
          { patternProperties: { '^load\\.[^.]+$': false } },
          '/patternProperties/^load\\.[^.]+$',
          'is not a text',
        ],
        [
          'a patternProperties key that matches the name of an event',
          { patternProperties: { '^blur$': textSchema } },
          '/patternProperties/^blur$',
          'state key',
        ],
        [
          'a patternProperties that is no object',
          { patternProperties: [] },
          '/patternProperties',
          '"patternProperties"',
        ],
      ])('stops at %s', (_case, changes, pointer, cause) => {
        expectStop(buildWith(changes), `${textInputFile}#/properties/on${pointer}`, cause);
      });
    });

    it('stops at a widget type that is in two widget lists', () => {
      const build = () =>
        catalogOf(
          [
            { kind: 'input', types: ['textinput'] },
            { kind: 'display', types: ['textinput'] },
          ],
          [widgetSchema('textinput', 'input', {})],
        );

      expect(build).toThrow('The widget type "textinput" is in more than one widget list.');
    });

    it('stops when the schema file of a widget type does not exist', () => {
      const build = () =>
        catalogOf(
          [{ kind: 'input', types: ['textinput', 'mapPicker'] }],
          [widgetSchema('textinput', 'input', {})],
        );

      expect(build).toThrow(
        'The schema file components/mappicker.schema.json of the widget type "mapPicker" does not exist.',
      );
    });

    it('stops when the table of the events of some types names a type that does not exist', () => {
      const build = () =>
        catalogOf(
          [{ kind: 'input', types: ['textinput'] }],
          [widgetSchema('textinput', 'input', {})],
          guiEventTables,
        );

      expect(build).toThrow(
        'The table of the events that only some types send names "dropdown" for "filter", but ' +
          '"dropdown" is no widget type.',
      );
    });

    it('stops at an event that no table names, and not at one that only other types send', () => {
      const buildWithEvent = (eventName: string) => {
        const on = {
          type: 'object',
          properties: { [eventName]: { type: 'string' } },
          additionalProperties: false,
        };
        return buildTextInput(textInputSchemaWithProperties({ on }));
      };

      expectStop(buildWithEvent('rowClick'), `${textInputFile}#/properties/on`, '"rowClick"');
      expect(buildWithEvent('click')).not.toThrow();
      expect(buildWithEvent('filter')).not.toThrow();
    });
  });

  describe('the first value of an input', () => {
    const defaultValuePlace = `${textInputFile}#/properties/defaultValue`;

    it('stops at an input with no defaultValue', () => {
      const build = buildTextInput(textInputSchemaWithProperties({ defaultValue: undefined }));

      expectStop(build, defaultValuePlace, 'has no "defaultValue"');
    });

    it.each(['layout', 'display', 'action'] as const)(
      'stops at a defaultValue of a widget of the kind %s',
      (kind) => {
        const build = () => entryOf(kind, 'widget', {}, { defaultValue: { type: 'string' } });

        expectStop(build, 'components/widget.schema.json#/properties/defaultValue', `"${kind}"`);
      },
    );

    it.each([
      [
        'at the top level',
        { anyOf: [{ type: 'number' }, oneTemplateReference] },
        `${defaultValuePlace}/anyOf/1`,
      ],
      ['alone', oneTemplateReference, defaultValuePlace],
      ['behind a $ref', { $ref: '#/$defs/amount' }, `${textInputFile}#/$defs/amount/anyOf/1`],
      [
        'in a list',
        { type: 'array', items: { anyOf: [{ type: 'number' }, oneTemplateReference] } },
        `${defaultValuePlace}/items/anyOf/1`,
      ],
    ])('stops at a branch for a {{ }} text in a defaultValue: %s', (_case, defaultValue, place) => {
      const amount = { anyOf: [{ type: 'number' }, oneTemplateReference] };
      const build = () => inputEntry({}, { defaultValue, $defs: { amount } });

      expectStop(build, place, '{{ }}');
    });

    it.each([
      ['a widget schema', layoutWidgetReference, 'widget schema'],
      ['a format', { type: 'string', format: 'date' }, '"format"'],
      ['a keyword that a shape does not have', { type: 'array', contains: {} }, '"contains"'],
      ['a schema that is no object and not true', false, 'cannot express'],
    ])('stops at %s in a defaultValue', (_case, defaultValue, cause) => {
      const build = () => inputEntry({}, { defaultValue });

      expectStop(build, defaultValuePlace, cause);
    });

    it('stops at the word URL in the description of a defaultValue, which no table can name', () => {
      const defaultValue = { type: 'string', description: 'The URL of a photo.' };

      expect(() => inputEntry({}, { defaultValue })).toThrow(
        `${defaultValuePlace}/description: this description of "defaultValue" of the widget type ` +
          '"textinput" has the word "URL". The tables of the addresses in ' +
          'tools/catalog/address-props.ts name props only, so a first value that is an address ' +
          'needs a change of the generator.',
      );
    });

    it.each([
      [
        'a description behind a $ref',
        { type: 'array', items: { $ref: '#/$defs/address' } },
        `${textInputFile}#/$defs/address/description`,
        '"URI"',
      ],
      [
        'the name of a key',
        { type: 'array', items: { type: 'object', properties: { photo: { type: 'string' } } } },
        `${defaultValuePlace}/items/properties/photo`,
        '"photo"',
      ],
    ])('stops at an address inside a defaultValue: %s', (_case, defaultValue, place, cause) => {
      const address = { type: 'string', description: 'A URI.' };
      const build = () => inputEntry({}, { defaultValue, $defs: { address } });

      expectStop(build, place, cause);
    });

    it('stops at a named shape of a defaultValue with the name of another named shape of a prop', () => {
      const build = () =>
        inputEntry(
          { tree: { $ref: '../core/common.schema.json#/$defs/node' } },
          { defaultValue: { $ref: '../ranges.schema.json#/$defs/node' } },
        );

      expectStop(build, 'ranges.schema.json#/$defs/node', '"node"');
    });
  });

  describe('the children of a layout', () => {
    const childrenPlace = 'components/splitview.schema.json#/properties/children';
    const anyChildren = { type: 'array', items: anyWidgetReference };
    const buildLayout = (children: unknown, widgetType = 'splitView') => {
      return () => entryOf('layout', widgetType, {}, { children });
    };

    it('stops at a layout with no children', () => {
      const schema = widgetSchema('splitView', 'layout', {});
      const properties = { ...(schema['properties'] as object), children: undefined };
      const build = () =>
        catalogOf([{ kind: 'layout', types: ['splitView'] }], [{ ...schema, properties }]);

      expectStop(build, childrenPlace, 'has no "children"');
    });

    it.each(['input', 'display', 'action'] as const)(
      'stops at the children of a widget of the kind %s',
      (kind) => {
        const build = () => entryOf(kind, 'widget', {}, { children: anyChildren });

        expectStop(build, 'components/widget.schema.json#/properties/children', `"${kind}"`);
      },
    );

    it('stops at children that is no object', () => {
      expectStop(buildLayout(true), childrenPlace, 'is not an object');
    });

    it.each([
      ['uniqueItems', true],
      ['contains', {}],
      ['minContains', 1],
      ['maxContains', 2],
      ['unevaluatedItems', false],
      ['anyOf', []],
      ['allOf', []],
      ['not', {}],
      ['$ref', '#/$defs/children'],
    ])('stops at the keyword %s of children', (keyword, value) => {
      const build = buildLayout({ ...anyChildren, [keyword]: value });

      expectStop(build, `${childrenPlace}/${keyword}`, `"${keyword}"`);
    });

    it.each([
      ['no type', { items: anyWidgetReference }],
      ['another type', { ...anyChildren, type: 'object' }],
      ['a list of types', { ...anyChildren, type: ['array', 'null'] }],
    ])('stops at children with %s', (_case, children) => {
      expectStop(buildLayout(children), `${childrenPlace}/type`, '"array"');
    });

    it.each([
      ['no items', { type: 'array' }],
      ['any value as an item', { type: 'array', items: true }],
      ['a list of items', { type: 'array', items: [anyWidgetReference] }],
      ['an item with a rule of its own', { type: 'array', items: { type: 'object' } }],
      ['only a layout as an item', { type: 'array', items: layoutWidgetReference }],
      [
        'another definition as an item',
        { type: 'array', items: { $ref: '../widgets.schema.json#/$defs/widgetLabel' } },
      ],
    ])('stops at children with %s', (_case, children) => {
      expectStop(buildLayout(children), `${childrenPlace}/items`, 'any widget');
    });

    it('stops at a keyword beside the reference to any widget', () => {
      const build = buildLayout({
        type: 'array',
        items: { ...anyWidgetReference, required: ['uid'] },
      });

      expectStop(build, `${childrenPlace}/items`, '"required"');
    });

    it.each([
      ['minItems', -1],
      ['minItems', '2'],
      ['maxItems', 1.5],
      ['maxItems', null],
    ])('stops at a value of "%s" of the wrong type: %j', (keyword, value) => {
      const build = buildLayout({ ...anyChildren, [keyword]: value });

      expectStop(build, childrenPlace, `the value of "${keyword}"`);
    });

    describe('prefixItems', () => {
      const notASidebar = {
        not: { properties: { type: { const: 'sidebar' } }, required: ['type'] },
      };

      it('stops at the prefixItems of sidebar in the schema of another layout', () => {
        const build = buildLayout({ ...anyChildren, prefixItems: [notASidebar] });

        expectStop(build, `${childrenPlace}/prefixItems`, '"prefixItems"');
      });

      it.each([
        ['a rule for the second child', [notASidebar, notASidebar]],
        [
          'another widget type',
          [{ not: { properties: { type: { const: 'grid' } }, required: ['type'] } }],
        ],
        ['another keyword', [{ ...notASidebar, required: ['uid'] }]],
        ['no rule', []],
      ])('stops at a prefixItems of sidebar with %s', (_case, prefixItems) => {
        const build = buildLayout({ ...anyChildren, prefixItems }, 'sidebar');

        expectStop(
          build,
          'components/sidebar.schema.json#/properties/children/prefixItems',
          '"prefixItems"',
        );
      });
    });
  });

  describe('the date with a time of an input', () => {
    const buildWith = (kind: 'input' | 'display', widgetType: string, table: DateTimeTable) => {
      return () =>
        catalogOf(
          [{ kind, types: [widgetType] }],
          [widgetSchema(widgetType, kind, {})],
          undefined,
          undefined,
          table,
        );
    };

    it('gives the key of the table to the entry of the input, and to no other entry', () => {
      const { catalog } = buildWith('input', 'dateTimeInput', { dateTimeInput: 'value' })();
      const { catalog: withNoTable } = buildWith('input', 'textinput', {})();

      expect(catalog['dateTimeInput']?.dateTime).toBe('value');
      expect(withNoTable['textinput']).not.toHaveProperty('dateTime');
    });

    it.each(['dateTimeInput', 'weekDateTimePicker', 'datetime'])(
      'stops at the input %s that the table does not name',
      (widgetType) => {
        expect(buildWith('input', widgetType, {})).toThrow(
          `The name of the input "${widgetType}" says that its value is a date with a time, but ` +
            'the table in tools/catalog/date-time-inputs.ts does not name it. Add it to the table.',
        );
      },
    );

    it('accepts a widget with such a name that is no input', () => {
      expect(buildWith('display', 'dateTimeLabel', {})).not.toThrow();
    });

    it('stops when the table names a type that does not exist or that is no input', () => {
      const message = 'The table of the date-time inputs names "clock", which is no input.';

      expect(buildWith('input', 'textinput', { clock: 'value' })).toThrow(message);
      expect(buildWith('display', 'clock', { clock: 'value' })).toThrow(message);
    });
  });

  describe('the secret value of an input', () => {
    const buildWith = (kind: 'input' | 'display', widgetType: string, types: readonly string[]) => {
      return () =>
        catalogOf(
          [{ kind, types: [widgetType] }],
          [widgetSchema(widgetType, kind, {})],
          undefined,
          undefined,
          undefined,
          types,
        );
    };

    it('is in the entry of an input of the list, and in no other entry', () => {
      const { catalog } = buildWith('input', 'password', ['password'])();
      const { catalog: withNoList } = buildWith('input', 'textinput', [])();

      expect(catalog['password']?.sensitive).toBe(true);
      expect(withNoList['textinput']).not.toHaveProperty('sensitive');
    });

    it.each([
      'newPassword',
      'passcodeInput',
      'passwordinput',
      'secretKey',
      'otp',
      'otpinput',
      'smsotp',
      'smsOtpInput',
      'emailOTPInput',
    ])('stops at the input %s that the list does not name', (widgetType) => {
      expect(buildWith('input', widgetType, [])).toThrow(
        `The name of the input "${widgetType}" says that its value is secret, but the list in ` +
          'tools/catalog/sensitive-inputs.ts does not name it. Add it to the list. When its ' +
          'value is not secret, change the words of this check.',
      );
    });

    it.each([
      'hotpink',
      'footprint',
      'timeSlotPicker',
      'robotPicker',
      'laptop',
      'optionlist',
      'desktop',
    ])('accepts the input %s, because the letters "otp" are no word there', (widgetType) => {
      expect(buildWith('input', widgetType, [])).not.toThrow();
    });

    it('accepts a widget with such a name that is no input', () => {
      expect(buildWith('display', 'passwordRules', [])).not.toThrow();
    });

    it('stops when the list names a type that does not exist or that is no input', () => {
      const message = 'The list of the secret inputs names "pin", which is no input.';

      expect(buildWith('input', 'textinput', ['pin'])).toThrow(message);
      expect(buildWith('display', 'pin', ['pin'])).toThrow(message);
    });
  });

  describe('the address of an image', () => {
    const localizableReference = { $ref: '../core/common.schema.json#/$defs/localizable' };
    const buildWith = (
      props: { readonly [name: string]: unknown },
      addressTables: AddressTables = { images: {}, links: {}, others: {} },
      $defs: { readonly [name: string]: unknown } = {},
    ) => {
      return () =>
        catalogOf(
          [{ kind: 'input', types: ['textinput'] }],
          [widgetSchema('textinput', 'input', props, { $defs })],
          undefined,
          addressTables,
        );
    };

    it('stops when a table names a widget type that does not exist', () => {
      const props = { hint: { type: 'string' } };
      const inTheImages = buildWith(props, { images: { image: ['src'] }, links: {}, others: {} });
      const inTheLinks = buildWith(props, { images: {}, links: { link: ['href'] }, others: {} });
      const inTheOthers = buildWith(props, { images: {}, links: {}, others: { video: ['src'] } });

      expect(inTheImages).toThrow(
        'The table of the image addresses names "image", which is no widget type.',
      );
      expect(inTheLinks).toThrow(
        'The table of the link addresses names "link", which is no widget type.',
      );
      expect(inTheOthers).toThrow(
        'The table of the other addresses names "video", which is no widget type.',
      );
    });

    it.each(['icon', 'toString'])(
      'stops when a table names a prop that does not exist: %s',
      (name) => {
        const props = { hint: { type: 'string' } };
        const names = { textinput: [name] };
        const inTheImages = buildWith(props, { images: names, links: {}, others: {} });
        const inTheLinks = buildWith(props, { images: {}, links: names, others: {} });
        const inTheOthers = buildWith(props, { images: {}, links: {}, others: names });

        expectStop(inTheImages, `${propsPlace}/properties`, `image addresses names "${name}"`);
        expectStop(inTheLinks, `${propsPlace}/properties`, `link addresses names "${name}"`);
        expectStop(inTheOthers, `${propsPlace}/properties`, `other addresses names "${name}"`);
      },
    );

    it.each([
      ['a number', { type: 'number' }],
      ['a list of types with no text', { type: ['number', 'null'] }],
      ['a list of texts', { type: 'array', items: { type: 'string' } }],
      ['an object with a text', { type: 'object', properties: { src: { type: 'string' } } }],
      ['an enum with no text', { enum: [1, null] }],
      ['a const that is no text', { const: true }],
      ['an anyOf with no text', { anyOf: [{ type: 'number' }, { type: 'null' }] }],
      ['a text type beside an anyOf with no text', { type: 'string', anyOf: [{ type: 'null' }] }],
      ['a named shape', { $ref: '#/$defs/node' }],
      ['any value', {}],
      ['an enum of texts with no type', { enum: ['/img/logo.png'] }],
      ['a const text with no type', { const: '/img/logo.png' }],
      ['an anyOf with a text', { anyOf: [{ type: 'null' }, { type: 'string' }] }],
      ['a text type beside an anyOf with a text', { type: 'string', anyOf: [{ type: 'string' }] }],
      ['a translation', localizableReference],
      [
        'a translation with a branch for a {{ }} text',
        { anyOf: [localizableReference, oneTemplateReference] },
      ],
      ['a text or a list', { type: ['string', 'array'] }],
      ['a text or an object', { type: ['object', 'string'] }],
    ])('stops at a prop of the table of the image addresses that is %s', (_case, photo) => {
      const node = { type: 'object', properties: { next: { $ref: '#/$defs/node' } } };
      const build = buildWith(
        { photo },
        { images: { textinput: ['photo'] }, links: {}, others: {} },
        { node },
      );

      expectStop(build, propPlace('photo'), 'text');
    });

    it('says in the message of that stop which schema the prop needs', () => {
      const build = buildWith(
        { photo: localizableReference },
        { images: { textinput: ['photo'] }, links: {}, others: {} },
      );

      expect(build).toThrow(
        `${propPlace('photo')}: a table of the addresses names this prop, but its shape is ` +
          'not a plain text, so the catalog cannot mark it. Give the prop the type "string", or a ' +
          'list of types with "string" and with no "array" and no "object", and no union such as a ' +
          'translation. The mark of an address inside a union, a list or an object needs a change ' +
          'of the generator.',
      );
    });

    const text = { type: 'string' };
    const urlText = { type: 'string', description: 'The URL of a photo.' };
    it.each([
      ['of the prop', urlText, propPlace('photo')],
      ['in lower case', { ...text, description: 'A url.' }, propPlace('photo')],
      ['in the plural', { ...text, description: 'One of the URLs.' }, propPlace('photo')],
      [
        'with an apostrophe',
        { ...text, description: "The photo's URL's text." },
        propPlace('photo'),
      ],
      [
        'beside a $ref',
        { $ref: '#/$defs/plainText', description: 'The URL of a photo.' },
        propPlace('photo'),
      ],
      ['behind a $ref', { $ref: '#/$defs/urlText' }, `${textInputFile}#/$defs/urlText`],
      ['of an item', { type: 'array', items: urlText }, propPlace('photo', 'items')],
      [
        'of a key of an object in a list',
        { type: 'array', items: { type: 'object', properties: { src: urlText } } },
        propPlace('photo', 'items', 'properties', 'src'),
      ],
      [
        'of the other keys of an object',
        { type: 'object', additionalProperties: urlText },
        propPlace('photo', 'additionalProperties'),
      ],
      [
        'of a member of anyOf',
        { anyOf: [{ type: 'null' }, urlText] },
        propPlace('photo', 'anyOf', '1'),
      ],
      [
        'of a member of oneOf',
        { oneOf: [{ type: 'null' }, urlText] },
        propPlace('photo', 'oneOf', '1'),
      ],
      [
        'in a shape that contains itself',
        { $ref: '#/$defs/album' },
        `${textInputFile}#/$defs/album/properties/cover`,
      ],
    ])(
      'stops at the word URL in the description of a prop that no table names: %s',
      (_case, photo, place) => {
        const album = {
          type: 'object',
          properties: {
            albums: { type: 'array', items: { $ref: '#/$defs/album' } },
            cover: urlText,
          },
        };
        const build = buildWith({ photo }, undefined, { plainText: text, urlText, album });

        expectStop(build, `${place}/description`, '"photo"');
      },
    );

    it.each(['The URI of a photo.', 'A uri.', 'One of the URIs.'])(
      'stops at the word URI in the description of a prop that no table names: %s',
      (description) => {
        const build = buildWith({ hint: { ...text, description } });

        expectStop(build, `${propPlace('hint')}/description`, 'has the word "URI"');
      },
    );

    it.each([
      ['src', 'src'],
      ['url', 'url'],
      ['uri', 'uri'],
      ['href', 'href'],
      ['image', 'image'],
      ['photo', 'photo'],
      ['picture', 'picture'],
      ['avatar', 'avatar'],
      ['logo', 'logo'],
      ['poster', 'poster'],
      ['photos', 'photos'],
      ['backgroundImage', 'image'],
      ['posterOfTheVideo', 'poster'],
      ['profileURL', 'url'],
      ['profileURLs', 'urls'],
      ['URLText', 'url'],
      ['cover_picture', 'picture'],
      ['cover-Logo', 'logo'],
      ['src2', 'src'],
    ])('stops at the prop name %s, which has the word %s, when no table names it', (name, word) => {
      const build = buildWith({ [name]: text });
      const buildWithTheTable = buildWith(
        { [name]: text },
        { images: {}, links: {}, others: { textinput: [name] } },
      );

      expectStop(build, propPlace(name), `the name of the prop "${name}"`);
      expectStop(build, propPlace(name), `has the word "${word}"`);
      expect(buildWithTheTable).not.toThrow();
    });

    it.each([
      [
        'of an object in a list',
        { type: 'array', items: { type: 'object', properties: { label: text, photo: text } } },
        propPlace('hint', 'items', 'properties', 'photo'),
      ],
      [
        'of an object behind a $ref',
        { $ref: '#/$defs/person' },
        `${textInputFile}#/$defs/person/properties/photo`,
      ],
      [
        'of an object in a member of anyOf',
        { anyOf: [text, { type: 'object', properties: { photo: text } }] },
        propPlace('hint', 'anyOf', '1', 'properties', 'photo'),
      ],
    ])('stops at the word photo in the name of a key %s', (_case, hint, place) => {
      const person = { type: 'object', properties: { photo: text } };
      const build = buildWith({ hint }, undefined, { person });

      expectStop(
        build,
        place,
        'the key "photo" inside the prop "hint" of the widget type "textinput" has the word "photo"',
      );
    });

    it('says in the message of a stop for a name to add the prop to one of the tables', () => {
      expect(buildWith({ coverPhoto: text })).toThrow(
        `${propPlace('coverPhoto')}: the name of the prop "coverPhoto" of the widget type ` +
          '"textinput" has the word "photo", but no table of the addresses names the prop. Add ' +
          'the prop to one of the tables in tools/catalog/address-props.ts: "images" for the ' +
          'address of an image, "links" for an address that a click opens, and "others".',
      );
    });

    it('says in the message of that stop to add the prop to one of the tables', () => {
      expect(buildWith({ photo: urlText })).toThrow(
        `${propPlace('photo')}/description: this description of the prop "photo" of the widget ` +
          'type "textinput" has the word "URL", but no table of the addresses names the prop. Add ' +
          'the prop to one of the tables in tools/catalog/address-props.ts: "images" for the ' +
          'address of an image, "links" for an address that a click opens, and "others".',
      );
    });

    it('stops at the word URL when a table names only a prop of another widget type with the same name', () => {
      const build = () =>
        catalogOf(
          [{ kind: 'input', types: ['textinput', 'dropdown'] }],
          [
            widgetSchema('textinput', 'input', { photo: text }),
            widgetSchema('dropdown', 'input', { photo: urlText }),
          ],
          undefined,
          { images: { textinput: ['photo'] }, links: {}, others: {} },
        );

      expectStop(
        build,
        'components/dropdown.schema.json#/properties/props/properties/photo/description',
        '"dropdown"',
      );
    });
  });

  describe('the format of the module', () => {
    it('stops at a catalog with the key __proto__', () => {
      const catalog = JSON.parse(
        '{ "textinput": { "kind": "input", "events": [], "props": { "__proto__": {} } } }',
      );
      const build = () => renderCatalogModule({ catalog, sourceNames: new WeakMap() });

      expect(build).toThrow('"__proto__"');
    });

    it('stops at a catalog with the key __proto__ in dependentRequired', () => {
      const catalog = JSON.parse(
        '{ "card": { "kind": "layout", "events": [], "props": { "title": {} }, ' +
          '"dependentRequired": { "__proto__": ["title"] } } }',
      );
      const build = () => renderCatalogModule({ catalog, sourceNames: new WeakMap() });

      expect(build).toThrow('"__proto__"');
    });

    it('stops when prettier finds no config for the module', async () => {
      // Prettier also searches each folder above the file, so the file is directly below the root.
      const filePath = join(parse(tmpdir()).root, 'module-without-a-prettier-config.ts');

      await expect(formatModule('export const value = 1;\n', filePath)).rejects.toThrow(
        `Prettier finds no config for ${filePath}.`,
      );
    });
  });
});

/** A closed object that requires one key. */
function closedObject(requiredKey: string): { readonly [keyword: string]: unknown } {
  return {
    type: 'object',
    properties: { [requiredKey]: { type: 'string' } },
    required: [requiredKey],
    additionalProperties: false,
  };
}
