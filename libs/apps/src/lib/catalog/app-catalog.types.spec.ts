import { describe, expectTypeOf, it } from 'vitest';
import type {
  AppCatalog as PublicAppCatalog,
  AppCatalogEntry as PublicAppCatalogEntry,
  AppPropShape as PublicAppPropShape,
} from '../../index';
import type { AppWidgetKind } from '../format/app-widget';
import type { AppCatalog, AppCatalogEntry, AppPropShape } from './app-catalog';

/** Gives the value back. The call checks the value against the type parameter. */
function accept<Value>(value: Value): Value {
  return value;
}

type TypeName = 'string' | 'number' | 'integer' | 'boolean' | 'array' | 'object' | 'null';
type Constant = string | number | boolean | null;

describe('a prop shape', () => {
  it('accepts an empty object, which allows every value', () => {
    accept<AppPropShape>({});
  });

  it('has exactly the keywords of this type, each one optional and read-only', () => {
    expectTypeOf<AppPropShape>().toEqualTypeOf<{
      readonly type?: TypeName | readonly TypeName[];
      readonly enum?: readonly Constant[];
      readonly const?: Constant;
      readonly anyOf?: readonly AppPropShape[];
      readonly $ref?: `#/$defs/${string}`;
      readonly minLength?: number;
      readonly maxLength?: number;
      readonly pattern?: string;
      readonly format?: 'image-url' | 'link-url';
      readonly minimum?: number;
      readonly maximum?: number;
      readonly exclusiveMinimum?: number;
      readonly exclusiveMaximum?: number;
      readonly items?: AppPropShape;
      readonly minItems?: number;
      readonly maxItems?: number;
      readonly properties?: { readonly [key: string]: AppPropShape };
      readonly required?: readonly string[];
      readonly additionalProperties?: boolean | AppPropShape;
      readonly minProperties?: number;
      readonly maxProperties?: number;
    }>();
  });

  it('names one JSON type or a list of JSON types', () => {
    accept<AppPropShape>({ type: 'string' });
    accept<AppPropShape>({ type: 'number' });
    accept<AppPropShape>({ type: 'integer' });
    accept<AppPropShape>({ type: 'boolean' });
    accept<AppPropShape>({ type: 'array' });
    accept<AppPropShape>({ type: 'object' });
    accept<AppPropShape>({ type: 'null' });
    accept<AppPropShape>({ type: ['string', 'number', 'object'] });
  });

  it('rejects a type name that JSON does not have', () => {
    // @ts-expect-error `text` is no JSON type
    accept<AppPropShape>({ type: 'text' });
    // @ts-expect-error `date` is no JSON type
    accept<AppPropShape>({ type: ['string', 'date'] });
    // @ts-expect-error a type is a name, not a number
    accept<AppPropShape>({ type: 1 });
  });

  it('lists the allowed values with `enum`, or the one allowed value with `const`', () => {
    accept<AppPropShape>({ enum: ['filled', 'outlined', 'link'] });
    accept<AppPropShape>({ enum: [1, 2, true, null] });
    accept<AppPropShape>({ const: 'auto' });
    accept<AppPropShape>({ const: 0 });
    accept<AppPropShape>({ const: false });
    accept<AppPropShape>({ const: null });
  });

  it('rejects an object or a list as an allowed value', () => {
    // @ts-expect-error an allowed value is a text, a number, a boolean or null
    accept<AppPropShape>({ enum: [{ value: 'filled' }] });
    // @ts-expect-error `enum` is a list of values
    accept<AppPropShape>({ enum: 'filled' });
    // @ts-expect-error the one allowed value is no list
    accept<AppPropShape>({ const: ['auto'] });
    // @ts-expect-error the one allowed value is no object
    accept<AppPropShape>({ const: { value: 'auto' } });
  });

  it('accepts a value that fits one of several shapes with `anyOf`', () => {
    accept<AppPropShape>({ anyOf: [{ type: 'integer', minimum: 1 }, { const: 'auto' }] });
  });

  it('rejects an `anyOf` that is no list of shapes', () => {
    // @ts-expect-error a member of `anyOf` is a shape, not a type name
    accept<AppPropShape>({ anyOf: ['integer'] });
    // @ts-expect-error `anyOf` is a list
    accept<AppPropShape>({ anyOf: { type: 'integer' } });
  });

  it('limits the length and the form of a text', () => {
    accept<AppPropShape>({ type: 'string', minLength: 1, maxLength: 5 });
    accept<AppPropShape>({ type: 'string', pattern: '^[0-9]{2}:[0-9]{2}$' });
  });

  it('rejects a text limit of a wrong type', () => {
    // @ts-expect-error the smallest length is a number
    accept<AppPropShape>({ minLength: '1' });
    // @ts-expect-error the largest length is a number
    accept<AppPropShape>({ maxLength: '5' });
    // @ts-expect-error a pattern is a text, not a regular expression object
    accept<AppPropShape>({ pattern: /^[0-9]+$/ });
  });

  it('marks a text that is the address of an image, at each depth', () => {
    accept<AppPropShape>({ type: 'string', format: 'image-url' });
    accept<AppPropShape>({
      type: 'array',
      items: { properties: { photo: { type: 'string', format: 'image-url' } } },
    });
  });

  it('marks a text that is the address of a link', () => {
    accept<AppPropShape>({ type: 'string', format: 'link-url' });
  });

  it('rejects each other format', () => {
    // @ts-expect-error `date` is no format of a prop shape
    accept<AppPropShape>({ type: 'string', format: 'date' });
    // @ts-expect-error `uri` is no format of a prop shape
    accept<AppPropShape>({ type: 'string', format: 'uri' });
  });

  it('limits a number, with or without the limit itself', () => {
    accept<AppPropShape>({ type: 'number', minimum: 0, maximum: 10 });
    accept<AppPropShape>({ type: 'number', exclusiveMinimum: 0, exclusiveMaximum: 1 });
  });

  it('rejects a number limit that is no number', () => {
    // @ts-expect-error the smallest value is a number
    accept<AppPropShape>({ minimum: '0' });
    // @ts-expect-error the largest value is a number
    accept<AppPropShape>({ maximum: '10' });
    // @ts-expect-error the limit below the value is a number, not a flag
    accept<AppPropShape>({ exclusiveMinimum: true });
    // @ts-expect-error the limit above the value is a number, not a flag
    accept<AppPropShape>({ exclusiveMaximum: true });
  });

  it('describes every item of a list with one shape, and limits the number of items', () => {
    accept<AppPropShape>({ type: 'array', items: { type: 'string' }, minItems: 1, maxItems: 3 });
  });

  it('rejects a list of shapes in `items` and an item limit that is no number', () => {
    // @ts-expect-error `items` is one shape for every item
    accept<AppPropShape>({ items: [{ type: 'string' }] });
    // @ts-expect-error the smallest number of items is a number
    accept<AppPropShape>({ minItems: '1' });
    // @ts-expect-error the largest number of items is a number
    accept<AppPropShape>({ maxItems: '3' });
  });

  it('describes the keys of an object', () => {
    accept<AppPropShape>({
      type: 'object',
      properties: { lat: { type: 'number' }, lng: { type: 'number' } },
      required: ['lat', 'lng'],
      additionalProperties: false,
      minProperties: 2,
      maxProperties: 2,
    });
    accept<AppPropShape>({ type: 'object', additionalProperties: { type: 'boolean' } });
    accept<AppPropShape>({ type: 'object', additionalProperties: true });
  });

  it('rejects a wrong value in a keyword of an object', () => {
    // @ts-expect-error the shape of a key is a shape, not a type name
    accept<AppPropShape>({ properties: { lat: 'number' } });
    // @ts-expect-error `required` is a list of key names
    accept<AppPropShape>({ required: 'lat' });
    // @ts-expect-error a required key is a text
    accept<AppPropShape>({ required: [1] });
    // @ts-expect-error the rule of the other keys is a boolean or a shape
    accept<AppPropShape>({ additionalProperties: 'none' });
    // @ts-expect-error the smallest number of keys is a number
    accept<AppPropShape>({ minProperties: '1' });
    // @ts-expect-error the largest number of keys is a number
    accept<AppPropShape>({ maxProperties: '2' });
  });

  it('refers to a named shape of its catalog entry', () => {
    accept<AppPropShape>({ $ref: '#/$defs/menuItem' });
    accept<AppPropShape>({ type: 'array', items: { $ref: '#/$defs/menuItem' } });
  });

  it('rejects a reference that does not start with `#/$defs/`', () => {
    // @ts-expect-error a reference is `#/$defs/` and the name of the shape
    accept<AppPropShape>({ $ref: 'menuItem' });
    // @ts-expect-error `#/definitions/` is not the place of the named shapes
    accept<AppPropShape>({ $ref: '#/definitions/menuItem' });
    // @ts-expect-error a reference names no other document
    accept<AppPropShape>({ $ref: 'https://example.com/menu-item.schema.json' });
  });

  it('rejects a keyword of JSON Schema that is not in the list', () => {
    // @ts-expect-error `allOf` is no keyword of a prop shape
    accept<AppPropShape>({ allOf: [{ type: 'string' }] });
    // @ts-expect-error `oneOf` is no keyword of a prop shape
    accept<AppPropShape>({ oneOf: [{ type: 'string' }] });
    // @ts-expect-error `not` is no keyword of a prop shape
    accept<AppPropShape>({ not: { type: 'string' } });
    // @ts-expect-error `if` is no keyword of a prop shape
    accept<AppPropShape>({ if: { type: 'string' } });
    // @ts-expect-error `contentMediaType` is no keyword of a prop shape
    accept<AppPropShape>({ type: 'string', contentMediaType: 'image/png' });
    // @ts-expect-error `multipleOf` is no keyword of a prop shape
    accept<AppPropShape>({ type: 'number', multipleOf: 5 });
    // @ts-expect-error `uniqueItems` is no keyword of a prop shape
    accept<AppPropShape>({ type: 'array', uniqueItems: true });
    // @ts-expect-error `prefixItems` is no keyword of a prop shape
    accept<AppPropShape>({ type: 'array', prefixItems: [{ type: 'string' }] });
    // @ts-expect-error `patternProperties` is no keyword of a prop shape
    accept<AppPropShape>({ type: 'object', patternProperties: {} });
    // @ts-expect-error `description` is no keyword of a prop shape
    accept<AppPropShape>({ type: 'string', description: 'The name of the customer' });
    // @ts-expect-error `default` is no keyword of a prop shape
    accept<AppPropShape>({ type: 'string', default: 'road' });
  });

  it('accepts a shape that is declared with `as const`', () => {
    const shape = {
      type: ['object', 'null'],
      properties: { mode: { enum: ['road', 'satellite'] } },
      required: ['mode'],
      anyOf: [{ minProperties: 1 }],
    } as const;

    expectTypeOf(shape).toExtend<AppPropShape>();
  });
});

