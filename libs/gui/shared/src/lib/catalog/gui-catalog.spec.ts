import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import type { AppCatalog, AppCatalogEntry, AppPropShape } from '@golemui/apps';
import { validatePageBody } from '@golemui/apps/validator';
import { describe, expect, it } from 'vitest';
import { actionWidgets, displayWidgets, inputWidgets, layoutWidgets } from '../widgets';
import { guiCatalog } from './gui-catalog.generated';

type JsonObject = { [key: string]: unknown };

type WidgetSchema = {
  properties: {
    kind: { const: string };
    on?: { $ref: string };
    defaultValue?: unknown;
    children?: { minItems?: number; maxItems?: number };
    props: { properties: { [name: string]: unknown }; required?: string[] };
  };
};

// The schema files of the widgets are in another package, so this spec reads them by path.
const componentSchemasFolder = join(__dirname, '../../../../schemas/src/lib/components');

const widgetTypes: string[] = [
  ...inputWidgets,
  ...layoutWidgets,
  ...displayWidgets,
  ...actionWidgets,
];

const catalog: AppCatalog = guiCatalog;

const shapeKeywords = [
  'type',
  'enum',
  'const',
  'anyOf',
  '$ref',
  'minLength',
  'maxLength',
  'pattern',
  'format',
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
];

function entryOf(widgetType: string): AppCatalogEntry {
  const entry = catalog[widgetType];
  if (entry === undefined) {
    throw new Error(`The catalog has no entry for the widget type "${widgetType}".`);
  }
  return entry;
}

function readJson(path: string): JsonObject {
  return JSON.parse(readFileSync(path, 'utf-8'));
}

function schemaFileOf(widgetType: string): string {
  return join(componentSchemasFolder, `${widgetType.toLowerCase()}.schema.json`);
}

function schemaOf(widgetType: string): WidgetSchema {
  return readJson(schemaFileOf(widgetType)) as WidgetSchema;
}

/** The node that a `$ref` of a schema file names, and the file of the node. */
function targetOf(reference: string, file: string): { node: unknown; file: string } {
  const [relativePath = '', pointer = ''] = reference.split('#');
  const targetFile = relativePath === '' ? file : join(dirname(file), relativePath);
  let node: unknown = readJson(targetFile);
  for (const key of pointer.split('/').slice(1)) {
    node = (node as JsonObject)[key];
  }
  return { node, file: targetFile };
}

/**
 * A schema of a schema file with the words of a shape: the target in place of each `$ref`, `anyOf`
 * in place of `oneOf`, and no description.
 */
function schemaAsShape(node: unknown, file: string): unknown {
  if (Array.isArray(node)) {
    return node.map((item) => schemaAsShape(item, file));
  }
  if (typeof node !== 'object' || node === null) {
    return node;
  }
  const { $ref: reference, description: _description, ...rules } = node as JsonObject;
  if (typeof reference === 'string') {
    const target = targetOf(reference, file);
    return schemaAsShape(target.node, target.file);
  }
  const entries = Object.entries(rules).map(([key, value]) => [
    key === 'oneOf' ? 'anyOf' : key,
    schemaAsShape(value, file),
  ]);
  return Object.fromEntries(entries);
}

/** The event names that the schema file of a widget type accepts in `on`. */
function eventsThatTheSchemaAccepts(widgetType: string): string[] {
  const on = schemaOf(widgetType).properties.on;
  if (on === undefined) {
    return [];
  }
  const target = targetOf(on.$ref, schemaFileOf(widgetType));
  return Object.keys((target.node as { properties: JsonObject }).properties);
}

function shapesDirectlyInside(shape: AppPropShape): AppPropShape[] {
  const inside = [...(shape.anyOf ?? []), ...Object.values(shape.properties ?? {})];
  if (shape.items !== undefined) {
    inside.push(shape.items);
  }
  if (typeof shape.additionalProperties === 'object') {
    inside.push(shape.additionalProperties);
  }
  return inside;
}

/** These shapes and every shape inside them, at every depth. */
function withShapesInside(shapes: readonly AppPropShape[]): AppPropShape[] {
  const found: AppPropShape[] = [];
  const waiting = [...shapes];
  for (let shape = waiting.pop(); shape !== undefined; shape = waiting.pop()) {
    found.push(shape);
    waiting.push(...shapesDirectlyInside(shape));
  }
  return found;
}

