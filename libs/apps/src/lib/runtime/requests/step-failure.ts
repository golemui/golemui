import type { AppRuntimeIssueCode } from '../app-runtime-issue.js';
import type { StepFailure } from '../runtime-core.js';

/**
 * Makes the failure of a step from a text of this package.
 *
 * @param code - The cause.
 * @param message - A text for the page and for an issue. It has no value of the user and no text of
 * a server.
 * @returns The object that the promise of a step rejects with.
 */
export function stepFailure(code: AppRuntimeIssueCode, message: string): StepFailure {
  return { kind: 'stepFailure', code, error: { message } };
}

/**
 * Says if a thrown value is the failure of a step.
 *
 * @param reason - What a `catch` got.
 * @returns `false` for an error that no part made, such as the one of a function of the host.
 */
export function isStepFailure(reason: unknown): reason is StepFailure {
  return (
    typeof reason === 'object' &&
    reason !== null &&
    'kind' in reason &&
    reason.kind === 'stepFailure'
  );
}
