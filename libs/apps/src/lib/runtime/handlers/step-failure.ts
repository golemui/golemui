import type { JsonValue } from '../../format/json-value.js';
import { jsonCopyOf } from '../json-copy.js';
import type { RuntimeCore, StepFailure } from '../runtime-core.js';
import { WHERE_CAUSE_IS, writeCause } from '../secrets/cause-of-expression.js';

/**
 * Makes the failure of a step that cannot do its work.
 *
 * @param message - The reason for the page and for an issue. It has no value that the user typed.
 * @returns The object to throw.
 */
export function stepFailed(message: string): StepFailure {
  return { kind: 'stepFailure', code: 'STEP_FAILED', error: { message }, issueText: message };
}

/**
 * Makes the failure of a step that would write `[redacted]` into a secret input.
 *
 * @returns The object to throw.
 */
export function redactedTextFailed(): StepFailure {
  return stepFailed(
    'The step wrote nothing, because its value has "[redacted]" in the place of a secret value. ' +
      'Only the args of a request can read a secret value.',
  );
}

/**
 * Gives the failure for anything that a step threw.
 *
 * @param reason - What a `catch` got.
 * @param core - What the part gets from the runtime.
 * @returns The reason itself when a part made it. For each other error it has general words,
 * because no page and no issue can show the text of the error.
 */
export function failureOf(reason: unknown, { options }: RuntimeCore): StepFailure {
  if (
    typeof reason === 'object' &&
    reason !== null &&
    'kind' in reason &&
    reason.kind === 'stepFailure'
  ) {
    return reason as StepFailure;
  }
  writeCause(reason, options);
  return {
    kind: 'stepFailure',
    code: 'STEP_FAILED',
    error: { message: 'The step failed.' },
    issueText: WHERE_CAUSE_IS,
  };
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
