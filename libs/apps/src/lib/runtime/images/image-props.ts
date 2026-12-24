import type { AppCatalog, AppPropShape } from '../../catalog/app-catalog.js';
import {
  allShapesOfValue,
  imageShapesOf,
  type ShapeSearch,
  shapesOfKey,
} from '../../validate/check-image-urls.js';
import { shapeReader } from '../../validate/check-shape.js';
import { faultOfImageAddress } from '../../validate/image-address.js';

/**
 * Gets the result of the check for each computed prop that can have an image.
 *
 * @param uid - The widget.
 * @param propName - The prop of the catalog.
 * @param hasRefusedImage - `true` when the check took an address out of the value.
 */
export type NoteImages = (uid: string, propName: string, hasRefusedImage: boolean) => void;

/**
 * Gives the value that a widget gets for a computed prop.
 *
 * @param widgetType - The type of the widget, as the catalog names it.
 * @param propName - The prop of the catalog.
 * @param value - The computed value.
 * @param uid - The widget.
 * @param noteImages - Gets the result of the check.
 * @returns The same value, or a copy with no refused address.
 */
export type ChangeComputedProp = (
  widgetType: string,
  propName: string,
  value: unknown,
  uid: string,
  noteImages: NoteImages,
) => unknown;

/** What the check of one value needs. */
type Check = {
  readonly search: ShapeSearch;
  readonly allowedOrigins: ReadonlySet<string>;
  hasRefusedImage: boolean;
};

/** An expression can write a function with such a name, and it decides the text of the object. */
const TEXT_METHODS = ['toString', 'valueOf', Symbol.toPrimitive] as const;

/**
 * An expression can give an object a prototype with an address. The shapes of the catalog say
 * nothing about it, so the widget gets a copy with only the own keys. An object of a class stays,
 * because `for` does not list the methods of a class.
 */
function withOwnKeysOnly(value: object): object {
  for (const key in value) {
    if (!Object.hasOwn(value, key)) {
      return { ...value };
    }
  }
  return value;
}

/** Says if the text of an object names no address, because it is `[object Object]`. */
function hasNoOwnText(value: object): boolean {
  return TEXT_METHODS.every((name) => {
    const method: unknown = Reflect.get(value, name);
    return typeof method !== 'function' || method === Reflect.get(Object.prototype, name);
  });
}

function isAddress({ format }: AppPropShape): boolean {
  return format === 'image-url';
}

/** The text that a browser makes from a value in the place of an address. */
function textOf(value: unknown): string | undefined {
  try {
    return String(value);
  } catch {
    return undefined;
  }
}

/** Gives the text and not the value, because an object can give another text at each call. */
function checkedAddress(value: unknown, check: Check): string | undefined {
  const address = textOf(value);
  // The rule reads `{{` as an expression that is not computed yet, and here it is a part of the
  // address. The change keeps the server that a browser reads.
  const whole = address?.replaceAll('{{', '%7B%7B');
  if (whole === undefined || faultOfImageAddress(whole, check.allowedOrigins) !== undefined) {
    check.hasRefusedImage = true;
    return undefined;
  }
  return address;
}

/** Gives the same list when no item changes. */
function checkedList(
  list: readonly unknown[],
  shapes: readonly AppPropShape[],
  check: Check,
): unknown {
  const allShapes = allShapesOfValue(list, shapes, check.search);
  const addressShapes = allShapes.filter(isAddress);
  const itemShapes = allShapes.flatMap(({ items }) => (items === undefined ? [] : [items]));
  if (itemShapes.length === 0 && addressShapes.length > 0) {
    return checkedAddress(list, check);
  }
  // The text of a list starts with its first item, so each item can be the address.
  const shapesOfItem = [...itemShapes, ...addressShapes];
  const items = list.map((item) => checkedValue(item, shapesOfItem, check));
  return items.some((item, index) => !Object.is(item, list[index])) ? items : list;
}

/** Gives the same object when no key changes and it has only own keys. */
function checkedObject(value: object, shapes: readonly AppPropShape[], check: Check): unknown {
  const ownValue = withOwnKeysOnly(value);
  const allShapes = allShapesOfValue(ownValue, shapes, check.search);
  if (allShapes.some(isAddress) && !hasNoOwnText(ownValue)) {
    return checkedAddress(ownValue, check);
  }
  const entries = Object.entries(ownValue);
  const changed = entries.flatMap(([key, item]) => {
    const newItem = checkedValue(item, shapesOfKey(key, allShapes), check);
    return Object.is(newItem, item) ? [] : [[key, newItem] as const];
  });
  // `fromEntries` writes also the key `__proto__` as a key of the data.
  return changed.length === 0 ? ownValue : Object.fromEntries([...entries, ...changed]);
}

/**
 * Checks a value and everything inside it.
 *
 * @returns The same value when nothing in it changes, so that the widget is not drawn again.
 */
function checkedValue(value: unknown, shapes: readonly AppPropShape[], check: Check): unknown {
  if (shapes.length === 0) {
    return value;
  }
  if (Array.isArray(value)) {
    return checkedList(value, shapes, check);
  }
  if (typeof value === 'object' && value !== null) {
    return checkedObject(value, shapes, check);
  }
  // The text of another value, such as `false`, names no server.
  const isChecked =
    typeof value === 'string' && allShapesOfValue(value, shapes, check.search).some(isAddress);
  return isChecked ? checkedAddress(value, check) : value;
}

/**
 * Creates the function that takes an address out of a computed prop when the host does not allow
 * its server. An expression can write a value of the page into the address, and the browser would
 * send it to that server.
 *
 * @param catalog - The widget set. It marks the address of an image with `format: 'image-url'`,
 * also inside a list or an object.
 * @param allowedOrigins - The checked option `imageOrigins`.
 * @returns The function. A refused address becomes `undefined`, so the widget makes no request.
 * @example
 * const changeProp = createImageProps(guiCatalog, ['https://cdn.example.com']);
 * changeProp('image', 'src', 'https://cdn.example.com/a.png', 'photo', note); // the same address
 * changeProp('image', 'src', 'https://evil.example/?card=4111', 'photo', note); // undefined
 */
export function createImageProps(
  catalog: AppCatalog,
  allowedOrigins: readonly string[],
): ChangeComputedProp {
  const imageShapes = imageShapesOf(catalog);
  const origins = new Set(allowedOrigins);
  const patterns = new Map();
  const shapesOfTypes = new Map<string, ReadonlyMap<string, AppPropShape>>();
  for (const [widgetType, { props = {} }] of Object.entries(catalog)) {
    const shapes = Object.entries(props).filter(([, shape]) => imageShapes.has(shape));
    if (shapes.length > 0) {
      shapesOfTypes.set(widgetType, new Map(shapes));
    }
  }
  return (widgetType, propName, value, uid, noteImages) => {
    const shape = shapesOfTypes.get(widgetType)?.get(propName);
    if (shape === undefined) {
      return value;
    }
    const namedShapes = catalog[widgetType].$defs ?? {};
    const search = {
      namedShapes,
      fitsShape: shapeReader(namedShapes, patterns),
      // Nothing else checks a computed value, so each branch of a union counts.
      readsAllBranches: true,
    };
    const check: Check = { search, allowedOrigins: origins, hasRefusedImage: false };
    const checked = checkedValue(value, [shape], check);
    noteImages(uid, propName, check.hasRefusedImage);
    return checked;
  };
}
