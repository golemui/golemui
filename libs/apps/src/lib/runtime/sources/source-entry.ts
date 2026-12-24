import type { AppSource } from '../../format/app-document.js';
import type { AppState, AppStepError, Cause, SourceState, StepFailure } from '../runtime-core.js';
import type { SourceArgs } from './source-key.js';

/** Ends a step `reload` that waits for a load. With a failure, the step fails. */
export type WaitingStep = (failure?: StepFailure) => void;

/** What the runtime knows about a source, beside the record that a page reads. */
export type SourceEntry = {
  /** The objects that the args were computed from. */
  readFrom?: { readonly source: AppSource } & Pick<AppState, 'route' | 'app'>;
  /** The request, the args and `pick` as one text. The record has the answer for this key only. */
  key?: string;
  computed: SourceArgs;
  /** The record of the key before, until the state has another one. */
  oldRecord?: SourceState;
  /** `false` when the source has no answer, or one that the next load must replace. */
  isUpToDate: boolean;
  /** `true` when the args of the last load were wrong, so the host was not called. */
  hasWrongArgs: boolean;
  /** The error that the record had before the load that runs. */
  lastError?: AppStepError;
  /** The keys of the open page and of the open dialog that the source loads for with no step. */
  loadsFor: readonly string[];
  /** Who caused the load that must start now. */
  nextLoad?: Cause;
  /** The load that runs. The end of each other one changes nothing. */
  load?: { abort(): void };
  readonly steps: Set<WaitingStep>;
};

/**
 * Makes the entry of a source that nothing loaded yet.
 *
 * @returns A new entry with no key.
 */
export function newSourceEntry(): SourceEntry {
  return {
    computed: { args: {} },
    isUpToDate: false,
    hasWrongArgs: false,
    loadsFor: [],
    steps: new Set(),
  };
}

/**
 * Aborts the load that runs, and forgets the one that did not start yet.
 *
 * @param entry - The entry to change. Its steps still wait.
 */
export function stopLoad(entry: SourceEntry): void {
  entry.nextLoad = undefined;
  entry.load?.abort();
  entry.load = undefined;
}

/**
 * Ends each step that waits for the source.
 *
 * @param entry - The entry to change.
 * @param failure - The reason for a step that fails.
 */
export function endSteps({ steps }: SourceEntry, failure?: StepFailure): void {
  steps.forEach((endStep) => endStep(failure));
  steps.clear();
}
