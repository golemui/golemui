/** A suite of this folder, by the name of its file with no `.cy.ts`. */
export type SuiteName = 'page-body' | 'page-errors' | 'several-runtimes';

/**
 * One check of the component that shows a running app. The title of its test starts with the id in
 * square brackets, for example `[equal-maps] keeps the focus`.
 *
 * - `run`: each suite of `suites` has one test for it.
 * - `waits`: no suite has a test for it yet.
 */
export type SharedCheck =
  | { readonly id: string; readonly state: 'run'; readonly suites: readonly SuiteName[] }
  | { readonly id: string; readonly state: 'waits' };

const runs = (id: string, ...suites: SuiteName[]): SharedCheck => ({ id, state: 'run', suites });
const waits = (id: string): SharedCheck => ({ id, state: 'waits' });

/**
 * All checks that the component of each framework must pass. The list also has the checks with no
 * test, so that nobody forgets them: `check-ids.spec.ts` compares it with the titles of the suites.
 *
 * The suites show one page body. The checks that wait need a complete app: its dialogs, its data
 * sources, its handlers, its routes, or the changes that an agent makes in it.
 */
export const SHARED_CHECKS: readonly SharedCheck[] = [
  runs('live-store', 'page-body'),
  waits('rows-are-array'),
  waits('loading-and-rows-together'),
  waits('typing-keeps-table'),
  waits('source-status-agrees'),
  waits('save-errors'),
  waits('navigation'),
  waits('row-click-keyboard'),
  waits('event-source'),
  runs('hidden-input', 'page-body'),
  waits('dialog-open'),
  waits('dialog-escape'),
  waits('dialog-confirm'),
  waits('leave-dialog'),
  waits('dialog-result'),
  waits('operation-keeps-focus'),
  runs('new-component', 'page-body'),
  runs('widget-error', 'page-errors'),
  runs('load-fails', 'page-errors'),
  runs('load-recovers', 'page-errors'),
  waits('row-click'),
  runs('card-links-image', 'page-body'),
  waits('link-click'),
  waits('operation-changes-widgets'),
  runs('sibling-forms', 'several-runtimes'),
  runs('submit-validates', 'page-body'),
  waits('navigation-focus'),
  waits('focus-stays'),
  waits('dialog-close'),
  waits('dialog-opener-gone'),
  waits('dialog-replaced'),
  waits('dialog-redrawn'),
  waits('page-without-heading'),
  waits('document-title'),
  runs('two-runtimes', 'several-runtimes'),
  runs('runtime-replaced', 'several-runtimes'),
  runs('move-in-document', 'page-body'),
  runs('equal-maps', 'page-body'),
  runs('error-texts', 'page-errors'),
  runs('own-error-views', 'page-errors'),
  runs('native-submit', 'page-body'),
  runs('form-events', 'page-body'),
  runs('host-attributes', 'page-body'),
  runs('slow-widget', 'page-body'),
  // The texts of a page and the texts of an error stand in different suites.
  runs('html-as-text', 'page-body', 'page-errors'),
];
