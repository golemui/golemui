import { closestName } from '../decode/closest-name.js';
import type { DecodeContext } from '../decode/decoders.js';
import { reportCostlyIssue, reportWrongValue, TEMPLATE_HINT } from '../decode/decoders.js';
import { describeValue, quoteText } from '../decode/describe-value.js';
import { isId } from './check-ids.js';
import { listedNamesSentence, MOST_LISTED_NAMES, namesForHint } from './validation.js';

/** The words of the messages about one collection of a document. */
type CollectionWords = Pick<Collection, 'prefix' | 'code' | 'noun'> & {
  /** The words before the list of the ids, such as `Pages`. */
  listStart: string;
  /** The sentence for a collection with no entry. It starts with a space. */
  noIdSentence: string;
};

/** The entries that a reference with one prefix can name, with the words for a message. */
export type Collection = {
  prefix: 'pages' | 'dialogs' | 'sources' | 'handlers' | 'requests';
  code:
    | 'UNKNOWN_PAGE'
    | 'UNKNOWN_DIALOG'
    | 'UNKNOWN_SOURCE'
    | 'UNKNOWN_HANDLER'
    | 'UNKNOWN_REQUEST';
  /** The word for one entry, such as `page`. */
  noun: string;
  /** `undefined` when nobody gave the list of the entries. Then every id passes. */
  ids: ReadonlySet<string> | undefined;
  /** Gives the ids that a "Did you mean" hint can name. */
  hintIds: () => readonly string[];
  /** Builds the sentence that lists the ids. It starts with a space. */
  listSentence: () => string;
};

/** One written reference with its place, for the issues about it. */
export type ReferenceUse = {
  /** The written text. The decoder checked that it starts with the prefix and a dot. */
  reference: string;
  /** The JSON Pointer of the text. */
  pointer: string;
  /** The words for the text in a message about its form, such as `value of "start" on ...`. */
  valueWords: string;
  /** The words for its place in a message about an unknown entry, such as `step "reload"`. */
  usage: string;
};

/** The words of the messages about the pages of a document. */
export const PAGE_WORDS: CollectionWords = {
  prefix: 'pages',
  code: 'UNKNOWN_PAGE',
  noun: 'page',
  listStart: 'Pages',
  noIdSentence: ' The document has no pages.',
};

/** The words of the messages about the dialogs of a document. */
export const DIALOG_WORDS: CollectionWords = {
  prefix: 'dialogs',
  code: 'UNKNOWN_DIALOG',
  noun: 'dialog',
  listStart: 'Dialogs',
  noIdSentence: ' The document has no dialogs.',
};

/** The words of the messages about the sources of a document. */
export const SOURCE_WORDS: CollectionWords = {
  prefix: 'sources',
  code: 'UNKNOWN_SOURCE',
  noun: 'source',
  listStart: 'Sources',
  noIdSentence: ' The document has no sources.',
};

/** The words of the messages about the handlers of a document. */
export const HANDLER_WORDS: CollectionWords = {
  prefix: 'handlers',
  code: 'UNKNOWN_HANDLER',
  noun: 'handler',
  listStart: 'Handlers',
  noIdSentence: ' The document has no handlers.',
};

/**
 * Builds the collection of the entries under one key of a document.
 *
 * @param words - The words of the messages about the collection.
 * @param entries - The value of the key. `undefined` for a document with no such key.
 * @returns The collection. A message lists its first 100 ids. A "Did you mean" hint names only an
 * id with the form of an id, because another issue refuses every other one.
 * @example
 * const pages = documentCollection(PAGE_WORDS, document.pages);
 */
export function documentCollection(
  words: CollectionWords,
  entries: object | undefined,
): Collection {
  const allIds = Object.keys(entries ?? {});
  const listedIds = allIds.slice(0, MOST_LISTED_NAMES);
  const { prefix, code, noun, listStart, noIdSentence } = words;
  return {
    prefix,
    code,
    noun,
    ids: new Set(allIds),
    hintIds: () => namesForHint(allIds).filter(isId),
    listSentence: () => listedNamesSentence(listStart, listedIds, allIds.length, noIdSentence),
  };
}

/**
 * Builds the collection of the requests that the host declared.
 *
 * @param requests - The checked option `requests`. `undefined` when the host gave none.
 * @returns The collection. With no option, it accepts every request id. A message lists its
 * first 100 ids, and a "Did you mean" hint reads all of them.
 */
export function requestCollection(requests: object | undefined): Collection {
  const ids = requests === undefined ? [] : Object.keys(requests);
  return {
    prefix: 'requests',
    code: 'UNKNOWN_REQUEST',
    noun: 'request',
    ids: requests === undefined ? undefined : new Set(ids),
    hintIds: () => ids,
    listSentence: () => {
      if (ids.length === 0) {
        return ' The host has no requests.';
      }
      const listedIds = ids.slice(0, MOST_LISTED_NAMES);
      const moreCount = ids.length - listedIds.length;
      const more = moreCount === 0 ? '' : `, and ${moreCount} more`;
      return ` Requests of the host: ${listedIds.join(', ')}${more}.`;
    },
  };
}

/**
 * Checks one reference: it holds no `{{ }}`, and its collection has the entry.
 *
 * @param use - The reference and its place.
 * @param collection - The collection of the prefix of the reference.
 * @param context - The state of the call.
 * @returns The id of the entry, or `undefined` when the reference got an issue.
 * @example
 * const use = { reference: 'pages.home', pointer: '/start', valueWords, usage };
 * checkReference(use, pages, context); // 'home'
 */
export function checkReference(
  use: ReferenceUse,
  collection: Collection,
  context: DecodeContext,
): string | undefined {
  const { reference, pointer, valueWords, usage } = use;
  if (reference.includes('{{')) {
    const expected = `a reference such as "${collection.prefix}.<id>"`;
    const place = { pointer, name: valueWords };
    const got = describeValue(reference);
    reportWrongValue(context, 'INVALID_REFERENCE', place, expected, got, TEMPLATE_HINT);
    return undefined;
  }
  const id = reference.slice(collection.prefix.length + 1);
  if (collection.ids === undefined || collection.ids.has(id)) {
    return id;
  }
  reportCostlyIssue(context, collection.code, pointer, () => {
    const suggestion = closestName(id, collection.hintIds());
    const hint =
      suggestion === undefined
        ? ''
        : ` Did you mean ${JSON.stringify(`${collection.prefix}.${suggestion}`)}?`;
    const start = `Unknown ${collection.noun} ${quoteText(id)} in ${usage}.`;
    return `${start}${collection.listSentence()}${hint}`;
  });
  return undefined;
}
