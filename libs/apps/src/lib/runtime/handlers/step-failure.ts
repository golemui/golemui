import type { JsonValue } from '../../format/json-value.js';
import { jsonCopyOf } from '../json-copy.js';
import type { StepFailure } from '../runtime-core.js';

/** A failure whose message this part wrote, so an issue can have the message too. */
type OwnFailure = StepFailure & { readonly issueText: string };

/**
 * Makes the failure of a step that cannot do its work.
 *
 * @param message - The reason for the page and for an issue. It has no value that the user typed.
 * @returns The object to throw.
 */
export function stepFailed(message: string): OwnFailure {
  return { kind: 'stepFailure', code: 'STEP_FAILED', error: { message }, issueText: message };
}

/**
 * Gives the failure for anything that a step threw.
 *
 * @param reason - What a `catch` got.
 * @returns The reason itself when a part made it. Each other error goes to the console, because no
 * page and no issue can show its text.
 */
export function failureOf(reason: unknown): StepFailure {
  if (
    typeof reason === 'object' &&
    reason !== null &&
    'kind' in reason &&
    reason.kind === 'stepFailure'
  ) {
    return reason as StepFailure;
  }
  console.error(reason);
  return { kind: 'stepFailure', code: 'STEP_FAILED', error: { message: 'The step failed.' } };
}

/**
 * Gives the reason of a failure for an issue.
 *
 * @param failure - The failure of a step.
 * @returns The message of this part. For a failure of another part it is `undefined`, because its
 * message can come from a server.
 */
export function issueTextOf(failure: StepFailure): string | undefined {
  return (failure as Partial<OwnFailure>).issueText;
}

/**
 * Checks a computed value that a step writes.
 *
 * @param value - The computed value.
 * @returns A copy of it. A key of an object with the value `undefined` is left out at each level,
 * because an expression gives `undefined` for an input with no value and for a missing key.
 * @throws StepFailure for a value that JSON does not have, such as a function, and for `undefined`
 * as the complete value or in a list.
 */
export function jsonOf(value: unknown): JsonValue {
  const copy = jsonCopyOf(value, 'leaveOut');
  if (copy.ok) {
    return copy.value;
  }
  const [{ path, found }] = copy.faults;
  throw stepFailed(
    `The value must be JSON, and it ${path === '' ? `is ${found}` : `has ${found} inside`}.`,
  );
}
