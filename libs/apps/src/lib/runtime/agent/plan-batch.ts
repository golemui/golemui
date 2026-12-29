import type { AppDocument } from '../../format/app-document.js';
import type { JsonObject } from '../../format/json-value.js';
import type { DialogReference } from '../../format/references.js';
import type { AppChange } from '../../operations/operation-issue.js';
import type { AppRuntimeOperationIssue } from '../app-runtime-operation.js';
import type { AppLiveValue } from '../app-runtime-options.js';
import type { CheckedAppOptions } from '../checked-runtime-options.js';
import { isSameJson } from '../handlers/same-json.js';
import type { KeptPaths } from '../routes/kept-texts.js';
import { needsNewForm } from '../routes/page-addresses.js';
import type { AppState } from '../runtime-core.js';
import {
  changesOfOtherParts,
  type ComparedDocuments,
  isChangeOf,
  reasonsOfDocuments,
  type ReasonToAsk,
} from './compare-documents.js';
import { pointerOfSurface } from './compared-parts.js';
import type { AgentBatch } from './decode-batch.js';
import { createDocumentReader, type DocumentReader } from './document-reader.js';
import { newLiveValuesOf } from './live-values.js';
import { type NewDocument, newDocumentOf } from './new-document.js';
import { noteSecretsOfRuns, type OpenRun, readerWithRuns, unknownRunsOf } from './open-runs.js';
import { reasonsOfLiveValues } from './reasons-of-values.js';
import { type LostText, lostTextOf, type TypedText } from './typed-text.js';

type AcceptedDocument = Extract<NewDocument, { ok: true }>;

/** What a batch does to the document and to the runs that did not end. */
export type AcceptedDocumentPlan = {
  readonly ok: true;
  readonly documents: ComparedDocuments;
  readonly newDocument: AcceptedDocument;
  readonly reasons: readonly ReasonToAsk[];
  /** The readers of the document before and of the one after, with no runs. */
  readonly readers: readonly DocumentReader[];
  /** The runs that `documents` has a page for, as texts. */
  readonly runs: ReadonlySet<string>;
};

/** What a batch does to the document, or why it cannot apply. */
export type DocumentPlan =
  | AcceptedDocumentPlan
  | { readonly ok: false; readonly issues: AppRuntimeOperationIssue[] };

/** What a batch does to the app as it is now. */
export type BatchPlan =
  | {
      readonly ok: true;
      readonly document: AppDocument;
      readonly app: JsonObject;
      readonly liveValues: AppLiveValue[];
      /** Why the host decides. With none, the batch applies at once. */
      readonly reasons: readonly ReasonToAsk[];
      /** The warnings. */
      readonly issues: AppRuntimeOperationIssue[];
      /**
       * `true` when the open dialog does not stay: it asks another question now, or it is gone, or
       * the page behind it opens again.
       */
      readonly closesDialog: boolean;
      /** The pages whose kept text no later visit can show. */
      readonly lostPages: LostText['pages'];
      /** Each typed value that the batch removes. */
      readonly lostValues: LostText['values'];
      /** The sources that the batch makes necessary, for an app that is not on the screen. */
      readonly changedSources: readonly string[];
    }
  | { readonly ok: false; readonly issues: AppRuntimeOperationIssue[] };

/** The state of the app with the typed text of each page and dialog. */
export type StateToChange = Pick<AppState, 'app' | 'page' | 'dialog'> & {
  readonly texts: readonly TypedText[];
};

/**
 * Applies the operations of a batch to the document, and compares the two documents.
 *
 * @param before - The document of the running app.
 * @param batch - The checked batch.
 * @param options - The options of the host.
 * @param runs - The runs of handlers that did not end.
 * @returns What changes, or why the batch cannot apply.
 */
