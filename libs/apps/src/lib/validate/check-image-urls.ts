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

/** What the search for the shapes of a value reads. */
export type ShapeSearch = {
  namedShapes: NamedShapes;
  fitsShape: FitsShape;
  /** `true` when no other rule reports a value that fits no branch of a union. */
  readsAllBranches: boolean;
};

type Search = ShapeSearch & { visit: (address: string, pointer: string) => void };

/** What a shape says with the shapes inside it, and without the shapes behind each `$ref`. */
type OwnMarks = { marksImage: boolean; readNames: string[] };

function ownMarksOf(shape: AppPropShape): OwnMarks {
  const readNames: string[] = [];
  let marksImage = false;
  const shapes = [shape];
  // The loop also reads the shapes that it adds.
  for (const current of shapes) {
    marksImage ||= current.format === 'image-url';
    if (current.$ref !== undefined) {
      readNames.push(shapeNameOf(current.$ref));
    }
    for (const inner of innerShapesOf(current, '')) {
      shapes.push(inner.shape);
    }
  }
  return { marksImage, readNames };
}

/**
 * Finds the named shapes that mark the address of an image, at any depth. The search starts at the
 * shapes with a mark and goes to the shapes that read them, so each named shape is read one time.
 */
function namesWithImage(namedShapes: NamedShapes): ReadonlySet<string> {
  const names = new Set<string>();
  const readersOf = new Map<string, string[]>();
  for (const name of Object.keys(namedShapes)) {
    const { marksImage, readNames } = ownMarksOf(namedShapes[name]);
    if (marksImage) {
      names.add(name);
    }
    for (const readName of readNames) {
      const readers = readersOf.get(readName);
      if (readers === undefined) {
        readersOf.set(readName, [name]);
      } else {
        readers.push(name);
      }
    }
  }
  // The loop also reads the names that it adds.
  for (const name of names) {
    for (const reader of readersOf.get(name) ?? []) {
      names.add(reader);
    }
  }
  return names;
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
    const imageNames = namesWithImage($defs);
    for (const shape of shapes) {
      const { marksImage, readNames } = ownMarksOf(shape);
      if (marksImage || readNames.some((name) => imageNames.has(name))) {
        imageShapes.add(shape);
      }
    }
  }
  return imageShapes;
}

/**
 * Adds the shapes behind each `$ref`, and each branch of a union that the value fits. Another
 * branch says nothing about the value. When the value fits none, the function can add them all.
 *
 * @param value - The value.
 * @param shapes - The shapes of the place of the value.
 * @param search - The named shapes of the catalog entry, and how to read a union.
 * @returns The shapes and the added ones, each one time.
 */
export function allShapesOfValue(
  value: unknown,
  shapes: readonly AppPropShape[],
  { namedShapes, fitsShape, readsAllBranches }: ShapeSearch,
): AppPropShape[] {
  const allShapes = new Set(shapes);
  // The loop also reads the shapes that it adds.
  for (const shape of allShapes) {
    if (shape.$ref !== undefined) {
      allShapes.add(namedShapes[shapeNameOf(shape.$ref)]);
    }
    const branches = shape.anyOf ?? [];
    const rightBranches = branches.filter((branch) => fitsShape(value, branch));
    const readBranches = rightBranches.length === 0 && readsAllBranches ? branches : rightBranches;
    for (const branch of readBranches) {
      allShapes.add(branch);
    }
  }
  return [...allShapes];
}

/**
 * Lists the shapes that the shapes of an object give to the value of one key.
 *
 * @param key - The key.
 * @param shapes - The shapes of the object, as `allShapesOfValue` gives them.
 * @returns The shape of the key in each of them. It is empty when no shape says something.
 */
export function shapesOfKey(key: string, shapes: readonly AppPropShape[]): AppPropShape[] {
  return shapes.flatMap(({ properties = {}, additionalProperties }) => {
    const shape = Object.hasOwn(properties, key) ? properties[key] : additionalProperties;
    return typeof shape === 'object' ? [shape] : [];
  });
}

/** Gives the text that a browser makes from a list in place of an address. */
function textOfList(list: readonly unknown[]): string {
  return list
    .map((item) => {
      if (Array.isArray(item)) {
        return textOfList(item);
      }
      // `String` throws for an object from JSON that has a key `toString`.
      return isPlainObject(item) ? '[object Object]' : String(item ?? '');
    })
    .join(',');
}

/**
 * Visits each text of a value that a shape marks as the address of an image, and each list in the
 * place of such a text. The function reads a value one time with all its shapes, so two branches of
 * a union do not double the work.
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
  const isAddress = allShapes.some((shape) => shape.format === 'image-url');
  if (isText) {
    if (isAddress) {
      search.visit(value, pointer);
    }
  } else if (Array.isArray(value)) {
    if (isAddress) {
      search.visit(textOfList(value), pointer);
    }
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
 * Gives the sentences of a message about the images that pass.
 *
 * @param allowedOrigins - The origins that the host allows.
 * @returns The text. It starts with a space.
 */
export function allowedOriginsSentence(allowedOrigins: ReadonlySet<string>): string {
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
 * @param step - Only for the value of a step.
 * @param step.reasonOf - Gives a sentence that says where the shape comes from. It starts with a
 * space.
 * @returns `true` when the host does not allow an address of the value.
 */
export function checkImageUrls(
  written: WrittenValue,
  shape: AppPropShape,
  namedShapes: NamedShapes,
  { context, patterns, images }: RulesOfCall,
  step?: { reasonOf: () => string },
): boolean {
  if (images === undefined || !images.imageShapes.has(shape)) {
    return false;
  }
  let hasFault = false;
  visitAddresses(written.value, [shape], '', {
    namedShapes,
    fitsShape: shapeReader(namedShapes, patterns),
    // The value of a page that fits no branch gets an issue about its shape. The value of a step
    // can have a `{{ }}` or a condition, and then it gets none.
    readsAllBranches: step !== undefined,
    visit: (address, pointer) => {
      const fault = faultOfImageAddress(address, images.allowedOrigins);
      if (fault === undefined) {
        return;
      }
      hasFault = true;
      reportCostlyIssue(context, 'ORIGIN_NOT_ALLOWED', `${written.pointer}${pointer}`, () => {
        const place = wordsOfPlace(written, pointer);
        const owner = pointer === '' ? place : `the ${place}`;
        const allowed = allowedOriginsSentence(images.allowedOrigins);
        const reason = step === undefined ? '' : step.reasonOf();
        return `The image address in ${owner} is not allowed: ${fault}.${allowed}${reason}`;
      });
    },
  });
  return hasFault;
}
