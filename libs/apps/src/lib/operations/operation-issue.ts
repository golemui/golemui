import type { AppDocument } from '../format/app-document.js';
import type { DialogReference, PageReference } from '../format/references.js';
import type { AppIssue, AppIssueCode } from '../issues/app-issue.js';

/**
 * A code that only a batch of operations gives, one for each cause.
 *
 * - `INVALID_POINTER`: `path` or `from` is no JSON Pointer, or it has more than 100 parts.
 * - `FORBIDDEN_PATH`: no operation can write the place. For a `test`: no operation can read it.
 * - `UNKNOWN_PATH`: the path, its parent or `from` names nothing in the document.
 * - `EXISTING_PATH`: an `add`, a `move` or a `copy` writes to a key that exists already.
 * - `TEST_FAILED`: the document has another value than a `test` expects.
 * - `LIMIT_EXCEEDED`: the batch causes too much work, or it copies a value with more than 100
 *   levels.
 */
export type AppOperationIssueCode =
  | 'INVALID_POINTER'
  | 'FORBIDDEN_PATH'
  | 'UNKNOWN_PATH'
  | 'EXISTING_PATH'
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
   * second page. It is also missing for a fault of the whole batch, such as a batch that is not a
   * list.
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
 * The result of a batch of operations.
 *
 * With `ok: true`, `value` is the new document, and `issues` holds warnings only. With `ok: false`,
 * nothing changed, and `issues` holds the errors before the warnings.
 */
export type AppOperationsResult =
  | { ok: true; value: AppDocument; issues: AppOperationIssue[] }
  | { ok: false; issues: AppOperationIssue[] };
