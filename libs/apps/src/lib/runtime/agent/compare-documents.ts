import { childPointer } from '../../decode/json-pointer.js';
import type { DialogReference, PageReference } from '../../format/references.js';
import type { AppChange } from '../../operations/operation-issue.js';
import { partsOfPointer } from '../../operations/parse-pointer.js';
import { valueOfPart } from '../../operations/walk-value.js';
import type { AppChangeToApprove } from '../app-runtime-options.js';
import { isSameJson } from '../handlers/same-json.js';
import { type ComparedPart, type ComparedParts, pointerOfSurface } from './compared-parts.js';
import { addressesOf, comparedPartsOf } from './deciding-parts.js';
import { type DocumentReader, needsHost, type SurfaceReference } from './document-reader.js';
import { isPlaceOfRun } from './open-runs.js';

/** One reason why the host decides about a change. */
export type ReasonToAsk = AppChangeToApprove['reasons'][number];

/** The documents before and after a batch, with each difference between them. */
export type ComparedDocuments = {
  readonly before: DocumentReader;
  readonly after: DocumentReader;
  readonly changes: readonly AppChange[];
};

/** Two parts of the documents at one key. */
type DifferentPart = {
  readonly before: ComparedPart | undefined;
  readonly after: ComparedPart | undefined;
};

/**
 * Gives the page or the dialog as the key of a reason or of an issue.
 *
 * @param reference - For example `pages.order`.
 * @returns For example `{ page: 'pages.order' }`.
 */
export function keyOfSurface(
  reference: SurfaceReference,
): { page: PageReference } | { dialog: DialogReference } {
  return reference.startsWith('pages.')
    ? { page: reference as PageReference }
    : { dialog: reference as DialogReference };
}

/**
 * Says if a change is one of a part of the document.
 *
 * @param change - One entry of the list of all changes.
 * @param pointer - The JSON Pointer of the part, such as `/pages/order`.
 * @returns `true` also for a change below the part, or of a larger part around it.
 */
export function isChangeOf(change: AppChange, pointer: string): boolean {
  if ('path' in change) {
    return `${change.path}/`.startsWith(`${pointer}/`) || pointer.startsWith(`${change.path}/`);
  }
  return pointerOfSurface((change.page ?? change.dialog) as SurfaceReference) === pointer;
}

/** Leaves out the changes that the user only reads, such as the title of a page. */
function isCountedChange(change: AppChange, { before, after }: DifferentPart): boolean {
  const widgets = [before?.widgets, after?.widgets].filter((names) => names !== undefined);
  if (widgets.length === 0) {
    return true;
  }
  if ('path' in change) {
    return !(change.path.startsWith('/pages/') && change.path.split('/')[3] === 'title');
  }
  return widgets.some((names) => names.has(change.uid));
}

/** Gives the entries of the list of all changes that belong to the different parts. */
function changesOf(parts: readonly DifferentPart[], changes: readonly AppChange[]): AppChange[] {
  const isIn = (change: AppChange, { before, after }: DifferentPart) =>
    [...(before?.places ?? []), ...(after?.places ?? [])].some((place) =>
      isChangeOf(change, place),
    );
  const counted = changes.filter((change) =>
    parts.some((part) => isIn(change, part) && isCountedChange(change, part)),
  );
  // The host has to see something for each reason, also when no entry names the exact part.
  return counted.length > 0
    ? counted
    : changes.filter((change) => parts.some((part) => isIn(change, part)));
}

/** Lists each part of a page or dialog that needs the host from now on, as one that is new. */
function addedParts(
  reference: SurfaceReference,
  parts: readonly DifferentPart[],
  { document }: DocumentReader,
): AppChange[] {
  const added = new Map<string, AppChange>();
  for (const { after } of parts) {
    for (const path of after?.places ?? []) {
      // A page can also have no key at the place, such as `uses`.
      const value = partsOfPointer(path).reduce<unknown>(valueOfPart, document);
      if (!isPlaceOfRun(path) && value !== undefined) {
        added.set(path, { path, change: 'added' });
      }
    }
    if (after?.places.includes(pointerOfSurface(reference)) === true) {
      for (const uid of after.widgets ?? []) {
        added.set(`uid ${uid}`, { ...keyOfSurface(reference), uid, change: 'added' });
      }
    }
  }
  return [...added.values()];
}

