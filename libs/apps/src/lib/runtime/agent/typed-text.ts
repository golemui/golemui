import { childPointer } from '../../decode/json-pointer.js';
import type { AppPage } from '../../format/app-document.js';
import type { AppInputWidget } from '../../format/app-widget.js';
import type { AppChange } from '../../operations/operation-issue.js';
import { rowTemplateOf } from '../../operations/walk-widgets.js';
import { isRowIndex } from '../compile/surface-shape.js';
import { isSameJson } from '../handlers/same-json.js';
import { idOfReference } from '../state/app-scope.js';
import {
  type ComparedDocuments,
  isChangeOf,
  keyOfSurface,
  type ReasonToAsk,
} from './compare-documents.js';
import { pointerOfSurface } from './compared-parts.js';
import { type DocumentReader, everyWidget, type SurfaceReference } from './document-reader.js';

/** The typed text of one page or dialog: the open one, or a page that the app keeps the text of. */
export type TypedText = {
  readonly surface: SurfaceReference;
  /** The visit of the page or the dialog. The app can keep the text of many records of one page. */
  readonly surfaceKey: string;
  /** The paths of the values that the user typed. A path can name a complete list. */
  readonly paths: readonly string[];
  /** Only for a dialog that the batch closes: the changes that close it. */
  readonly closedBy?: readonly AppChange[];
};

/** What a batch does with the typed text. */
export type LostText = {
  readonly reasons: readonly ReasonToAsk[];
  /** The pages whose complete text is lost. */
  readonly pages: ReadonlySet<string>;
  /** Names each lost value. The text is equal for the same value of the same visit. */
  readonly values: ReadonlySet<string>;
};

const ROW_WORD = 'items';
const PARAM_START = ':';

/**
 * Says if a path of the data is the one of an input, or if one of them contains the other. The path
 * of an input in a row has a word in place of the index. It can also have a number itself.
 */
function touches(typedPath: string, inputPath: string): boolean {
  const typedKeys = typedPath.split('.');
  return inputPath
    .split('.')
    .slice(0, typedKeys.length)
    .every(
      (key, index) =>
        key === typedKeys[index] || (key === ROW_WORD && isRowIndex(typedKeys[index])),
    );
}

function inputsOf(reader: DocumentReader, surface: SurfaceReference): AppInputWidget[] {
  return [...everyWidget(reader.surface(surface)?.body ?? [])].filter(
    (widget) => widget.kind === 'input',
  );
}

/**
 * Finds each typed value that has no input of its type any more, or whose value a new input makes
 * an object.
 */
function pathsWithLostInput(
  { before, after }: ComparedDocuments,
  { surface, paths }: TypedText,
): readonly string[] {
  if (paths.length === 0) {
    return [];
  }
  const oldInputs = inputsOf(before, surface);
  const typedInputs = oldInputs.filter(({ path }) => paths.some((typed) => touches(typed, path)));
  if (typedInputs.length === 0) {
    return [];
  }
  const newInputs = inputsOf(after, surface);
  const typesAt = new Set(newInputs.map(({ path, type }) => JSON.stringify([path, type])));
  const oldPaths = new Set(oldInputs.map(({ path }) => path));
  const addedPaths = newInputs.map(({ path }) => path).filter((path) => !oldPaths.has(path));
  // Only a repeater has the rows for the inputs of a row.
  const isInRowOf = (widget: AppInputWidget, added: string) =>
    rowTemplateOf(widget) !== undefined && `${added}.`.startsWith(`${widget.path}.${ROW_WORD}.`);
  const lostInputs = typedInputs.filter(
    (widget) =>
      !typesAt.has(JSON.stringify([widget.path, widget.type])) ||
      // The form makes an object of the text "Milk" for an input at `note.more`.
      addedPaths.some((added) => added.startsWith(`${widget.path}.`) && !isInRowOf(widget, added)),
  );
  return paths.filter((typed) => lostInputs.some(({ path }) => touches(typed, path)));
}

const draftOf = (reader: DocumentReader, surface: SurfaceReference) =>
  (reader.surface(surface) as Partial<AppPage> | undefined)?.draft;

