import type { AppCatalog, AppCatalogEntry } from '../../catalog/app-catalog.js';
import { REPEATER_TYPE, ROW_TEMPLATE_PROP } from '../../decode/decode-widget.js';
import { isPlainObject } from '../../decode/describe-value.js';
import type { AppWidget } from '../../format/app-widget.js';
import { nameOfWidget } from '../../validate/check-names.js';
import { isSecretInput } from '../surface/secret-inputs.js';
import { validatorKeyOf } from './find-validator.js';

/** What the widgets of a page say about one value of its data. */
export type ValueShape = {
  /** An input edits the value. */
  isInput: boolean;
  /** The value is a date with a time, in this form. */
  dateTime?: AppCatalogEntry['dateTime'];
  /**
   * The value is secret, so the runtime does not keep it: the catalog or the `autocomplete` of an
   * input says it, or the catalog does not have the type of the input.
   */
  isSecret?: boolean;
  /** An input has a validation rule for the value. */
  hasRule?: boolean;
  /** The form writes it when the data has no key for the input. */
  defaultValue?: unknown;
  /** The values below it that have an input, by key. */
  readonly keys: Map<string, ValueShape>;
  /** Each item of the list, for the value of a repeater. */
  row?: ValueShape;
};

/** The number of widgets that data makes, as one number and one more for each row. */
type WidgetCount = {
  widgets: number;
  readonly repeaters: { path: readonly string[]; defaultValue: unknown; row: WidgetCount }[];
};

/** What the runtime knows about a widget with a name. A repeater makes one of them for each row. */
type NamedWidget = {
  /** For example `teams.items.people.items`. It is empty outside of all repeaters. */
  readonly rowPath: string;
  /** The value of an input. */
  readonly value?: ValueShape;
};

/** What the runtime knows about the data of a page before the form has any data. */
export type SurfaceShape = {
  readonly data: ValueShape;
  readonly widgets: ReadonlyMap<string, NamedWidget>;
  readonly count: WidgetCount;
};

/** The place whose widgets a visit reads: the page, or one row of a repeater. */
type Place = {
  shape: ValueShape;
  count: WidgetCount;
  /** The start of each path in the place. It is empty for the page, and `lines.items` for a row. */
  pathStart: string;
};

/**
 * The keys and the default values of one widget. The form copies them for each row, so a widget of
 * a row that has more of them counts as more than one widget.
 */
const PLACES_OF_ONE_WIDGET = 100;

/** The word for "each row" in the path of an input of a row template. */
const ROW_SEGMENT = 'items';
const ROW_INDEX = /^(?:0|[1-9]\d*)$/;

/**
 * Says if a key of a path is the index of a row.
 *
 * @param key - One key of a path.
 * @returns `true` for a whole number with no zero at its start.
 */
export function isRowIndex(key: string): boolean {
  return ROW_INDEX.test(key);
}

function newShape(): ValueShape {
  return { isInput: false, keys: new Map() };
}

/** Gives the keys from the place to the input. The row itself has no key. */
function keysInPlace(path: string, { pathStart }: Place): string[] {
  if (pathStart === '') {
    return path.split('.');
  }
  return path === pathStart ? [] : path.slice(pathStart.length + 1).split('.');
}

function shapeBelow(shape: ValueShape, keys: readonly string[]): ValueShape {
  return keys.reduce((parent, key) => {
    const known = parent.keys.get(key);
    if (known !== undefined) {
      return known;
    }
    const created = newShape();
    parent.keys.set(key, created);
    return created;
  }, shape);
}

/** Counts a value, each item of a list and each key of an object. */
function placesOf(value: unknown): number {
  if (typeof value !== 'object' || value === null) {
    return 1;
  }
  return Object.values(value).reduce<number>((places, item) => places + placesOf(item), 1);
}

function widgetsInRow(widget: AppWidget): number {
  const { props = {}, defaultValue } = widget as {
    props?: { readonly [name: string]: unknown };
    defaultValue?: unknown;
  };
  const places = Object.keys(widget).length + Object.keys(props).length + placesOf(defaultValue);
  return Math.ceil(places / PLACES_OF_ONE_WIDGET);
}

