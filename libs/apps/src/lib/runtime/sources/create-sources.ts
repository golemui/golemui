import { isPlainObject, quoteText } from '../../decode/describe-value.js';
import { childPointer } from '../../decode/json-pointer.js';
import type { AppSource } from '../../format/app-document.js';
import type { JsonValue } from '../../format/json-value.js';
import type { AppRuntimeIssueCode } from '../app-runtime-issue.js';
import { followFailedSource } from '../handlers/failed-requests.js';
import { callRequest } from '../requests/call-request.js';
import { refusalOfLoad } from '../requests/request-permission.js';
import { stepFailure } from '../requests/step-failure.js';
import type { AppState, Cause, RuntimeCore, SourceState, StepFailure } from '../runtime-core.js';
import { idOfReference } from '../state/app-scope.js';
import { missingPlaceIn } from '../state/missing-parts.js';
import { openSourcesOf, sourceOf, type SourceUse } from './open-sources.js';
import { pickKeys } from './pick-keys.js';
import {
  endSteps,
  newSourceEntry,
  type SourceEntry,
  stopLoad,
  type WaitingStep,
} from './source-entry.js';
import { issueOfEmptyDraft, issueOfFailedLoad } from './source-issues.js';
import { argsOfSource, keyOfSource } from './source-key.js';
import type { Sources } from './sources.js';

const AUTOMATIC_LOAD: Cause = { caller: 'user', by: 'source' };
const LOAD_OF_AGENT: Cause = { caller: 'agent', by: 'source' };

/**
 * Creates the part that calls the requests of the host and keeps the records of the sources.
 *
 * A record has only what a page reads. The key of its answer, the load that runs and the steps that
 * wait for it stay in this part.
 *
 * @param core - What the part gets from the runtime.
 * @returns The part.
 */
