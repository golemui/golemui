import type { AppCatalog } from '../catalog/app-catalog.js';
import { closestName } from '../decode/closest-name.js';
import type { DecodeContext } from '../decode/decoders.js';
import { quoteText } from '../decode/describe-value.js';
import type { CompiledPatterns } from './check-shape.js';

/** The events of the host. Each one can name the widget events that it handles. */
export type HostEvents = {
  readonly [name: string]: { readonly events?: readonly string[] };
};

/** What the rules of one call read, and the list for their issues. */
export type Validation = {
  /** It holds the list of the issues. */
  context: DecodeContext;
  catalog: AppCatalog;
  patterns: CompiledPatterns;
  /** The types that a widget can have, for a message. */
  allowedTypes: readonly string[];
  /** `undefined` when the host limits no type. Then a widget can have every type of the catalog. */
  allowedTypeSet: ReadonlySet<string> | undefined;
  /** `undefined` when the host gave no list of its events. */
  hostEvents: HostEvents | undefined;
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
 * @returns ` Did you mean "<name><suffix>"?`, or the empty text when no name is near.
 */
export function didYouMeanKey(key: string, names: readonly string[]): string {
  const { name } = splitKeyInState(key);
  const suffix = key.slice(name.length);
  const suggestion = closestName(name, names);
  return suggestion === undefined ? '' : ` Did you mean ${quoteText(`${suggestion}${suffix}`)}?`;
}
