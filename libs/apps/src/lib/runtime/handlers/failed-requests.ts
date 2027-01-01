import { childPointer } from '../../decode/json-pointer.js';
import type { AppSource } from '../../format/app-document.js';
import type { HandlerStep } from '../../format/handler-steps.js';
import type { AppFailedRequest, AppShownFailure } from '../app-failed-request.js';
import type { AppRuntimeIssueCode } from '../app-runtime-issue.js';
import type { RuntimeCore } from '../runtime-core.js';
import { sourceOf } from '../sources/open-sources.js';
import { idOfReference } from '../state/app-scope.js';
import { saysFailure } from '../surface/says-failure.js';
import { isSameJson } from './same-json.js';
import { issuePlaceOf, type StepPlace } from './step-issues.js';

/** The requests of one run that failed, until the end of the run. */
export type FailedRequests = {
  /**
   * Gives the request of a step. Ask before the step starts, because a batch can remove the source of
   * a step `reload` while it loads.
   */
  requestOf(step: HandlerStep): string | undefined;
  /** Notes a failed step. A step that names no request of the host is left out. */
  add(place: StepPlace, code: AppRuntimeIssueCode, request: string | undefined): void;
  /**
   * Notes a message that a step gave. It counts for each failure of the run so far.
   *
   * @param isStillThere - The run asks it at its end. With no function, the user saw the message.
   */
  noteShown(kind: AppShownFailure, isStillThere?: () => boolean): void;
  /**
   * Looks at the screen one time, after the last work of the run.
   *
   * @returns The function that tells the host about each failure.
   */
  end(): () => void;
};

type FailedStep = {
  readonly facts: Omit<AppFailedRequest, 'shown'>;
  readonly messages: { readonly kind: AppShownFailure; isStillThere(): boolean }[];
};

const NOTHING: FailedRequests = {
  requestOf: () => undefined,
  add: () => undefined,
  noteShown: () => undefined,
  end: () => () => undefined,
};

/**
 * Follows the failed requests of one run. For a host with no `onRequestFailed` it does nothing.
 *
 * @param core - What the part gets from the runtime.
 * @returns The functions for the run.
 */
export function createFailedRequests(core: RuntimeCore): FailedRequests {
  if (core.options.appCallbacks.onRequestFailed === undefined) {
    return NOTHING;
  }
  const failures: FailedStep[] = [];

  return {
    requestOf: (step) => requestOfStep(core, step),
    add(place, code, request) {
      if (request !== undefined) {
        const { path } = issuePlaceOf(core, place);
        const facts = { request, code, ...(path === undefined ? {} : { path }) };
        failures.push({ facts, messages: [] });
      }
    },
    noteShown: (kind, isStillThere = () => true) =>
      failures.forEach(({ messages }) => messages.push({ kind, isStillThere })),
    end() {
      const told = failures.map(({ facts, messages }): AppFailedRequest => {
        const kinds = messages.filter((message) => message.isStillThere()).map(({ kind }) => kind);
        return { ...facts, shown: [...new Set(kinds)] };
      });
      return () => told.forEach((failure) => tell(core, failure));
    },
  };
}

/**
 * Follows one load of a source with no step. Call it before the record of the source gets the
 * error, because it compares the page of that moment with the page after it.
 *
 * @param core - What the part gets from the runtime.
 * @param id - The id of the source with no prefix.
 * @param source - The source of the document.
 * @returns The function that tells the host why the load failed. With no code it does nothing.
 */
export function followFailedSource(
  core: RuntimeCore,
  id: string,
  { request }: AppSource,
): (code: AppRuntimeIssueCode | undefined) => void {
  if (core.options.appCallbacks.onRequestFailed === undefined) {
    return () => undefined;
  }
  const before = core.displaysOnScreen();
  return (code) => {
    if (code === undefined) {
      return;
    }
    const message = core.getState().sources[id]?.error?.message;
    const isShown = [...core.displaysOnScreen()].some(
      ([uid, display]) =>
        !isSameJson(display.props, before.get(uid)?.props) && saysFailure(display, { id, message }),
    );
    tell(core, {
      request: idOfReference(request),
      code,
      path: childPointer(childPointer('', 'sources'), id),
      shown: isShown ? ['widget'] : [],
    });
  };
}

function requestOfStep(core: RuntimeCore, step: HandlerStep): string | undefined {
  const request =
    step.effect === 'reload'
      ? sourceOf(core.getState().document, idOfReference(step.source))?.request
      : step.effect === 'request'
        ? step.request
        : undefined;
  return request === undefined ? undefined : idOfReference(request);
}

function tell(core: RuntimeCore, failure: AppFailedRequest): void {
  core.callHost(() => core.options.appCallbacks.onRequestFailed?.(failure));
}