/**
 * A document has one template. A page that nobody checked can also have one for a state, such as
 * `template.short`.
 */
function rowTemplatesOf({ type, props = {} }: AppWidget): AppWidget[] {
  return type !== REPEATER_TYPE
    ? []
    : Object.entries(props)
        .filter(([key, value]) => key.split('.')[0] === ROW_TEMPLATE_PROP && isPlainObject(value))
        .map(([, template]) => template as AppWidget);
}

function readWidgets(
  widgets: readonly AppWidget[],
  place: Place,
  named: Map<string, NamedWidget>,
  catalog: AppCatalog,
): void {
  for (const widget of widgets) {
    place.count.widgets += place.pathStart === '' ? 1 : widgetsInRow(widget);
    if (widget.kind === 'layout') {
      readWidgets(widget.children, place, named, catalog);
    }
    const name = nameOfWidget(widget) as string;
    if (widget.kind !== 'input') {
      named.set(name, { rowPath: place.pathStart });
      continue;
    }
    const keys = keysInPlace(widget.path, place);
    const shape = shapeBelow(place.shape, keys);
    named.set(name, { rowPath: place.pathStart, value: shape });
    if (!shape.isInput) {
      // The form writes the default of the first input of a path.
      shape.isInput = true;
      shape.defaultValue = widget.defaultValue;
    }
    // The host of `redactSensitive` can give another catalog than the one of the validator. Nothing
    // says what an unknown type has.
    const entry = Object.hasOwn(catalog, widget.type) ? catalog[widget.type] : undefined;
    shape.dateTime ??= entry?.dateTime;
    shape.isSecret ||=
      entry === undefined || entry.sensitive === true || isSecretInput(widget.props);
    shape.hasRule ||= validatorKeyOf(widget) !== undefined;
    for (const template of rowTemplatesOf(widget)) {
      shape.row ??= newShape();
      const row: WidgetCount = { widgets: 0, repeaters: [] };
      place.count.repeaters.push({ path: keys, defaultValue: widget.defaultValue, row });
      const rowPlace = {
        shape: shape.row,
        count: row,
        pathStart: `${widget.path}.${ROW_SEGMENT}`,
      };
      readWidgets([template], rowPlace, named, catalog);
    }
  }
}

/**
 * Reads the paths of the inputs of a page and the number of its widgets.
 *
 * @param body - The widgets of a page body that the validator accepted.
 * @param catalog - It says which inputs have a date with a time, and which ones a secret value.
 * @returns The shape. It depends on no data.
 */
export function shapeOfSurface(body: readonly AppWidget[], catalog: AppCatalog): SurfaceShape {
  // The form puts one layout around the widgets of the page.
  const data = newShape();
  const count: WidgetCount = { widgets: 1, repeaters: [] };
  const widgets = new Map<string, NamedWidget>();
  readWidgets(body, { shape: data, count, pathStart: '' }, widgets, catalog);
  return { data, widgets, count };
}

/**
 * Reads a key of a value of the data.
 *
 * @param value - Any value.
 * @param key - A key of an object, or an index of a list.
 * @returns `undefined` for a key that the value does not have itself.
 */
export function childOf(value: unknown, key: string): unknown {
  return typeof value === 'object' && value !== null && Object.hasOwn(value, key)
    ? (value as Record<string, unknown>)[key]
    : undefined;
}

/**
 * Says if data makes more widgets than the limit. The visit ends at the limit, so the size of the
 * data does not count.
 *
 * @param shape - The shape of the page.
 * @param data - The data of the form.
 * @param mostWidgets - The limit.
 * @returns `true` when the form would have more widgets.
 */
