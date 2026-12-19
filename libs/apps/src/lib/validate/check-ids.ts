import type { DecodeContext, Place } from '../decode/decoders.js';
import { countInFullList, reportWrongValue } from '../decode/decoders.js';
import { describeValue, LONGEST_QUOTED_TEXT, quoteText } from '../decode/describe-value.js';
import { childPointer } from '../decode/json-pointer.js';
import { hasForbiddenPart, NO_FORBIDDEN_NAME_EXPECTED } from './check-paths.js';
import { MEMBER_NAMES, NO_MEMBER_NAME } from './member-names.js';

/** An expression reads an id after a dot, as in `$sources.customer`. So an id has no `-`. */
const ID_PATTERN = /^[A-Za-z][A-Za-z0-9_]*$/;
/** The words for the characters of an id in a message. */
export const ID_CHARACTERS = 'the characters A-Z, a-z, 0-9 and "_" with a letter first';
const CHARACTERS_OUTSIDE_AN_ID = /[^A-Za-z0-9_]+/g;

/** The ids that must differ from an id, for the example in the message about a wrong id. */
export type IdCollection = {
  /** Objects whose keys are these ids. */
  entries: readonly object[];
  /** The examples that earlier messages about these ids gave. */
  examples: Set<string>;
};

/**
 * Says if a text has the form of an id: the characters A-Z, a-z, 0-9 and `_` with a letter
 * first. It is not the name of a member of every JavaScript object, and not `prototype`, because
 * core refuses each expression that reads such a name.
 *
 * @param text - Any text.
 * @returns `true` for a text with the form of an id.
 * @example
 * isId('my_source'); // true
 * isId('my-source'); // false
 * isId('toString'); // false
 */
export function isId(text: string): boolean {
  return ID_PATTERN.test(text) && !MEMBER_NAMES.has(text) && !hasForbiddenPart(text);
}

/** Says what a wrong id must have. */
function expectedIdOf(id: string): string {
  if (!ID_PATTERN.test(id)) {
    return ID_CHARACTERS;
  }
  return MEMBER_NAMES.has(id) ? NO_MEMBER_NAME : NO_FORBIDDEN_NAME_EXPECTED;
}

function exampleHint(id: string, collection: IdCollection | undefined): string {
  if (id.length > LONGEST_QUOTED_TEXT) {
    return '';
  }
  const example = id.replace(CHARACTERS_OUTSIDE_AN_ID, '_');
  // With two equal keys, a JSON text loses one of the two entries.
  const isTaken =
    collection !== undefined &&
    (collection.entries.some((entries) => Object.hasOwn(entries, example)) ||
      collection.examples.has(example));
  if (isTaken || !isId(example)) {
    return '';
  }
  collection?.examples.add(example);
  return ` For example ${quoteText(example)}.`;
}

/**
 * Checks that a text has the form of an id.
 *
 * @param id - The written id.
 * @param place - The place of the id, and the words for it, such as `id of a page`.
 * @param context - The state of the call.
 * @param collection - The ids that must differ from the id. `undefined` for an id with no such
 * rule.
 */
export function checkId(
  id: string,
  place: Place,
  context: DecodeContext,
  collection?: IdCollection,
): void {
  if (isId(id) || countInFullList(context)) {
    return;
  }
  const hint = exampleHint(id, collection);
  reportWrongValue(context, 'INVALID_VALUE', place, expectedIdOf(id), describeValue(id), hint);
}

/**
 * Checks the form of each key of one collection of a document.
 *
 * @param entries - The value of the collection. `undefined` for a document with no such key.
 * @param collectionPointer - The JSON Pointer of the collection.
 * @param words - The words for a key in a message, such as `id of a page`.
 * @param context - The state of the call.
 */
export function checkIdsOf(
  entries: object | undefined,
  collectionPointer: string,
  words: string,
  context: DecodeContext,
): void {
  const collection: IdCollection = { entries: [entries ?? {}], examples: new Set() };
  for (const id of Object.keys(entries ?? {})) {
    checkId(id, { pointer: childPointer(collectionPointer, id), name: words }, context, collection);
  }
}