/** Gives the part of the source of a draft that decides which record it loads. */
function recordOf(reader: DocumentReader, surface: SurfaceReference) {
  const draft = draftOf(reader, surface);
  const id = draft === undefined ? undefined : idOfReference(draft.from);
  const source = id === undefined ? undefined : reader.source(id);
  return { id, request: source?.request, args: source?.args, pick: source?.pick };
}

/**
 * Says if a page can show another record with the same address. The app keeps the text of a page by
 * the names of the params, and the source can read them.
 */
function hasOtherParams({ before, after }: ComparedDocuments, surface: SurfaceReference): boolean {
  const [old, now] = [before, after].map((reader) => {
    const { path = '' } = (reader.surface(surface) ?? {}) as Partial<AppPage>;
    return path.split('/').map((part) => (part.startsWith(PARAM_START) ? part : ''));
  });
  const namesOf = (parts: readonly string[]) => parts.filter((part) => part !== '');
  return (
    !isSameJson(namesOf(old), namesOf(now)) ||
    // An address has the same number of parts as the path, so another number fits no old address.
    (old.length === now.length && !isSameJson(old, now))
  );
}

/**
 * Says if the page or the dialog opens again with nothing in it, or not at all. A removed page has
 * no draft and no input any more, so the other comparisons find it.
 */
function losesEachText(
  documents: ComparedDocuments,
  changedKeys: ReadonlySet<string>,
  { surface, closedBy }: TypedText,
): boolean {
  const { before, after } = documents;
  const newRecord = recordOf(after, surface);
  return (
    closedBy !== undefined ||
    !isSameJson(recordOf(before, surface), newRecord) ||
    hasOtherParams(documents, surface) ||
    after.appKeysIn(newRecord.args).some((key) => changedKeys.has(key))
  );
}

/**
 * Gives the changes of the page or the dialog, the ones of the source that fills it, and the ones
 * that close a dialog.
 */
function changesOf(
  documents: ComparedDocuments,
  surface: SurfaceReference,
  closedBy: readonly AppChange[],
): AppChange[] {
  const ids = [documents.before, documents.after].flatMap(
    (reader) => recordOf(reader, surface).id ?? [],
  );
  const pointers = [
    pointerOfSurface(surface),
    ...ids.map((id) => childPointer(childPointer('', 'sources'), id)),
  ];
  return documents.changes.filter(
    (change) =>
      closedBy.includes(change) || pointers.some((pointer) => isChangeOf(change, pointer)),
  );
}

/**
 * Finds the text of the user that a batch would remove. The same answer is needed when the batch
 * changes `draft`, because it says what a page does with the text later.
 *
 * @param documents - The documents before and after the batch.
 * @param changedKeys - The keys of `app` whose live value the batch changes.
 * @param texts - The typed text of the open page, of the open dialog and of each kept page.
 * @returns One reason for each page and dialog that loses text.
 */
export function lostTextOf(
  documents: ComparedDocuments,
  changedKeys: ReadonlySet<string>,
  texts: readonly TypedText[],
): LostText {
  const { before, after } = documents;
  const pages = new Set<string>();
  const surfaces = new Map<SurfaceReference, readonly AppChange[]>();
  const values = new Set<string>();
  for (const text of texts) {
    const { surface, surfaceKey, paths, closedBy = [] } = text;
    const losesAll = losesEachText(documents, changedKeys, text);
    if (losesAll && surface.startsWith('pages.')) {
      pages.add(idOfReference(surface));
    }
    const hasOtherDraft = !isSameJson(draftOf(before, surface), draftOf(after, surface));
    const lostPaths = losesAll || hasOtherDraft ? paths : pathsWithLostInput(documents, text);
    if (lostPaths.length > 0) {
      surfaces.set(surface, closedBy);
      lostPaths.forEach((path) => values.add(JSON.stringify([surfaceKey, path])));
    }
  }
  return {
    pages,
    values,
    reasons: [...surfaces].map(([surface, closedBy]) => ({
      kind: 'typedText',
      ...keyOfSurface(surface),
      changes: changesOf(documents, surface, closedBy),
    })),
  };
}
