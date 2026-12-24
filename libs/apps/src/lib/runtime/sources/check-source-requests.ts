import { MOST_REPORTED_ISSUES } from '../../decode/decoders.js';
import { quoteText } from '../../decode/describe-value.js';
import { childPointer } from '../../decode/json-pointer.js';
import type { AppDocument } from '../../format/app-document.js';
import type { AppRuntimeIssue } from '../app-runtime-issue.js';
import type { CheckedRequest } from '../checked-runtime-options.js';
import { idOfReference } from '../state/app-scope.js';

/** The most requests in the text of one issue. */
const MOST_LISTED_REQUESTS = 20;

function wordsForReadOnly(requests: ReadonlyMap<string, CheckedRequest>): string {
  const ids = [...requests].filter(([, { readOnly }]) => readOnly).map(([id]) => id);
  if (ids.length === 0) {
    return 'The host has no request with "readOnly: true".';
  }
  const listed = ids.slice(0, MOST_LISTED_REQUESTS).map(quoteText).join(', ');
  const moreCount = ids.length - MOST_LISTED_REQUESTS;
  return `A source can use: ${listed}${moreCount > 0 ? `, and ${moreCount} more` : ''}.`;
}

/**
 * Finds each source with a request that is not `readOnly`. A source loads with no action of the
 * user, so its request must change nothing.
 *
 * @param document - A document that the validator accepted.
 * @param requests - The requests of the host.
 * @returns One issue for each such source, or the first 100 and the issue `TOO_MANY_ISSUES` with
 * their number. The place is the key `request` of the source.
 * @example
 * issuesOfSourceRequests(document, core.options.requests);
 * // [{ code: 'REQUEST_NOT_READ_ONLY', path: '/sources/orders/request', ... }]
 */
export function issuesOfSourceRequests(
  { sources = {} }: AppDocument,
  requests: ReadonlyMap<string, CheckedRequest>,
): AppRuntimeIssue[] {
  const wrong = Object.entries(sources).filter(
    ([, { request }]) => requests.get(idOfReference(request))?.readOnly !== true,
  );
  const hint = wrong.length === 0 ? '' : wordsForReadOnly(requests);
  const issues = wrong.slice(0, MOST_REPORTED_ISSUES).map(
    ([id, { request }]): AppRuntimeIssue => ({
      code: 'REQUEST_NOT_READ_ONLY',
      severity: 'error',
      message:
        `The source ${quoteText(id)} uses the request ${quoteText(idOfReference(request))}, which ` +
        'has no "readOnly: true". A source loads with no action of the user, so its request must ' +
        `change nothing. ${hint}`,
      path: childPointer(childPointer(childPointer('', 'sources'), id), 'request'),
    }),
  );
  if (wrong.length <= issues.length) {
    return issues;
  }
  return [
    ...issues,
    {
      code: 'TOO_MANY_ISSUES',
      severity: 'error',
      message:
        `${wrong.length} sources use a request that has no "readOnly: true", and this list has ` +
        `${issues.length} of them.`,
      path: '',
    },
  ];
}
