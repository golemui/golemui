import type { AppCatalog, AppPropShape } from '../catalog/app-catalog.js';
import type { DecodeContext } from '../decode/decoders.js';
import { reportCostlyIssue } from '../decode/decoders.js';
import { isPlainObject } from '../decode/describe-value.js';
import { childPointer } from '../decode/json-pointer.js';
import type { CompiledPatterns, FitsShape, NamedShapes } from './check-shape.js';
import { shapeNameOf, shapeReader } from './check-shape.js';
import { innerShapesOf } from './decode-catalog.js';
import { faultOfImageAddress } from './image-address.js';
import type { WrittenValue } from './report-shape-problem.js';
import { wordsOfPlace } from './report-shape-problem.js';

const ALSO_ALLOWED =
  ' An address with no origin, such as "/photo.png", and a data: address of an image pass';

/** What the rule about the addresses of images reads in one call. */
export type ImageRules = {
  /** The origins that the host allows, each one in the form that the rule compares. */
  allowedOrigins: ReadonlySet<string>;
  /** The shapes of props and of first values that hold the address of an image. */
  imageShapes: ReadonlySet<AppPropShape>;
};

/** The parts of the state of a call that the rule needs. */
type RulesOfCall = {
  context: DecodeContext;
  patterns: CompiledPatterns;
  /** `undefined` when the host gave no list of origins. */
  images: ImageRules | undefined;
};

/** An address of an image that the host does not allow. */
type ImageFault = {
  /** A JSON Pointer that starts at the searched value. */
  pointer: string;
  /** The words for the fault, such as `it has the scheme "blob:"`. */
  fault: string;
};

type Search = {
  namedShapes: NamedShapes;
  fitsShape: FitsShape;
  visit: (address: string, pointer: string) => void;
};

/** Says if a shape marks the address of an image, at any depth. */
function marksImage(
  shape: AppPropShape,
  namedShapes: NamedShapes,
  readNames: Set<string>,
): boolean {
  if (shape.format === 'image-url') {
    return true;
  }
  if (shape.$ref !== undefined) {
    const name = shapeNameOf(shape.$ref);
    if (!readNames.has(name)) {
      readNames.add(name);
      if (marksImage(namedShapes[name], namedShapes, readNames)) {
        return true;
      }
    }
  }
  return innerShapesOf(shape, '').some((inner) => marksImage(inner.shape, namedShapes, readNames));
}

/**
 * Finds the shapes of a catalog that hold the address of an image.
 *
 * @param catalog - A catalog that passed its check.
 * @returns The shape of each prop and of each first value that marks an address, at any depth.
 */
export function imageShapesOf(catalog: AppCatalog): ReadonlySet<AppPropShape> {
  const imageShapes = new Set<AppPropShape>();
  for (const { props = {}, defaultValue, $defs = {} } of Object.values(catalog)) {
    const shapes = Object.values(props);
    if (defaultValue !== undefined) {
      shapes.push(defaultValue);
    }
    for (const shape of shapes) {
      if (marksImage(shape, $defs, new Set())) {
        imageShapes.add(shape);
      }
    }
  }
  return imageShapes;
}

/**
 * Adds the shapes behind each `$ref`, and each branch of a union that the value fits. Another
 * branch says nothing about the value.
 */
function allShapesOfValue(
  value: unknown,
  shapes: readonly AppPropShape[],
  { namedShapes, fitsShape }: Search,
): AppPropShape[] {
  const allShapes = new Set(shapes);
  // The loop also reads the shapes that it adds.
  for (const shape of allShapes) {
    if (shape.$ref !== undefined) {
      allShapes.add(namedShapes[shapeNameOf(shape.$ref)]);
    }
    for (const branch of shape.anyOf ?? []) {
      if (fitsShape(value, branch)) {
        allShapes.add(branch);
      }
    }
  }
  return [...allShapes];
}

