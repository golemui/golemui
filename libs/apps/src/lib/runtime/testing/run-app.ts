import { type ShownForm, showForm } from './show-form.js';
import type { JsonObject } from '../../format/json-value.js';
import type { AppFailedRequest } from '../app-failed-request.js';
import type { AppHostEvent } from '../app-host-event.js';
import type { AppRequest, AppRequestContext } from '../app-request.js';
import type { AppRuntimeIssue, AppWidgetError } from '../app-runtime-issue.js';
import type { AppRuntimeOptions } from '../app-runtime-options.js';
import type { AppHealth, AppToast } from '../app-runtime-view.js';
import type { AppRuntime } from '../app-runtime.js';
import { createAppWithParts, type PartFactories } from '../create-app-runtime.js';
import { createDialogs } from '../dialogs/create-dialogs.js';
import { createHandlers } from '../handlers/create-handlers.js';
import { createRoutes } from '../routes/create-routes.js';
import type { RuntimeCore } from '../runtime-core.js';
import { createSources } from '../sources/create-sources.js';
import { CATALOG, validator } from './spec-catalog.js';

/** One answer of a request: a function that gets the args, or the answer itself. */
export type TestAnswer = unknown | ((args: JsonObject, context: AppRequestContext) => unknown);

/** What `runApp` changes in the options of an app. */
export type RunAppSetup = {
  /**
   * The answers of each request, in the order of its calls. An `Error` or a `refusal` is a
   * rejection. A call with no answer left fails with a message that names the request.
   */
  answers?: { [requestId: string]: readonly TestAnswer[] };
  /** Other keys of a request, such as `readOnly`. Every request of `answers` exists. */
  requests?: { [requestId: string]: Partial<AppRequest> };
  /** Other options of the app. */
  options?: Partial<AppRuntimeOptions>;
  /** Other versions of the four parts, for a spec of one part. */
  parts?: Partial<PartFactories>;
  /** `false` creates the app and does not start it. */
  start?: boolean;
};

/** One call of a request of the host. */
export type TestCall = { request: string; args: JsonObject; context: AppRequestContext };

/** A running app with everything that the host got. */
export type TestApp = {
  readonly runtime: AppRuntime;
  /** What the parts got. A spec can read the state in it. */
  readonly core: RuntimeCore;
  readonly page: ShownForm;
  /** The open dialog. With none, `view()` returns `undefined` and the other methods throw. */
  readonly dialog: ShownForm;
  readonly calls: TestCall[];
  readonly events: AppHostEvent[];
  readonly issues: AppRuntimeIssue[];
  readonly failedRequests: AppFailedRequest[];
  readonly health: AppHealth[];
  readonly widgetErrors: (readonly AppWidgetError[])[];
  readonly toasts: AppToast[];
};

/** A rejection of a request with what the app reads of it. */
export type TestRefusal = { message?: string; fields?: { [path: string]: string }; code?: string };

class Refusal {
  constructor(readonly reason: TestRefusal) {}
}

/**
 * Makes an answer that is a rejection with `message`, `fields` or `code`.
 *
 * @param reason - What the app reads of the rejection.
 * @returns One entry for the list of the answers.
 * @example
 * runApp(document, { answers: { 'orders.save': [refusal({ fields: { name: 'Taken' } })] } });
 */
export function refusal(reason: TestRefusal): Refusal {
  return new Refusal(reason);
}

/** An answer that the spec gives later. */
export type LateAnswer = {
  /** Put this into the list of the answers. */
  readonly answer: () => Promise<unknown>;
  give(value: unknown): void;
  refuse(reason: TestRefusal | Error): void;
};

/**
 * Makes an answer that the spec gives later, for the order of two answers.
 *
 * @returns The entry for the list of the answers, and the functions that end the call.
 * @example
 * const first = lateAnswer();
 * const { page } = runApp(document, { answers: { 'orders.list': [first.answer, []] } });
 * first.give([{ id: 1 }]);
 */
export function lateAnswer(): LateAnswer {
  const { promise, resolve, reject } = newPromise();
  return { answer: () => promise, give: resolve, refuse: reject };
}

function newPromise() {
  let resolve: (value: unknown) => void = () => undefined;
  let reject: (reason: unknown) => void = () => undefined;
  const promise = new Promise<unknown>((give, refuse) => {
    resolve = give;
    reject = refuse;
  });
  return { promise, resolve, reject };
}

function requestsOf(
  { answers = {}, requests = {} }: RunAppSetup,
  calls: TestCall[],
): { [id: string]: AppRequest } {
  const ids = new Set([...Object.keys(answers), ...Object.keys(requests)]);
  const entries = [...ids].map((id): [string, AppRequest] => {
    const waiting = [...(answers[id] ?? [])];
    const run = (args: JsonObject, context: AppRequestContext): unknown => {
      calls.push({ request: id, args, context });
      if (waiting.length === 0) {
        throw new Error(`The spec has no answer left for the request "${id}".`);
      }
      const answer = waiting.shift();
      if (answer instanceof Error || answer instanceof Refusal) {
        return Promise.reject(answer instanceof Refusal ? answer.reason : answer);
      }
      return typeof answer === 'function' ? answer(args, context) : answer;
    };
    return [id, { run, ...requests[id] }];
  });
  return Object.fromEntries(entries);
}

/**
 * Starts an app for a spec. The host of it writes down each call.
 *
 * @param document - The app document, such as one of `fixtures/`.
 * @param setup - The answers of the requests and what is different from the default.
 * @returns The app. It is started, except with `start: false`.
 * @example
 * const { page, calls } = runApp(sourcesDocument, {
 *   answers: { 'orders.list': [[{ id: 1, title: 'Pens' }]] },
 *   requests: { 'orders.list': { readOnly: true } },
 * });
 */
export function runApp(document: unknown, setup: RunAppSetup = {}): TestApp {
  const calls: TestCall[] = [];
  const events: AppHostEvent[] = [];
  const issues: AppRuntimeIssue[] = [];
  const failedRequests: AppFailedRequest[] = [];
  const health: AppHealth[] = [];
  const widgetErrors: (readonly AppWidgetError[])[] = [];
  const toasts: AppToast[] = [];
  const cores: RuntimeCore[] = [];
  const createSourcesOfSpec = setup.parts?.sources ?? createSources;
  const runtime = createAppWithParts(
    document,
    {
      catalog: CATALOG,
      validator,
      requests: requestsOf(setup, calls),
      onEvent: (event) => events.push(event),
      onIssue: (issue) => issues.push(issue),
      onRequestFailed: (failure) => failedRequests.push(failure),
      onHealth: (state) => health.push(state),
      onWidgetErrors: (errors) => widgetErrors.push(errors),
      onToast: (toast) => toasts.push(toast),
      ...setup.options,
    },
    {
      handlers: createHandlers,
      dialogs: createDialogs,
      routes: createRoutes,
      ...setup.parts,
      sources(core) {
        cores.push(core);
        return createSourcesOfSpec(core);
      },
    },
  );
  if (setup.start !== false) {
    runtime.start();
  }
  return {
    runtime,
    core: cores[0],
    page: showForm(runtime.view),
    dialog: showForm(runtime.view, 1),
    calls,
    events,
    issues,
    failedRequests,
    health,
    widgetErrors,
    toasts,
  };
}
