import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { Script } from 'node:vm';
import type { AppCatalogEntry, AppPropShape } from '@golemui/apps';
import {
  flattenDiagnosticMessageText,
  ModuleKind,
  ScriptTarget,
  transpileModule,
} from 'typescript';
import { describe, expect, it } from 'vitest';
import type { BuiltCatalog, WidgetList } from '../../../tools/catalog/build-catalog';
import {
  catalogModuleFile,
  generateCatalogModule,
} from '../../../tools/catalog/generate-catalog-module';
import {
  findSharedShapes,
  renderCatalogModule,
  unavailableNames,
} from '../../../tools/catalog/render-catalog-module';
import { eventsOfWidgetType, guiEventTables } from '../../../tools/catalog/widget-events';
import {
  anyWidgetReference,
  catalogOf,
  entryOf,
  inputEntry,
  oneTemplateReference,
  type SchemaFile,
  widgetSchema,
} from './generate-catalog.spec.utils';

const repositoryRoot = join(__dirname, '../../../../../..');

/** A closed object that requires one key. */
function closedObject(requiredKey: string): { readonly [keyword: string]: unknown } {
  return {
    type: 'object',
    properties: { [requiredKey]: { type: 'string' } },
    required: [requiredKey],
    additionalProperties: false,
  };
}

/** The schema file of a text input with this props object. */
function textInputWithPropsObject(props: { readonly [keyword: string]: unknown }): SchemaFile {
  const schema = widgetSchema('textinput', 'input', {});
  return { ...schema, properties: { ...(schema['properties'] as object), props } };
}

/**
 * Removes the types of a TypeScript module text, so that `node:vm` can run it. It stops at a
 * syntax error, because the compiler repairs such an error and still gives a text.
 */
function withoutTypes(moduleText: string): string {
  const transpiled = transpileModule(moduleText, {
    compilerOptions: { module: ModuleKind.ESNext, target: ScriptTarget.ES2022 },
    reportDiagnostics: true,
  });
  const syntaxErrors = (transpiled.diagnostics ?? []).map((diagnostic) =>
    flattenDiagnosticMessageText(diagnostic.messageText, ' '),
  );
  if (syntaxErrors.length > 0) {
    throw new Error(`The module text has a syntax error: ${syntaxErrors.join(' ')}`);
  }
  return transpiled.outputText;
}

/** The words that code in strict mode does not allow as the name of a constant. */
const reservedWords = [
  'arguments',
  'await',
  'break',
  'case',
  'catch',
  'class',
  'const',
  'continue',
  'debugger',
  'default',
  'delete',
  'do',
  'else',
  'enum',
  'eval',
  'export',
  'extends',
  'false',
  'finally',
  'for',
  'function',
  'if',
  'implements',
  'import',
  'in',
  'instanceof',
  'interface',
  'let',
  'new',
  'null',
  'package',
  'private',
  'protected',
  'public',
  'return',
  'static',
  'super',
  'switch',
  'this',
  'throw',
  'true',
  'try',
  'typeof',
  'var',
  'void',
  'while',
  'with',
  'yield',
];

/** The names that the generated module imports or declares. */
const namesOfTheModule = ['guiCatalog', 'AppCatalogEntry', 'AppPropShape', 'GolemWidget'];

/** True when code in strict mode, also in an async function, accepts a constant with this name. */
function isAllowedAsConstantName(word: string): boolean {
  try {
    new Script(`'use strict'; async function check() { const ${word} = 1; }`);
  } catch {
    return false;
  }
  return true;
}

/** A shape with more characters than a module constant needs. */
function largeShape(key: string): AppPropShape {
  return {
    type: 'object',
    properties: { [key]: { type: 'string', minLength: 1, maxLength: 200 } },
    required: [key],
    additionalProperties: false,
  };
}

/** A display entry with these props, for a catalog that a spec writes without schema files. */
function displayEntry(props?: { readonly [name: string]: AppPropShape }): AppCatalogEntry {
  return { kind: 'display', events: [], ...(props === undefined ? {} : { props }) };
}

/** The names of the module constants of a catalog that a spec writes, with source names. */
function constantNamesOf(
  catalog: { readonly [widgetType: string]: AppCatalogEntry },
  sourceNames: readonly (readonly [AppPropShape, string])[] = [],
): string[] {
  const built: BuiltCatalog = { catalog, sourceNames: new WeakMap(sourceNames) };
  return findSharedShapes(built).map((shared) => shared.name);
}