/** The shapes that a list of shapes gives to the value of one key. */
function shapesOfKey(key: string, shapes: readonly AppPropShape[]): AppPropShape[] {
  return shapes.flatMap(({ properties = {}, additionalProperties }) => {
    const shape = Object.hasOwn(properties, key) ? properties[key] : additionalProperties;
    return typeof shape === 'object' ? [shape] : [];
  });
}

/**
 * Visits each text of a value that a shape marks as the address of an image. The function reads a
 * value one time with all its shapes, so two branches of a union do not double the work.
 */
function visitAddresses(
  value: unknown,
  shapes: readonly AppPropShape[],
  pointer: string,
  search: Search,
): void {
  const isText = typeof value === 'string';
  if (shapes.length === 0 || (!isText && !Array.isArray(value) && !isPlainObject(value))) {
    return;
  }
  const allShapes = allShapesOfValue(value, shapes, search);
  if (isText) {
    if (allShapes.some((shape) => shape.format === 'image-url')) {
      search.visit(value, pointer);
    }
  } else if (Array.isArray(value)) {
    const itemShapes = allShapes.flatMap(({ items }) => (items === undefined ? [] : [items]));
    value.forEach((item, index) => {
      visitAddresses(item, itemShapes, childPointer(pointer, index), search);
    });
  } else {
    for (const [key, child] of Object.entries(value)) {
      visitAddresses(child, shapesOfKey(key, allShapes), childPointer(pointer, key), search);
    }
  }
}

/**
 * Finds the addresses of images in a value that the host does not allow.
 *
 * @param value - The value of a prop, or the first value of an input.
 * @param shape - The shape of the value.
 * @param namedShapes - The named shapes of the catalog entry of the shape.
 * @param rules - The state of the call.
 * @returns Each such address in the value. The list is empty when the host gave no list of origins.
 */
export function imageFaultsOf(
  value: unknown,
  shape: AppPropShape,
  namedShapes: NamedShapes,
  { patterns, images }: Omit<RulesOfCall, 'context'>,
): ImageFault[] {
  const faults: ImageFault[] = [];
  if (images === undefined || !images.imageShapes.has(shape)) {
    return faults;
  }
  visitAddresses(value, [shape], '', {
    namedShapes,
    fitsShape: shapeReader(namedShapes, patterns),
    visit: (address, pointer) => {
      const fault = faultOfImageAddress(address, images.allowedOrigins);
      if (fault !== undefined) {
        faults.push({ pointer, fault });
      }
    },
  });
  return faults;
}

function allowedOriginsSentence(allowedOrigins: ReadonlySet<string>): string {
  return allowedOrigins.size === 0
    ? ` The host allows no origin.${ALSO_ALLOWED}.`
    : ` Allowed origins: ${[...allowedOrigins].join(', ')}.${ALSO_ALLOWED} too.`;
}

/**
 * Reports each address of an image in a value that the host does not allow. With no list of
 * origins from the host, it reports nothing.
 *
 * @param written - The written value and its place.
 * @param shape - The shape of the value.
 * @param namedShapes - The named shapes of the catalog entry of the shape.
 * @param rules - The state of the call.
 * @param reason - A sentence that says where the shape comes from. It starts with a space.
 */
export function checkImageUrls(
  written: WrittenValue,
  shape: AppPropShape,
  namedShapes: NamedShapes,
  rules: RulesOfCall,
  reason = '',
): void {
  const { context, images } = rules;
  if (images === undefined) {
    return;
  }
  for (const { pointer, fault } of imageFaultsOf(written.value, shape, namedShapes, rules)) {
    reportCostlyIssue(context, 'ORIGIN_NOT_ALLOWED', `${written.pointer}${pointer}`, () => {
      const place = wordsOfPlace(written, pointer);
      const owner = pointer === '' ? place : `the ${place}`;
      const allowed = allowedOriginsSentence(images.allowedOrigins);
      return `The image address in ${owner} is not allowed: ${fault}.${allowed}${reason}`;
    });
  }
}
