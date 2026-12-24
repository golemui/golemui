import type { AppCatalog } from '@golemui/apps';
import {
  createPageRuntime as createPageRuntimeOfApps,
  type PageRuntime,
  type PageRuntimeOptions,
} from '@golemui/apps/runtime';
import type { ValidatorFn } from '@golemui/core';
import { withGuiDefaults } from './gui-defaults.js';

/** The options of `createPageRuntime`. `catalog` and `validator` have a default here. */
export type GuiPageRuntimeOptions = Omit<PageRuntimeOptions, 'catalog' | 'validator'> & {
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
 * Starts one page body as a form, with the widgets and the validation rules of GolemUI. It is
 * `createPageRuntime` of `@golemui/apps/runtime` with a default for two options:
 *
 * - `catalog`: `guiCatalog`.
 * - `validator`: `initValidators()` of `@golemui/gui-validators`.
 *
 * @param body - The widgets of the page. Nobody needs to check them before.
 * @param options - A `name`, and what the host does with the form.
 * @returns The runtime, for the prop `runtime` of the component that shows it.
 * @throws AppDocumentError with every issue, for a page body with a fault.
 * @throws TypeError for a wrong option, and for `data` that is no JSON.
 *
 * @example
 * const runtime = createPageRuntime(
 *   [
 *     { kind: 'input', type: 'textinput', path: 'email', label: 'Email' },
 *     { kind: 'action', type: 'button', label: 'Send', actionType: 'submit' },
 *   ],
 *   { name: 'signup', onSubmit: (data) => save(data) },
 * );
 */
export function createPageRuntime(body: unknown, options: GuiPageRuntimeOptions): PageRuntime {
  return createPageRuntimeOfApps(body, withGuiDefaults(options));
}
