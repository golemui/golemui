import type { JsonObject } from '../../format/json-value.js';
import type { AppStepError, HandlerState, RuntimeCore, SourceState } from '../runtime-core.js';
import type { StepEvent } from './handler-start.js';
import type { RunPlace } from './run-place.js';

const IDLE: SourceState & HandlerState = { status: 'idle' };
const RUNNING: HandlerState = { status: 'running' };

/** What a run gives to the expressions of its steps. */
export type RunValues = {
  readonly handlerId: string;
  readonly event: StepEvent;
  readonly place: RunPlace;
  readonly results: JsonObject;
  /** The reason of the failed step, only in its `onError`. */
  readonly error?: AppStepError;
};

/** Each declared id has a record, so an expression can compare a status before the first run. */
function withIdle<Item>(
  declared: object | undefined,
  records: { readonly [id: string]: Item },
  idle: Item,
): { readonly [id: string]: Item } {
  return Object.fromEntries(
    Object.keys(declared ?? {}).map((id) => [id, Object.hasOwn(records, id) ? records[id] : idle]),
  );
}

/**
 * Gives the names that the expressions of a step read. `$fn` is always there.
 *
 * @param core - What the part gets from the runtime.
 * @param values - The values of the run.
 * @returns The values of this moment, so call it again for each step.
 */
export function stepScope(
  core: RuntimeCore,
  { handlerId, event, place, results, error }: RunValues,
): { readonly [name: string]: unknown } {
  const { document, app, handlers } = core.getState();
  const { route, sources } = place.pageValues();
  const { data, detail, row, widget } = event;
  return {
    $app: app,
    $route: route,
    $sources: withIdle(document.sources, sources, IDLE),
    // The state can get the status of this run after the first step, because a change can wait.
    $handlers: withIdle(document.handlers, { ...handlers, [handlerId]: RUNNING }, IDLE),
    $event: { data, detail, row, widget },
    $results: results,
    ...(place.dialog === undefined ? {} : { $dialog: place.dialog }),
    ...(error === undefined ? {} : { $error: error }),
  };
}
