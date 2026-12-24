import type { AppRuntimeIssue } from './app-runtime-issue.js';

/**
 * The error that `createAppRuntime` and `createPageRuntime` throw for a wrong document or a wrong
 * page body. The message has the first issue. `issues` has all of them, or the first 100 and the
 * issue `TOO_MANY_ISSUES` with their number.
 *
 * @example
 * ```ts
 * try {
 *   runtime = createPageRuntime(body, options);
 * } catch (error) {
 *   if (error instanceof AppDocumentError) {
 *     show(error.issues);
 *   }
 * }
 * ```
 */
export class AppDocumentError extends Error {
  /** The errors before the warnings. There is one error at least. */
  readonly issues: readonly AppRuntimeIssue[];

  /**
   * @param subject - The words for the thing that is wrong, such as `The page body`.
   * @param issues - The issues of the validator. The first one is an error.
   */
  constructor(subject: string, issues: readonly AppRuntimeIssue[]) {
    const listed = issues.filter(({ code }) => code !== 'TOO_MANY_ISSUES');
    const errorCount = listed.filter(({ severity }) => severity === 'error').length;
    const [{ message, path }] = issues;
    const number = listed.length < issues.length ? `at least ${errorCount}` : `${errorCount}`;
    const count = errorCount === 1 ? 'an error' : `${number} errors. The first one`;
    const place = path === undefined || path === '' ? '' : ` (at ${path})`;
    super(`${subject} has ${count}: ${message}${place}`);
    this.name = 'AppDocumentError';
    this.issues = issues;
  }
}
