import type { AppHandler, HandlerStep } from '../../format/handler-steps.js';
import type { JsonObject } from '../../format/json-value.js';
import type { AppStepError, RuntimeCore, StepFailure } from '../runtime-core.js';
import { runEffect } from './effects/run-effect.js';
import type { StepEnd, StepWork } from './effects/step-work.js';
import type { FailedRequests } from './failed-requests.js';
import { eventWithNoSecret, type HandlerStart } from './handler-start.js';
import type { RunPlace } from './run-place.js';
import { failureOf } from './step-failure.js';
import { reportFailedStep, reportSkippedStep, type StepPlace } from './step-issues.js';
import { stepScope } from './step-scope.js';
import type { WorkLimit } from './work-limit.js';

/** What a run needs beside its start. */
export type RunSetup = {
  readonly core: RuntimeCore;
  readonly limit: WorkLimit;
  readonly start: HandlerStart;
  readonly place: RunPlace;
  readonly steps: AppHandler;
  readonly failedRequests: FailedRequests;
  /** Does the work after the last step. `idle()` waits for it, so the next run can start in it. */
  onEnd(end: RunEnd): void;
};

/**
 * How a run ended. `ended` is an invalid form or a user who stays on the page, so it is no failure.
 * `unhandled` is a failed step with no `onError`.
 */
type RunEnd = 'done' | 'ended' | 'failed' | 'unhandled';

/**
 * Runs the steps of a handler one after the other. The first steps run at once, so the page changes
 * in the moment of the click.
 *
 * @param setup - The start with its steps, which stay the same until the end of the run. `onEnd`
 * gets its call also after `dispose()`.
 */
export async function runHandler(setup: RunSetup): Promise<void> {
  const { core, limit, start, place, steps, failedRequests, onEnd } = setup;
  const { handlerId } = start;
  let results: JsonObject = {};
  let endWork = core.busy();

  async function waitForPerson<Answer>(
    answer: Promise<Answer>,
    isWaiting: () => boolean,
  ): Promise<Answer> {
    const isEndedByPerson = core.watchQuestion(isWaiting);
    const endWait = core.busy(isWaiting);
    endWork();
    try {
      return await answer;
    } finally {
      endWork = core.busy();
      endWait();
      if (isEndedByPerson()) {
        limit.noteUser();
      }
    }
  }

  function countOpening(): void {
    if (!limit.countOpening(handlerId)) {
      const failure: StepFailure = {
        kind: 'stepFailure',
        code: 'TOO_MUCH_WORK',
        error: { message: 'The app opened too many pages and dialogs.' },
      };
      throw failure;
    }
  }

  async function runStep(step: HandlerStep, error?: AppStepError): Promise<StepEnd> {
    const knownResults = results;
    // An earlier step of the run can have made an input secret.
    const event = eventWithNoSecret(start);
    const scope = stepScope(core, { handlerId, event, place, results: knownResults, error });
    if (step.when !== undefined && !core.isTrue(step.when, scope)) {
      return {};
    }
    if (step.effect === 'openDialog' && step.id !== undefined) {
      // A dialog that does not open gives no answer, and a later step can ask for
      // `$results.ok !== null`. With `undefined` this is true, and then the user agreed with no
      // question.
      results = { ...results, [step.id]: null };
    }
    const work: StepWork = {
      core,
      start,
      place,
      compute: (value, data = event.data) =>
        core.evaluate(
          value,
          stepScope(core, {
            handlerId,
            event: { ...event, data },
            place,
            results: knownResults,
            error,
          }),
        ),
      waitForPerson,
      countOpening,
      failedRequests,
    };
    core.noteChange();
    return runEffect(step, work);
  }

  async function runList(
    list: readonly HandlerStep[],
    pointer: string,
    error?: AppStepError,
  ): Promise<RunEnd> {
    for (const [index, step] of list.entries()) {
      const stepPlace: StepPlace = { start, place, steps, step, pointer: `${pointer}/${index}` };
      const request = failedRequests.requestOf(step);
      try {
        const { result, endsRun, skipped } = await runStep(step, error);
        if (core.disposed.aborted) {
          return 'ended';
        }
        if (skipped !== undefined) {
          reportSkippedStep(core, stepPlace, skipped);
        }
        if (endsRun === true) {
          return 'ended';
        }
        if (step.id !== undefined && result !== undefined) {
          results = { ...results, [step.id]: result };
        }
      } catch (reason) {
        if (core.disposed.aborted) {
          return 'ended';
        }
        const failure = failureOf(reason, core);
        reportFailedStep(core, stepPlace, failure);
        failedRequests.add(stepPlace, failure.code, request);
        if (step.onError === undefined) {
          return 'unhandled';
        }
        const end = await runList(step.onError, `${stepPlace.pointer}/onError`, failure.error);
        return end === 'unhandled' ? end : 'failed';
      }
    }
    return 'done';
  }

  try {
    onEnd(await runList(steps, ''));
  } finally {
    endWork();
  }
}
