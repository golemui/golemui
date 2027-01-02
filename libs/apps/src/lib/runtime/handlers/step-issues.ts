import { quoteText } from '../../decode/describe-value.js';
import { childPointer } from '../../decode/json-pointer.js';
import type { AppHandler, HandlerStep } from '../../format/handler-steps.js';
import type { AppRuntimeIssue, AppRuntimeIssueCode } from '../app-runtime-issue.js';
import type { RuntimeCore, StepFailure } from '../runtime-core.js';
import { idOfReference } from '../state/app-scope.js';
import { type HandlerStart, referenceOf } from './handler-start.js';
import type { RunPlace } from './run-place.js';

const CONSOLE = 'The cause is in the console.';

/**
 * The text of these codes has the names of the args and the places in them. It has no value of the
 * user and no text of a server, so an issue can have it.
 */
const HAS_TEXT_FOR_AN_ISSUE: readonly AppRuntimeIssueCode[] = [
  'REQUEST_NOT_ALLOWED',
  'INVALID_REQUEST_ARGS',
  'INVALID_REQUEST_RESULT',
  'VALUE_TOO_LARGE',
  'COMPUTATION_TOO_LARGE',
  'PART_MISSING',
];

/** An `onError` handles these two. Each other code names a fault of the document. */
const HANDLED_BY_THE_APP: readonly string[] = ['STEP_FAILED', 'REQUEST_FAILED'];

/** The place of a step in its handler. */
export type StepPlace = {
  readonly start: HandlerStart;
  readonly place: RunPlace;
  /** The steps of the handler at its start. */
  readonly steps: AppHandler;
  readonly step: HandlerStep;
  /** The JSON Pointer from the handler, such as `/0/onError/1`. */
  readonly pointer: string;
};

/**
 * Gives the page of the run and the pointer to the step.
 *
 * @param core - What the part gets from the runtime.
 * @param place - The step.
 * @returns The keys of an issue. There is no `path` after a change of the handler.
 */
export function issuePlaceOf(
  core: RuntimeCore,
  { start: { surface, handlerId }, steps, pointer }: StepPlace,
): Pick<AppRuntimeIssue, 'path' | 'page' | 'dialog'> {
  const known = core.getState().document.handlers?.[handlerId];
  const path = `${childPointer(childPointer('', 'handlers'), handlerId)}${pointer}`;
  // After a batch changed the handler, the pointer names another step.
  return { ...referenceOf(surface), ...(known === steps ? { path } : {}) };
}

function wordsOf({ start, step }: StepPlace): string {
  const request =
    step.effect === 'request'
      ? ` with the request ${quoteText(idOfReference(step.request))}`
      : step.effect === 'reload'
        ? ` with the source ${quoteText(idOfReference(step.source))}`
        : '';
  return `The step "${step.effect}"${request} of the handler ${quoteText(start.handlerId)}`;
}

function reasonOf(failure: StepFailure): string {
  const { code, error, issueText } = failure;
  if (code === 'REQUEST_FAILED') {
    return `The code of the host threw or rejected. ${CONSOLE}`;
  }
  const text = issueText ?? (HAS_TEXT_FOR_AN_ISSUE.includes(code) ? error.message : undefined);
  if (text === undefined) {
    // Only the console has this text, because another part wrote it for the page.
    console.error(error.message);
  }
  return text ?? CONSOLE;
}

/**
 * Reports a failed step. A failure that the app handles gives no issue. For an own fault of the
 * document, such as a wrong expression, the console has the place of it then.
 *
 * @param core - What the part gets from the runtime.
 * @param place - The step.
 * @param failure - Why it failed.
 */
export function reportFailedStep(core: RuntimeCore, place: StepPlace, failure: StepFailure): void {
  const { step } = place;
  // A run that opened the next page itself can show its message there.
  const hasUserLeft = !place.place.canMoveUser();
  const isHandled =
    step.onError !== undefined &&
    HANDLED_BY_THE_APP.includes(failure.code) &&
    // No input can show the message of the server any more.
    !(hasUserLeft && failure.code === 'REQUEST_FAILED');
  // The limit gave its issue already.
  if (failure.code === 'TOO_MUCH_WORK') {
    return;
  }
  const issuePlace = issuePlaceOf(core, place);
  if (isHandled) {
    if (failure.issueText !== undefined) {
      const at = issuePlace.path === undefined ? '' : ` at ${issuePlace.path}`;
      console.error(`${wordsOf(place)} failed${at}. ${failure.issueText}`);
    }
    return;
  }
  core.report({
    code: failure.code,
    severity: 'error',
    message: `${wordsOf(place)} failed. ${reasonOf(failure)}`,
    ...issuePlace,
  });
}

/**
 * Reports a step that had no place to work.
 *
 * @param core - What the part gets from the runtime.
 * @param place - The step.
 * @param reason - The words after "because".
 */
export function reportSkippedStep(core: RuntimeCore, place: StepPlace, reason: string): void {
  core.report({
    code: 'STEP_SKIPPED',
    severity: 'warning',
    message: `${wordsOf(place)} did nothing, because ${reason}.`,
    ...issuePlaceOf(core, place),
  });
}
