import type { AppIssueCode } from '../issues/app-issue.js';
import type { AppOperationIssueCode } from './operation-issue.js';

/** The key of an operation that a fault is about. */
export type KeyOfOperation =
  | 'path'
  | 'from'
  | 'value'
  | 'page'
  | 'dialog'
  | 'uid'
  | 'widget'
  | 'parent'
  | 'after'
  | 'before'
  | 'props';

/**
 * Says why an operation cannot apply. The functions that apply an operation throw it, and
 * `applyOperations` turns it into an issue. It catches no other error.
 */
export class OperationFault extends Error {
  /**
   * @param code - The cause.
   * @param key - The key of the operation. `undefined` for a fault of the whole operation.
   * @param message - The full message.
   * @param partsInside - The path from the value of the key to the wrong place. Leave it out for
   * the value of the key itself.
   */
  constructor(
    readonly code: AppIssueCode | AppOperationIssueCode,
    readonly key: KeyOfOperation | undefined,
    message: string,
    readonly partsInside: readonly string[] = [],
  ) {
    super(message);
  }
}
