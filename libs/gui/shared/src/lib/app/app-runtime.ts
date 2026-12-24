import type { AppCatalog } from '@golemui/apps';
import {
  type AppRuntime,
  type AppRuntimeOptions,
  createAppRuntime as createAppRuntimeOfApps,
} from '@golemui/apps/runtime';
import type { ValidatorFn } from '@golemui/core';
import { withGuiDefaults } from './gui-defaults.js';

/** The options of `createAppRuntime`. `catalog` and `validator` have a default here. */
export type GuiAppRuntimeOptions = Omit<AppRuntimeOptions, 'catalog' | 'validator'> & {
  /**
   * What each widget type accepts. The default is `guiCatalog`. A host with own widgets gives
   * `{ ...guiCatalog, 'my-widget': { ... } }`.
   */
  catalog?: AppCatalog;
  /**
   * The function that checks the values with the validation rules of the widgets. The default is
   * `initValidators()` of `@golemui/gui-validators`.
   */
  validator?: ValidatorFn<any>;
};

/**
 * Starts an app from its document, with the widgets and the validation rules of GolemUI. It is
 * `createAppRuntime` of `@golemui/apps/runtime` with a default for two options:
 *
 * - `catalog`: `guiCatalog`.
 * - `validator`: `initValidators()` of `@golemui/gui-validators`.
 *
 * @param document - The app document as an object. Nobody needs to check it before.
 * @param options - The requests, and what the host does with the app.
 * @returns The runtime, for the prop `runtime` of the component that shows it.
 * @throws AppDocumentError with every issue, for a document with a fault.
 * @throws TypeError for a wrong option.
 *
 * @example
 * const runtime = createAppRuntime(document, {
 *   requests: { 'orders.list': { readOnly: true, run: () => api.get('/orders') } },
 * });
 */
export function createAppRuntime(
  document: unknown,
  options: GuiAppRuntimeOptions = {},
): AppRuntime {
  return createAppRuntimeOfApps(document, withGuiDefaults(options));
}
