import type { AppDocument } from '../format/app-document.js';
import type { DialogReference, PageReference } from '../format/references.js';
import type { AppIssue, AppIssueCode } from '../issues/app-issue.js';
import type { SurfaceOfWidget } from './app-operation.js';

/**
 * A code that only a batch of operations gives, one for each cause.
 *
 * - `INVALID_POINTER`: `path` or `from` is no JSON Pointer, or it has more than 100 parts.
 * - `FORBIDDEN_PATH`: no operation with a path can write the place. For a `test`: no operation can
 *   read it.
 * - `UNKNOWN_PATH`: the path, its parent or `from` names nothing in the document, or a `setProps`
 *   removes a prop that the widget does not have.
 * - `EXISTING_PATH`: an `add`, a `move` or a `copy` writes to a key that exists already.
 * - `INVALID_POSITION`: the widget cannot go to the place that `after`, `before` or `parent` names,
 *   or the operation removes the row template of a repeater.
 * - `TEST_FAILED`: the document has another value than a `test` expects.
 * - `LIMIT_EXCEEDED`: the batch causes too much work, or it reads a value with more than 100
 *   levels.
 */
export type AppOperationIssueCode =
  | 'INVALID_POINTER'
  | 'FORBIDDEN_PATH'
  | 'UNKNOWN_PATH'
  | 'EXISTING_PATH'
  | 'INVALID_POSITION'
  | 'TEST_FAILED'
  | 'LIMIT_EXCEEDED';

/**
 * One problem of a batch of operations.
 *
 * @example
 * // Operation 2 of the batch wrote a widget with a wrong type.
 * const issue: AppOperationIssue = {
 *   code: 'UNKNOWN_WIDGET_TYPE',
 *   severity: 'error',
 *   message:
 *     'Unknown widget type "tabel" on widget "orders". Allowed types: heading, table. ' +
 *     'Did you mean "table"?',
 *   path: '/pages/customer/body/3/type',
 *   pathIn: 'document',
 *   operation: 2,
 *   page: 'pages.customer',
 *   uid: 'orders',
 * };
 */
export type AppOperationIssue = Omit<AppIssue, 'code'> & {
  code: AppIssueCode | AppOperationIssueCode;
  /**
   * What the JSON Pointer in `path` starts at.
   *
   * - `document`: the document as it is after the batch, also when the batch is refused.
   * - `operations`: the list of operations, as in `/3/path`. It is for an operation with a wrong
   *   form and for one that cannot apply.
   */
  pathIn: 'document' | 'operations';
  /**
   * The index of the operation, which counts from 0. For a place in the document it is the last
   * operation that wrote the place. Inside a value that an operation added and a later one moved,
   * it is the operation that added the value.
   *
   * For an issue about a whole object or list, the cause can also be another operation that wrote
   * or removed something inside it.
   *
   * It is missing when no operation wrote the place. The document can have had the issue before, or
   * an operation at another place is the cause: a new route of one page can give an issue at a
   * second page. It is also missing for a fault of the whole batch, such as a batch that
   * is not a list.
   */
  operation?: number;
  /** The page of the place, for a place in a page of the document. */
  page?: PageReference;
  /** The dialog of the place, for a place in a dialog of the document. */
  dialog?: DialogReference;
  /**
   * The name of the widget of the place: its `uid`, or the `path` of an input with no `uid`. It is
   * missing for a place outside a widget and for a widget with no name. It is also missing when
   * the names in the list have more than 1,000,000 characters together.
   */
  uid?: string;
};

/**
 * What a batch did to one widget with a name.
 *
 * - `added` and `removed`: only the new or only the old form of this page or dialog has a widget
 *   with this name. A widget that goes to another page is `removed` from one and `added` to the
 *   other.
 * - `changed`: a key of the widget is different, also when only the order of its keys is. The
 *   widgets inside it are no part of this comparison. A change of a widget with no name counts for
 *   the closest widget with a name around it.
 * - `moved`: the widget has the same content, and another parent or another place among its
 *   siblings. The list names as few moved widgets as possible.
 *
 * A widget whose name has more than 200 characters counts as a widget with no name.
 *
 * @example
 * const change: AppWidgetChange = { page: 'pages.customer', uid: 'vat', change: 'added' };
 */
export type AppWidgetChange = SurfaceOfWidget & {
  /** The name of the widget: its `uid`, or the `path` of an input with no `uid`. */
  uid: string;
  change: 'added' | 'changed' | 'moved' | 'removed';
};

/**
 * What a batch did to a part of the document that is no widget.
 *
 * `path` is a JSON Pointer to a key of the document, such as `/start`, to an entry of `app`,
 * `sources`, `handlers`, `pages` or `dialogs`, or to a key of a page or of a dialog. The `body` of
 * a page or a dialog is in the list for a change of a widget with no name that is in no widget with
 * a name, and for an old `body` that was missing or that nobody can read. A page or a dialog whose
 * id has more than 200 characters has one entry for every change inside it.
 *
 * An object whose keys have only another order has an entry too: `/sources`, `/pages/customer`, or
 * the empty text for the document. An empty object such as `"sources": {}` has an entry when the
 * batch adds or removes it.
 *
 * @example
 * const change: AppPartChange = { path: '/handlers/save', change: 'changed' };
 */
export type AppPartChange = {
  path: string;
  change: 'added' | 'changed' | 'removed';
};

/** One difference between the old and the new document. */
export type AppChange = AppWidgetChange | AppPartChange;

/**
 * The result of a batch of operations.
 *
 * With `ok: true`, `value` is the new document, and `issues` holds warnings only. `changes` lists
 * what is different between the old and the new document, so an empty list means that nothing
 * changed. With `ok: false`, nothing changed, and `issues` holds the errors before the warnings.
 */
export type AppOperationsResult =
  | { ok: true; value: AppDocument; changes: AppChange[]; issues: AppOperationIssue[] }
  | { ok: false; issues: AppOperationIssue[] };
