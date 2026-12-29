// A file of its own, because `form.ts` loads the decoder. A tool that imports only
// `@golemui/core/internals` must not get the decoder with it.
import type { DotPath } from '../shared.js';
import type { State } from '../store/model.js';

/**
 * @param state - The form state.
 * @param path - The path of an input.
 * @returns True when the injected issue of the path is one that a widget reported itself.
 */
export function isReportedByWidget(state: State, path: DotPath): boolean {
  return Object.prototype.hasOwnProperty.call(state.widgetReportedIssuePaths, path);
}
