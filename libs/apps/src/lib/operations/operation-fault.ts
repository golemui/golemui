import type { AppIssueCode } from '../issues/app-issue.js';
import type { AppOperationIssueCode } from './operation-issue.js';

/** The key of an operation that a fault is about. */
export type KeyOfOperation = 'path' | 'from' | 'value';

/**
 * Says why an operation cannot apply. The functions that apply an operation throw it, and
 * `applyOperations` turns it into an issue. It catches no other error.
 */
export class OperationFault extends Error {
  /**
   * @param code - The cause.
   * @param key - The key of the operation. `undefined` for a fault of the whole operation.
   * @param message - The full message.
   */
  constructor(
    readonly code: AppIssueCode | AppOperationIssueCode,
    readonly key: KeyOfOperation | undefined,
    message: string,
  ) {
    super(message);
  }
}
