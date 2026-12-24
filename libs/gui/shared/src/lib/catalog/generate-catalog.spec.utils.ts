import type { AppCatalogEntry, AppWidgetKind } from '@golemui/apps';
import { expect } from 'vitest';
import type { AddressTables } from '../../../tools/catalog/address-props.js';
import {
  buildCatalog,
  type BuiltCatalog,
  type WidgetList,
} from '../../../tools/catalog/build-catalog.js';
import type { DateTimeTable } from '../../../tools/catalog/date-time-inputs.js';
import { createSchemaDocuments } from '../../../tools/catalog/schema-documents.js';
import { type EventTables, guiEventTables } from '../../../tools/catalog/widget-events.js';

/** A schema file that a spec writes. */
export type SchemaFile = { readonly $id: string; readonly [keyword: string]: unknown };

/** The parts of a widget schema that a spec can change. */
export type WidgetSchemaOptions = {
  readonly kind?: string;
  readonly type?: string;
  readonly $defs?: { readonly [name: string]: unknown };
  readonly required?: readonly string[];
  /** The value of `dependentRequired` of the props object. With no value, the key is left out. */
  readonly dependentRequired?: unknown;
  readonly hasOn?: boolean;
  readonly patternProperties?: { readonly [pattern: string]: unknown };
  readonly additionalProperties?: unknown;
  /** The schema of `defaultValue`. With no value, an input has the schema of a text. */
  readonly defaultValue?: unknown;
  /** The schema of `children`. With no value, a layout has a list of any widgets with no limit. */
  readonly children?: unknown;
};

/** The base of the `$id` of each schema file of the specs. */
export const baseId = 'https://golemui.com/schemas/gui/';

/** A reference to the branch for a `{{ }}` text, from a component file. */
export const oneTemplateReference = { $ref: '../core/common.schema.json#/$defs/oneTemplate' };

/** A reference to the schema of any widget, from a component file. */
export const anyWidgetReference = { $ref: '../widgets.schema.json#/$defs/formWidget' };

/**
 * The place of the schema of a prop of the text input, as a message names it.
 *
 * @param keys - The name of the prop, and the keys of a place inside its schema.
 * @returns The place, as `<file>#<pointer>`.
 */
export function propPlace(...keys: string[]): string {
  return ['components/textinput.schema.json#/properties/props/properties', ...keys].join('/');
}

/** The common schema file of the specs. */
export const commonSchema: SchemaFile = {
  $id: `${baseId}core/common.schema.json`,
  $defs: {
    oneTemplate: { type: 'string', pattern: '^\\{\\{(?:[^}]|\\}[^}])*\\}\\}$' },
    localizable: {
      description: 'A text, or the key of a translation.',
      oneOf: [
        { type: 'string' },
        {
          type: 'object',
          properties: { key: { type: 'string' }, default: { type: 'string' } },
          required: ['key'],
          additionalProperties: false,
        },
      ],
    },
    on: {
      type: 'object',
      properties: {
        load: { type: 'string' },
        click: { type: 'string' },
        change: { type: 'string' },
        filter: { type: 'string' },
        blur: { type: 'string' },
      },
      patternProperties: {
        '^load\\.[^.]+$': { type: 'string' },
        '^click\\.[^.]+$': { type: 'string' },
        '^change\\.[^.]+$': { type: 'string' },
        '^filter\\.[^.]+$': { type: 'string' },
        '^blur\\.[^.]+$': { type: 'string' },
      },
      additionalProperties: false,
    },
    onOfAnInput: { $ref: '#/$defs/on' },
    baseWidget: {
      type: 'object',
      description: 'The keys of every widget.',
      properties: { type: { type: 'string' }, size: { type: 'number' } },
      required: ['type'],
    },
    node: {
      type: 'object',
      properties: { children: { type: 'array', items: { $ref: '#/$defs/node' } } },
    },
  },
};

const rangesSchema: SchemaFile = {
  $id: `${baseId}ranges.schema.json`,
  $defs: {
    isoTime: { type: 'string', pattern: '^[0-9]{2}:[0-9]{2}$', description: 'A time.' },
    oneTemplate: { type: 'string', pattern: '^[0-9]+$' },
    formWidget: { type: 'string', maxLength: 20 },
    node: {
      type: 'object',
      properties: { next: { $ref: '#/$defs/node' } },
    },
    actionItem: { $ref: '#/$defs/actionItemObject' },
    actionItemObject: {
      type: 'object',
      properties: { label: { type: 'string' } },
      required: ['label'],
      additionalProperties: false,
    },
    separatorItem: {
      type: 'object',
      properties: { separator: { const: true } },
      required: ['separator'],
      additionalProperties: false,
    },
  },
};

const layoutWidgetSchema: SchemaFile = {
  $id: `${baseId}layout-widget.schema.json`,
  oneOf: [{ $ref: './components/grid.schema.json' }],
};

const widgetsSchema: SchemaFile = {
  $id: `${baseId}widgets.schema.json`,
  $defs: {
    formWidget: { type: 'object', properties: { type: { type: 'string' } } },
    widgetLabel: { type: 'string', minLength: 1 },
  },
};

/** The schema of a key that the widgets of only one kind have, or no key for another schema. */
function keyOfOneKind(
  key: 'defaultValue' | 'children',
  written: unknown,
  schemaOfTheKind: unknown,
): { readonly [key: string]: unknown } {
  const schema = written ?? schemaOfTheKind;
  return schema === undefined ? {} : { [key]: schema };
}

