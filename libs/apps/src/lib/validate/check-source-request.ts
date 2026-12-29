import { reportCostlyIssue } from '../decode/decoders.js';
import { quoteText } from '../decode/describe-value.js';
import type { DeclaredRequest } from './checked-options.js';
import type { DocumentRules } from './document-rules.js';
import { firstNamesOf, listedNamesSentence } from './validation.js';

/** At most this number of requests stands in one message. */
const MOST_LISTED_REQUESTS = 20;
const CHANGES_NOTHING =
  'A source loads with no action of the user, so its request must change nothing.';
/** Why a source cannot use a request, for each key that can say it. */
const REASONS: { readonly [Key in NonNullable<DeclaredRequest['refusesSource']>]: string } = {
  readOnly: `which has no "readOnly: true". ${CHANGES_NOTHING}`,
  userGesture:
    'which has "userGesture: true". A source loads with no action of the user, so it can never ' +
    'start this request.',
  invalidates: `which changes data, because it has "invalidates". ${CHANGES_NOTHING}`,
};

/**
 * Checks that a source can use its request. A source loads with no action of the user, so its
 * request must change nothing.
 *
 * @param sourceId - The id of the source.
 * @param requestId - The id of a request of the host.
 * @param pointer - The JSON Pointer of the key `request` of the source.
 * @param rules - The state of the call.
 * @example
 * checkSourceRequest('added', 'orders.add', '/sources/added/request', rules);
 * // REQUEST_NOT_READ_ONLY: The source "added" uses the request "orders.add", which has no
 * // "readOnly: true". ...
 */
export function checkSourceRequest(
  sourceId: string,
  requestId: string,
  pointer: string,
  { context, declaredRequests = {} }: DocumentRules,
): void {
  const refusesSource = declaredRequests[requestId]?.refusesSource;
  if (refusesSource === undefined) {
    return;
  }
  reportCostlyIssue(context, 'REQUEST_NOT_READ_ONLY', pointer, () => {
    const usable = Object.keys(declaredRequests).filter((id) => {
      const { refusesSource: reason, callers = ['user'] } = declaredRequests[id];
      // A page loads its sources for the user, so a request only for agents does not help.
      return reason === undefined && callers.includes('user');
    });
    const listed = listedNamesSentence(
      'A source can use',
      firstNamesOf(usable, MOST_LISTED_REQUESTS),
      usable.length,
      ' The host has no request that a source can use.',
    );
    const start = `The source ${quoteText(sourceId)} uses the request ${quoteText(requestId)}`;
    return `${start}, ${REASONS[refusesSource]}${listed}`;
  });
}