/** Gives the keys of the document that the comparison does not know. None exists today. */
function unknownPartOf({ document }: DocumentReader): ComparedPart {
  const {
    $schema: _schema,
    formatVersion: _version,
    start: _start,
    app: _app,
    sources: _sources,
    handlers: _handlers,
    pages: _pages,
    dialogs: _dialogs,
    ...unknown
  } = document;
  return { value: unknown, places: Object.keys(unknown).map((key) => childPointer('', key)) };
}

const isProtectedIn = (reader: DocumentReader, surface: SurfaceReference) =>
  needsHost(reader.protectionOf(surface));

type DifferentParts = ReadonlyMap<string, DifferentPart>;

function differentPartsIn(before: ComparedParts, after: ComparedParts): DifferentParts {
  return new Map(
    [...new Set([...before.keys(), ...after.keys()])]
      .map((key) => [key, { before: before.get(key), after: after.get(key) }] as const)
      .filter(([, pair]) => !isSameJson(pair.before?.value, pair.after?.value)),
  );
}

/** The parts of all pages and dialogs that need the host. */
const partsOfProtectedPages = (reader: DocumentReader): ComparedParts =>
  reader.once('the parts of all protected pages', () =>
    comparedPartsOf(
      reader,
      reader.surfaces.filter((surface) => isProtectedIn(reader, surface)),
    ),
  );

/**
 * Says if a batch changes no part that decides about a page with a question. Then no page has to be
 * compared alone, and the work does not grow with the number of the pages that share a part.
 */
function isEachPartEqual({ before, after }: ComparedDocuments): boolean {
  const [partsBefore, partsAfter] = [before, after].map((reader) => {
    const { pages, start } = reader.document;
    const paths = Object.entries(pages).map(([id, { path }]) => [id, path]);
    return new Map([
      ...partsOfProtectedPages(reader),
      ['the addresses', { value: [start, paths], places: [] }],
      ['the unknown keys', unknownPartOf(reader)],
    ]);
  });
  return differentPartsIn(partsBefore, partsAfter).size === 0;
}

type DifferenceFinder = (reference: SurfaceReference) => readonly DifferentPart[];

/** Creates a function that finds the different parts of one page or dialog. */
function createDifferenceFinder({ before, after, changes }: ComparedDocuments): DifferenceFinder {
  const isProtected = (surface: SurfaceReference) =>
    isProtectedIn(before, surface) || isProtectedIn(after, surface);
  const compare = (
    reference: SurfaceReference,
    partsIn: (reader: DocumentReader) => ComparedParts,
  ): DifferentParts =>
    // With no such page before, or with one that needed no answer, each part is one that is new.
    differentPartsIn(
      isProtectedIn(before, reference) ? partsIn(before) : new Map(),
      partsIn(after),
    );

  const ownParts = new Map(
    [...new Set([...before.surfaces, ...after.surfaces])].filter(isProtected).map((reference) => [
      reference,
      compare(
        reference,
        (reader) =>
          new Map([
            // The comparison finds a part of another protected page at this other page.
            ...comparedPartsOf(reader, [reference], isProtected),
            ...addressesOf(reader, reference),
          ]),
      ),
    ]),
  );

  /**
   * Finds the parts that no page has alone. A page can reach such a part only through a part of
   * another page, and this other page only through a part of the first one.
   */
  function sharedKeys(): ReadonlySet<string> {
    const found = [...ownParts.values()].flatMap((parts) => [...parts]);
    const knownKeys = new Set(found.map(([key]) => key));
    const knownChanges = new Set(
      changesOf(
        found.map(([, part]) => part),
        changes,
      ),
    );
    const all = differentPartsIn(partsOfProtectedPages(before), partsOfProtectedPages(after));
    return new Set(
      [...all].flatMap(([key, part]) => {
        const isKnown =
          knownKeys.has(key) ||
          (found.length > 0 && changesOf([part], changes).every((each) => knownChanges.has(each)));
        return isKnown ? [] : [key];
      }),
    );
  }

  const shared = sharedKeys();
  const unknownParts = differentPartsIn(
    new Map([['the unknown keys', unknownPartOf(before)]]),
    new Map([['the unknown keys', unknownPartOf(after)]]),
  );
  return (reference) => {
    const allParts: DifferentParts =
      shared.size === 0
        ? new Map()
        : compare(reference, (reader) => comparedPartsOf(reader, [reference]));
    return [
      ...(ownParts.get(reference)?.values() ?? []),
      ...[...allParts].flatMap(([key, part]) => (shared.has(key) ? [part] : [])),
      ...unknownParts.values(),
    ];
  };
}

