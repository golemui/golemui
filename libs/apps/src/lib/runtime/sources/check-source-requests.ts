import { MOST_REPORTED_ISSUES } from '../../decode/decoders.js';
import { isPlainObject, quoteText } from '../../decode/describe-value.js';
import { childPointer } from '../../decode/json-pointer.js';
import type { AppDocument, AppSource } from '../../format/app-document.js';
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
 * @param document - The sources of a document. Each one has a request that the host has.
 * @param requests - The requests of the host.
 * @returns One issue for each such source, or the first 100 and the issue `TOO_MANY_ISSUES` with
 * their number. The place is the key `request` of the source.
 * @example
 * issuesOfSourceRequests(document, core.options.requests);
 * // [{ code: 'REQUEST_NOT_READ_ONLY', path: '/sources/orders/request', ... }]
 */
export function issuesOfSourceRequests(
  { sources = {} }: Pick<AppDocument, 'sources'>,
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

/**
 * Adds these issues to the ones of a document that the validator refused, so that its author can
 * correct all of them in one round.
 *
 * @param issues - The issues of the validator.
 * @param input - The document as the host gave it. It can have any fault.
 * @param requests - The requests of the host.
 * @returns The errors, then the warnings. When the two lists have more than 100 issues together, it
 * is only the list of the validator.
 */
export function withIssuesOfSourceRequests(
  issues: readonly AppRuntimeIssue[],
  input: unknown,
  requests: ReadonlyMap<string, CheckedRequest>,
): readonly AppRuntimeIssue[] {
  const written = isPlainObject(input) && isPlainObject(input['sources']) ? input['sources'] : {};
  // The validator reports each other fault of a source, also a request that the host does not have.
  const sources = Object.entries(written).filter((entry): entry is [string, AppSource] => {
    const request = isPlainObject(entry[1]) ? entry[1]['request'] : undefined;
    return (
      typeof request === 'string' &&
      request.startsWith('requests.') &&
      requests.has(idOfReference(request))
    );
  });
  const more = issuesOfSourceRequests({ sources: Object.fromEntries(sources) }, requests);
  const isFull =
    issues.length + more.length > MOST_REPORTED_ISSUES ||
    issues.some(({ code }) => code === 'TOO_MANY_ISSUES');
  const firstWarning = issues.findIndex(({ severity }) => severity === 'warning');
  const errorCount = firstWarning === -1 ? issues.length : firstWarning;
  return isFull ? issues : [...issues.slice(0, errorCount), ...more, ...issues.slice(errorCount)];
}
