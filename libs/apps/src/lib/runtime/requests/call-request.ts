import { quoteText } from '../../decode/describe-value.js';
import type { JsonObject, JsonValue } from '../../format/json-value.js';
import type { CheckedAppOptions, CheckedRequest } from '../checked-runtime-options.js';
import { type JsonCopy, jsonCopyOf } from '../json-copy.js';
import type { Cause, RuntimeCore, StepFailure } from '../runtime-core.js';
import { WHERE_CAUSE_IS, WHERE_PLACES_ARE, writeCause } from '../secrets/cause-of-expression.js';
import { rejectionOf } from './rejection.js';
import { isUserGesture, refusalOfLoad, refusalOfStep } from './request-permission.js';
import { isStepFailure, stepFailure } from './step-failure.js';
import { messageOfNoJson, wrongArgsOf } from './wrong-args.js';

/** The most faults of one value in the console. An answer can be a table with many rows. */
const MOST_LISTED_FAULTS = 20;

/** One call of a request. */
export type RequestCall = {
  readonly requestId: string;
  readonly args: JsonObject;
  readonly cause: Cause;
  /** `load` for a source, which can use only a request that changes nothing. */
  readonly kind: 'step' | 'load';
};

/** A call that did not end yet. */
export type RunningCall = {
  /**
   * The answer as a copy, or `undefined` for a request with no answer. It rejects with a
   * `StepFailure`. After `abort()` and after `dispose()` it rejects at once, also when the code of
   * the host does not read its signal.
   */
  readonly answer: Promise<JsonValue | undefined>;
  /** Nobody needs the answer any more. */
  abort(): void;
};

/**
 * Writes each place of a value that is no JSON to the console. After 20 of them the last line gives
 * the number of the others.
 *
 * @param faults - The places that `jsonCopyOf` found. A key in a place can be a typed text.
 * @param owner - The words that name the value.
 */
export function writeFaults(
  faults: Extract<JsonCopy, { ok: false }>['faults'],
  owner: string,
): void {
  const lines = faults
    .slice(0, MOST_LISTED_FAULTS)
    .map(({ path, found }) => `- ${path === '' ? 'the complete value' : path}: ${found}`);
  const moreCount = faults.length - lines.length;
  const more = moreCount > 0 ? [`- and ${moreCount} more`] : [];
  console.error(`${owner} is no JSON:\n${[...lines, ...more].join('\n')}`);
}

/**
 * Copies the computed args of a request.
 *
 * @param requestId - The request.
 * @param args - The computed args.
 * @param options - The requests and `devTools`. A key inside the args can be a text that the user
 * typed, so only `devTools` writes the complete places to the console.
 * @returns The copy, with no key for a value `undefined`.
 * @throws StepFailure for args that are no JSON.
 */
export function copyOfArgs(
  requestId: string,
  args: JsonObject,
  { requests, devTools }: Pick<CheckedAppOptions, 'requests' | 'devTools'>,
): JsonObject {
  let copy: JsonCopy;
  try {
    copy = jsonCopyOf(args, 'leaveOut');
  } catch (cause) {
    writeCause(cause, { devTools });
    const message = 'The args cannot be read.';
    const issueText = `${message} ${WHERE_CAUSE_IS}`;
    throw { ...stepFailure('INVALID_REQUEST_ARGS', message), issueText };
  }
  if (copy.ok) {
    return copy.value as JsonObject;
  }
  if (devTools) {
    writeFaults(copy.faults, `The object with the args of the request ${quoteText(requestId)}`);
  }
  const message = messageOfNoJson(copy.faults, args, requests.get(requestId)?.args);
  const issueText = `${message} ${WHERE_PLACES_ARE}`;
  throw { ...stepFailure('INVALID_REQUEST_ARGS', message), issueText };
}

function checkedArgs(
  request: CheckedRequest,
  { requestId, args, cause, kind }: RequestCall,
  options: CheckedAppOptions,
): JsonObject {
  const refusal = (kind === 'load' ? refusalOfLoad : refusalOfStep)(request, cause);
  if (refusal !== undefined) {
    throw stepFailure('REQUEST_NOT_ALLOWED', refusal);
  }
  // The host gets its own copy, so it can change the object.
  const ownArgs = copyOfArgs(requestId, args, options);
  const faults = wrongArgsOf(ownArgs, request.args);
  if (faults.length > 0) {
    throw stepFailure(
      'INVALID_REQUEST_ARGS',
      `The args do not fit the request: ${faults.join(', ')}.`,
    );
  }
  return ownArgs;
}

function copyOfAnswer(requestId: string, answer: unknown): JsonValue | undefined {
  if (answer === undefined) {
    return undefined;
  }
  try {
    const copy = jsonCopyOf(answer, 'leaveOut');
    if (copy.ok) {
      return copy.value;
    }
    writeFaults(copy.faults, `The answer of the request ${quoteText(requestId)}`);
  } catch (cause) {
    console.error(cause);
  }
  throw stepFailure(
    'INVALID_REQUEST_RESULT',
    'The answer of the request is no JSON. The place is in the console.',
  );
}

function failureOfRejection(
  { report }: RuntimeCore,
  requestId: string,
  reason: unknown,
): StepFailure {
  // An issue has no text of the reason, because the text can have a value of the user or a secret.
  console.error(reason);
  const { error, hasWrongFields } = rejectionOf(reason);
  if (hasWrongFields) {
    report({
      code: 'REQUEST_FAILED',
      severity: 'warning',
      message:
        `The request ${quoteText(requestId)} rejected with "fields" that the app cannot read ` +
        'completely. Each key needs a text or a list of texts. The cause is in the console.',
    });
  }
  return { kind: 'stepFailure', code: 'REQUEST_FAILED', error };
}

/**
 * Checks a request and calls the code of the host. The check comes first, so a refused request
 * never reaches the host.
 *
 * @param core - What the part gets from the runtime.
 * @param call - The request, its args and who caused it.
 * @returns The running call. A caller that does not need the answer any more calls `abort()`.
 */
export function callRequest(core: RuntimeCore, call: RequestCall): RunningCall {
  const { requestId, cause } = call;
  const controller = new AbortController();
  const { signal } = controller;
  const abort = () => controller.abort();
  const stopped = new Promise<never>((_resolve, reject) => {
    signal.addEventListener('abort', () =>
      reject(stepFailure('REQUEST_FAILED', 'The request was stopped.')),
    );
  });

  async function answerOfHost(): Promise<JsonValue | undefined> {
    const request = core.options.requests.get(requestId);
    if (request === undefined) {
      throw stepFailure('REQUEST_NOT_ALLOWED', 'The host has no such request.');
    }
    const args = checkedArgs(request, call, core.options);
    let answer: unknown;
    try {
      const context = { caller: cause.caller, userGesture: isUserGesture(cause), signal };
      answer = await request.run(args, context);
    } catch (reason) {
      // After an abort nobody reads the answer, so a late reason is dropped.
      throw signal.aborted ? reason : failureOfRejection(core, requestId, reason);
    }
    return signal.aborted ? undefined : copyOfAnswer(requestId, answer);
  }

  const { disposed } = core;
  if (disposed.aborted) {
    abort();
    return { answer: stopped, abort };
  }
  disposed.addEventListener('abort', abort);
  const answer = Promise.race([stopped, answerOfHost()])
    .catch((reason: unknown) => {
      // A host can replace `console.error` by a function that throws, for example in its tests.
      throw isStepFailure(reason) ? reason : stepFailure('REQUEST_FAILED', 'The request failed.');
    })
    .finally(() => disposed.removeEventListener('abort', abort));
  return { answer, abort };
}
