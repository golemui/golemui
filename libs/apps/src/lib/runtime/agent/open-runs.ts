import type { AppDocument, AppPage } from '../../format/app-document.js';
import type { HandlerStep } from '../../format/handler-steps.js';
import { isSameJson } from '../handlers/same-json.js';
import {
  createDocumentReader,
  type DocumentReader,
  everyStep,
  type ProtectionRules,
  type RunInDocument,
  type SurfaceReference,
} from './document-reader.js';

/** A start of a handler whose run did not end. The data of its event does not change any more. */
export type OpenRun = {
  /** The page or the dialog that started it. A later document can have another one, or none. */
  readonly surface: SurfaceReference;
  readonly handlerId: string;
  /**
   * The steps that the run keeps. `undefined` for a start that waits for another run, because it
   * takes the steps that the document has later.
   */
  steps: readonly HandlerStep[] | undefined;
  /** `true` when the run can have a secret value. See `noteSecretsOfRuns`. */
  hasSecret: boolean;
};

/** No id of a document has this character. */
const FIRST_CHARACTER_OF_RUN_ID = '\u0000';

/**
 * Says if a place of the document belongs to a page or a handler that `readerWithRuns` added.
 *
 * @param pointer - A JSON Pointer.
 * @returns `true` for a place that the document of the app does not have.
 */
export function isPlaceOfRun(pointer: string): boolean {
  return pointer.includes(FIRST_CHARACTER_OF_RUN_ID);
}

/**
 * Notes which runs can have a secret value, from an input of their page or from a dialog that they
 * open. Call it before each change of the document: a later one can have no such input, and the run
 * still has the value.
 *
 * @param runs - The runs that did not end. The function writes `hasSecret`.
 * @param reader - The document before the change.
 */
export function noteSecretsOfRuns(runs: readonly OpenRun[], reader: DocumentReader): void {
  for (const run of runs) {
    const dialogs = [...everyStep(run.steps ?? [])].flatMap((step) =>
      step.effect === 'openDialog' && step.id !== undefined ? [step.dialog] : [],
    );
    run.hasSecret ||= [run.surface, ...dialogs].some(
      (reference) => reader.protectionOf(reference).hasSecretInput,
    );
  }
}

/**
 * Finds the runs that a comparison of two documents does not know, because one of them has other
 * steps, no widget that starts the handler, or no secret input any more. A batch can still change
 * what such a run sends, for example a key of `app` that only the old steps read.
 *
 * @param runs - The runs that did not end.
 * @param readers - The documents before and after a batch.
 * @returns One of the runs with the same place, the same steps and the same answer about a secret.
 */
export function unknownRunsOf(
  runs: readonly OpenRun[],
  readers: readonly DocumentReader[],
): readonly OpenRun[] {
  const isKnownIn = (reader: DocumentReader, { surface, handlerId, steps, hasSecret }: OpenRun) =>
    reader.handlersOf(surface).includes(handlerId) &&
    (steps === undefined || isSameJson(reader.handler(handlerId), steps)) &&
    (!hasSecret || reader.protectionOf(surface).hasSecretInput);
  const unknown = runs.filter((run) => !readers.every((reader) => isKnownIn(reader, run)));
  return [...new Map(unknown.map((run) => [JSON.stringify(run), run])).values()];
}

/** The page has only what starts the steps, and an input for the secret value of the run. */
function pageOf(id: string, handler: string, hasSecret: boolean): AppPage {
  const secretInput = {
    kind: 'input',
    type: 'textinput',
    path: 'secret',
    props: { autocomplete: 'current-password' },
  } as const;
  return {
    path: `/${id}`,
    body: [
      { kind: 'action', type: 'button', uid: id, on: { click: `handlers.${handler}` } },
      ...(hasSecret ? [secretInput] : []),
    ],
  };
}

/**
 * Reads a document in which each run has a page of its own, so that the comparison of two documents
 * finds what decides the steps of the run.
 *
 * @param document - A document. It does not change.
 * @param rules - The requests and the catalog of the host.
 * @param runs - The result of `unknownRunsOf`. Use the same list for both documents.
 * @returns The reader.
 */
export function readerWithRuns(
  document: AppDocument,
  rules: ProtectionRules,
  runs: readonly OpenRun[],
): DocumentReader {
  const handlers = { ...document.handlers };
  const pages = { ...document.pages };
  const runsInDocument = runs.map(
    ({ surface, handlerId, steps, hasSecret }, index): RunInDocument => {
      const id = `${FIRST_CHARACTER_OF_RUN_ID}${index}`;
      // A start that waits takes the steps of the document.
      const handler = steps === undefined ? handlerId : id;
      if (steps !== undefined) {
        handlers[id] = [...steps];
      }
      pages[id] = pageOf(id, handler, hasSecret);
      return { page: `pages.${id}`, surface, handlerId, handler };
    },
  );
  return createDocumentReader({ ...document, handlers, pages }, rules, runsInDocument);
}