export function planDocument(
  before: AppDocument,
  batch: AgentBatch,
  options: CheckedAppOptions,
  runs: readonly OpenRun[],
): DocumentPlan {
  const newDocument = newDocumentOf(before, batch, options);
  if (!newDocument.ok) {
    return newDocument;
  }
  const readers = [before, newDocument.document].map((document) =>
    createDocumentReader(document, options),
  );
  noteSecretsOfRuns(runs, readers[0]);
  return comparedPlan(newDocument, readers, options, unknownRunsOf(runs, readers));
}

const textOfRun = (run: OpenRun) => JSON.stringify(run);

function comparedPlan(
  newDocument: AcceptedDocument,
  readers: readonly DocumentReader[],
  options: CheckedAppOptions,
  unknownRuns: readonly OpenRun[],
): AcceptedDocumentPlan {
  const [before, after] =
    unknownRuns.length === 0
      ? readers
      : readers.map(({ document }) => readerWithRuns(document, options, unknownRuns));
  const documents = { before, after, changes: newDocument.changes };
  const reasons = reasonsOfDocuments(documents);
  const runs = new Set(unknownRuns.map(textOfRun));
  return { ok: true, documents, newDocument, reasons, readers, runs };
}

/**
 * Compares the documents again when a run started that the plan does not know. The user can press a
 * button while the host decides, and the run keeps the steps of the old document.
 *
 * @param plan - The result of `planDocument`.
 * @param options - The options of the host.
 * @param runs - The runs of handlers that did not end. The function notes which ones have a secret
 * value, so call it before the document changes.
 * @returns The same plan when it knows each run.
 */
export function planWithRuns(
  plan: AcceptedDocumentPlan,
  options: CheckedAppOptions,
  runs: readonly OpenRun[],
): AcceptedDocumentPlan {
  const { newDocument, readers } = plan;
  noteSecretsOfRuns(runs, readers[0]);
  const unknownRuns = unknownRunsOf(runs, readers);
  return unknownRuns.every((run) => plan.runs.has(textOfRun(run)))
    ? plan
    : comparedPlan(newDocument, readers, options, unknownRuns);
}

/** Gives the keys of `app` with another live value, also a new key and one that is gone. */
function changedKeysOf(before: JsonObject, after: JsonObject): Set<string> {
  const keys = new Set([...Object.keys(before), ...Object.keys(after)]);
  const valueOf = (app: JsonObject, key: string) =>
    Object.hasOwn(app, key) ? app[key] : undefined;
  return new Set([...keys].filter((key) => !isSameJson(valueOf(before, key), valueOf(after, key))));
}

/** Finds each source that is new, that has other args, or that another page uses now. */
function changedSourcesOf(
  before: DocumentReader,
  after: DocumentReader,
  changedKeys: ReadonlySet<string>,
): string[] {
  const newUses = new Set(
    after.surfaces.flatMap((surface) => {
      const known = before.sourcesOf(surface);
      return after.sourcesOf(surface).filter((id) => !known.includes(id));
    }),
  );
  return Object.entries(after.document.sources ?? {})
    .filter(
      ([id, source]) =>
        newUses.has(id) ||
        !isSameJson(before.source(id), source) ||
        after.appKeysIn(source).some((key) => changedKeys.has(key)),
    )
    .map(([id]) => id);
}

/**
 * Finds what closes the open dialog: it is gone, it asks another question now, or the page behind
 * it opens again.
 *
 * @returns The changes. `undefined` when the dialog stays.
 */
function changesThatClose(
  dialog: DialogReference,
  pageId: string,
  documents: ComparedDocuments,
): readonly AppChange[] | undefined {
  const { before, after, changes } = documents;
  const changesAt = (pointer: string) => changes.filter((change) => isChangeOf(change, pointer));
  const isGone = after.surface(dialog) === undefined;
  const hasNewPage = needsNewForm(before.document, after.document, pageId);
  const ofOtherParts = changesOfOtherParts(dialog, documents);
  return isGone || hasNewPage || ofOtherParts !== undefined
    ? [
        ...(isGone ? changesAt(pointerOfSurface(dialog)) : []),
        ...(hasNewPage ? changesAt(pointerOfSurface(`pages.${pageId}`)) : []),
        ...(ofOtherParts ?? []),
      ]
    : undefined;
}

