import type { JsonObject } from '../../format/json-value.js';
import type { DialogReference, PageReference } from '../../format/references.js';
import type { AppHostEvent } from '../app-host-event.js';
import type { Cause } from '../runtime-core.js';
import type { FollowedRow } from '../surface/followed-rows.js';
import type { Surface } from '../surface/surface.js';

/**
 * The value of `$event`. It stays the one of the moment of the event. Its `data` has no secret
 * value.
 */
export type StepEvent = Pick<AppHostEvent, 'data' | 'detail' | 'row' | 'widget'>;

/** One start of a handler. */
export type HandlerStart = {
  /** The page or dialog of the event. It can be gone when a step runs. */
  readonly surface: Surface;
  /** The record on the form at the moment of the event, as `Surface.recordKey` gives it. */
  readonly record: string;
  readonly handlerId: string;
  readonly event: StepEvent;
  /**
   * The object that `Surface.data` gave at the moment of the event, with the secret values. Of the
   * document, only the args of a request read it. The form compares its messages with it, and the
   * saved values of a draft come from it.
   */
  readonly data: JsonObject;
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

/**
 * Gives the reference to a page or dialog as one text.
 *
 * @param surface - The page or dialog.
 * @returns For example `pages.order`.
 */
export function referenceTextOf({ kind, id }: Surface): PageReference | DialogReference {
  return kind === 'page' ? `pages.${id}` : `dialogs.${id}`;
}

/**
 * Gives the event of a run for a step. Each step calls it again, because an earlier step can have
 * made an input secret with a change of its `autocomplete`.
 *
 * @param start - The start of the run.
 * @returns The event with no secret value in its `data` and its `detail`.
 */
export function eventWithNoSecret({ surface, event }: HandlerStart): StepEvent {
  const path = event.widget?.path;
  const isSecret = path !== undefined && surface.hasSecretAt(path);
  return {
    ...event,
    data: surface.redacted(event.data),
    detail: isSecret ? undefined : event.detail,
  };
}