/** Every shape of an entry, at every depth: of its props, its first value and its named shapes. */
function everyShapeOf(entry: AppCatalogEntry): AppPropShape[] {
  return withShapesInside([
    ...Object.values(entry.props ?? {}),
    ...(entry.defaultValue === undefined ? [] : [entry.defaultValue]),
    ...Object.values(entry.$defs ?? {}),
  ]);
}

describe('the catalog of the gui widgets', () => {
  it('has one entry for each widget type, in the order of the widget lists', () => {
    expect(Object.keys(catalog)).toEqual(widgetTypes);
  });

  it('gives each widget type the kind of its widget list', () => {
    const kindsByList: [readonly string[], string][] = [
      [inputWidgets, 'input'],
      [layoutWidgets, 'layout'],
      [displayWidgets, 'display'],
      [actionWidgets, 'action'],
    ];

    for (const [widgetList, kind] of kindsByList) {
      for (const widgetType of widgetList) {
        expect(entryOf(widgetType).kind, widgetType).toBe(kind);
      }
    }
  });

  describe.each(widgetTypes)('the entry of %s', (widgetType) => {
    it('has the kind of its schema file', () => {
      expect(entryOf(widgetType).kind).toBe(schemaOf(widgetType).properties.kind.const);
    });

    it('has the props of its schema file, in the same order', () => {
      const propsOfSchema = Object.keys(schemaOf(widgetType).properties.props.properties);

      expect(Object.keys(entryOf(widgetType).props ?? {})).toEqual(propsOfSchema);
    });

    it('has the required props of its schema file', () => {
      const requiredBySchema = schemaOf(widgetType).properties.props.required ?? [];

      expect(entryOf(widgetType).required ?? []).toEqual(requiredBySchema);
    });

    it('lists no event that its schema file rejects', () => {
      const accepted = eventsThatTheSchemaAccepts(widgetType);

      for (const eventName of entryOf(widgetType).events) {
        expect(accepted, eventName).toContain(eventName);
      }
    });
  });

  describe('the first value', () => {
    it.each([...inputWidgets])('of %s has the shape of defaultValue of its schema file', (type) => {
      const ofSchema = schemaOf(type).properties.defaultValue;

      expect(ofSchema).toBeDefined();
      expect(entryOf(type).defaultValue).toEqual(schemaAsShape(ofSchema, schemaFileOf(type)));
    });

    it('is in each entry of an input and in no other entry', () => {
      const typesWithAFirstValue = widgetTypes.filter(
        (widgetType) => entryOf(widgetType).defaultValue !== undefined,
      );

      expect(typesWithAFirstValue).toEqual([...inputWidgets]);
    });

    it('has the limits and the pattern of the schema files', () => {
      expect(entryOf('rating').defaultValue).toEqual({ type: 'integer', minimum: 1 });
      expect(entryOf('otp').defaultValue).toEqual({ type: 'string', pattern: '^\\d*$' });
    });

    it('can be null only for fileUpload', () => {
      const typesWithNull = inputWidgets.filter((widgetType) =>
        JSON.stringify(entryOf(widgetType).defaultValue).includes('"null"'),
      );

      expect(typesWithNull).toEqual(['fileUpload']);
    });
  });

  it('marks the value of password and otp as secret, and no other one', () => {
    const sensitiveTypes = widgetTypes.filter((widgetType) => entryOf(widgetType).sensitive);

    expect([...sensitiveTypes].sort()).toEqual(['otp', 'password']);
  });

  describe('the date with a time', () => {
    it('is on the nine inputs with such a value, with the form of the value', () => {
      const dateTimeOfTypes = Object.fromEntries(
        widgetTypes
          .filter((widgetType) => entryOf(widgetType).dateTime !== undefined)
          .map((widgetType) => [widgetType, entryOf(widgetType).dateTime]),
      );

      expect(dateTimeOfTypes).toEqual({
        dateTimeCalendar: 'value',
        dateTimeInput: 'value',
        dateTimePicker: 'value',
        rangeDateTimeCalendar: 'range',
        rangeDateTimeInput: 'range',
        rangeDateTimePicker: 'range',
        multiRangeDateTimeCalendar: 'ranges',
        multiRangeDateTimeInput: 'ranges',
        multiRangeDateTimePicker: 'ranges',
      });
    });

    it('has the form that the first value of the input has', () => {
      const formOf = ({ defaultValue }: AppCatalogEntry) => {
        const type = defaultValue?.type;
        return type === 'string' ? 'value' : type === 'object' ? 'range' : 'ranges';
      };

      for (const widgetType of inputWidgets) {
        const entry = entryOf(widgetType);
        if (entry.dateTime !== undefined) {
          expect(entry.dateTime, widgetType).toBe(formOf(entry));
        }
      }
    });
  });

  describe('the number of children', () => {
    it.each([...layoutWidgets])(
      'of %s has the limits of its schema file, without a smallest number of 0 or 1',
      (widgetType) => {
        const { minItems = 0, maxItems } = schemaOf(widgetType).properties.children ?? {};
        const { minChildren, maxChildren } = entryOf(widgetType);

        expect(minChildren).toBe(minItems > 1 ? minItems : undefined);
        expect(maxChildren).toBe(maxItems);
      },
    );

    it('is limited for sidebar and card only', () => {
      const limits = widgetTypes.flatMap((widgetType) => {
        const { minChildren, maxChildren } = entryOf(widgetType);
        const hasALimit = minChildren !== undefined || maxChildren !== undefined;
        return hasALimit ? [{ widgetType, minChildren, maxChildren }] : [];
      });

      expect(limits).toEqual([
        { widgetType: 'card', minChildren: undefined, maxChildren: 3 },
        { widgetType: 'sidebar', minChildren: 2, maxChildren: 2 },
      ]);
    });
  });

  describe('the events of an entry', () => {
    const typesThatFilter = ['dropdown', 'multiDropdown'];
    const layoutsThatChange = ['accordion', 'sidebar', 'tabs'];
    const displaysThatClick = ['chart', 'table'];

    it('are load, change and blur for an input', () => {
      for (const widgetType of inputWidgets) {
        if (!typesThatFilter.includes(widgetType)) {
          expect(entryOf(widgetType).events, widgetType).toEqual(['load', 'change', 'blur']);
        }
      }
    });

    it('also have filter for dropdown and multiDropdown, the two types that send it', () => {
      for (const widgetType of typesThatFilter) {
        const events = entryOf(widgetType).events;

        expect(events, widgetType).toEqual(['load', 'change', 'filter', 'blur']);
      }
    });

    it('are load and click for an action', () => {
      for (const widgetType of actionWidgets) {
        expect(entryOf(widgetType).events, widgetType).toEqual(['load', 'click']);
      }
    });

    it('are change for accordion, sidebar and tabs', () => {
      for (const widgetType of layoutsThatChange) {
        expect(entryOf(widgetType).events, widgetType).toEqual(['change']);
      }
    });

    it('are click for chart and table', () => {
      for (const widgetType of displaysThatClick) {
        expect(entryOf(widgetType).events, widgetType).toEqual(['click']);
      }
    });

    it('are empty for every other layout widget and display widget, which send no event', () => {
      const otherLayouts = layoutWidgets.filter((type) => !layoutsThatChange.includes(type));
      const otherDisplays = displayWidgets.filter((type) => !displaysThatClick.includes(type));

      expect(otherLayouts).toEqual(expect.arrayContaining(['grid', 'card']));
      for (const widgetType of [...otherLayouts, ...otherDisplays]) {
        expect(entryOf(widgetType).events, widgetType).toEqual([]);
      }
    });
  });

  describe('the data of the catalog', () => {
    it('is plain JSON data', () => {
      expect(JSON.parse(JSON.stringify(catalog))).toStrictEqual(catalog);
    });

    it('uses only the keywords of a prop shape, so no `description` and no `default`', () => {
      for (const widgetType of widgetTypes) {
        for (const shape of everyShapeOf(entryOf(widgetType))) {
          for (const keyword of Object.keys(shape)) {
            expect(shapeKeywords, `${widgetType}: ${JSON.stringify(shape)}`).toContain(keyword);
          }
        }
      }
    });

    it('writes the keys of an entry in one order, and each key after props only with content', () => {
      const keysInOrder = [
        'kind',
        'events',
        'props',
        'required',
        'dependentRequired',
        'defaultValue',
        'dateTime',
        'sensitive',
        'minChildren',
        'maxChildren',
        '$defs',
      ];

      for (const widgetType of widgetTypes) {
        const entry = entryOf(widgetType);
        const keys = Object.keys(entry);
        const namedShapes = entry.$defs === undefined ? undefined : Object.keys(entry.$defs);
        const neededPropLists =
          entry.dependentRequired === undefined
            ? undefined
            : Object.values(entry.dependentRequired);

        expect(keys, widgetType).toEqual(keysInOrder.filter((key) => keys.includes(key)));
        expect(entry.props, widgetType).toBeDefined();
        expect(entry.required?.length, widgetType).not.toBe(0);
        expect(neededPropLists?.length, widgetType).not.toBe(0);
        for (const neededProps of neededPropLists ?? []) {
          expect(neededProps.length, widgetType).not.toBe(0);
        }
        expect(namedShapes?.length, widgetType).not.toBe(0);
      }
    });

    it('names only props of the same entry in dependentRequired', () => {
      for (const widgetType of widgetTypes) {
        const entry = entryOf(widgetType);
        const propNames = Object.keys(entry.props ?? {});

        for (const [propName, neededProps] of Object.entries(entry.dependentRequired ?? {})) {
          expect(propNames, widgetType).toContain(propName);
          for (const neededProp of neededProps) {
            expect(propNames, `${widgetType}.${propName}`).toContain(neededProp);
          }
        }
      }
    });

    it('has in dependentRequired of card exactly the rule that a subtitle needs a title', () => {
      expect(entryOf('card').dependentRequired).toStrictEqual({ subtitle: ['title'] });
    });

    it('refers only to a named shape of the same entry, and names no shape without a use', () => {
      for (const widgetType of widgetTypes) {
        const entry = entryOf(widgetType);
        const names = Object.keys(entry.$defs ?? {});
        const references = everyShapeOf(entry).flatMap((shape) => shape.$ref ?? []);

        for (const reference of references) {
          expect(
            names.map((name) => `#/$defs/${name}`),
            widgetType,
          ).toContain(reference);
        }
        for (const name of names) {
          expect(references, widgetType).toContain(`#/$defs/${name}`);
        }
      }
    });

    it('has a named shape only in the entry of menu, whose items hold items', () => {
      const typesWithNamedShapes = widgetTypes.filter(
        (widgetType) => entryOf(widgetType).$defs !== undefined,
      );
      const namedShapes = entryOf('menu').$defs ?? {};

      expect(typesWithNamedShapes).toEqual(['menu']);
      expect(Object.keys(namedShapes)).toEqual(['menuItem']);
      expect(JSON.stringify(namedShapes['menuItem'])).toContain('"$ref":"#/$defs/menuItem"');
    });
  });

  describe('the shape of a prop', () => {
    it('has no branch for a `{{ }}` text, so the values of an enum stand alone', () => {
      expect(entryOf('button').props?.['variant']).toEqual({
        enum: ['filled', 'outlined', 'link'],
      });
    });

    it('keeps the limits of a number', () => {
      expect(entryOf('slider').props?.['step']).toEqual({ type: 'number', exclusiveMinimum: 0 });
      expect(entryOf('timePicker').props?.['minuteStep']).toEqual({ type: 'number', minimum: 1 });
    });

    it('has a format in the image address of image and in the address of link only', () => {
      const isMarked = (shape: AppPropShape) => shape.format !== undefined;
      const markedProps = widgetTypes.flatMap((widgetType) =>
        Object.entries(entryOf(widgetType).props ?? {})
          .filter(([, shape]) => withShapesInside([shape]).some(isMarked))
          .map(([propName]) => `${widgetType}.${propName}`),
      );
      const markedShapes = widgetTypes.flatMap((widgetType) =>
        everyShapeOf(entryOf(widgetType)).filter(isMarked),
      );

      expect(markedProps.sort()).toEqual(['image.src', 'link.href']);
      expect(entryOf('image').props?.['src'].format).toBe('image-url');
      expect(entryOf('link').props?.['href'].format).toBe('link-url');
      expect(markedShapes).toHaveLength(2);
    });

    it.each([
      ['select', 'options'],
      ['radiogroup', 'options'],
      ['checkboxGroup', 'options'],
      ['list', 'items'],
      ['dropdown', 'items'],
    ])('accepts an option with the value null in a %s', (type, optionsProp) => {
      const props = {
        [optionsProp]: [
          { label: 'Nobody', value: null },
          { label: 'Ann', value: 'ann' },
        ],
      };
      const body = [{ kind: 'input', type, path: 'owner', props }];

      expect(validatePageBody({ body }, { catalog }).issues).toEqual([]);
    });

    it('is any object for the row template of a repeater, which is a widget', () => {
      expect(entryOf('repeater').props?.['template']).toEqual({ type: 'object' });
      expect(entryOf('repeater').required).toEqual(['template']);
    });
  });
});
