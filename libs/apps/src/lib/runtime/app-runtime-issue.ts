import type { FormEventRow } from '@golemui/core';
import type { DialogReference, PageReference } from '../format/references.js';
import type { AppIssue, AppIssueCode } from '../issues/app-issue.js';

/**
 * A code that only a running app or a running page body gives, one for each cause. A later release
 * can add a code.
 *
 * A change that an agent sends with `applyOperations`:
 *
 * - `CHANGE_NOT_APPROVED`: the host did not answer `true`. The message names the page or the dialog
 *   and the kind of the reason, such as text that the user typed and that would be lost.
 * - `APP_KEY_NOT_WRITABLE`: an operation changes a key of `app` that `agentWritable` does not have.
 * - `TOO_MANY_BATCHES`: too many batches wait already.
 * - `RUNTIME_DISPOSED`: the batch came after `dispose()`, or it waited at that moment.
 * - `VALIDATOR_MISSING`: the batch adds the first validation rule, and the host gave no option
 *   `validator`.
 * - `LIVE_VALUE_CHANGED`: a live value of `app` changed while the host decided about the batch.
 * - `LIVE_VALUE_KEPT`: the batch changed a first value of `app`, and the live value stays. It is a
 *   warning.
 *
 * The requests of the host:
 *
 * - `REQUEST_NOT_ALLOWED`: a step cannot start the request, because of `callers`, of `userGesture`,
 *   or because no action of the user started the step.
 * - `REQUEST_NOT_READ_ONLY`: a source uses a request that has no `readOnly: true`.
 * - `REQUEST_FAILED`: the code of the host threw or rejected, and the app did not handle it. For
 *   one page body it is the function `onSubmit`.
 * - `INVALID_REQUEST_ARGS`: the args are no JSON, or they failed the check of the key `args` of
 *   `AppRequest`. A source gives it also when an expression of its args throws. A step gives
 *   `STEP_FAILED` for it.
 * - `INVALID_REQUEST_RESULT`: the answer is no JSON, or it is no object and the `draft` of a page
 *   needs one.
 *
 * The limits:
 *
 * - `VALUE_TOO_LARGE`: one computed value is too large, or data makes too many widgets.
 * - `COMPUTATION_TOO_LARGE`: one computation of a page or a dialog needed too much work. The
 *   message names the first widget that the computation did not reach. A condition of `states` and
 *   an expression of a title give the same code, with no `uid`. For the args of the sources, the
 *   issue names the first source that did not load.
 * - `TOO_MUCH_WORK`: the work did not end, with no action of the user between.
 *
 * The rest:
 *
 * - `WIDGET_ERROR`: an expression, a condition or a validator of a widget throws. It comes one time
 *   for each fault of a widget, when the fault starts. An expression of a title gives the same code,
 *   with no `uid`.
 * - `STEP_FAILED`: a step that is no request failed, and no `onError` handled it.
 * - `STEP_SKIPPED`: a step had no place to work any more. Its page is gone, or the app is not on
 *   the screen. It is a warning.
 * - `PART_MISSING`: a handler or a source did not run, because the document names a part that it
 *   does not have yet. It is a warning.
 * - `INPUT_NOT_FOUND`: a message or a value has a path with no input on the page. A message also
 *   gives it for an input that is hidden, disabled or read-only, and for an input that the user
 *   changed after the submit. A step that changes a prop gives it for an unknown widget. The text of
 *   the issue has the path as the host, its server or an expression of a step wrote it, so it can
 *   have a typed text. It is a warning.
 * - `INVALID_ADDRESS`: the address of the router cannot be decoded. It is a warning.
 * - `KEPT_DATA_DROPPED`: the typed text of a page that the user left was removed, because the app
 *   keeps the text of too many pages. It is a warning.
 * - `CALLBACK_FAILED`: a callback or a listener of the host threw.
 *
 * An expression of the `data` of a page gives `WIDGET_ERROR`, `VALUE_TOO_LARGE` or
 * `COMPUTATION_TOO_LARGE`, with no `uid`. A `data` that gives a text, a number, a boolean or a
 * list, or that holds a value that is no JSON, gives the code `INVALID_TYPE` of `AppIssueCode`.
 * A `data` that would write `[redacted]` into a secret input gives `INVALID_VALUE`. A `data` that
 * makes too many widgets gives `VALUE_TOO_LARGE` with no `path`, and the page shows an error view.
 */
export type AppRuntimeIssueCode =
  | 'CHANGE_NOT_APPROVED'
  | 'APP_KEY_NOT_WRITABLE'
  | 'TOO_MANY_BATCHES'
  | 'RUNTIME_DISPOSED'
  | 'VALIDATOR_MISSING'
  | 'LIVE_VALUE_CHANGED'
  | 'LIVE_VALUE_KEPT'
  | 'REQUEST_NOT_ALLOWED'
  | 'REQUEST_NOT_READ_ONLY'
  | 'REQUEST_FAILED'
  | 'INVALID_REQUEST_ARGS'
  | 'INVALID_REQUEST_RESULT'
  | 'VALUE_TOO_LARGE'
  | 'COMPUTATION_TOO_LARGE'
  | 'TOO_MUCH_WORK'
  | 'WIDGET_ERROR'
  | 'STEP_FAILED'
  | 'STEP_SKIPPED'
  | 'PART_MISSING'
  | 'INPUT_NOT_FOUND'
  | 'INVALID_ADDRESS'
  | 'KEPT_DATA_DROPPED'
  | 'CALLBACK_FAILED';

/**
 * One thing that went wrong in a running app or in a running page body. No text of an issue has a
 * message of a server or a value that the user typed, so a host can write it to a log or give it to
 * a model. Only `INPUT_NOT_FOUND` has the path of a message, which can come from a server.
 *
 * @example
 * const issue: AppRuntimeIssue = {
 *   code: 'WIDGET_ERROR',
 *   severity: 'error',
 *   message: 'The widget "total" of the page "order" has an error in "props.text". ...',
 *   page: 'pages.order',
 *   uid: 'total',
 * };
 */
export type AppRuntimeIssue = Omit<AppIssue, 'code' | 'path'> & {
  code: AppIssueCode | AppRuntimeIssueCode;
  /** The place in the document, as a JSON Pointer (RFC 6901), when a place has the fault. */
  path?: string;
  /** The page of the place. One page body has no such key. */
  page?: PageReference;
  /** The dialog of the place. */
  dialog?: DialogReference;
  /**
   * The name of the widget: its `uid`, or the `path` of an input with no `uid`. Each other widget
   * with no `uid` has a name that the runtime gave it, such as `button_1`. The name has no row
   * index. An agent can use it as the `uid` of an operation, because the `document` of the runtime
   * has the same names.
   */
  uid?: string;
};

/**
 * The error that one widget has now. It is the issue that `onIssue` gets for the same fault, with
 * the row of a widget inside a repeater.
 */
export type AppWidgetError = AppRuntimeIssue & {
  uid: string;
  /** The row of the repeater. It is missing for a widget outside a repeater. */
  row?: FormEventRow;
};
