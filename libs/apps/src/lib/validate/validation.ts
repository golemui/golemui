import type { AppCatalog } from '../catalog/app-catalog.js';
import { closestName } from '../decode/closest-name.js';
import type { DecodeContext } from '../decode/decoders.js';
import { LONGEST_QUOTED_TEXT, quoteText } from '../decode/describe-value.js';
import type { ImageRules } from './check-image-urls.js';
import type { Collection } from './check-references.js';
import type { CompiledPatterns } from './check-shape.js';
import type { ExpressionScope } from './expression-scope.js';

/** The events of the host. Each one can name the widget events that it handles. */
export type HostEvents = {
  readonly [name: string]: { readonly events?: readonly string[] };
};

/**
 * The validator types of the host. Each one can name the rules that it has, and which of them are
 * the text of a regular expression.
 */
export type ValidatorTypes = {
  readonly [type: string]: {
    readonly rules?: readonly string[];
    readonly regularExpressions?: readonly string[];
  };
};

/** At most this number of names of a document stands in one message. */
export const MOST_LISTED_NAMES = 100;
/**
 * A step is compared with at most this number of the pages and dialogs that run its handler.
 * With no limit, the time of such a rule is the number of the steps multiplied by the number of
 * the pages.
 */
export const MOST_COMPARED_SURFACES = 100;
/** A "Did you mean" hint compares a name with at most this number of names of a document. */
const MOST_COMPARED_NAMES = 500;
/**
 * A longer name is never a hint. A written name of more than 40 characters gets no hint, and a
 * hint needs at most two changes of the written name.
 */
const LONGEST_HINT = LONGEST_QUOTED_TEXT + 2;

/** The page body, the page or the dialog whose states and widgets the rules check. */
export type Surface = {
  /** The JSON Pointer of the page body, page or dialog. */
  pointer: string;
  kind: 'pageBody' | 'page' | 'dialog';
  /** The id of the page or dialog. The empty text for one page body. */
  id: string;
};

/** What the rules of a widget read and write when the widget stands in a document. */
export type DocumentScope = {
  /** The handlers of the document, which a value of `on` can name. */
  handlers: Collection;
  /**
   * The pages and dialogs that run each handler, in the order of the document. The rule of the
   * events of a widget adds to it.
   */
  surfacesOfHandler: Map<string, Surface[]>;
  /** `true` after an event of a widget of a dialog got an issue. It can mean any handler. */
  hasWrongEventOfDialog: boolean;
};

/** What the rules of one call read, and the list for their issues. */
export type Validation = {
  /** It holds the list of the issues. */
  context: DecodeContext;
  catalog: AppCatalog;
  patterns: CompiledPatterns;
  /** `undefined` when the host gave no list of the origins of images. */
  images: ImageRules | undefined;
  /** The types that a widget can have, for a message. */
  allowedTypes: readonly string[];
  /** `undefined` when the host limits no type. Then a widget can have every type of the catalog. */
  allowedTypeSet: ReadonlySet<string> | undefined;
  /** The layout types among `allowedTypes`. A row template can have only one of them. */
  allowedLayoutTypes: readonly string[];
  /** `undefined` when the host gave no list of its events. */
  hostEvents: HostEvents | undefined;
  /** `undefined` when the host gave no list of its validator types. */
  validators: ValidatorTypes | undefined;
  /**
   * The severity of a rule that is no regular expression. It is a warning at the start of an app,
   * because an older browser can refuse a text that the server accepted.
   */
  wrongRegularExpressionIs: 'error' | 'warning';
  /** `undefined` for one page body, which has no handlers. */
  document: DocumentScope | undefined;
  surface: Surface;
  /** What the expressions of the states and of the widgets read. */
  expressions: ExpressionScope;
  declaredStates: ReadonlySet<string>;
  /** The first declared states, for a message. A document can declare a million of them. */
  listedStates: readonly string[];
};

/** The two parts of a key that can have a state suffix. */
export type KeyInState = {
  /** The text before the first dot, or the whole key. */
  name: string;
  /** The text after the first dot. `undefined` for a key with no dot. */
  state: string | undefined;
};

/**
 * Splits a key of a widget, of its props or of its events at the first dot.
 *
 * @param key - The written key.
 * @returns The name and the state of the key.
 * @example
 * splitKeyInState('label.business'); // { name: 'label', state: 'business' }
 * splitKeyInState('label'); // { name: 'label', state: undefined }
 */