describe('the generator of the widget catalog', () => {
  describe('the shape of a prop', () => {
    it('replaces each $ref by its target, in the same file and in another file', () => {
      const entry = inputEntry(
        { start: { $ref: '#/$defs/startProp' } },
        { $defs: { startProp: { $ref: '../ranges.schema.json#/$defs/isoTime' } } },
      );

      expect(entry.props).toEqual({ start: { type: 'string', pattern: '^[0-9]{2}:[0-9]{2}$' } });
    });

    it('finds a $ref target in a list, behind an escaped key and behind a percent-encoded key', () => {
      const entry = inputEntry(
        {
          firstOfList: { $ref: '#/$defs/choices/anyOf/0' },
          inList: { $ref: '#/$defs/choices/anyOf/1' },
          escaped: { $ref: '#/$defs/a~1b~0c' },
          encoded: { $ref: '#/$defs/my%20item' },
        },
        {
          $defs: {
            choices: { anyOf: [{ type: 'string' }, { type: 'number' }] },
            'a/b~c': { type: 'boolean' },
            'my item': { type: 'null' },
          },
        },
      );

      expect(entry.props).toEqual({
        firstOfList: { type: 'string' },
        inList: { type: 'number' },
        escaped: { type: 'boolean' },
        encoded: { type: 'null' },
      });
    });

    it('turns a shape that contains itself into a named shape of the entry', () => {
      const menuItem = {
        type: 'object',
        properties: {
          label: { type: 'string' },
          items: { type: 'array', items: { $ref: '#/$defs/menuItem' } },
        },
        required: ['label'],
      };
      const itemsProp = {
        anyOf: [{ type: 'array', items: { $ref: '#/$defs/menuItem' } }, oneTemplateReference],
      };
      const entry = entryOf(
        'action',
        'menu',
        { items: { $ref: '#/$defs/itemsProp' } },
        { $defs: { menuItem, itemsProp } },
      );

      expect(entry.props).toEqual({
        items: { type: 'array', items: { $ref: '#/$defs/menuItem' } },
      });
      expect(entry.$defs).toEqual({
        menuItem: {
          type: 'object',
          properties: {
            label: { type: 'string' },
            items: { type: 'array', items: { $ref: '#/$defs/menuItem' } },
          },
          required: ['label'],
        },
      });
    });

    it('turns two shapes that contain each other into one named shape', () => {
      const entry = inputEntry(
        { tree: { $ref: '#/$defs/tree' } },
        {
          $defs: {
            tree: { type: 'object', properties: { branches: { $ref: '#/$defs/branchList' } } },
            branchList: { type: 'array', items: { $ref: '#/$defs/tree' } },
          },
        },
      );

      expect(entry.props).toEqual({ tree: { $ref: '#/$defs/tree' } });
      expect(entry.$defs).toEqual({
        tree: {
          type: 'object',
          properties: { branches: { type: 'array', items: { $ref: '#/$defs/tree' } } },
        },
      });
    });

    it('finds a shape that contains itself through a member of oneOf and through additionalProperties', () => {
      const entry = inputEntry(
        {
          value: { oneOf: [{ type: 'string' }, { $ref: '#/$defs/node' }] },
          map: { type: 'object', additionalProperties: { $ref: '#/$defs/mapNode' } },
        },
        {
          $defs: {
            node: {
              type: 'object',
              properties: { children: { type: 'array', items: { $ref: '#/$defs/node' } } },
            },
            mapNode: { type: 'object', additionalProperties: { $ref: '#/$defs/mapNode' } },
          },
        },
      );

      expect(entry.props).toEqual({
        value: { anyOf: [{ type: 'string' }, { $ref: '#/$defs/node' }] },
        map: { type: 'object', additionalProperties: { $ref: '#/$defs/mapNode' } },
      });
      expect(entry.$defs).toEqual({
        node: {
          type: 'object',
          properties: { children: { type: 'array', items: { $ref: '#/$defs/node' } } },
        },
        mapNode: { type: 'object', additionalProperties: { $ref: '#/$defs/mapNode' } },
      });
    });

    it('converts the names that an object inherits like other names', () => {
      const names = ['constructor', 'toString', 'hasOwnProperty', 'valueOf'];
      const byName = (shapeOf: (name: string) => unknown) =>
        Object.fromEntries(names.map((name) => [name, shapeOf(name)]));
      const props = {
        ...byName((name) => ({ $ref: `#/$defs/${name}` })),
        value: { type: 'object', properties: byName(() => ({ type: 'string' })), required: names },
      };
      const $defs = byName((name) => ({
        type: 'object',
        properties: { next: { $ref: `#/$defs/${name}` } },
      }));
      const dependentRequired = {
        constructor: ['toString', 'valueOf'],
        valueOf: ['hasOwnProperty'],
      };
      const built = catalogOf(
        [{ kind: 'input', types: ['textinput'] }],
        [widgetSchema('textinput', 'input', props, { $defs, required: names, dependentRequired })],
      );
      const moduleCode = withoutTypes(renderCatalogModule(built)).replace(
        'export const guiCatalog',
        'const guiCatalog',
      );
      const loaded = new Script(`${moduleCode}\nguiCatalog;`).runInNewContext();

      for (const entry of [built.catalog['textinput'], loaded.textinput]) {
        expect(Object.keys(entry.props)).toEqual([...names, 'value']);
        expect(Object.keys(entry.props.value.properties)).toEqual(names);
        expect([...entry.props.value.required]).toEqual(names);
        expect([...entry.required]).toEqual(names);
        expect(JSON.stringify(entry.dependentRequired)).toBe(JSON.stringify(dependentRequired));
        expect(Object.keys(entry.$defs)).toEqual(names);
      }
      expect(eventsOfWidgetType('textinput', 'input', ['load', ...names], guiEventTables)).toEqual([
        'load',
      ]);
    });

    it('writes the named shapes in the order of their first use', () => {
      const entry = inputEntry(
        { value: { $ref: '#/$defs/outer' } },
        {
          $defs: {
            outer: {
              type: 'object',
              properties: { outer: { $ref: '#/$defs/outer' }, inner: { $ref: '#/$defs/inner' } },
            },
            inner: { type: 'array', items: { $ref: '#/$defs/inner' } },
          },
        },
      );

      expect(Object.keys(entry.$defs ?? {})).toEqual(['outer', 'inner']);
    });

    it('removes the branch for a {{ }} text at the top level of a prop', () => {
      const entry = inputEntry(
        { variant: { $ref: '#/$defs/variantProp' } },
        { $defs: { variantProp: { anyOf: [{ enum: ['filled', 'link'] }, oneTemplateReference] } } },
      );

      expect(entry.props).toEqual({ variant: { enum: ['filled', 'link'] } });
    });

    it('keeps the other members as anyOf when the branch for a {{ }} text is removed', () => {
      const entry = inputEntry({
        columns: { anyOf: [{ type: 'integer' }, { const: 'auto' }, oneTemplateReference] },
      });

      expect(entry.props).toEqual({ columns: { anyOf: [{ type: 'integer' }, { const: 'auto' }] } });
    });

    it('keeps anyOf with one member when it has no branch for a {{ }} text', () => {
      const entry = inputEntry({ value: { anyOf: [{ type: 'string' }] } });

      expect(entry.props).toEqual({ value: { anyOf: [{ type: 'string' }] } });
    });

    it('keeps an entry of $defs named oneTemplate of another file as a member of anyOf', () => {
      const entry = inputEntry({
        value: {
          anyOf: [{ type: 'number' }, { $ref: '../ranges.schema.json#/$defs/oneTemplate' }],
        },
      });

      expect(entry.props).toEqual({
        value: { anyOf: [{ type: 'number' }, { type: 'string', pattern: '^[0-9]+$' }] },
      });
    });

    it('gives any object for a $ref to each list of widget types, and converts other definitions', () => {
      const { catalog } = catalogOf(
        [{ kind: 'input', types: ['textinput'] }],
        [
          widgetSchema('textinput', 'input', {
            layout: { $ref: '../layout-widget.schema.json', description: 'A widget.' },
            formWidget: { $ref: '../widgets.schema.json#/$defs/formWidget' },
            label: { $ref: '../widgets.schema.json#/$defs/widgetLabel' },
            gap: { $ref: './grid.schema.json#/$defs/gapProp' },
            code: { $ref: '../ranges.schema.json#/$defs/formWidget' },
          }),
          widgetSchema(
            'grid',
            'layout',
            {},
            { $defs: { gapProp: { type: 'integer', minimum: 0 } } },
          ),
        ],
      );

      expect(catalog['textinput']?.props).toEqual({
        layout: { type: 'object' },
        formWidget: { type: 'object' },
        label: { type: 'string', minLength: 1 },
        gap: { type: 'integer', minimum: 0 },
        code: { type: 'string', maxLength: 20 },
      });
    });

    it('turns oneOf into anyOf when no value can fit two of its branches', () => {
      const entry = inputEntry({
        label: { $ref: '../core/common.schema.json#/$defs/localizable' },
        item: { oneOf: [closedObject('label'), closedObject('separator')] },
      });

      expect(entry.props?.['label']).toEqual({
        anyOf: [
          { type: 'string' },
          {
            type: 'object',
            properties: { key: { type: 'string' }, default: { type: 'string' } },
            required: ['key'],
            additionalProperties: false,
          },
        ],
      });
      expect(entry.props?.['item']).toEqual({
        anyOf: [closedObject('label'), closedObject('separator')],
      });
    });

    it.each([
      ['a list of types', [{ type: ['string', 'null'] }, { type: 'number' }]],
      ['an integer and a text', [{ type: 'integer' }, { type: 'string' }]],
      ['a const null', [{ const: null }, { type: 'string' }]],
      ['an enum', [{ enum: ['auto', 'none'] }, { type: 'number' }]],
      ['an anyOf', [{ anyOf: [{ type: 'string' }, { type: 'null' }] }, { type: 'number' }]],
      ['a oneOf', [{ oneOf: [{ type: 'string' }, { type: 'null' }] }, { type: 'number' }]],
      ['a $ref', [{ $ref: '../ranges.schema.json#/$defs/isoTime' }, { type: 'number' }]],
    ])(
      'turns oneOf into anyOf when the branches have no JSON type in common: %s',
      (_case, branches) => {
        const entry = inputEntry({ value: { oneOf: branches } });

        expect(entry.props?.['value']?.anyOf).toHaveLength(2);
      },
    );

    it.each([
      ['one closed object', [closedObject('label'), { type: 'object', required: ['separator'] }]],
      [
        'a closed object with no properties',
        [
          { type: 'object', additionalProperties: false },
          { type: 'object', required: ['label'] },
        ],
      ],
      [
        'one key that the closed object allows and one that it forbids',
        [closedObject('label'), { type: 'object', required: ['label', 'separator'] }],
      ],
      [
        'branches behind a chain of $ref',
        [
          { $ref: '../ranges.schema.json#/$defs/actionItem' },
          { $ref: '../ranges.schema.json#/$defs/separatorItem' },
        ],
      ],
    ])(
      'turns oneOf into anyOf when an object branch forbids a key that the other requires: %s',
      (_case, branches) => {
        const entry = inputEntry({ value: { oneOf: branches } });

        expect(entry.props?.['value']?.anyOf).toHaveLength(2);
      },
    );

    it('removes the annotations', () => {
      const entry = inputEntry({
        mode: {
          title: 'Mode',
          description: 'The mode of the map.',
          default: 'road',
          examples: ['road'],
          $comment: 'Two modes for now.',
          enum: ['road', 'satellite'],
        },
      });

      expect(entry.props).toEqual({ mode: { enum: ['road', 'satellite'] } });
    });

    it('keeps every keyword of a prop shape except format, also the keywords that no schema file uses today', () => {
      const schema = {
        maxProperties: 3,
        minProperties: 1,
        additionalProperties: { type: 'string' },
        required: ['a'],
        properties: { a: { type: 'string' } },
        maxItems: 4,
        minItems: 1,
        items: { type: 'string' },
        exclusiveMaximum: 10,
        exclusiveMinimum: 0,
        maximum: 9,
        minimum: 1,
        pattern: '^a',
        maxLength: 5,
        minLength: 1,
        anyOf: [{ type: 'object' }, { type: 'array' }],
        const: 'a',
        enum: ['a', 1, true, null],
        type: ['object', 'array'],
      };
      const shape = inputEntry({ value: schema }).props?.['value'];

      expect(shape).toEqual(schema);
      expect(Object.keys(shape ?? {})).toEqual([
        'type',
        'enum',
        'const',
        'anyOf',
        'minLength',
        'maxLength',
        'pattern',
        'minimum',
        'maximum',
        'exclusiveMinimum',
        'exclusiveMaximum',
        'items',
        'minItems',
        'maxItems',
        'properties',
        'required',
        'additionalProperties',
        'minProperties',
        'maxProperties',
      ]);
    });

    it('accepts the smallest values of the keywords with a value', () => {
      const entry = inputEntry({
        value: { type: ['integer'], minimum: -90.5, minLength: 0, required: [] },
      });

      expect(entry.props).toEqual({
        value: { type: ['integer'], minLength: 0, minimum: -90.5, required: [] },
      });
    });

    it('gives any value for the schema true, and keeps additionalProperties true or a shape', () => {
      const entry = inputEntry({
        anything: true,
        list: { type: 'array', items: true },
        open: { type: 'object', additionalProperties: true },
        map: { type: 'object', additionalProperties: { type: 'number' } },
      });

      expect(entry.props).toEqual({
        anything: {},
        list: { type: 'array', items: {} },
        open: { type: 'object', additionalProperties: true },
        map: { type: 'object', additionalProperties: { type: 'number' } },
      });
    });

    it('writes the keys of a shape in the order of the type AppPropShape, and the props in the order of the file', () => {
      const entry = inputEntry({
        zoom: { maximum: 20, minimum: 1, type: 'integer' },
        center: {
          additionalProperties: false,
          required: ['lat'],
          properties: { lng: { type: 'number' }, lat: { type: 'number' } },
          type: 'object',
        },
      });

      expect(Object.keys(entry.props ?? {})).toEqual(['zoom', 'center']);
      expect(Object.keys(entry.props?.['zoom'] ?? {})).toEqual(['type', 'minimum', 'maximum']);
      expect(Object.keys(entry.props?.['center'] ?? {})).toEqual([
        'type',
        'properties',
        'required',
        'additionalProperties',
      ]);
      expect(Object.keys(entry.props?.['center']?.properties ?? {})).toEqual(['lng', 'lat']);
    });
  });

  describe('the props object', () => {
    it('accepts annotations, and no properties and no patternProperties', () => {
      const build = (props: { readonly [keyword: string]: unknown }) =>
        catalogOf([{ kind: 'input', types: ['textinput'] }], [textInputWithPropsObject(props)])
          .catalog['textinput'];
      const withAnnotations = build({
        type: 'object',
        title: 'Props',
        description: 'The props of a text input.',
        properties: { hint: { type: 'string' } },
        patternProperties: { '^hint\\.[^.]+$': { type: 'string' } },
        additionalProperties: false,
      });
      const empty = build({ type: 'object', additionalProperties: false });

      expect(withAnnotations?.props).toEqual({ hint: { type: 'string' } });
      expect(empty?.props).toEqual({});
    });

    it('accepts the state key of a prop whose name has a character of a regular expression', () => {
      const entry = inputEntry(
        { 'size+large': { type: 'number' } },
        { patternProperties: { '^size\\+large\\.[^.]+$': { type: 'number' } } },
      );

      expect(entry.props).toEqual({ 'size+large': { type: 'number' } });
    });

    it('accepts a state key with another description or another keyword order than its prop', () => {
      const entry = inputEntry(
        { hint: { type: 'string', maxLength: 20, description: 'A hint below the field.' } },
        { patternProperties: { '^hint\\.[^.]+$': { maxLength: 20, type: 'string' } } },
      );

      expect(entry.props).toEqual({ hint: { type: 'string', maxLength: 20 } });
    });
  });

  describe('dependentRequired of the props object', () => {
    const cardProps = {
      title: { type: 'string' },
      subtitle: { type: 'string' },
      icon: { type: 'string' },
      body: { type: 'string' },
      footer: { type: 'string' },
    };
    const cardEntry = (dependentRequired: unknown) =>
      entryOf('layout', 'card', cardProps, { dependentRequired, hasOn: false });

    it('gives the entry the keys and the lists of the schema, in the same order', () => {
      const entry = cardEntry({ subtitle: ['title', 'icon'], footer: ['body'], icon: ['title'] });

      expect(entry.dependentRequired).toEqual({
        subtitle: ['title', 'icon'],
        footer: ['body'],
        icon: ['title'],
      });
      expect(JSON.stringify(entry.dependentRequired)).toBe(
        '{"subtitle":["title","icon"],"footer":["body"],"icon":["title"]}',
      );
    });

    it('copies the lists, so the entry holds no array of the schema file', () => {
      const subtitleList = ['title'];
      const entry = cardEntry({ subtitle: subtitleList });

      expect(entry.dependentRequired?.['subtitle']).toEqual(subtitleList);
      expect(entry.dependentRequired?.['subtitle']).not.toBe(subtitleList);
    });

    it('accepts a key and a list item whose name an object inherits, when it is a prop', () => {
      const entry = inputEntry(
        { constructor: { type: 'string' }, toString: { type: 'string' } },
        { dependentRequired: { constructor: ['toString'] } },
      );

      expect(JSON.stringify(entry.dependentRequired)).toBe('{"constructor":["toString"]}');
    });

    it.each([
      ['an empty object', {}],
      ['a key with an empty list', { subtitle: [] }],
      ['keys with empty lists only', { subtitle: [], footer: [] }],
    ])('writes no dependentRequired for %s', (_case, dependentRequired) => {
      const entry = cardEntry(dependentRequired);

      expect(Object.keys(entry)).toEqual(['kind', 'events', 'props']);
    });

    it('leaves out a key with an empty list and keeps the other keys in their order', () => {
      const entry = cardEntry({ icon: ['title'], subtitle: [], footer: ['body'] });

      expect(JSON.stringify(entry.dependentRequired)).toBe('{"icon":["title"],"footer":["body"]}');
    });

    it('needs no props object at the top level when no prop is required', () => {
      const schema = widgetSchema('card', 'layout', cardProps, {
        dependentRequired: { subtitle: ['title'] },
      });
      const { catalog } = catalogOf([{ kind: 'layout', types: ['card'] }], [schema]);

      expect(schema['required']).toBeUndefined();
      expect(catalog['card']?.required).toBeUndefined();
      expect(catalog['card']?.dependentRequired).toEqual({ subtitle: ['title'] });
    });
  });

  describe('the first value of an input', () => {
    it('has the shape of defaultValue of the schema file, converted as the shape of a prop', () => {
      const entry = inputEntry(
        {},
        {
          defaultValue: {
            description: 'The uploaded file.',
            oneOf: [{ $ref: '#/$defs/fileItem' }, { type: 'null' }],
          },
          $defs: { fileItem: { ...closedObject('name'), description: 'One file.' } },
        },
      );

      expect(entry.defaultValue).toEqual({ anyOf: [closedObject('name'), { type: 'null' }] });
    });

    it('is in the entry of an input only', () => {
      const kinds = ['layout', 'display', 'action'] as const;
      const otherEntries = kinds.map((kind) => entryOf(kind, 'widget', {}));

      expect(inputEntry({}).defaultValue).toEqual({ type: 'string' });
      for (const entry of otherEntries) {
        expect(Object.keys(entry), entry.kind).not.toContain('defaultValue');
      }
    });

    it('gives a named shape to the entry when it contains itself, after the named shapes of the props', () => {
      const nodeWith = (name: string) => ({
        type: 'object',
        properties: { next: { $ref: `#/$defs/${name}` } },
      });
      const entry = inputEntry(
        { tree: { $ref: '#/$defs/propNode' } },
        {
          defaultValue: { type: 'array', items: { $ref: '#/$defs/valueNode' } },
          $defs: { valueNode: nodeWith('valueNode'), propNode: nodeWith('propNode') },
        },
      );

      expect(entry.defaultValue).toEqual({ type: 'array', items: { $ref: '#/$defs/valueNode' } });
      expect(Object.keys(entry.$defs ?? {})).toEqual(['propNode', 'valueNode']);
      expect(entry.$defs?.['valueNode']).toEqual(nodeWith('valueNode'));
    });

    it('shares a named shape with a prop that has the same one', () => {
      const node = { type: 'object', properties: { next: { $ref: '#/$defs/node' } } };
      const reference = { $ref: '#/$defs/node' };
      const entry = inputEntry({ tree: reference }, { defaultValue: reference, $defs: { node } });

      expect(entry.props?.['tree']).toEqual(reference);
      expect(entry.defaultValue).toEqual(reference);
      expect(entry.$defs).toEqual({ node });
    });
  });

  describe('the number of children of a layout', () => {
    const limitsOf = (limits: { readonly [keyword: string]: unknown }) => {
      const children = { type: 'array', items: anyWidgetReference, ...limits };
      const { minChildren, maxChildren } = entryOf('layout', 'splitView', {}, { children });
      return { minChildren, maxChildren };
    };

    it('has minChildren and maxChildren from minItems and maxItems of children', () => {
      expect(limitsOf({ minItems: 2, maxItems: 4 })).toEqual({ minChildren: 2, maxChildren: 4 });
      expect(limitsOf({ minItems: 3 })).toEqual({ minChildren: 3, maxChildren: undefined });
      expect(limitsOf({ maxItems: 1 })).toEqual({ minChildren: undefined, maxChildren: 1 });
      expect(limitsOf({ maxItems: 0 })).toEqual({ minChildren: undefined, maxChildren: 0 });
    });

    it.each([0, 1])(
      'has no minChildren for a minItems of %i, because a page body can have an empty list of children',
      (minItems) => {
        const children = { type: 'array', items: anyWidgetReference, minItems };
        const entry = entryOf('layout', 'splitView', {}, { children });

        expect(Object.keys(entry)).toEqual(['kind', 'events', 'props']);
      },
    );

    it('accepts annotations of children and beside the reference to any widget', () => {
      const children = {
        type: 'array',
        description: 'The left side and the right side.',
        items: { ...anyWidgetReference, description: 'One side.' },
        minItems: 2,
      };
      const entry = entryOf('layout', 'splitView', {}, { children });

      expect(entry.minChildren).toBe(2);
    });

    it('leaves out the rule of sidebar that its first child is no sidebar', () => {
      const children = {
        type: 'array',
        items: anyWidgetReference,
        minItems: 2,
        maxItems: 2,
        prefixItems: [{ not: { required: ['type'], properties: { type: { const: 'sidebar' } } } }],
      };
      const entry = entryOf('layout', 'sidebar', {}, { children });

      expect(entry).toEqual({
        kind: 'layout',
        events: ['change'],
        props: {},
        minChildren: 2,
        maxChildren: 2,
      });
    });
  });

  describe('the address of an image', () => {
    /** The entry of a text input whose prop `photo` holds the address of an image. */
    const entryWithPhoto = (photo: { readonly [keyword: string]: unknown }) =>
      catalogOf(
        [{ kind: 'input', types: ['textinput'] }],
        [widgetSchema('textinput', 'input', { photo, hint: { type: 'string' } })],
        undefined,
        { images: { textinput: ['photo'] }, links: {}, others: {} },
      ).catalog['textinput'];

    it('gives the format image-url to the shape of the prop that the table names, and to no other', () => {
      const entry = entryWithPhoto({ type: 'string', minLength: 1 });

      expect(entry?.props).toEqual({
        photo: { type: 'string', minLength: 1, format: 'image-url' },
        hint: { type: 'string' },
      });
    });

    it('writes the format after pattern and before the keywords of a number', () => {
      const entry = entryWithPhoto({
        minimum: 1,
        pattern: '^/',
        maxLength: 200,
        type: ['string', 'number'],
      });

      expect(Object.keys(entry?.props?.['photo'] ?? {})).toEqual([
        'type',
        'maxLength',
        'pattern',
        'format',
        'minimum',
      ]);
    });

    it.each([
      ['a list of types with a text', { type: ['null', 'string'] }],
      ['an enum of a text type', { type: ['string', 'null'], enum: [null, '/img/logo.png'] }],
      ['a const of a text type', { type: 'string', const: '/img/logo.png' }],
      [
        'a branch for a {{ }} text',
        { anyOf: [{ type: 'string', minLength: 1 }, oneTemplateReference] },
      ],
    ])('gives the format to a shape with %s', (_case, photo) => {
      expect(entryWithPhoto(photo)?.props?.['photo']?.format).toBe('image-url');
    });

    it('needs no table entry for a description without the word URL', () => {
      const build = () =>
        inputEntry({ hint: { type: 'string', description: 'The curl of the hair, or a URLish.' } });

      expect(build).not.toThrow();
    });

    it('needs no table entry for a name that only contains the letters of an address word', () => {
      const text = { type: 'string' };
      const item = { type: 'object', properties: { photographer: text } };
      const props = { curls: text, logout: text, imagery: text, hint: item };

      expect(() => inputEntry(props)).not.toThrow();
    });

    it('accepts the word URL in the description of a prop that one of the tables names', () => {
      const description = 'A URL.';
      const props = {
        photo: { type: 'string', description },
        page: { type: 'string', description },
        upload: { type: 'string', description },
      };
      const { catalog } = catalogOf(
        [{ kind: 'input', types: ['textinput'] }],
        [widgetSchema('textinput', 'input', props)],
        undefined,
        {
          images: { textinput: ['photo'] },
          links: { textinput: ['page'] },
          others: { textinput: ['upload'] },
        },
      );

      expect(catalog['textinput']?.props).toEqual({
        photo: { type: 'string', format: 'image-url' },
        page: { type: 'string', format: 'link-url' },
        upload: { type: 'string' },
      });
    });

    it('reads no description of the widget that a prop holds', () => {
      const image = widgetSchema('image', 'display', {
        src: { type: 'string', description: 'The URL of the image.' },
      });
      const build = () =>
        catalogOf(
          [{ kind: 'input', types: ['textinput'] }],
          [
            widgetSchema('textinput', 'input', {
              template: { $ref: '../layout-widget.schema.json' },
            }),
            {
              $id: 'https://golemui.com/schemas/gui/layout-widget.schema.json',
              oneOf: [{ $ref: './components/image.schema.json#/properties/props' }],
            },
            image,
          ],
        );

      expect(build).not.toThrow();
    });
  });

  describe('the events of an entry', () => {
    const widgetLists: WidgetList[] = [
      { kind: 'input', types: ['textinput', 'dropdown', 'multiDropdown'] },
      { kind: 'layout', types: ['tabs', 'grid'] },
      { kind: 'display', types: ['table', 'badge'] },
      { kind: 'action', types: ['button'] },
    ];
    const widgetSchemas = [
      widgetSchema('textinput', 'input', {}),
      widgetSchema('dropdown', 'input', {}),
      widgetSchema('multiDropdown', 'input', {}),
      widgetSchema('tabs', 'layout', {}),
      widgetSchema('grid', 'layout', {}, { hasOn: false }),
      widgetSchema('table', 'display', {}),
      widgetSchema('badge', 'display', {}, { hasOn: false }),
      widgetSchema('button', 'action', {}),
    ];
    const { catalog } = catalogOf(widgetLists, widgetSchemas, guiEventTables);
    const eventsOf = (widgetType: string) => catalog[widgetType]?.events;

    it('are the events that the kind sends, in the order of the schema', () => {
      expect(eventsOf('textinput')).toEqual(['load', 'change', 'blur']);
      expect(eventsOf('tabs')).toEqual(['change']);
      expect(eventsOf('table')).toEqual(['click']);
      expect(eventsOf('button')).toEqual(['load', 'click']);
    });

    it('also have filter for dropdown and multiDropdown', () => {
      expect(eventsOf('dropdown')).toEqual(['load', 'change', 'filter', 'blur']);
      expect(eventsOf('multiDropdown')).toEqual(['load', 'change', 'filter', 'blur']);
    });

    it('are empty for a type whose schema accepts no on', () => {
      expect(eventsOf('grid')).toEqual([]);
      expect(eventsOf('badge')).toEqual([]);
    });

    it('follow a chain of $ref of on into another file', () => {
      const schema = widgetSchema('textinput', 'input', {}, { hasOn: false });
      const on = { $ref: '../core/common.schema.json#/$defs/onOfAnInput' };
      const properties = { ...(schema['properties'] as object), on };
      const built = catalogOf(
        [{ kind: 'input', types: ['textinput'] }],
        [{ ...schema, properties }],
      );

      expect(built.catalog['textinput']?.events).toEqual(['load', 'change', 'blur']);
    });
  });

  describe('an entry', () => {
    it('has its keys in one order, and each key after props only with content', () => {
      const withRequired = inputEntry({ hint: { type: 'string' } }, { required: ['hint'] });
      const withoutRequired = inputEntry({ hint: { type: 'string' } }, { required: [] });
      const withoutProps = entryOf('display', 'spinner', {}, { hasOn: false });
      const withEveryKeyOfAnInput = inputEntry(
        {
          tree: { $ref: '#/$defs/node' },
          hint: { type: 'string' },
          icon: { type: 'string' },
        },
        {
          $defs: {
            node: { type: 'object', properties: { next: { $ref: '#/$defs/node' } } },
          },
          dependentRequired: { icon: ['hint'] },
          required: ['tree'],
        },
      );
      const withEveryKeyOfALayout = entryOf(
        'layout',
        'splitView',
        {
          tree: { $ref: '#/$defs/node' },
          hint: { type: 'string' },
          icon: { type: 'string' },
        },
        {
          $defs: {
            node: { type: 'object', properties: { next: { $ref: '#/$defs/node' } } },
          },
          dependentRequired: { icon: ['hint'] },
          required: ['tree'],
          children: { type: 'array', items: anyWidgetReference, minItems: 2, maxItems: 3 },
        },
      );

      expect(Object.keys(withRequired)).toEqual([
        'kind',
        'events',
        'props',
        'required',
        'defaultValue',
      ]);
      expect(withRequired.required).toEqual(['hint']);
      expect(Object.keys(withoutRequired)).toEqual(['kind', 'events', 'props', 'defaultValue']);
      expect(withoutProps).toEqual({ kind: 'display', events: [], props: {} });
      expect(Object.keys(withEveryKeyOfAnInput)).toEqual([
        'kind',
        'events',
        'props',
        'required',
        'dependentRequired',
        'defaultValue',
        '$defs',
      ]);
      expect(Object.keys(withEveryKeyOfALayout)).toEqual([
        'kind',
        'events',
        'props',
        'required',
        'dependentRequired',
        'minChildren',
        'maxChildren',
        '$defs',
      ]);
    });
  });

  describe('the module', () => {
    const localizableReference = { $ref: '../core/common.schema.json#/$defs/localizable' };

    it('declares a shape that the catalog has twice, with 80 or more characters, as one constant', () => {
      const built = catalogOf(
        [{ kind: 'input', types: ['textinput'] }],
        [
          widgetSchema('textinput', 'input', {
            hint: localizableReference,
            label: localizableReference,
          }),
        ],
      );
      const moduleText = renderCatalogModule(built);

      expect(findSharedShapes(built).map((shared) => shared.name)).toEqual([
        'localizableObject',
        'localizable',
      ]);
      expect(moduleText).toContain(
        'const localizable: AppPropShape = { anyOf: [{ type: "string" }, localizableObject] };',
      );
      expect(moduleText).toContain('props: { hint: localizable, label: localizable }');
      expect(moduleText).toMatch(
        /^import type \{ AppCatalogEntry, AppPropShape \} from '@golemui\/apps';$/m,
      );
    });

    it('adds a number to the name of a second shape with the same source name', () => {
      const listOf = (itemType: string) => ({
        $defs: {
          valueProp: {
            type: 'array',
            items: {
              type: 'object',
              properties: { start: { type: itemType } },
              required: ['start'],
            },
          },
        },
      });
      const built = catalogOf(
        [{ kind: 'input', types: ['dateList', 'timeList'] }],
        [
          widgetSchema(
            'dateList',
            'input',
            { value: { $ref: '#/$defs/valueProp' }, other: { $ref: '#/$defs/valueProp' } },
            listOf('string'),
          ),
          widgetSchema(
            'timeList',
            'input',
            { value: { $ref: '#/$defs/valueProp' }, other: { $ref: '#/$defs/valueProp' } },
            listOf('number'),
          ),
        ],
      );

      expect(findSharedShapes(built).map((shared) => shared.name)).toEqual([
        'valueProp',
        'valueProp2',
      ]);
    });

    it('adds a number to a reserved word and to a name of the module, and to no other name', () => {
      const names = [...reservedWords, ...namesOfTheModule];
      const shapes = names.map((name) => [largeShape(name), name] as const);
      const catalog = Object.fromEntries(
        shapes.map(([shape, name]) => [
          `${name}Widget`,
          displayEntry({ first: shape, second: shape }),
        ]),
      );
      const localizable = { $ref: '../core/common.schema.json#/$defs/localizable' };
      const moduleText = renderCatalogModule(
        catalogOf(
          [{ kind: 'input', types: ['textinput'] }],
          [widgetSchema('textinput', 'input', { hint: localizable, label: localizable })],
        ),
      );

      expect(reservedWords.filter(isAllowedAsConstantName)).toEqual([]);
      expect(namesOfTheModule.filter((name) => !moduleText.includes(name))).toEqual([]);
      expect(constantNamesOf(catalog, shapes)).toEqual(names.map((name) => `${name}2`));
      expect([...unavailableNames].sort()).toEqual([...names].sort());
    });

    it('makes the name of a constant from a source name that is no identifier', () => {
      const sourceNames = ['menu-item', '2col', '--', '-menu'];
      const shapes = sourceNames.map((name, index) => [largeShape(`key${index}`), name] as const);
      const catalog = Object.fromEntries(
        shapes.map(([shape], index) => [
          `widget${index}`,
          displayEntry({ first: shape, second: shape }),
        ]),
      );

      expect(constantNamesOf(catalog, shapes)).toEqual(['menuItem', 'shape2col', 'shape', 'menu']);
    });

    it('names a shape with no source name after its place in the parent shape', () => {
      const parent: AppPropShape = {
        anyOf: [
          {
            type: ['string', 'null'],
            pattern: '^[a-z]+(?:-[a-z]+)*$',
            minLength: 1,
            maxLength: 200,
          },
          {
            enum: ['north-west', 'north-east', 'south-west', 'south-east', 'the center of the map'],
          },
        ],
        items: largeShape('item'),
        properties: { area: largeShape('area') },
        additionalProperties: largeShape('value'),
      };
      const catalog = { map: displayEntry({ zone: parent, otherZone: parent }) };
      const moduleText = renderCatalogModule({ catalog, sourceNames: new WeakMap() });

      expect(moduleText).toContain('items: zoneItem, properties: { area: zoneArea }');
      expect(moduleText).toContain('additionalProperties: zoneValue');
      expect(constantNamesOf(catalog)).toEqual([
        'zoneString',
        'zoneOption2',
        'zoneItem',
        'zoneArea',
        'zoneValue',
        'zone',
      ]);
    });

    it('finds a shared shape in the named shapes of an entry, and reads an entry with no props', () => {
      const catalog = {
        tree: { kind: 'display' as const, events: [], $defs: { left: largeShape('node') } },
        otherTree: { kind: 'display' as const, events: [], $defs: { right: largeShape('node') } },
        spinner: displayEntry(),
      };

      expect(constantNamesOf(catalog)).toEqual(['left']);
    });

    it('uses one constant for a defaultValue and a prop with the same shape, also of other widgets', () => {
      const range = {
        type: 'object',
        properties: { start: { type: 'string' }, end: { type: 'string' } },
        required: ['start', 'end'],
      };
      const built = catalogOf(
        [{ kind: 'input', types: ['rangeInput', 'rangeCalendar'] }],
        [
          widgetSchema('rangeInput', 'input', { limits: range }, { defaultValue: range }),
          widgetSchema(
            'rangeCalendar',
            'input',
            {},
            { defaultValue: { $ref: '#/$defs/dateRange' }, $defs: { dateRange: range } },
          ),
        ],
      );
      const moduleText = renderCatalogModule(built);

      expect(findSharedShapes(built).map((shared) => shared.name)).toEqual(['limits']);
      expect(moduleText).toContain('props: { limits: limits }, defaultValue: limits }');
      expect(moduleText).toContain('props: {  }, defaultValue: limits }');
    });

    it('names a constant after defaultValue when its shape is in no prop and has no source name', () => {
      const lists = ['tagList', 'nameList'];
      const defaultValue = { type: 'array', items: closedObject('label') };
      const built = catalogOf(
        [{ kind: 'input', types: lists }],
        lists.map((type) => widgetSchema(type, 'input', {}, { defaultValue })),
      );

      expect(findSharedShapes(built).map((shared) => shared.name)).toEqual([
        'defaultValueItem',
        'defaultValue',
      ]);
    });

    it('names a constant of an image address after the definition of its shape', () => {
      const photoAddress = {
        type: 'string',
        minLength: 1,
        maxLength: 200,
        pattern: '^(?:https://example\\.com)?/[a-z]+\\.png$',
      };
      const reference = { $ref: '#/$defs/photoAddress' };
      const built = catalogOf(
        [{ kind: 'input', types: ['textinput'] }],
        [
          widgetSchema(
            'textinput',
            'input',
            { front: reference, back: reference },
            { $defs: { photoAddress } },
          ),
        ],
        undefined,
        { images: { textinput: ['front', 'back'] }, links: {}, others: {} },
      );

      expect(findSharedShapes(built)).toEqual([
        {
          name: 'photoAddress',
          text: expect.any(String),
          shape: { ...photoAddress, format: 'image-url' },
        },
      ]);
    });

    it('says in the documentation of guiCatalog which rule of a sidebar the catalog does not have', () => {
      const moduleText = renderCatalogModule({ catalog: {}, sourceNames: new WeakMap() });
      const documentation = moduleText.replace(/\n \* /g, ' ');

      expect(documentation).toContain(
        'The catalog does not have the rule of the schema file that the first child of a ' +
          '`sidebar` is no `sidebar`, so a validator that reads only the catalog accepts such a child.',
      );
    });

    it('writes the numbers of children and the format of an image address', () => {
      const children = { type: 'array', items: anyWidgetReference, minItems: 2, maxItems: 3 };
      const built = catalogOf(
        [{ kind: 'layout', types: ['splitView'] }],
        [widgetSchema('splitView', 'layout', { photo: { type: 'string' } }, { children })],
        undefined,
        { images: { splitView: ['photo'] }, links: {}, others: {} },
      );

      expect(renderCatalogModule(built)).toContain(
        'props: { photo: { type: "string", format: "image-url" } }, minChildren: 2, maxChildren: 3 }',
      );
    });

    it('quotes a widget type, a prop name and a key that are no identifiers', () => {
      const built = catalogOf(
        [{ kind: 'input', types: ['acme-picker'] }],
        [
          widgetSchema('acme-picker', 'input', {
            'data-id': { type: 'object', properties: { 'aria-label': { type: 'string' } } },
          }),
        ],
      );
      const moduleText = renderCatalogModule(built);

      expect(moduleText).toContain('"acme-picker": { kind: "input"');
      expect(moduleText).toContain('props: { "data-id": { type: "object"');
      expect(moduleText).toContain('properties: { "aria-label": { type: "string" } }');
    });

    it('writes dependentRequired after required, and quotes a prop name that is no identifier', () => {
      const built = catalogOf(
        [{ kind: 'layout', types: ['card'] }],
        [
          widgetSchema(
            'card',
            'layout',
            { title: { type: 'string' }, 'sub-title': { type: 'string' } },
            { required: ['title'], dependentRequired: { 'sub-title': ['title'] } },
          ),
        ],
      );
      const moduleText = renderCatalogModule(built);

      expect(moduleText).toContain(
        'required: ["title"], dependentRequired: { "sub-title": ["title"] } }',
      );
    });

    it('imports AppPropShape only when the module has a constant', () => {
      const largeEnum = {
        enum: ['first value of the list', 'second value of the list', 'third value of the list'],
      };
      const moduleOf = (props: { readonly [name: string]: unknown }) =>
        renderCatalogModule(
          catalogOf(
            [{ kind: 'input', types: ['textinput'] }],
            [widgetSchema('textinput', 'input', props)],
          ),
        );
      const withoutConstant = moduleOf({ hint: { type: 'string' } });
      const withOneConstant = moduleOf({ first: largeEnum, second: largeEnum });

      expect(withoutConstant).toContain("import type { AppCatalogEntry } from '@golemui/apps';");
      expect(withOneConstant).toContain(
        "import type { AppCatalogEntry, AppPropShape } from '@golemui/apps';",
      );
      expect(withOneConstant).toContain("import type { GolemWidget } from '../widgets.js';");
    });

    it('is the committed module, so the module is not out of date', async () => {
      const rendered = await generateCatalogModule(repositoryRoot);
      const fileText = readFileSync(join(repositoryRoot, catalogModuleFile), 'utf-8');
      // Git can write Windows line ends into the working tree.
      const committed = fileText.replaceAll('\r\n', '\n');

      expect(
        rendered === committed,
        `${catalogModuleFile} is out of date. Run "npm run generate:catalog".`,
      ).toBe(true);
    }, 30_000);
  });
});
