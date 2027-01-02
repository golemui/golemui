import type { AppRuntimeIssueCode } from './app-runtime-issue.js';

/**
 * What the user saw of a failure. A later release can add a kind. The component loads the code of its
 * toasts and dialogs at the first one, so with no connection the user can see nothing of `toast` and
 * `dialog`.
 *
 * - `toast`: a short message with a text, the one of a step `toast` or the fixed one for a step with
 *   no `onError`. With `onToast`, the host got it.
 * - `inputMessage`: a step `formErrors` gave a message to an input on the screen.
 * - `dialog`: a dialog of a step `openDialog` is on the screen, or the step waited until the user
 *   closed it.
 * - `widget`: only for a source. A widget of the kind `display` on the screen appeared or got another
 *   text when the source failed. Its condition is true only with an error of the source, such as
 *   `$sources.orders.status === 'error'`, or its text reads the message of the error.
 */
export type AppShownFailure = 'toast' | 'inputMessage' | 'dialog' | 'widget';

/**
 * A request of the host that failed, of a step or of a source. It has no text of the server and no
 * value that the user typed.
 *
 * @example
 * const failure: AppFailedRequest = {
 *   request: 'orders.save',
 *   code: 'REQUEST_FAILED',
 *   path: '/handlers/save/1',
 *   shown: [],
 * };
 */
export type AppFailedRequest = {
  /** The id of the request in the option `requests`. */
  request: string;
  /** The code that an issue has for this failure. It is never the code of the server. */
  code: AppRuntimeIssueCode;
  /**
   * The step or the source in the document, as a JSON Pointer (RFC 6901). It is missing for a step
   * whose handler changed during the run.
   */
  path?: string;
  /** What the user saw. An empty list means that the app knows no message for it on the screen. */
  shown: readonly AppShownFailure[];
};