/** A page and an open run of it can have the same kind of reason, and the host reads one reason. */
function joinedReasons(reasons: readonly ReasonToAsk[]): ReasonToAsk[] {
  const joined = new Map<string, ReasonToAsk>();
  const withoutEqualOnes = <Entry>(entries: readonly Entry[]) => [
    ...new Map(entries.map((entry) => [JSON.stringify(entry), entry])).values(),
  ];
  for (const reason of reasons) {
    const { kind, page, dialog, changes, requests } = reason;
    const key = JSON.stringify([kind, page, dialog]);
    const known = joined.get(key);
    if (known === undefined) {
      joined.set(key, reason);
      continue;
    }
    const allRequests = [...(known.requests ?? []), ...(requests ?? [])];
    joined.set(key, {
      ...known,
      changes: withoutEqualOnes([...known.changes, ...changes]),
      ...(allRequests.length === 0 ? {} : { requests: withoutEqualOnes(allRequests) }),
    });
  }
  return [...joined.values()];
}

/**
 * Computes what a batch does to the app as it is now. The live values and the typed text can
 * change while the host decides, so the runtime calls this function again after the answer.
 *
 * @param plan - What the batch does to the document.
 * @param batch - The checked batch.
 * @param state - The live values, the open dialog and the typed text of now.
 * @param options - The options of the host.
 * @returns The complete change with each reason for a question, or why the batch cannot apply.
 */
export function planBatch(
  { documents, newDocument, reasons }: AcceptedDocumentPlan,
  batch: AgentBatch,
  { app, page, dialog, texts }: StateToChange,
  options: CheckedAppOptions,
): BatchPlan {
  const { before, after } = documents;
  const live = newLiveValuesOf(app, before.document, newDocument, batch.liveWrites, options);
  if (!live.ok) {
    return live;
  }
  const changedKeys = changedKeysOf(app, live.app);
  const openDialog: DialogReference | undefined =
    dialog === null ? undefined : `dialogs.${dialog.id}`;
  const closedBy = openDialog && changesThatClose(openDialog, page.id, documents);
  const lost = lostTextOf(
    documents,
    changedKeys,
    texts.map((text) => (text.surface === openDialog ? { ...text, closedBy } : text)),
  );
  return {
    ok: true,
    document: newDocument.document,
    app: live.app,
    liveValues: live.liveValues,
    reasons: joinedReasons([
      ...reasons,
      ...lost.reasons,
      ...reasonsOfLiveValues(documents, live.liveValues),
    ]),
    issues: [...newDocument.issues, ...live.issues],
    closesDialog: closedBy !== undefined,
    lostPages: lost.pages,
    lostValues: lost.values,
    changedSources: changedSourcesOf(before, after, changedKeys),
  };
}

/**
 * Lists the typed text that a batch can remove.
 *
 * @param open - The open page and the open dialog, each with the paths of the typed values.
 * @param kept - The pages whose text the app keeps.
 * @returns One entry for each page and dialog.
 */
export function typedTexts(
  open: readonly {
    readonly kind: 'page' | 'dialog';
    readonly id: string;
    readonly key: string;
    typedPaths(): readonly string[];
  }[],
  kept: readonly KeptPaths[],
): TypedText[] {
  return [
    ...open.map(
      (form): TypedText => ({
        surface: form.kind === 'page' ? `pages.${form.id}` : `dialogs.${form.id}`,
        surfaceKey: form.key,
        paths: form.typedPaths(),
      }),
    ),
    ...kept.map(
      ({ pageId, surfaceKey, paths }): TypedText => ({
        surface: `pages.${pageId}`,
        surfaceKey,
        paths,
      }),
    ),
  ];
}
