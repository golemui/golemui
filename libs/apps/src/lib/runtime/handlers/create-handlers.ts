import { quoteText } from '../../decode/describe-value.js';
import { missingPlaceFor } from '../agent/missing-place.js';
import type { OpenRun } from '../agent/open-runs.js';
import type { RuntimeCore } from '../runtime-core.js';
import { createFailedRequests } from './failed-requests.js';
import { type HandlerStart, referenceOf, referenceTextOf } from './handler-start.js';
import { createHandlerStatuses } from './handler-status.js';
import type { Handlers } from './handlers.js';
import { runHandler } from './run-handler.js';
import { createRunPlace, type RunPlace } from './run-place.js';
import { createStartQueue, placeKeyOf } from './second-start.js';
import { createWorkLimit } from './work-limit.js';

/** A start that waits can run after its page is gone, so its place is known from the event on. */
type PlacedStart = HandlerStart & { readonly place: RunPlace; readonly openRun: OpenRun };

/**
 * Creates the part that runs the handlers of the document.
 *
 * @param core - What the part gets from the runtime.
 * @returns The part. It runs the steps of a handler one after the other.
 */
export function createHandlers(core: RuntimeCore): Handlers {
  const queue = createStartQueue<PlacedStart>();
  const statuses = createHandlerStatuses(core);
  const limit = createWorkLimit(core);

  function arrive(start: HandlerStart): void {
    limit.noteStart(start.cause);
    const { surface, handlerId } = start;
    const placed: PlacedStart = {
      ...start,
      place: createRunPlace(core, surface),
      openRun: { surface: referenceTextOf(surface), handlerId, steps: undefined, hasSecret: false },
    };
    if (queue.add(placed) && !run(placed)) {
      statuses.notStarted(start);
    }
  }

  /** Gives `false` for a start that cannot run. */
  function run(start: PlacedStart): boolean {
    const { handlerId, place, surface } = start;
    const { handlers = {} } = core.getState().document;
    const known = Object.hasOwn(handlers, handlerId) ? handlers[handlerId] : undefined;
    const missingPlace =
      known === undefined
        ? undefined
        : missingPlaceFor(core.getState(), referenceTextOf(surface), handlerId, core.options);
    const steps = missingPlace === undefined ? known : undefined;
    if (missingPlace !== undefined) {
      core.report({
        code: 'PART_MISSING',
        severity: 'warning',
        message:
          `The handler ${quoteText(handlerId)} did not run, because the document names a part that ` +
          'it does not have yet.',
        path: missingPlace,
        ...referenceOf(surface),
      });
    } else if (steps === undefined) {
      core.report({
        code: 'PART_MISSING',
        severity: 'warning',
        message: `The app has no handler ${quoteText(handlerId)}, so the event did nothing.`,
        ...referenceOf(surface),
      });
    }
    if (steps === undefined || !limit.countRun(handlerId)) {
      runNext(start);
      return false;
    }
    const placeKey = placeKeyOf(start);
    statuses.started(start, placeKey);
    start.openRun.steps = steps;
    const failedRequests = createFailedRequests(core);
    void runHandler({
      core,
      limit,
      start,
      place,
      steps,
      failedRequests,
      onEnd(end) {
        if (end === 'unhandled' && core.showFailedStep()) {
          failedRequests.noteShown('toast');
        }
        // The host can call `dispose()` in the callback of the message.
        if (core.disposed.aborted) {
          return;
        }
        // The first steps of the next run can take a message of this run back.
        const tellHost = failedRequests.end();
        // The next run starts first, so the status stays `running` between the two.
        const isRunningAgain = runNext(start);
        const isFailed = end === 'failed' || end === 'unhandled';
        statuses.ended(start, placeKey, isFailed && !isRunningAgain);
        tellHost();
      },
    });
    return true;
  }

  function runNext(start: PlacedStart): boolean {
    const next = queue.end(start);
    return next !== undefined && run(next);
  }

  return {
    startFromEvent(surface, handlerId, { data, detail, row, widget }, cause) {
      arrive({
        surface,
        record: surface.recordKey(),
        handlerId,
        event: { data: surface.redacted(data), detail, row, widget },
        data,
        row: row && surface.rows.follow(row, handlerId),
        cause,
      });
    },
    startFromSubmit(surface, handlerId, cause) {
      const record = surface.recordKey();
      const data = surface.data();
      const event = { data: surface.redacted(data) };
      arrive({ surface, record, handlerId, event, data, cause });
    },
    noteUserAction: limit.notePossibleUser,
    openRuns: () => queue.all().map(({ openRun }) => openRun),
  };
}
