import type { PageRuntimeOptions } from '../app-runtime-options.js';
import type { PageRuntime } from '../app-runtime.js';
import { createPageRuntime } from '../create-page-runtime.js';
import { type ShownForm, showForm } from './show-form.js';
import { CATALOG } from './spec-catalog.js';
import type { Json } from './widgets.js';

/**
 * Creates the runtime of a page body with the catalog of the specs, and shows it.
 *
 * @param body - The widgets of the page.
 * @param options - What is different from the default.
 * @returns The runtime, which is not started, and a component that shows it.
 */
export function openPage(
  body: Json[],
  options: Partial<PageRuntimeOptions> = {},
): { runtime: PageRuntime; form: ShownForm } {
  const runtime = createPageRuntime(body, { catalog: CATALOG, name: 'signup', ...options });
  return { runtime, form: showForm(runtime.view) };
}