export function splitKeyInState(key: string): KeyInState {
  const dotIndex = key.indexOf('.');
  if (dotIndex === -1) {
    return { name: key, state: undefined };
  }
  return { name: key.slice(0, dotIndex), state: key.slice(dotIndex + 1) };
}

/**
 * Gives the hint for a written key whose name is not allowed. The suggested key keeps the state
 * suffix of the written key.
 *
 * @param key - The written key.
 * @param names - The allowed names, each with no state suffix.
 * @returns ` Did you mean "<name><suffix>"?`, or the empty text when no name is near or when the
 * suffix is longer than a text that a message quotes.
 */
export function didYouMeanKey(key: string, names: readonly string[]): string {
  const { name } = splitKeyInState(key);
  const suffix = key.slice(name.length);
  // An author copies the key, so the hint holds all of it. The suffix starts with a dot.
  const suggestion = suffix.length > LONGEST_QUOTED_TEXT + 1 ? undefined : closestName(name, names);
  return suggestion === undefined
    ? ''
    : ` Did you mean ${JSON.stringify(`${suggestion}${suffix}`)}?`;
}

/**
 * Gives the names of a document for a "Did you mean" hint. With more than 500 different names it
 * gives none. A hint from a part of the names could suggest a name that is not the nearest one.
 *
 * @param names - The names. One name can come several times.
 * @returns Each name that is not too long for a hint one time, or an empty list.
 */
export function namesForHint(names: Iterable<string>): readonly string[] {
  const comparedNames = new Set<string>();
  for (const name of names) {
    comparedNames.add(name);
    if (comparedNames.size > MOST_COMPARED_NAMES) {
      return [];
    }
  }
  // Each message reads the names again, so it leaves out the long ones.
  return [...comparedNames].filter((name) => name.length <= LONGEST_HINT);
}

/**
 * Gives the first names of a collection, for a message. A collection of a document can hold a
 * million names, so a message never copies all of them.
 *
 * @param names - The names.
 * @param count - The largest number of names to give.
 * @returns At most `count` names, in the order of the collection.
 */
export function firstNamesOf(names: Iterable<string>, count: number): string[] {
  const firstNames: string[] = [];
  for (const name of names) {
    if (firstNames.length === count) {
      break;
    }
    firstNames.push(name);
  }
  return firstNames;
}

/**
 * Gives the words for a page or dialog in a message.
 *
 * @param surface - A page, a dialog or one page body.
 * @returns For example `page "home"`. `the page body` for one page body.
 */
export function surfaceWords(surface: Surface): string {
  return surface.kind === 'pageBody' ? 'the page body' : `${surface.kind} ${quoteText(surface.id)}`;
}

/**
 * Notes that a page or dialog runs a handler.
 *
 * @param document - The scope of the document.
 * @param handlerId - The id of a handler of the document.
 * @param surface - The page or dialog. The same object for each call about it.
 */
export function addSurfaceOfHandler(
  document: DocumentScope,
  handlerId: string,
  surface: Surface,
): void {
  const surfaces = document.surfacesOfHandler.get(handlerId);
  if (surfaces === undefined) {
    document.surfacesOfHandler.set(handlerId, [surface]);
    return;
  }
  // The rules read one page or dialog after the other, so a repeated one is the last one.
  if (surfaces[surfaces.length - 1] !== surface) {
    surfaces.push(surface);
  }
}

/**
 * Gives the sentence that lists names of a document in a message. A name is quoted, and a long
 * name is cut.
 *
 * @param start - The words before the names, such as `Pages`.
 * @param listedNames - The first names.
 * @param nameCount - The number of all names.
 * @param noNameSentence - The sentence for no name. It starts with a space.
 * @returns For example ` Pages: "home", "about", and 3 more.`
 */
export function listedNamesSentence(
  start: string,
  listedNames: readonly string[],
  nameCount: number,
  noNameSentence: string,
): string {
  if (nameCount === 0) {
    return noNameSentence;
  }
  const moreCount = nameCount - listedNames.length;
  const more = moreCount === 0 ? '' : `, and ${moreCount} more`;
  return ` ${start}: ${listedNames.map(quoteText).join(', ')}${more}.`;
}