export function makesTooManyWidgets(
  { count }: SurfaceShape,
  data: unknown,
  mostWidgets: number,
): boolean {
  let widgets = 0;
  const waiting: { count: WidgetCount; value: unknown }[] = [{ count, value: data }];
  for (let next = waiting.pop(); next !== undefined; next = waiting.pop()) {
    widgets += next.count.widgets;
    if (widgets > mostWidgets) {
      return true;
    }
    for (const { path, defaultValue, row } of next.count.repeaters) {
      const written = path.reduce(childOf, next.value);
      const rows = written === undefined ? defaultValue : written;
      if (!Array.isArray(rows)) {
        continue;
      }
      if (row.repeaters.length === 0) {
        widgets += rows.length * row.widgets;
      } else if (rows.length > mostWidgets) {
        return true;
      } else {
        waiting.push(...rows.map((value) => ({ count: row, value })));
      }
      if (widgets > mostWidgets) {
        return true;
      }
    }
  }
  return false;
}

/**
 * Gives the shape of one item of a list.
 *
 * @param shape - The shape of the list.
 * @param index - The index of the item.
 * @returns The shape of a row, with the inputs whose path has this index, such as `lines.0.code`.
 */
export function itemShapeOf(shape: ValueShape | undefined, index: number): ValueShape | undefined {
  if (shape?.row === undefined || shape.keys.size === 0) {
    return shape?.row ?? shape?.keys.get(String(index));
  }
  return joinedShapeOf(shape.row, shape.keys.get(String(index)));
}

/** Two inputs with one value share the shape of the first one, so a set of shapes knows it. */
function joinedShapeOf(first: ValueShape | undefined, second: ValueShape | undefined) {
  if (first === undefined || second === undefined || first.isInput) {
    return first ?? second;
  }
  const keys = new Map(first.keys);
  second.keys.forEach((below, key) => {
    keys.set(key, joinedShapeOf(keys.get(key), below) as ValueShape);
  });
  const isSecret = first.isSecret === true || second.isSecret === true;
  return { ...second, isSecret, row: first.row ?? second.row, keys };
}

/**
 * Lists the rows of the repeaters around a value.
 *
 * @param shape - The shape of the page.
 * @param path - The path of a value or of a row.
 * @returns The path of each row, the outermost first.
 * @example
 * rowPathsOf(shape, 'teams.2.devs.1.name'); // ['teams.2', 'teams.2.devs.1']
 */
export function rowPathsOf(shape: SurfaceShape, path: string): string[] {
  const keys = path.split('.');
  const rowPaths: string[] = [];
  let current: ValueShape | undefined = shape.data;
  keys.forEach((key, position) => {
    if (current?.row !== undefined && isRowIndex(key)) {
      rowPaths.push(keys.slice(0, position + 1).join('.'));
      current = itemShapeOf(current, Number(key));
    } else {
      current = current?.keys.get(key);
    }
  });
  return rowPaths;
}

/**
 * Finds the input that edits the value at a path of the data.
 *
 * @param shape - The shape of the page.
 * @param path - The keys with dots, and the index of a row, such as `lines.0.price`.
 * @param data - The data of the form. A row exists only when its list has the index.
 * @returns The shape of the value, or `undefined` when no input has the path.
 * @example
 * inputShapeAt(shape, 'lines.0.price', { lines: [{ price: 2 }] }); // { isInput: true, ... }
 * inputShapeAt(shape, 'lines.1.price', { lines: [{ price: 2 }] }); // undefined
 */
export function inputShapeAt(
  shape: SurfaceShape,
  path: string,
  data: unknown,
): ValueShape | undefined {
  const found = valueShapeAt(shape, path, data);
  return found?.isInput === true ? found : undefined;
}

/**
 * Finds what the widgets say about the value at a path of the data, also for a row or a group of
 * inputs.
 *
 * @param shape - The shape of the page.
 * @param path - The path, as for `inputShapeAt`.
 * @param data - The data of the form.
 * @returns The shape of the value, or `undefined` when no input edits it or a part of it.
 */
export function valueShapeAt(
  shape: SurfaceShape,
  path: string,
  data: unknown,
): ValueShape | undefined {
  let current: ValueShape | undefined = shape.data;
  let value = data;
  for (const key of path.split('.')) {
    if (current === undefined) {
      return undefined;
    }
    const isRow: boolean =
      Array.isArray(value) && isRowIndex(key) && Object.hasOwn(value as object, key);
    current = isRow ? itemShapeOf(current, Number(key)) : current.keys.get(key);
    value = childOf(value, key);
  }
  return current;
}