export function createSources(core: RuntimeCore): Sources {
  const entries = new Map<string, SourceEntry>();
  const waitingSteps = new Set<WaitingStep>();
  /** The sources that a change of an agent makes necessary. */
  const agentSources = new Set<string>();
  /** The sources with a missing part that gave their issue. */
  const reportedMissing = new Set<string>();

  core.disposed.addEventListener('abort', () => {
    // The queue does no work any more, so nothing else ends these steps.
    waitingSteps.forEach((endStep) => endStep(appEnded()));
  });

  function entryOf(id: string): SourceEntry {
    const entry = entries.get(id) ?? newSourceEntry();
    entries.set(id, entry);
    return entry;
  }

  /**
   * Computes the key again when `$route`, `$app` or the source is another object. A function of
   * the host can give another value at each call, so without this rule the loads would never end.
   *
   * @returns `true` for another key. The answer of the key before is of no use then.
   */
  function followKey(id: string, entry: SourceEntry, source: AppSource, state: AppState): boolean {
    const { route, app } = state;
    const { readFrom } = entry;
    if (readFrom?.source === source && readFrom.route === route && readFrom.app === app) {
      return false;
    }
    entry.readFrom = { source, route, app };
    const computed = argsOfSource(core, source, state);
    const key = keyOfSource(source, computed);
    // Also for the same key, because a failure can have another reason now.
    entry.computed = computed;
    if (key === entry.key) {
      return false;
    }
    const isFirstKey = entry.key === undefined;
    stopLoad(entry);
    endSteps(entry);
    entry.key = key;
    entry.isUpToDate = false;
    entry.oldRecord = isFirstKey ? undefined : recordIn(state, id);
    return true;
  }

  /** Computes the key with the values of now, also with a new value of a function of the host. */
  function computeAgain(id: string, entry: SourceEntry, source: AppSource, state: AppState) {
    entry.readFrom = undefined;
    return followKey(id, entry, source, state);
  }

  /** Before `start()` and after `stop()`, only a load that a step waits for can start. */
  function canStart({ nextLoad, steps }: SourceEntry): boolean {
    return nextLoad !== undefined && (core.isStarted() || steps.size > 0);
  }

  function recordOfOpen(
    id: string,
    source: AppSource,
    { openIn, isAutomatic }: SourceUse,
    state: AppState,
  ): SourceState | undefined {
    const known = recordIn(state, id);
    if (!entries.has(id) && !core.isStarted()) {
      return known;
    }
    const entry = entryOf(id);
    if (hasMissingPart(id, state)) {
      reportMissing(id, isAutomatic);
      stopLoad(entry);
      endSteps(entry, partMissing());
      entry.loadsFor = [];
      return known?.status === 'loading' ? withData('idle', known) : known;
    }
    reportedMissing.delete(id);
    const loadsFor = isAutomatic ? openIn : [];
    const isOpening = loadsFor.some((key) => !entry.loadsFor.includes(key));
    entry.loadsFor = loadsFor;
    // No step asked for such a source yet, so no function of the host computes its args.
    const isUnused =
      !isAutomatic && known === undefined && entry.load === undefined && !entry.nextLoad;
    const follow = isOpening && entry.hasWrongArgs ? computeAgain : followKey;
    const isNewKey = !isUnused && follow(id, entry, source, state);
    const needsAnswer = (isAutomatic && isNewKey) || (isOpening && !entry.isUpToDate);
    if (needsAnswer && entry.load === undefined) {
      entry.nextLoad ??= agentSources.has(id) ? LOAD_OF_AGENT : AUTOMATIC_LOAD;
    }
    if (known !== entry.oldRecord) {
      entry.oldRecord = undefined;
    }
    const record = entry.oldRecord === undefined ? known : undefined;
    const isLoading = entry.load !== undefined || canStart(entry);
    if (!isLoading || record?.status === 'loading') {
      return record;
    }
    entry.lastError = record?.error;
    return withData('loading', record);
  }

  const hasMissingPart = (id: string, state: AppState) =>
    missingPlaceIn(state, childPointer('/sources', id)) !== undefined;

  /** A source that only a step loads gives the issue of this step. */
  function reportMissing(id: string, isAutomatic: boolean): void {
    if (!isAutomatic || reportedMissing.has(id)) {
      return;
    }
    reportedMissing.add(id);
    core.report({
      code: 'PART_MISSING',
      severity: 'warning',
      message:
        `The source ${quoteText(id)} did not load, because it names a part that the document does ` +
        'not have yet.',
      path: childPointer('/sources', id),
    });
  }

  /** The source of a page that is gone. Its answer stays for the next visit. */
  function recordOfClosed(id: string, state: AppState): SourceState | undefined {
    const known = recordIn(state, id);
    const entry = entries.get(id);
    if (entry === undefined) {
      return known;
    }
    stopLoad(entry);
    endSteps(entry);
    entry.loadsFor = [];
    if (known?.status !== 'loading') {
      return known;
    }
    return known.data === undefined && entry.lastError === undefined
      ? undefined
      : recordBeforeLoad(entry, known);
  }

  /** The record that a source had before its last load. */
  function recordBeforeLoad({ lastError }: SourceEntry, known: SourceState): SourceState {
    return lastError === undefined
      ? withData('ready', known)
      : { ...withData('error', known), error: lastError };
  }

  function removeEntry(id: string): void {
    const entry = entries.get(id);
    if (entry !== undefined) {
      stopLoad(entry);
      endSteps(entry, sourceGone());
      entries.delete(id);
    }
  }

  function recordsOf(state: AppState): AppState['sources'] {
    const uses = openSourcesOf(state);
    const knownIds = Object.keys(state.sources);
    const records: [string, SourceState][] = [];
    // The order of `startLoads`, so the issue for the limit names the first source.
    for (const id of new Set([...entries.keys(), ...uses.keys(), ...knownIds])) {
      const source = sourceOf(state.document, id);
      const use = uses.get(id);
      if (source === undefined) {
        removeEntry(id);
        continue;
      }
      const record =
        use === undefined ? recordOfClosed(id, state) : recordOfOpen(id, source, use, state);
      if (record !== undefined) {
        records.push([id, record]);
      }
    }
    const isSame =
      records.length === knownIds.length &&
      records.every(([id, record]) => recordIn(state, id) === record);
    return isSame ? state.sources : Object.fromEntries(records);
  }

  function recordOfAnswer(
    id: string,
    source: AppSource,
    answer: JsonValue | undefined,
    state: AppState,
  ): SourceState {
    if (answer !== undefined) {
      return { status: 'ready', data: pickKeys(answer, source.pick) };
    }
    if (openSourcesOf(state).get(id)?.isDraft === true) {
      core.report(issueOfEmptyDraft(id, state.page.id));
      // With no data the page starts again with no record, and the text of the user is lost.
      const error = { message: 'The request gave no answer.' };
      return { ...withData('error', recordIn(state, id)), error };
    }
    return { status: 'ready' };
  }

  async function load(
    id: string,
    entry: SourceEntry,
    source: AppSource,
    { cause, isQuiet }: { readonly cause: Cause; readonly isQuiet: boolean },
  ): Promise<void> {
    const { computed } = entry;
    const requestId = idOfReference(source.request);
    const endWork = core.busy();
    stopLoad(entry);
    entry.isUpToDate = false;
    entry.hasWrongArgs = false;
    const call =
      computed.failure === undefined
        ? callRequest(core, { requestId, args: computed.args, cause, kind: 'load' })
        : { answer: Promise.reject(computed.failure), abort: () => undefined };
    entry.load = call;
    const { answer, failure } = await call.answer.then(
      (value) => ({ answer: value, failure: undefined }),
      (reason: StepFailure) => ({ answer: undefined, failure: reason }),
    );
    let failedCode: AppRuntimeIssueCode | undefined;
    try {
      // Another load can have replaced this one, or nobody needs the answer any more.
      if (entry.load === call) {
        // The inputs of a draft stay read-only when its request gives no object.
        const hasNoDraft =
          failure === undefined &&
          !isPlainObject(answer) &&
          openSourcesOf(core.getState()).get(id)?.isDraft === true;
        const tellHost =
          failure !== undefined || hasNoDraft ? followFailedSource(core, id, source) : undefined;
        core.update((state) => {
          entry.load = undefined;
          let record: SourceState;
          if (failure === undefined) {
            // After `stop()`, a `refresh` waits for the next start. This answer is from before it.
            const isOutdated = entry.nextLoad !== undefined;
            entry.isUpToDate = answer !== undefined && !isOutdated;
            const known = recordIn(state, id);
            if (isOutdated && known?.data !== undefined) {
              // An outdated answer can bring back the values from before a save.
              record = recordBeforeLoad(entry, known);
            } else {
              record = recordOfAnswer(id, source, answer, state);
              failedCode = hasNoDraft ? 'INVALID_REQUEST_RESULT' : undefined;
            }
          } else {
            entry.hasWrongArgs =
              computed.failure !== undefined || failure.code === 'INVALID_REQUEST_ARGS';
            // A step gives its own issue, or its `onError` handles the failure.
            if (entry.steps.size === 0) {
              failedCode = failure.code;
              if (!isQuiet) {
                core.report(issueOfFailedLoad(id, source, failure));
              }
            }
            record = { ...withData('error', recordIn(state, id)), error: failure.error };
          }
          endSteps(entry, failure);
          return { ...state, sources: { ...state.sources, [id]: record } };
        });
        // The page shows the record now.
        tellHost?.(failedCode);
      }
    } finally {
      endWork();
    }
  }

  function startLoads(): void {
    let isLimitReported = false;
    for (const [id, entry] of entries) {
      const { nextLoad: cause, readFrom, computed, steps } = entry;
      if (cause !== undefined && readFrom !== undefined && canStart(entry)) {
        // The sources share the limit, so after it each later one fails for the same reason.
        const isAtLimit = computed.failure?.code === 'COMPUTATION_TOO_LARGE' && steps.size === 0;
        const isQuiet = isAtLimit && isLimitReported;
        // For example, the extension of `devTools` can throw while the answer changes a form.
        load(id, entry, readFrom.source, { cause, isQuiet }).catch(console.error);
        isLimitReported ||= isAtLimit;
      }
    }
  }

  /**
   * Changes the entries and starts the loads. After `stop()` nobody calls `loadWhatIsNeeded`, but
   * the run of a step goes on.
   *
   * @param onDropped - The queue drops the work that waits when the work does not end.
   */
  function changeAndLoad(change: (state: AppState) => void, onDropped?: () => void): void {
    let isDropped = true;
    core.update((state) => {
      change(state);
      return state;
    });
    core.update((state) => {
      isDropped = false;
      startLoads();
      return state;
    });
    // The queue never waits for a promise, so it is done with the two tasks before this one.
    queueMicrotask(() => {
      if (isDropped) {
        onDropped?.();
      }
    });
  }

  function refresh(requestIds: readonly string[], cause: Cause): void {
    // A copy, because the host can change its list while the work waits.
    const ids = new Set(requestIds);
    const markSources = (state: AppState) => {
      const uses = openSourcesOf(state);
      for (const [id, entry] of entries) {
        const source = sourceOf(state.document, id);
        if (source === undefined || !ids.has(idOfReference(source.request))) {
          continue;
        }
        const isAutomatic = uses.get(id)?.isAutomatic === true;
        if (isAutomatic && entry.hasWrongArgs) {
          computeAgain(id, entry, source, state);
        }
        entry.isUpToDate = false;
        // The answer of a load that runs can be from before the change too.
        if (isAutomatic || entry.load !== undefined) {
          entry.nextLoad = cause;
        }
      }
    };
    changeAndLoad((state) => core.inOneComputation(() => markSources(state)));
  }

  /** Asks for the load of a step. It ends the step at once when nothing can load. */
  function askForLoad(id: string, cause: Cause, endStep: WaitingStep, state: AppState): void {
    const source = sourceOf(state.document, id);
    if (source === undefined) {
      endStep(sourceGone());
      return;
    }
    if (hasMissingPart(id, state)) {
      endStep(partMissing());
      return;
    }
    const request = core.options.requests.get(idOfReference(source.request));
    const refusal = request === undefined ? undefined : refusalOfLoad(request, cause);
    if (refusal !== undefined) {
      // Before each change, so a refused step of an agent never stops a load of the user.
      endStep(stepFailure('REQUEST_NOT_ALLOWED', refusal));
      return;
    }
    const entry = entryOf(id);
    if (!openSourcesOf(state).has(id)) {
      // The next page that uses the source loads it, when the source loads with no step.
      entry.isUpToDate = false;
      endStep();
      return;
    }
    computeAgain(id, entry, source, state);
    entry.nextLoad = cause;
    entry.steps.add(endStep);
  }

  function reload(id: string, cause: Cause): Promise<void> {
    return new Promise((resolve, reject) => {
      const endStep: WaitingStep = (failure) => {
        waitingSteps.delete(endStep);
        if (failure === undefined) {
          resolve();
        } else {
          reject(failure);
        }
      };
      if (core.disposed.aborted) {
        endStep(appEnded());
        return;
      }
      waitingSteps.add(endStep);
      const onDropped = () => {
        entries.get(id)?.steps.delete(endStep);
        endStep(tooMuchWork());
      };
      changeAndLoad((state) => askForLoad(id, cause, endStep, state), onDropped);
    });
  }

  return {
    recordsFor: (state) => core.inOneComputation(() => recordsOf(state)),
    loadWhatIsNeeded() {
      startLoads();
      // Not after the load of a step, because an app that is not started computes its loads later.
      agentSources.clear();
    },
    startedByAgent: (sourceIds) => [...sourceIds].forEach((id) => agentSources.add(id)),
    reload,
    async request(requestId, args, cause) {
      const endWork = core.busy();
      try {
        const answer = await callRequest(core, { requestId, args, cause, kind: 'step' }).answer;
        const { invalidates = [] } = core.options.requests.get(requestId) ?? {};
        refresh(invalidates, { caller: cause.caller, by: 'source' });
        return answer;
      } finally {
        endWork();
      }
    },
    refresh,
  };
}

function appEnded(): StepFailure {
  return stepFailure('REQUEST_FAILED', 'The app ended before the load.');
}

function tooMuchWork(): StepFailure {
  return stepFailure('TOO_MUCH_WORK', 'The app had too much work, so the source did not load.');
}

function partMissing(): StepFailure {
  const message = 'The source names a part that the document does not have yet.';
  return stepFailure('PART_MISSING', message);
}

function sourceGone(): StepFailure {
  return stepFailure('STEP_FAILED', 'The app has no such source any more.');
}

/** The record of now. A source that never loaded has none. */
function recordIn({ sources }: AppState, id: string): SourceState | undefined {
  return Object.hasOwn(sources, id) ? sources[id] : undefined;
}

/** A new record that keeps the data of the record before. */
function withData(status: SourceState['status'], record: SourceState | undefined): SourceState {
  return record?.data === undefined ? { status } : { status, data: record.data };
}
