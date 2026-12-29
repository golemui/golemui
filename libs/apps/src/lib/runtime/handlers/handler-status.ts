import type { HandlerState, RuntimeCore } from '../runtime-core.js';
import type { Surface } from '../surface/surface.js';
import type { HandlerStart } from './handler-start.js';

/**
 * Writes the records that a page reads as `$handlers`. A form follows the rows of a handler until
 * its last run ends, because a failed run counts for its row until then.
 */
export type HandlerStatuses = {
  /** A run of the handler starts in a place, such as one row of a repeater. */
  started(start: HandlerStart, place: string): void;
  ended(start: HandlerStart, place: string, isFailed: boolean): void;
  /** A start got no run. */
  notStarted(start: HandlerStart): void;
};

/** The runs of one handler since it became `running`, and the places whose last one failed. */
type Runs = { working: number; readonly failed: Set<string>; readonly surfaces: Set<Surface> };

/**
 * Creates the part that knows the status of each handler. Two rows of a repeater can run one
 * handler at the same time. It is `running` until the last run ends, and then it is `failed` when
 * the last run of a place in this time failed. An earlier failure does not count any more.
 *
 * @param core - What the part gets from the runtime.
 * @returns Two functions that write a status, and one for a start with no run. Without that call, a
 * form follows the row of the start until it closes.
 */
export function createHandlerStatuses(core: RuntimeCore): HandlerStatuses {
  const runsOf = new Map<string, Runs>();

  function write(handlerId: string, status: HandlerState['status']): void {
    core.update((state) => {
      const { handlers } = state;
      const known = Object.hasOwn(handlers, handlerId) ? handlers[handlerId] : undefined;
      // A batch removed the handler while it ran, and with it the record. A later handler with this
      // id has no record until its first run. Then the old run counts too until it ends.
      const isRemoved = known === undefined && status !== 'running';
      return isRemoved || known?.status === status
        ? state
        : { ...state, handlers: { ...handlers, [handlerId]: { status } } };
    });
  }

  return {
    started({ handlerId, surface }, place) {
      const runs = runsOf.get(handlerId) ?? { working: 0, failed: new Set(), surfaces: new Set() };
      runsOf.set(handlerId, runs);
      runs.working += 1;
      runs.surfaces.add(surface);
      runs.failed.delete(place);
      write(handlerId, 'running');
    },
    ended({ handlerId }, place, isFailed) {
      const runs = runsOf.get(handlerId);
      if (runs === undefined) {
        return;
      }
      runs.working -= 1;
      if (isFailed) {
        runs.failed.add(place);
      }
      if (runs.working === 0) {
        runsOf.delete(handlerId);
        runs.surfaces.forEach(({ rows }) => rows.release(handlerId));
        write(handlerId, runs.failed.size === 0 ? 'idle' : 'failed');
      }
    },
    notStarted({ handlerId, surface }) {
      if (!runsOf.has(handlerId)) {
        surface.rows.release(handlerId);
      }
    },
  };
}
