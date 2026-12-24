import { type AppCatalog } from '@golemui/apps';
import type { GuiAppRuntime } from '@golemui/apps/internals';
import {
  type AppHealth,
  type AppSurfaceView,
  createPageRuntime,
  type PageRuntime,
  type PageRuntimeOptions,
} from '@golemui/apps/runtime';
import { safeDefine } from '@golemui/lit-utils';
import { html } from 'lit';
import { noopValidators, reservedOnlyWidgetLoaders, stubWidgetLoaders } from '../../ssr.fixture.js';
import { createAppComponent } from './createAppComponent.js';

/** The code of each widget of the test pages. It loads with no wait after `preloadFormWidgets`. */
export const appWidgetLoaders = { ...stubWidgetLoaders, grid: reservedOnlyWidgetLoaders.grid };

/** The element of the specs, with the stub widgets of this package. */
export class TestAppElement extends createAppComponent({
  widgetLoaders: appWidgetLoaders,
  validators: () => noopValidators,
  dialog: () => html`<p>dialog</p>`,
  leaveDialog: () => html`<p>question</p>`,
  showMessage: () => undefined,
}) {}
safeDefine('test-app', TestAppElement);

const catalog: AppCatalog = {
  textinput: { kind: 'input', events: ['load', 'change', 'blur'] },
  button: { kind: 'action', events: ['click'] },
  text: { kind: 'display', events: [] },
  'acme-late': { kind: 'display', events: [] },
};

/** A page with an input for a name, a text that reads it, and a submit button. */
export const pageBody = [
  { kind: 'input', type: 'textinput', uid: 'name', path: 'name', label: 'Name' },
  { kind: 'display', type: 'text', uid: 'greeting', props: { text: 'Hello {{ $form.name }}' } },
  { kind: 'action', type: 'button', uid: 'save', label: 'Save', actionType: 'submit' },
];

/** A page runtime that records the calls of the component. */
export type RecordedRuntime = GuiAppRuntime & {
  readonly page: PageRuntime;
  /** Each `subscribe`, `unsubscribe`, `start` and `stop`, the oldest first. */
  readonly calls: string[];
  /** Changes what the component gets for the page, and tells it. `null` removes the page. */
  changePage(values: Partial<AppSurfaceView> | null): void;
};

/**
 * Creates a page runtime and records what the component calls.
 *
 * @param body - The widgets of the page.
 * @param options - The options of the runtime that are different from the default.
 * @param onStart - Runs in `start()`, before the real start.
 * @returns The runtime, with a record of the calls.
 */
export function recordedRuntime(
  body: unknown = pageBody,
  options: Partial<PageRuntimeOptions> = {},
  onStart: () => void = () => undefined,
): RecordedRuntime {
  const page = createPageRuntime(body, {
    catalog,
    name: 'signup',
    validator: noopValidators,
    ...options,
  });
  const calls: string[] = [];
  const listeners = new Set<() => void>();
  let changes: Partial<AppSurfaceView> | null = {};
  let last: { from: readonly AppSurfaceView[]; surfaces: readonly AppSurfaceView[] } | undefined;

  return {
    page,
    calls,
    changePage(values) {
      changes = values;
      last = undefined;
      [...listeners].forEach((listener) => listener());
    },
    start() {
      calls.push('start');
      onStart();
      page.start();
    },
    stop() {
      calls.push('stop');
      page.stop();
    },
    view: {
      ...page.view,
      subscribe(listener) {
        calls.push('subscribe');
        const own = () => listener();
        listeners.add(own);
        const end = page.view.subscribe(own);
        return () => {
          calls.push('unsubscribe');
          listeners.delete(own);
          end();
        };
      },
      surfaces() {
        const from = page.view.surfaces();
        if (last?.from !== from) {
          const surfaces =
            changes === null ? [] : from.map((surface) => ({ ...surface, ...changes }));
          last = { from, surfaces };
        }
        return last.surfaces;
      },
    },
  };
}

/**
 * Makes a health with an error, as `setError` and the runtime do it.
 *
 * @param message - The message.
 * @param code - The code. An error of the host can have none.
 * @returns The health.
 */
export const errored = (message: string, code?: number): AppHealth => ({
  status: 'errored',
  message,
  ...(code === undefined ? {} : { code }),
});
