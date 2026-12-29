import { childPointer } from '../../decode/json-pointer.js';
import type { AppDocument } from '../../format/app-document.js';
import type { AppRuntimeIssueCode } from '../app-runtime-issue.js';
import type {
  AppRuntimeOperationIssue,
  AppRuntimeOperationsResult,
} from '../app-runtime-operation.js';
import type { AppChangeToApprove } from '../app-runtime-options.js';
import { isPromise } from '../is-promise.js';
import type { AppState, HandlerState, RuntimeCore } from '../runtime-core.js';
import { MOST_WAITING_BATCHES } from '../runtime-limits.js';
import { plainCopyOf } from '../handlers/plain-copy.js';
import { isSameJson } from '../handlers/same-json.js';
import { idOfReference } from '../state/app-scope.js';
import type { ReasonToAsk } from './compare-documents.js';
import { type AgentBatch, decodeAgentBatch } from './decode-batch.js';
import {
  type AcceptedDocumentPlan,
  type BatchPlan,
  planBatch,
  planDocument,
  planWithRuns,
  type StateToChange,
  typedTexts,
} from './plan-batch.js';

/** The part that changes the app with the batches of an agent. */
export type AgentChanges = {
  /** See `AppRuntime.applyOperations`. */
  applyOperations(operations: unknown): Promise<AppRuntimeOperationsResult>;
};

type AcceptedPlan = Extract<BatchPlan, { ok: true }>;

/** One batch that is not finished. */
type OpenBatch = {
  readonly batch: AgentBatch;
  /** `true` when the agent has its answer. */
  isEnded: boolean;
  end(result: AppRuntimeOperationsResult): void;
  fail(cause: unknown): void;
};

/** What one try to apply a batch gave. */
type Attempt =
  | { readonly kind: 'done'; readonly result: AppRuntimeOperationsResult }
  | { readonly kind: 'ask'; readonly plan: AcceptedPlan }
  | { readonly kind: 'fault'; readonly cause: unknown };

/** Says why the host decides, in one or two sentences. `place` is for example `page "home"`. */
const WORDS_FOR_REASON: {
  readonly [kind in ReasonToAsk['kind']]: (place: string) => string;
} = {
  request: (place) =>
    `The batch changes the ${place} or a part that it uses. The ${place} can start a request that ` +
    'an agent cannot start alone.',
  sensitiveInput: (place) =>
    `The batch changes the ${place} or a part that it uses. The ${place} gets a secret value from ` +
    'an input.',
  typedText: (place) => `The text that the user typed in the ${place} would be lost.`,
  appValue: (place) =>
    place === ''
      ? 'The batch changes a live value of "app". A request that an agent cannot start alone, or ' +
        'what the user reads before it, depends on this value.'
      : `The batch changes a live value of "app". The ${place} uses it, and it gets a secret value ` +
        'from an input.',
};

function refusal(code: AppRuntimeIssueCode, message: string): AppRuntimeOperationsResult {
  const issue = { code, severity: 'error', message, path: '', pathIn: 'operations' } as const;
  return { ok: false, issues: [issue] };
}

function disposedResult(message: string): AppRuntimeOperationsResult {
  return refusal('RUNTIME_DISPOSED', message);
}

const wordsForSurface = ({ page, dialog }: ReasonToAsk) =>
  dialog !== undefined
    ? `dialog "${idOfReference(dialog)}"`
    : page !== undefined
      ? `page "${idOfReference(page)}"`
      : '';

/** Names each page and dialog, so that the agent knows which part of the batch the host refused. */
function notApproved(reasons: readonly ReasonToAsk[], hasFunction: boolean) {
  const why = hasFunction
    ? 'The host did not approve the batch.'
    : 'The batch needs the approval of the host, and the host has no function "approveChange".';
  return {
    ok: false,
    issues: reasons.map((reason): AppRuntimeOperationIssue => {
      const { kind, page, dialog } = reason;
      return {
        code: 'CHANGE_NOT_APPROVED',
        severity: 'error',
        message: `${why} ${WORDS_FOR_REASON[kind](wordsForSurface(reason))}`,
        path: '',
        pathIn: 'operations',
        ...(page === undefined ? {} : { page }),
        ...(dialog === undefined ? {} : { dialog }),
      };
    }),
  } satisfies AppRuntimeOperationsResult;
}

/** A later handler with the same id must not start with the status of a removed one. */
function withoutRemoved(
  states: AppState['handlers'],
  { handlers = {} }: AppDocument,
): AppState['handlers'] {
  const isKept = ([id]: [string, HandlerState]) => Object.hasOwn(handlers, id);
  const entries = Object.entries(states);
  return entries.every(isKept) ? states : Object.fromEntries(entries.filter(isKept));
}

