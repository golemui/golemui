import type { AppHostEvent } from '../app-host-event.js';
import type { Cause } from '../runtime-core.js';
import type { FollowedRow } from '../surface/followed-rows.js';
import type { Surface } from '../surface/surface.js';

/** The value of `$event`. It stays the one of the moment of the event. */
export type StepEvent = Pick<AppHostEvent, 'data' | 'detail' | 'row' | 'widget'>;

/** One start of a handler. */
export type HandlerStart = {
  /** The page or dialog of the event. It can be gone when a step runs. */
  readonly surface: Surface;
  /** The record on the form at the moment of the event, as `Surface.recordKey` gives it. */
  readonly record: string;
  readonly handlerId: string;
  readonly event: StepEvent;
  /** The row of the event, which has another index after the user removed a row above it. */
  readonly row?: FollowedRow;
  readonly cause: Cause;
};

/**
 * Gives the reference to a page or dialog, as an issue and an event of the host have it.
 *
 * @param surface - The page or dialog.
 * @returns For example `{ page: 'pages.order' }`.
 */
export function referenceOf({ kind, id }: Surface): Pick<AppHostEvent, 'page' | 'dialog'> {
  return kind === 'page' ? { page: `pages.${id}` } : { dialog: `dialogs.${id}` };
}
