import type { DecodeContext, Place } from '../decode/decoders.js';
import { countInFullList, reportWrongValue } from '../decode/decoders.js';
import { describeValue, LONGEST_QUOTED_TEXT, quoteText } from '../decode/describe-value.js';
import { childPointer } from '../decode/json-pointer.js';
import { MEMBER_NAMES, NO_MEMBER_NAME } from './member-names.js';

/** An expression reads an id after a dot, as in `$sources.customer`. So an id has no `-`. */
const ID_PATTERN = /^[A-Za-z][A-Za-z0-9_]*$/;
const ID_CHARACTERS = 'letters, digits and "_" with a letter first';
const CHARACTERS_OUTSIDE_AN_ID = /[^A-Za-z0-9_]+/g;

/**
 * Says if a text has the form of an id: letters, digits and `_` with a letter first, and not
 * the name of a member of every JavaScript object.
 *
 * @param text - Any text.
 * @returns `true` for a text with the form of an id.
 * @example
 * isId('my_source'); // true
 * isId('my-source'); // false
 * isId('toString'); // false
 */
export function isId(text: string): boolean {
  return ID_PATTERN.test(text) && !MEMBER_NAMES.has(text);
}

function exampleHint(id: string): string {
  if (id.length > LONGEST_QUOTED_TEXT) {
    return '';
  }
  const example = id.replace(CHARACTERS_OUTSIDE_AN_ID, '_');
  return isId(example) ? ` For example ${quoteText(example)}.` : '';
}

/**
 * Checks that a text has the form of an id.
 *
 * @param id - The written id.
 * @param place - The place of the id, and the words for it, such as `id of a page`.
 * @param context - The state of the call.
 */
export function checkId(id: string, place: Place, context: DecodeContext): void {
  if (isId(id) || countInFullList(context)) {
    return;
  }
  const hasCharactersOfId = ID_PATTERN.test(id);
  const expected = hasCharactersOfId ? NO_MEMBER_NAME : ID_CHARACTERS;
  const hint = hasCharactersOfId ? '' : exampleHint(id);
  reportWrongValue(context, 'INVALID_VALUE', place, expected, describeValue(id), hint);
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
  for (const id of Object.keys(entries ?? {})) {
    checkId(id, { pointer: childPointer(collectionPointer, id), name: words }, context);
  }
}
