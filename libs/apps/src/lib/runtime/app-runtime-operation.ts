import type { JsonValue } from '../format/json-value.js';
import type { AppStateReference } from '../format/references.js';
import type { AppOperation } from '../operations/app-operation.js';
import type { AppOperationIssue, AppOperationsResult } from '../operations/operation-issue.js';
import type { AppRuntimeIssueCode } from './app-runtime-issue.js';
import type { AppLiveValue } from './app-runtime-options.js';

/**
 * Changes a live value of a running app. The document does not change.
 *
 * @example
 * const operation: SetAppOperation = { op: 'setApp', path: 'app.filter', value: 'open' };
 */
export type SetAppOperation = { op: 'setApp'; path: AppStateReference; value: JsonValue };

/** One operation of a batch for a running app: one for a document, or one for a live value. */
export type AppRuntimeOperation = AppOperation | SetAppOperation;

/** One problem of a batch for a running app. */
export type AppRuntimeOperationIssue = Omit<AppOperationIssue, 'code'> & {
  code: AppOperationIssue['code'] | AppRuntimeIssueCode;
};

/** The result of a batch for a running app. With `ok: false` nothing changed. */
export type AppRuntimeOperationsResult =
  | (Omit<Extract<AppOperationsResult, { ok: true }>, 'issues'> & {
      /** The warnings. */
      issues: AppRuntimeOperationIssue[];
      /** Each live value that the batch wrote. */
      liveValues: AppLiveValue[];
    })
  | { ok: false; issues: AppRuntimeOperationIssue[] };
