import type { AppHandler } from '../../format/handler-steps.js';
import type { JsonValue } from '../../format/json-value.js';
import type { PartFactories } from '../create-app-runtime.js';
import { createRoutes } from '../routes/create-routes.js';
import type { Routes } from '../routes/routes.js';
import type { RuntimeCore, StepFailure } from '../runtime-core.js';
import { type RunAppSetup, runApp, type TestApp } from '../testing/run-app.js';
import { button, type Json } from '../testing/widgets.js';

/**
 * Makes a failure as another part gives it.
 *
 * @param code - The code of the issue.
 * @param error - The value of `$error`.
 * @returns The reason for a rejection.
 */
export function failure(
  code: StepFailure['code'],
  error: StepFailure['error'] = { message: 'It failed.' },
): StepFailure {
  return { kind: 'stepFailure', code, error };
}

/**
 * A sources part with only the step `request`. It calls the host and checks nothing. A `reload`
 * loads nothing, so a spec counts only the calls of its own steps.
 */
export const hostRequests: PartFactories['sources'] = (core) => ({
  recordsFor: (state) => state.sources,
  loadWhatIsNeeded: () => undefined,
  startedByAgent: () => undefined,
  reload: () => Promise.resolve(),
  refresh: () => undefined,
  async request(requestId, args, { caller, by }) {
    const endWork = core.busy();
    try {
      const request = core.options.requests.get(requestId);
      const userGesture = by === 'click' || by === 'submit';
      const answer = await request?.run(args, { caller, userGesture, signal: core.disposed });
      return answer as Json;
    } catch (reason) {
      const { message = 'The request failed.', fields, code } = reason as StepFailure['error'];
      throw failure('REQUEST_FAILED', {
        message,
        ...(fields === undefined ? {} : { fields }),
        ...(code === undefined ? {} : { code }),
      });
    } finally {
      endWork();
    }
  },
});

/**
 * The routes of a spec: the ones of the package with some other methods. Each spec makes its own
 * routes only here.
 *
 * @param more - Gives the other methods.
 * @returns The part for `parts` of `runHandlers()`.
 */
export function routesWith(
  more: (core: RuntimeCore) => Partial<Routes>,
): Pick<PartFactories, 'routes'> {
  return { routes: (core) => ({ ...createRoutes(core), ...more(core) }) };
}

/** A dialogs part that opens and closes the dialog, with no other rule. */
export const smallDialogs: PartFactories['dialogs'] = (core) => {
  let giveResult: ((result: JsonValue) => void) | undefined;
  function close(result: JsonValue = null): void {
    core.update((state) => ({ ...state, dialog: null }));
    giveResult?.(result);
    giveResult = undefined;
  }
  return {
    open(id, opener, { context = {}, data }) {
      close();
      const dialog = { key: core.newSurfaceKey(id), id, context, data, opener };
      core.update((state) => ({ ...state, dialog }));
      return new Promise((resolve) => {
        giveResult = resolve;
      });
    },
    close,
    drop: () => giveResult?.(null),
  };
};

/**
 * Makes a step that shows a text, so that a spec sees which steps ran.
 *
 * @param text - The text of the toast.
 * @param more - Other keys of the step, such as `when`.
 * @returns The step.
 */
export const toast = (text: string, more: Json = {}): Json => ({
  effect: 'toast',
  level: 'info',
  text,
  ...more,
});

/**
 * Makes a step that shows a value of the run as JSON in a toast.
 *
 * @param expression - The expression of the value, with no braces.
 * @param more - Other keys of the step.
 * @returns The step.
 */
export const show = (expression: string, more: Json = {}): Json =>
  toast(`{{ $fn.json(${expression}) }}`, more);

/**
 * Makes an app with the page `home`.
 *
 * @param body - The widgets of the page.
 * @param handlers - The handlers by name.
 * @param more - Other keys of the app. `page` has other keys of the page `home`.
 * @returns The app document.
 */
export function appOf(
  body: Json[],
  handlers: { [id: string]: AppHandler },
  { page = {}, ...more }: Json = {},
): Json {
  return {
    formatVersion: 1,
    start: 'pages.home',
    handlers,
    ...more,
    pages: { home: { path: '/', body, ...page }, ...more.pages },
  };
}

const json = (value: unknown) => JSON.stringify(value) ?? 'nothing';

/**
 * Starts an app whose requests reach the host.
 *
 * @param document - The app document.
 * @param setup - The answers of the requests and what is different from the default.
 * @returns The app. `texts()` gives the texts of the toasts.
 */
export function runHandlers(
  document: Json,
  setup: RunAppSetup = {},
): TestApp & { texts(): string[] } {
  const app = runApp(document, {
    ...setup,
    parts: { sources: hostRequests, dialogs: smallDialogs, ...setup.parts },
    options: { ...setup.options, functions: { json, ...setup.options?.functions } },
  });
  return { ...app, texts: () => app.toasts.map(({ text }) => text) };
}

/**
 * Makes an app with one button `go` that starts the steps.
 *
 * @param steps - The steps of its handler.
 * @param more - Other keys of the app. `body` has more widgets of the page.
 * @returns The app document.
 */
export function stepsApp(steps: Json[], more: Json = {}): Json {
  const { body = [], ...rest } = more;
  return appOf([button('go', { on: { click: 'handlers.go' } }), ...body], { go: steps }, rest);
}

/**
 * Opens another page, as a click on a link does.
 *
 * @param core - The core of the app.
 * @param id - The page.
 * @param params - The params of its address.
 */
export function openPage(core: RuntimeCore, id: string, params = {}): void {
  const page = { key: core.newSurfaceKey(id), id };
  core.update((state) => ({ ...state, page, route: { page: id, params, query: {} } }));
}

/**
 * Waits until each promise that has its result now called its functions.
 *
 * @returns A promise with no value.
 */
export async function promisesDone(): Promise<void> {
  await new Promise((resolve) => setImmediate(resolve));
}
