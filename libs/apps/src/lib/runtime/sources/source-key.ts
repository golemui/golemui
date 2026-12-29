import { isPlainObject } from '../../decode/describe-value.js';
import type { AppSource } from '../../format/app-document.js';
import type { JsonObject, JsonValue } from '../../format/json-value.js';
import type { AppRuntimeIssueCode } from '../app-runtime-issue.js';
import { copyOfArgs } from '../requests/call-request.js';
import { isStepFailure, stepFailure } from '../requests/step-failure.js';
import type { AppState, RuntimeCore, StepFailure } from '../runtime-core.js';
import { WHERE_CAUSE_IS } from '../secrets/cause-of-expression.js';
import { idOfReference } from '../state/app-scope.js';

/** The computed args of a source, or the reason why they cannot be computed. */
export type SourceArgs =
  | { readonly args: JsonObject; readonly failure?: undefined }
  | { readonly failure: StepFailure };

/**
 * Sorts the keys of each object, so that two objects with the same values have the same JSON text.
 *
 * @param value - Any JSON. A function of the host can also give another object, such as a `Date`.
 * @returns A copy with the same values.
 */
export function withSortedKeys(value: JsonValue): JsonValue {
  if (Array.isArray(value)) {
    return value.map(withSortedKeys);
  }
  if (!isPlainObject(value)) {
    return value;
  }
  return Object.fromEntries(
    Object.keys(value)
      .sort()
      .map((key) => [key, withSortedKeys(value[key] as JsonValue)]),
  );
}

/**
 * Computes the args of a source with the values of now.
 *
 * @param core - What the part gets from the runtime.
 * @param source - The source of the document.
 * @param state - The state whose `$route` and `$app` the args read.
 * @returns The args with no key for a value `undefined`, or the failure of a load with them.
 */
export function argsOfSource(
  core: RuntimeCore,
  { request, args = {} }: AppSource,
  { route, app }: AppState,
): SourceArgs {
  const requestId = idOfReference(request);
  try {
    // `args` is an object, so the computed value is one too.
    const computed = core.evaluate(args, { $route: route, $app: app }) as JsonObject;
    return { args: copyOfArgs(requestId, computed, core.options) };
  } catch (reason) {
    if (isStepFailure(reason) && reason.code !== 'STEP_FAILED') {
      return { failure: reason };
    }
    // The page can show the message of the failure, and the rest is only for the host.
    const message = 'The args cannot be computed.';
    const issueText = `${message} ${WHERE_CAUSE_IS}`;
    return { failure: { ...stepFailure('INVALID_REQUEST_ARGS', message), issueText } };
  }
}

/**
 * Gives the text that is different for each other answer of a source. Two args with the same
 * values in another order have the same text.
 *
 * @param source - The source of the document.
 * @param computed - Its args.
 * @returns The request, `pick` and the args as one text. For args with a failure it is the same
 * text for each failure with the same code, so a page does not try a new load at each change.
 */
export function keyOfSource(source: AppSource, computed: SourceArgs): string {
  const { request, pick = null } = source;
  const code: AppRuntimeIssueCode | null = computed.failure?.code ?? null;
  const args = computed.failure === undefined ? withSortedKeys(computed.args) : null;
  return JSON.stringify([request, pick, args, code]);
}
