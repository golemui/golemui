import type { CheckedRequest } from '../checked-runtime-options.js';
import type { Cause } from '../runtime-core.js';

const GESTURES: readonly Cause['by'][] = ['click', 'submit'];
const ACTIONS: readonly Cause['by'][] = [...GESTURES, 'change'];

/**
 * Says if a click or a submit of the user caused the work.
 *
 * @param cause - Who caused it.
 * @returns `false` for each cause of an agent, because an agent cannot click for the user.
 */
export function isUserGesture({ caller, by }: Cause): boolean {
  return caller === 'user' && GESTURES.includes(by);
}

/**
 * Says if a click or a submit caused the work, also one of an agent.
 *
 * @param cause - Who caused it.
 * @returns `false` for example for a `change`, because the user types then.
 */
export function isClickOrSubmit({ by }: Cause): boolean {
  return GESTURES.includes(by);
}

/**
 * Says why a step cannot start a request.
 *
 * @param request - The request with each default.
 * @param cause - Who caused the step.
 * @returns The reason as a sentence, or `undefined` for a step that can start the request.
 */
export function refusalOfStep(request: CheckedRequest, cause: Cause): string | undefined {
  if (!request.callers.has(cause.caller)) {
    return `The request is not open for the caller "${cause.caller}".`;
  }
  if (request.userGesture && !isUserGesture(cause)) {
    return 'The request needs a click or a submit of the user.';
  }
  if (!request.readOnly && !ACTIONS.includes(cause.by)) {
    return 'The request needs a click, a submit or a changed input.';
  }
  return undefined;
}

/**
 * Says why a source cannot load with a request. A load needs no action of the user, so the request
 * must change nothing.
 *
 * @param request - The request with each default.
 * @param cause - Who caused the load.
 * @returns The reason as a sentence, or `undefined` for a source that can load.
 */
export function refusalOfLoad(request: CheckedRequest, cause: Cause): string | undefined {
  if (!request.readOnly) {
    return 'A source needs a request with "readOnly: true".';
  }
  // It follows a request that the agent was allowed to start, or a batch of the agent. The host
  // approved the batch, or the batch only opened another page, which the user can open too.
  const isAfterAllowedWork = cause.caller === 'agent' && cause.by === 'source';
  return isAfterAllowedWork ? undefined : refusalOfStep(request, cause);
}