describe('a catalog entry', () => {
  it('has exactly the keys of this type, each one read-only', () => {
    expectTypeOf<AppCatalogEntry>().toEqualTypeOf<{
      readonly kind: AppWidgetKind;
      readonly events: readonly string[];
      readonly props?: { readonly [name: string]: AppPropShape };
      readonly required?: readonly string[];
      readonly dependentRequired?: { readonly [prop: string]: readonly string[] };
      readonly defaultValue?: AppPropShape;
      readonly dateTime?: 'value' | 'range' | 'ranges';
      readonly sensitive?: boolean;
      readonly minChildren?: number;
      readonly maxChildren?: number;
      readonly $defs?: { readonly [name: string]: AppPropShape };
    }>();
  });

  it('has the kind of the widget type and the events that the widget sends', () => {
    accept<AppCatalogEntry>({ kind: 'input', events: ['load', 'change', 'blur'] });
    accept<AppCatalogEntry>({ kind: 'action', events: ['load', 'click'] });
    accept<AppCatalogEntry>({ kind: 'layout', events: ['change'] });
    accept<AppCatalogEntry>({ kind: 'display', events: [] });
  });

  it('rejects an entry with no kind or with no events', () => {
    // @ts-expect-error an entry needs the key `kind`
    accept<AppCatalogEntry>({ events: [] });
    // @ts-expect-error an entry needs the key `events`
    accept<AppCatalogEntry>({ kind: 'display' });
  });

  it('rejects a kind that a widget cannot have', () => {
    // @ts-expect-error `custom` is no kind of a widget
    accept<AppCatalogEntry>({ kind: 'custom', events: [] });
  });

  it('rejects events that are no list of texts', () => {
    // @ts-expect-error the name of an event is a text
    accept<AppCatalogEntry>({ kind: 'action', events: [1] });
    // @ts-expect-error the events are a list
    accept<AppCatalogEntry>({ kind: 'action', events: 'click' });
  });

  it('maps each prop to its shape and lists the required props', () => {
    accept<AppCatalogEntry>({
      kind: 'input',
      events: ['load', 'change', 'blur'],
      props: {
        zoom: { type: 'integer', minimum: 1, maximum: 20 },
        mode: { enum: ['road', 'satellite'] },
        center: {
          type: 'object',
          properties: { lat: { type: 'number' }, lng: { type: 'number' } },
          required: ['lat', 'lng'],
          additionalProperties: false,
        },
      },
      required: ['center'],
    });
  });

  it('accepts an entry with no props and an entry with an empty map of props', () => {
    accept<AppCatalogEntry>({ kind: 'display', events: [] });
    accept<AppCatalogEntry>({ kind: 'display', events: [], props: {} });
  });

  it('rejects the name of a type in the place of a prop shape', () => {
    accept<AppCatalogEntry>({
      kind: 'input',
      events: [],
      // @ts-expect-error the shape of a prop is an object
      props: { zoom: 'number' },
    });
  });

  it('rejects required props that are no list of texts', () => {
    // @ts-expect-error `required` is a list of prop names
    accept<AppCatalogEntry>({ kind: 'input', events: [], required: 'center' });
    // @ts-expect-error a required prop is a text
    accept<AppCatalogEntry>({ kind: 'input', events: [], required: [1] });
  });

  it('lists the props that another prop needs', () => {
    accept<AppCatalogEntry>({
      kind: 'layout',
      events: [],
      props: { title: { type: 'string' }, subtitle: { type: 'string' } },
      dependentRequired: { subtitle: ['title'] },
    });

    const card = {
      kind: 'layout',
      events: [],
      props: { title: { type: 'string' }, subtitle: { type: 'string' } },
      dependentRequired: { subtitle: ['title'] },
    } as const;

    expectTypeOf(card).toExtend<AppCatalogEntry>();
  });

  it('rejects needed props that are no map from a prop to a list of prop names', () => {
    accept<AppCatalogEntry>({
      kind: 'layout',
      events: [],
      // @ts-expect-error `dependentRequired` is a map
      dependentRequired: 'subtitle',
    });
    accept<AppCatalogEntry>({
      kind: 'layout',
      events: [],
      // @ts-expect-error the value of a key is a list of prop names
      dependentRequired: { subtitle: 'title' },
    });
    accept<AppCatalogEntry>({
      kind: 'layout',
      events: [],
      // @ts-expect-error a needed prop is a text
      dependentRequired: { subtitle: [1] },
    });
  });

  it('has the shape of the first value of an input', () => {
    accept<AppCatalogEntry>({ kind: 'input', events: [], defaultValue: { type: 'boolean' } });
    // @ts-expect-error the shape of a first value is an object
    accept<AppCatalogEntry>({ kind: 'input', events: [], defaultValue: 'boolean' });
  });

  it('says how an input writes a date with a time', () => {
    accept<AppCatalogEntry>({ kind: 'input', events: [], dateTime: 'value' });
    accept<AppCatalogEntry>({ kind: 'input', events: [], dateTime: 'range' });
    accept<AppCatalogEntry>({ kind: 'input', events: [], dateTime: 'ranges' });
    // @ts-expect-error the key has one of three texts
    accept<AppCatalogEntry>({ kind: 'input', events: [], dateTime: true });
  });

  it('says that the value of an input is secret', () => {
    accept<AppCatalogEntry>({ kind: 'input', events: [], sensitive: true });
    // @ts-expect-error the key has a boolean
    accept<AppCatalogEntry>({ kind: 'input', events: [], sensitive: 'password' });
  });

  it('has the smallest and the largest number of children, each one alone or both', () => {
    accept<AppCatalogEntry>({ kind: 'layout', events: [], minChildren: 2 });
    accept<AppCatalogEntry>({ kind: 'layout', events: [], maxChildren: 3 });
    accept<AppCatalogEntry>({ kind: 'layout', events: [], minChildren: 2, maxChildren: 2 });
    // @ts-expect-error a number of children is a number
    accept<AppCatalogEntry>({ kind: 'layout', events: [], minChildren: '2' });
    // @ts-expect-error a number of children is a number
    accept<AppCatalogEntry>({ kind: 'layout', events: [], maxChildren: [3] });
  });

  it('holds named shapes, so that a shape can contain itself', () => {
    accept<AppCatalogEntry>({
      kind: 'action',
      events: ['load', 'click'],
      props: { items: { type: 'array', items: { $ref: '#/$defs/menuItem' } } },
      required: ['items'],
      $defs: {
        menuItem: {
          type: 'object',
          properties: {
            label: { type: 'string' },
            items: { type: 'array', items: { $ref: '#/$defs/menuItem' } },
          },
          required: ['label'],
          additionalProperties: false,
        },
      },
    });
  });

  it('rejects a named shape that is no shape', () => {
    accept<AppCatalogEntry>({
      kind: 'action',
      events: [],
      // @ts-expect-error a named shape is an object
      $defs: { menuItem: 'object' },
    });
  });

  it('rejects an unknown key', () => {
    // @ts-expect-error an entry has no key `type`: the key of the catalog is the widget type
    accept<AppCatalogEntry>({ kind: 'display', events: [], type: 'badge' });
    // @ts-expect-error an entry has no key `description`
    accept<AppCatalogEntry>({ kind: 'display', events: [], description: 'A small label' });
  });

  it('accepts an entry that is declared with `as const`', () => {
    const entry = {
      kind: 'input',
      events: ['load', 'change', 'blur'],
      props: { zoom: { type: 'integer' } },
      required: ['zoom'],
    } as const;

    expectTypeOf(entry).toExtend<AppCatalogEntry>();
  });
});

