import type { AppRuntimeIssueCode } from '../app-runtime-issue.js';
import type { StepFailure } from '../runtime-core.js';

/** The end of a message about an expression that throws. */
export const WHERE_CAUSE_IS =
  'The option "devTools: true" writes the cause to the console. The cause can have a value that ' +
  'the user typed.';

/** The end of an issue about computed values that are no JSON. */
export const WHERE_PLACES_ARE =
  'The option "devTools: true" writes the complete places to the console. A place can have a ' +
  'value that the user typed.';

/**
 * Writes the cause of an expression that threw to the console, for a developer. A tool of the host
 * can send the console to a server, so an app in production writes nothing.
 *
 * @param cause - What the expression threw.
 * @param options - The checked options of the runtime.
 * @param options.devTools - `true` for development.
 */
export function writeCause(cause: unknown, { devTools }: { readonly devTools: boolean }): void {
  if (devTools) {
    console.error(cause);
  }
}

/**
 * Gives the code of the issue about an expression that is in no widget, such as the title of a
 * page, and writes the cause as `writeCause` does.
 *
 * @param failure - What the computation threw. It can also be no `StepFailure`: the error of a
 * getter or of a `toString` in the object that a function of the host gave.
 * @param options - The checked options of the runtime.
 * @returns The code of a limit, or `WIDGET_ERROR`.
 */
export function codeOfFault(
  failure: unknown,
  options: { readonly devTools: boolean },
): AppRuntimeIssueCode {
  const { kind, code } = Object(failure) as Partial<StepFailure>;
  if (kind !== 'stepFailure') {
    writeCause(failure, options);
  }
  return kind !== 'stepFailure' || code === undefined || code === 'STEP_FAILED'
    ? 'WIDGET_ERROR'
    : code;
}
