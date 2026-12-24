import { quoteText } from '../../decode/describe-value.js';
import type { AppSource } from '../../format/app-document.js';
import type { JsonObject, JsonValue } from '../../format/json-value.js';
import type { AppRuntimeIssueCode } from '../app-runtime-issue.js';
import { copyOrReasons } from '../requests/call-request.js';
import { isStepFailure, stepFailure } from '../requests/step-failure.js';
import { messageOfNoJson } from '../requests/wrong-args.js';
import type { AppState, RuntimeCore, StepFailure } from '../runtime-core.js';
import { idOfReference } from '../state/app-scope.js';

/** The computed args of a source, or the reason why they cannot be computed. */
export type SourceArgs =
  | { readonly args: JsonObject; readonly failure?: undefined }
  | { readonly failure: StepFailure };

function withSortedKeys(value: JsonValue): JsonValue {
  if (Array.isArray(value)) {
    return value.map(withSortedKeys);
  }
  if (typeof value !== 'object' || value === null) {
    return value;
  }
  return Object.fromEntries(
    Object.keys(value)
      .sort()
      .map((key) => [key, withSortedKeys(value[key])]),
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
    const copy = copyOrReasons(
      computed,
      `The object with the args of the request ${quoteText(requestId)}`,
    );
    if (copy.ok) {
      return { args: copy.value as JsonObject };
    }
    const schema = core.options.requests.get(requestId)?.args;
    return {
      failure: stepFailure('INVALID_REQUEST_ARGS', messageOfNoJson(copy.faults, computed, schema)),
    };
  } catch (reason) {
    const isKnown = isStepFailure(reason) && reason.code !== 'STEP_FAILED';
    return {
      failure: isKnown
        ? reason
        : stepFailure('INVALID_REQUEST_ARGS', 'The args cannot be computed.'),
    };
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
