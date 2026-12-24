import { REPEATER_TYPE } from '../decode/decode-widget.js';
import { didYouMean, newDecodeContext } from '../decode/decoders.js';
import type { PlainObject } from '../decode/describe-value.js';
import { describeValue, isPlainObject, quoteText, valueOfKey } from '../decode/describe-value.js';
import { nameOfWidget } from '../validate/check-names.js';
import {
  checkReference,
  DIALOG_WORDS,
  documentCollection,
  PAGE_WORDS,
} from '../validate/check-references.js';
import { namesForHint } from '../validate/validation.js';
import type { AppWidgetOperation } from './app-operation.js';
import type { KeyOfOperation } from './operation-fault.js';
import { OperationFault } from './operation-fault.js';
import { countCharacters, countPlaces, newBatchWork, valueOfPart } from './walk-value.js';
import { walkWidgets } from './walk-widgets.js';
import type { WorkingCopy } from './working-copy.js';

/** The rule of the names, for a message about a name that no widget has. */
const RULE_OF_NAMES =
  ' The name of a widget is its uid, and the name of an input with no uid is its path.';

/** The page or the dialog of an operation, as the working copy has it now. */
export type SurfaceOfOperation = {
  /** The words for it in a message, such as `page "customer"`. */
  words: string;
  /** The path of the list `body`. */
  bodyParts: readonly string[];
  body: readonly unknown[];
};

/** One widget with a name, and its place in the working copy. */
export type PlaceOfWidget = {
  name: string;
  widget: PlainObject;
  /** The path of the widget. The last part is `template` for the row template of a repeater. */
  parts: readonly string[];
};

/** The widgets that an operation names. A name of two widgets has two places. */
export type FoundWidgets = ReadonlyMap<string, readonly PlaceOfWidget[]>;

/** Where an operation has the name of a widget. */
export type UseOfName = {
  op: AppWidgetOperation['op'];
  surface: SurfaceOfOperation;
  key: KeyOfOperation;
  /** The path inside the value of the key. */
  partsInside?: readonly string[];
};

/**
 * Says if a widget is a layout.
 *
 * @param widget - A widget. The keys can have wrong values, because nobody checked them.
 * @returns `true` for the kind `layout`.
 */
export function isLayout(widget: PlainObject): boolean {
  return valueOfKey(widget, 'kind') === 'layout';
}

/** Makes the fault of a reference that names no page and no dialog of the document. */
function unknownSurface(
  copy: WorkingCopy,
  { op }: AppWidgetOperation,
  key: 'page' | 'dialog',
  reference: string,
): OperationFault {
  const words = key === 'page' ? PAGE_WORDS : DIALOG_WORDS;
  const surfaces = valueOfPart(copy.root.document, words.prefix);
  const context = newDecodeContext();
  const use = {
    reference,
    pointer: '',
    valueWords: `value of "${key}" on operation "${op}"`,
    usage: `operation "${op}"`,
  };
  const entries = Object.entries(isPlainObject(surfaces) ? surfaces : {});
  const existing = Object.fromEntries(entries.filter(([, value]) => value !== undefined));
  checkReference(use, documentCollection(words, existing), context);
  const [{ code, message }] = context.issues;
  return new OperationFault(code, key, message);
}

/**
 * Finds the page or the dialog of an operation.
 *
 * @param copy - The working copy.
 * @param operation - An operation that `decodeOperations` accepted.
 * @returns The page or the dialog with its `body`.
 * @throws An `OperationFault` when the document does not have it, and when it has a wrong form.
 */
export function surfaceOfOperation(
  copy: WorkingCopy,
  operation: AppWidgetOperation,
): SurfaceOfOperation {
  const key = operation.page === undefined ? 'dialog' : 'page';
  const collection = `${key}s`;
  const reference = operation.page ?? operation.dialog;
  countCharacters(copy.work, reference);
  const id = reference.slice(collection.length + 1);
  const surface = valueOfPart(valueOfPart(copy.root.document, collection), id);
  if (surface === undefined) {
    throw unknownSurface(copy, operation, key, reference);
  }
  const words = `${key} ${quoteText(id)}`;
  const body = valueOfPart(surface, 'body');
  if (!Array.isArray(body)) {
    const fault = isPlainObject(surface)
      ? `The "body" of the ${words} is ${describeValue(body)} and no list`
      : `The ${words} is ${describeValue(surface)} and no object`;
    const message = `${fault}, so no operation can name a widget of it. Write the whole ${key} first.`;
    throw new OperationFault('INVALID_TYPE', key, message);
  }
  return { words, bodyParts: [collection, id, 'body'], body };
}