/**
 * Finds the changes for which the host decides about one page or dialog.
 *
 * @param reference - The page or the dialog.
 * @param documents - The documents before and after the batch.
 * @returns The changes. `undefined` when only texts of a page changed, and when an agent can change
 * all of it.
 */
export function changesOfOtherParts(
  reference: SurfaceReference,
  documents: ComparedDocuments,
): readonly AppChange[] | undefined {
  const { before, after, changes } = documents;
  if (
    changes.length === 0 ||
    (!needsHost(before.protectionOf(reference)) && !needsHost(after.protectionOf(reference)))
  ) {
    return undefined;
  }
  const parts = createDifferenceFinder(documents)(reference);
  return parts.length === 0 ? undefined : changesOf(parts, changes);
}

/**
 * Finds each page and dialog for which the host decides, because the change can change what it
 * sends, when or where. A page counts when it can reach a request that an agent cannot start, or
 * when it has a secret input, before the change or after it. The function reads only the two
 * documents.
 *
 * @param documents - The documents before and after the batch.
 * @returns The reasons. The list is empty for a change that needs no answer.
 * @example
 * reasonsOfDocuments({ before, after, changes });
 * // [{ kind: 'request', page: 'pages.order', changes: [...], requests: ['orders.update'] }]
 */
export function reasonsOfDocuments(documents: ComparedDocuments): ReasonToAsk[] {
  const { before, after, changes } = documents;
  if (changes.length === 0 || isEachPartEqual(documents)) {
    return [];
  }
  const references = new Set([...before.surfaces, ...after.surfaces]);
  const differentPartsOf = createDifferenceFinder(documents);
  return [...references].flatMap((reference): ReasonToAsk[] => {
    const protectionBefore = before.protectionOf(reference);
    const protectionAfter = after.protectionOf(reference);
    if (!needsHost(protectionBefore) && !needsHost(protectionAfter)) {
      return [];
    }
    const parts = differentPartsOf(reference);
    if (parts.length === 0) {
      return [];
    }
    const requests = [...new Set([...protectionBefore.requests, ...protectionAfter.requests])];
    const hasSecretInput = protectionBefore.hasSecretInput || protectionAfter.hasSecretInput;
    const starter = after.starterOf(reference);
    const place = {
      ...keyOfSurface(starter),
      // The document has no page for a run, so nothing of it is an added part.
      changes:
        needsHost(protectionBefore) || starter !== reference
          ? changesOf(parts, changes)
          : addedParts(reference, parts, after),
    };
    return [
      ...(requests.length > 0 ? [{ kind: 'request', ...place, requests } as const] : []),
      ...(hasSecretInput ? [{ kind: 'sensitiveInput', ...place } as const] : []),
    ];
  });
}