describe('a catalog', () => {
  const badge: AppCatalogEntry = {
    kind: 'display',
    events: [],
    props: { text: { type: 'string' } },
    required: ['text'],
  };
  const mapPicker: AppCatalogEntry = { kind: 'input', events: ['load', 'change', 'blur'] };

  it('maps a widget type to its entry, read-only', () => {
    expectTypeOf<AppCatalog>().toEqualTypeOf<{ readonly [widgetType: string]: AppCatalogEntry }>();
    accept<AppCatalog>({ badge });
    accept<AppCatalog>({});
  });

  it('accepts the entries of a host beside the entries of another catalog', () => {
    const widgetSetCatalog: AppCatalog = { badge };

    accept<AppCatalog>({ ...widgetSetCatalog, 'acme-mapPicker': mapPicker });
  });

  it('accepts an object with a fixed list of widget types', () => {
    expectTypeOf<{
      readonly badge: AppCatalogEntry;
      readonly 'acme-mapPicker': AppCatalogEntry;
    }>().toExtend<AppCatalog>();
    expectTypeOf<Record<'badge' | 'acme-mapPicker', AppCatalogEntry>>().toExtend<AppCatalog>();
  });

  it('rejects a value that is no entry', () => {
    // @ts-expect-error the value of a widget type is an entry, not the name of a kind
    accept<AppCatalog>({ badge: 'display' });
    // @ts-expect-error an entry needs the key `events`
    accept<AppCatalog>({ badge: { kind: 'display' } });
  });
});

describe('the public entry of the package', () => {
  it('exports the types of a catalog', () => {
    expectTypeOf<PublicAppCatalog>().toEqualTypeOf<AppCatalog>();
    expectTypeOf<PublicAppCatalogEntry>().toEqualTypeOf<AppCatalogEntry>();
    expectTypeOf<PublicAppPropShape>().toEqualTypeOf<AppPropShape>();
  });
});
