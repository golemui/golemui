import { applyOperations } from '../operations/apply-operations.js';
import { type Json, newDocument, OPTIONS } from '../operations/operations.spec.utils.js';
import type { DescribableIssue } from './describe-issues.js';

/**
 * Makes a batch with two errors. One of them has a name that needs an escape.
 *
 * @returns The issues of `applyOperations`.
 */
export function issuesOfWrongBatch(): readonly DescribableIssue[] {
  const operations: Json[] = [
    { op: 'setProps', page: 'pages.customers', uid: 'titel', props: { text: 'All' } },
    { op: 'setProps', page: 'pages.a"\n', uid: 'title', props: { text: 'All' } },
  ];
  return applyOperations(newDocument(), operations, OPTIONS).issues;
}
