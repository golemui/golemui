import type { AppDocument, AppSource } from '../../format/app-document.js';
import type { AppState } from '../runtime-core.js';
import { idOfReference } from '../state/app-scope.js';

/** How the open page and the open dialog use one source. */
export type SourceUse = {
  /** The keys of the open page and of the open dialog that use it. */
  readonly openIn: readonly string[];
  /** `true` for the source that gives the draft of the page its first values. */
  readonly isDraft: boolean;
  /** `true` when the source loads with no step: with `auto: true`, and for a draft. */
  readonly isAutomatic: boolean;
};

/**
 * Finds a source of the document.
 *
 * @param document - The document of now.
 * @param id - The id with no prefix. A step can have the id of a source that a change removed.
 * @returns The source, or `undefined` when the document has none with this id.
 */
export function sourceOf({ sources = {} }: AppDocument, id: string): AppSource | undefined {
  return Object.hasOwn(sources, id) ? sources[id] : undefined;
}

/**
 * Lists the sources that the page and the dialog on the screen use.
 *
 * @param state - The state of the app.
 * @returns The use of each source, by the id with no prefix.
 */
export function openSourcesOf({
  document,
  page,
  dialog,
}: AppState): ReadonlyMap<string, SourceUse> {
  const { uses = [], draft } = document.pages[page.id];
  const draftId = draft === undefined ? undefined : idOfReference(draft.from);
  const openSources = new Map<string, SourceUse>();
  const add = (id: string, key: string) => {
    const keys = [...(openSources.get(id)?.openIn ?? []), key];
    const isDraft = id === draftId;
    openSources.set(id, {
      openIn: [...new Set(keys)],
      isDraft,
      isAutomatic: isDraft || sourceOf(document, id)?.auto === true,
    });
  };
  uses.forEach((reference) => add(idOfReference(reference), page.key));
  if (draftId !== undefined) {
    add(draftId, page.key);
  }
  if (dialog !== null) {
    const { uses: usesOfDialog = [] } = document.dialogs?.[dialog.id] ?? {};
    usesOfDialog.forEach((reference) => add(idOfReference(reference), dialog.key));
  }
  return openSources;
}
