/** A suite of this folder, by the name of its file with no `.cy.ts`. */
export type SuiteName =
  | 'agent-changes'
  | 'dialogs'
  | 'messages'
  | 'page-body'
  | 'page-errors'
  | 'routes'
  | 'several-runtimes'
  | 'sources';

/**
 * One check of the component that shows a running app. The title of its test starts with the id in
 * square brackets, for example `[equal-maps] keeps the focus`. Each suite of `suites` has a test
 * for it.
 */
export type SharedCheck = { readonly id: string; readonly suites: readonly SuiteName[] };

const runs = (id: string, ...suites: SuiteName[]): SharedCheck => ({ id, suites });

/**
 * All checks that the component of each framework must pass. `check-ids.spec.ts` compares the list
 * with the titles of the suites.
 *
 * A check has a test in two suites when a page body and a complete app need a test of their own.
 */
export const SHARED_CHECKS: readonly SharedCheck[] = [
  runs('live-store', 'page-body', 'dialogs'),
  runs('rows-are-array', 'sources'),
  runs('loading-and-rows-together', 'sources'),
  runs('typing-keeps-table', 'sources'),
  runs('source-status-agrees', 'sources'),
  runs('save-errors', 'sources'),
  runs('navigation', 'routes'),
  runs('row-click-keyboard', 'routes'),
  runs('event-source', 'sources'),
  runs('hidden-input', 'page-body'),
  runs('dialog-open', 'dialogs'),
  runs('dialog-escape', 'dialogs'),
  runs('dialog-confirm', 'dialogs'),
  runs('leave-dialog', 'dialogs'),
  runs('dialog-result', 'dialogs'),
  runs('operation-keeps-focus', 'agent-changes'),
  runs('new-component', 'page-body', 'sources'),
  runs('widget-error', 'page-errors', 'dialogs'),
  runs('load-fails', 'page-errors'),
  runs('load-recovers', 'page-errors'),
  runs('row-click', 'routes'),
  runs('card-links-image', 'page-body'),
  runs('link-click', 'routes'),
  runs('operation-changes-widgets', 'agent-changes'),
  runs('sibling-forms', 'several-runtimes', 'dialogs'),
  runs('submit-validates', 'page-body'),
  runs('navigation-focus', 'routes'),
  runs('focus-stays', 'routes'),
  runs('heading-late', 'routes'),
  runs('heading-redrawn', 'routes'),
  runs('dialog-first-focus', 'dialogs'),
  runs('dialog-hidden-app', 'dialogs'),
  runs('dialog-error-close', 'dialogs'),
  runs('dialog-close', 'dialogs'),
  runs('dialog-opener-gone', 'dialogs'),
  runs('dialog-replaced', 'dialogs'),
  runs('dialog-redrawn', 'dialogs'),
  runs('dialog-closed-part', 'dialogs'),
  runs('page-without-heading', 'routes'),
  runs('document-title', 'routes'),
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
  runs('focus-after-error', 'page-errors'),
  runs('rejected-text', 'page-body'),
  runs('messages', 'messages'),
  runs('link-base-path', 'routes'),
  runs('two-apps-focus', 'routes'),
  runs('change-announcement', 'agent-changes'),
];