/**
 * Finds the widgets that an operation names, with one walk over the page.
 *
 * @param copy - The working copy. Each visited widget and each part of a path of a found one count.
 * @param surface - The page or the dialog.
 * @param names - The names. `undefined` is a key that the operation does not have.
 * @returns The places of each name that the page has.
 * @throws An `OperationFault` for a page with too many levels, and for a batch above its limit.
 */
export function findWidgets(
  copy: WorkingCopy,
  surface: SurfaceOfOperation,
  names: Iterable<string | undefined>,
): FoundWidgets {
  const places = new Map<string, PlaceOfWidget[]>();
  for (const name of names) {
    if (name !== undefined) {
      countCharacters(copy.work, name);
      places.set(name, []);
    }
  }
  const visit = (value: unknown, _around: undefined, trail: readonly string[]) => {
    const name = isPlainObject(value) ? nameOfWidget(value) : undefined;
    const placesOfName = name === undefined ? undefined : places.get(name);
    if (placesOfName !== undefined) {
      countPlaces(copy.work, trail.length);
      placesOfName.push({
        name: name as string,
        widget: value as PlainObject,
        parts: [...trail],
      });
    }
    return undefined;
  };
  walkWidgets(copy.work, surface.body, undefined, visit, [...surface.bodyParts]);
  return places;
}

/**
 * Gives the "Did you mean" hint for a name that no widget of a page has.
 *
 * @param surface - The page or the dialog.
 * @param name - The written name.
 * @param canBeMeant - Says if the author can mean a widget. A hint for the name of a layout must
 * not suggest a button, because the operation would then replace the button.
 * @returns A sentence that starts with a space, or the empty text when no name is near.
 */
export function hintOfWidgetName(
  surface: SurfaceOfOperation,
  name: string,
  canBeMeant: (widget: PlainObject) => boolean,
): string {
  const names: string[] = [];
  const visit = (value: unknown) => {
    const otherName = isPlainObject(value) && canBeMeant(value) ? nameOfWidget(value) : undefined;
    if (otherName !== undefined) {
      names.push(otherName);
    }
    return undefined;
  };
  // The search visited the same widgets already, so this walk stays below the limits too.
  walkWidgets(newBatchWork(), surface.body, undefined, visit, []);
  return didYouMean(name, namesForHint(names));
}

/**
 * Gives the one widget with a name, or `undefined` when no widget has it.
 *
 * @param found - The result of `findWidgets` for a list with this name.
 * @param name - The name.
 * @param use - Where the operation has the name.
 * @returns The widget with its place.
 * @throws An `OperationFault` for a name that two widgets have.
 */
export function widgetWithName(
  found: FoundWidgets,
  name: string,
  { surface, key, partsInside }: UseOfName,
): PlaceOfWidget | undefined {
  const [place, secondPlace] = found.get(name) ?? [];
  if (secondPlace !== undefined) {
    const { words } = surface;
    const message =
      `The ${words} has more than one widget with the name ${quoteText(name)}, so no operation ` +
      `can name one of them. Replace the whole "body" of the ${words}, and give each widget its ` +
      'own name.';
    throw new OperationFault('DUPLICATE_NAME', key, message, partsInside);
  }
  return place;
}

/**
 * Gives the one widget with a name.
 *
 * @param found - The result of `findWidgets` for a list with this name.
 * @param name - The name.
 * @param use - Where the operation has the name.
 * @returns The widget with its place.
 * @throws An `OperationFault` for a name that no widget has, and for one that two widgets have.
 */
export function existingWidget(found: FoundWidgets, name: string, use: UseOfName): PlaceOfWidget {
  const place = widgetWithName(found, name, use);
  if (place === undefined) {
    const { op, surface, key } = use;
    // The message about a repeater says that its row template can be the parent.
    const canBeMeant = (widget: PlainObject) =>
      key !== 'parent' || isLayout(widget) || valueOfKey(widget, 'type') === REPEATER_TYPE;
    const message =
      `Unknown widget ${quoteText(name)} in operation "${op}". The ${surface.words} has no ` +
      `widget with that name.${RULE_OF_NAMES}${hintOfWidgetName(surface, name, canBeMeant)}`;
    throw new OperationFault('UNKNOWN_WIDGET', key, message, use.partsInside);
  }
  return place;
}