/** Finds the live values that changed while the host decided. */
function issuesOfChangedValues(
  { batch }: OpenBatch,
  shown: AcceptedPlan,
  now: AcceptedPlan,
): AppRuntimeOperationIssue[] {
  return shown.liveValues.flatMap(({ path, before }) => {
    const valueNow = now.liveValues.find((value) => value.path === path)?.before;
    if (isSameJson(before, valueNow)) {
      return [];
    }
    const { operation } = batch.liveWrites.find((write) => write.path === path) ?? {};
    const name = JSON.stringify(path);
    return {
      code: 'LIVE_VALUE_CHANGED',
      severity: 'error',
      message: `The live value at ${name} changed while the host decided about the batch.`,
      path: operation === undefined ? '' : childPointer(childPointer('', operation), 'path'),
      pathIn: 'operations',
      ...(operation === undefined ? {} : { operation }),
    };
  });
}

/**
 * Creates the part that applies the batches of an agent, one after the other. A batch that can
 * change what the user sends, or that removes text of the user, waits for the host. The app works
 * with the old document in this time.
 *
 * @param core - What a part gets from the runtime.
 * @returns The part. It keeps the batches that wait, and the state has nothing of them.
 */
export function createAgentChanges(core: RuntimeCore): AgentChanges {
  const { options, disposed } = core;
  const waiting: OpenBatch[] = [];
  let current: OpenBatch | undefined;
  /** Gives the answer of the host to the batch that waits for it. */
  let endQuestion: ((isApproved: boolean) => void) | undefined;
  let isCallingHost = false;

  disposed.addEventListener('abort', () => {
    const result = () => disposedResult('The app ended before the batch, so nothing changed.');
    [...(current === undefined ? [] : [current]), ...waiting].forEach(({ end }) => end(result()));
    waiting.length = 0;
    endQuestion?.(false);
  });

  function stateToChange({ app, page, dialog }: AppState): StateToChange {
    const open = [page, dialog].flatMap((shown) => core.surface(shown?.key ?? '') ?? []);
    return { app, page, dialog, texts: typedTexts(open, core.parts.routes.keptTexts()) };
  }

  /** Gives the state after a batch. The work that follows changes the open forms. */
  function changedState(state: AppState, plan: AcceptedPlan): AppState {
    const { document, app, closesDialog, lostPages, changedSources } = plan;
    const { sources, dialogs, routes } = core.parts;
    if (document === state.document && app === state.app) {
      return state;
    }
    // On the screen, each load that is necessary now comes from the batch. So does each load of a
    // page that opens because of it.
    const isEachLoad = core.isStarted() || routes.opensOtherPage(state, document);
    const opened = routes.followDocument(state, { document, app }, lostPages);
    sources.startedByAgent(isEachLoad ? Object.keys(document.sources ?? {}) : changedSources);
    if (closesDialog) {
      dialogs.drop();
    }
    return {
      ...state,
      ...opened,
      document,
      app,
      dialog: closesDialog ? null : state.dialog,
      handlers: withoutRemoved(state.handlers, document),
    };
  }

  /**
   * Tries to apply a batch in the queue of the runtime, so that no other work runs between the
   * check and the change.
   *
   * @param shown - The plans that the host approved, the last one at the end.
   */
  async function attempt(
    open: OpenBatch,
    documentPlan: AcceptedDocumentPlan,
    shown: readonly AcceptedPlan[],
  ): Promise<Attempt> {
    let result: Attempt | undefined;
    let isOver = false;
    // A batch can close a dialog. It is no answer of a person, so the limit of the work must hold.
    core.noteChange();
    core.update((state) => {
      if (isOver) {
        return state;
      }
      try {
        const runs = core.parts.handlers.openRuns();
        const planNow = planWithRuns(documentPlan, options, runs);
        const plan = planBatch(planNow, open.batch, stateToChange(state), options);
        const next = checkedPlan(open, plan, shown);
        if (next.kind !== 'apply') {
          result = next;
          return state;
        }
        const { document, liveValues, issues } = next.plan;
        const { changes } = documentPlan.newDocument;
        // A copy, so that a later change of the result does not change the app.
        const applied = { ok: true as const, value: document, changes, issues, liveValues };
        const copy = plainCopyOf(applied) as typeof applied;
        const changed = changedState(state, next.plan);
        result = { kind: 'done', result: copy };
        // Now, because a `dispose()` before the next microtask would say that nothing changed.
        open.end(copy);
        return changed;
      } catch (cause) {
        // One batch with a fault must not stop the queue.
        result = { kind: 'fault', cause };
        return state;
      }
    });
    if (result === undefined) {
      // Other work is open. The queue never waits for a promise, so the change ran after this line.
      await Promise.resolve();
    }
    // After an error in the work before it, the change can still come. The agent has its answer
    // then.
    isOver = true;
    return (
      result ?? {
        kind: 'done',
        result: refusal('TOO_MUCH_WORK', 'The app had too much work, so nothing changed.'),
      }
    );
  }

  function checkedPlan(
    open: OpenBatch,
    plan: BatchPlan,
    shown: readonly AcceptedPlan[],
  ): Attempt | { readonly kind: 'apply'; readonly plan: AcceptedPlan } {
    const last = shown.at(-1);
    if (!plan.ok) {
      return { kind: 'done', result: plan };
    }
    const changedValues = last === undefined ? [] : issuesOfChangedValues(open, last, plan);
    if (changedValues.length > 0) {
      return { kind: 'done', result: { ok: false, issues: changedValues } };
    }
    // The user can type, open a page or change a value while the host decides.
    const isNewReason = (reason: ReasonToAsk) =>
      !shown.some(({ reasons }) => reasons.some((known) => isSameJson(known, reason)));
    const isNewLoss = (value: string) => !shown.some(({ lostValues }) => lostValues.has(value));
    const isNew = plan.reasons.some(isNewReason) || [...plan.lostValues].some(isNewLoss);
    return { kind: isNew ? 'ask' : 'apply', plan };
  }

  function answerOf(call: () => unknown): unknown {
    isCallingHost = true;
    try {
      return call();
    } finally {
      isCallingHost = false;
    }
  }

  /** Asks the host. Before the first `start()` the question waits. */
  function ask(change: AppChangeToApprove): Promise<boolean> {
    const { approveChange } = options.appCallbacks;
    return new Promise((resolve) => {
      if (approveChange === undefined || disposed.aborted) {
        resolve(false);
        return;
      }
      endQuestion = resolve;
      core.callHost(() => {
        try {
          const answer = answerOf(() => approveChange(change));
          if (!isPromise(answer)) {
            resolve(answer === true);
            return undefined;
          }
          const promise = Promise.resolve(answer);
          promise.then(
            (value) => resolve(value === true),
            () => resolve(false),
          );
          // The runtime reports a rejection.
          return promise as unknown as undefined;
        } catch (cause) {
          // Also when only the read of the answer throws. The question must end.
          resolve(false);
          throw cause;
        }
      });
      // A call of `idle()` does not wait for the host.
      core.update((state) => state);
    });
  }

  async function work(open: OpenBatch): Promise<AppRuntimeOperationsResult> {
    const before = core.getState().document;
    const runs = core.parts.handlers.openRuns();
    const documentPlan = planDocument(before, open.batch, options, runs);
    if (!documentPlan.ok) {
      return documentPlan;
    }
    const shown: AcceptedPlan[] = [];
    for (;;) {
      const next = await attempt(open, documentPlan, shown);
      if (next.kind === 'fault') {
        throw next.cause;
      }
      if (next.kind === 'done') {
        return next.result;
      }
      const { document: after, liveValues, reasons } = next.plan;
      const { changes } = documentPlan.newDocument;
      // A copy, so that the host cannot change what applies later.
      const change = { before, after, changes, liveValues, reasons };
      const isApproved = await ask(plainCopyOf(change) as AppChangeToApprove);
      endQuestion = undefined;
      if (disposed.aborted || !isApproved) {
        return notApproved(reasons, options.appCallbacks.approveChange !== undefined);
      }
      shown.push(next.plan);
    }
  }

  async function workOff(): Promise<void> {
    const endWork = core.busy(() => endQuestion !== undefined);
    try {
      for (current = waiting.shift(); current !== undefined; current = waiting.shift()) {
        const open = current;
        try {
          open.end(await work(open));
        } catch (cause) {
          if (open.isEnded) {
            // The agent has its answer already, so the console gets the fault of the work after it.
            console.error(cause);
          }
          open.fail(cause);
        }
      }
    } finally {
      endWork();
    }
  }

  return {
    async applyOperations(operations) {
      if (disposed.aborted) {
        return disposedResult('The batch came after dispose(), so nothing changed.');
      }
      if (isCallingHost) {
        return refusal(
          'CHANGE_NOT_APPROVED',
          'The function "approveChange" called applyOperations(). The new batch would wait for the ' +
            'answer of this function, so nothing changed.',
        );
      }
      if (waiting.length >= MOST_WAITING_BATCHES) {
        return refusal(
          'TOO_MANY_BATCHES',
          `${MOST_WAITING_BATCHES} batches wait already, so nothing changed. Wait for their results.`,
        );
      }
      const decoded = decodeAgentBatch(operations);
      if (!decoded.ok) {
        return decoded;
      }
      return new Promise<AppRuntimeOperationsResult>((resolve, reject) => {
        const open: OpenBatch = {
          batch: decoded.batch,
          isEnded: false,
          end(result) {
            open.isEnded = true;
            resolve(result);
          },
          fail: reject,
        };
        waiting.push(open);
        if (current === undefined) {
          void workOff();
        }
      });
    },
  };
}