/**
 * The schema file of a widget type, with a state key for each prop, as the schema files have. An
 * input has a `defaultValue`, and a layout has `children`.
 *
 * @param widgetType - The widget type. The file is `components/<type in lower case>.schema.json`.
 * @param kind - The kind of the widget type.
 * @param props - The schema of each prop.
 * @param options - The parts of the schema that a spec changes.
 * @returns The schema file.
 */
export function widgetSchema(
  widgetType: string,
  kind: AppWidgetKind,
  props: { readonly [name: string]: unknown },
  options: WidgetSchemaOptions = {},
): SchemaFile {
  const stateKeys = Object.fromEntries(
    Object.entries(props).map(([name, schema]) => [`^${name}\\.[^.]+$`, schema]),
  );
  return {
    $id: `${baseId}components/${widgetType.toLowerCase()}.schema.json`,
    ...(options.$defs === undefined ? {} : { $defs: options.$defs }),
    type: 'object',
    ...(options.required !== undefined && options.required.length > 0
      ? { required: ['kind', 'type', 'props'] }
      : {}),
    properties: {
      kind: { const: options.kind ?? kind },
      type: { const: options.type ?? widgetType },
      ...(options.hasOn === false ? {} : { on: { $ref: '../core/common.schema.json#/$defs/on' } }),
      ...keyOfOneKind(
        'defaultValue',
        options.defaultValue,
        kind === 'input' ? { type: 'string' } : undefined,
      ),
      ...keyOfOneKind(
        'children',
        options.children,
        kind === 'layout' ? { type: 'array', items: anyWidgetReference } : undefined,
      ),
      props: {
        type: 'object',
        properties: props,
        patternProperties: options.patternProperties ?? stateKeys,
        ...(options.required === undefined ? {} : { required: options.required }),
        ...(options.dependentRequired === undefined
          ? {}
          : { dependentRequired: options.dependentRequired }),
        additionalProperties: options.additionalProperties ?? false,
      },
    },
    unevaluatedProperties: false,
  };
}

/**
 * Builds a catalog from schema files that a spec writes, with the common schema files beside
 * them. A file of the spec with the `$id` of a common file takes its place. By default no type
 * sends an event of its own, no prop holds an address, no value is a date with a time, and no value
 * is secret.
 *
 * @param widgetLists - The widget types of each kind.
 * @param widgetSchemas - The schema files of the widget types, and any other file of the spec.
 * @param eventTables - The events that the widgets send.
 * @param addressTables - The props that hold an address.
 * @param dateTimeTable - The inputs whose value is a date with a time.
 * @param sensitiveTypes - The inputs whose value is secret.
 * @returns The catalog and the source names of its shapes.
 */
export function catalogOf(
  widgetLists: readonly WidgetList[],
  widgetSchemas: readonly SchemaFile[],
  eventTables: EventTables = { ...guiEventTables, onlyForSomeTypes: { filter: [] } },
  addressTables: AddressTables = { images: {}, links: {}, others: {} },
  dateTimeTable: DateTimeTable = {},
  sensitiveTypes: readonly string[] = [],
): BuiltCatalog {
  const idsOfTheSpec = new Set(widgetSchemas.map((schema) => schema.$id));
  const commonFiles = [commonSchema, rangesSchema, layoutWidgetSchema, widgetsSchema].filter(
    (schema) => !idsOfTheSpec.has(schema.$id),
  );
  const files = [...commonFiles, ...widgetSchemas].map((content) => ({
    file: content.$id.replace(baseId, ''),
    content,
  }));
  return buildCatalog({
    widgetLists,
    documents: createSchemaDocuments(files),
    componentSchemasFolder: 'components',
    eventTables,
    addressTables,
    dateTimeTable,
    sensitiveTypes,
  });
}

/**
 * Builds the entry of a widget type that is alone in the widget list of its kind.
 *
 * @param kind - The kind of the widget type.
 * @param widgetType - The widget type.
 * @param props - The schema of each prop.
 * @param options - The parts of the schema that a spec changes.
 * @returns The entry of the widget type.
 */
export function entryOf(
  kind: AppWidgetKind,
  widgetType: string,
  props: { readonly [name: string]: unknown },
  options: WidgetSchemaOptions = {},
): AppCatalogEntry {
  const { catalog } = catalogOf(
    [{ kind, types: [widgetType] }],
    [widgetSchema(widgetType, kind, props, options)],
  );
  return catalog[widgetType] as AppCatalogEntry;
}

/**
 * Builds the entry of a text input with these props.
 *
 * @param props - The schema of each prop.
 * @param options - The parts of the schema that a spec changes.
 * @returns The entry of the text input.
 */
export function inputEntry(
  props: { readonly [name: string]: unknown },
  options: WidgetSchemaOptions = {},
): AppCatalogEntry {
  return entryOf('input', 'textinput', props, options);
}

/**
 * Checks that a build stops with a message that names the place first and contains the word of
 * the cause.
 *
 * @param build - The build that must stop.
 * @param place - The file and the JSON Pointer, as `<file>#<pointer>`.
 * @param cause - A word of the message that names the cause.
 */
export function expectStop(build: () => unknown, place: string, cause: string): void {
  let message = 'The generator did not stop.';
  try {
    build();
  } catch (error) {
    message = error instanceof Error ? error.message : String(error);
  }
  expect(message.startsWith(`${place}: `), message).toBe(true);
  expect(message).toContain(cause);
}
