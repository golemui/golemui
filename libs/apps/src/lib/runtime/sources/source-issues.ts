import { quoteText } from '../../decode/describe-value.js';
import { childPointer } from '../../decode/json-pointer.js';
import type { AppSource } from '../../format/app-document.js';
import type { AppRuntimeIssue } from '../app-runtime-issue.js';
import type { StepFailure } from '../runtime-core.js';
import { idOfReference } from '../state/app-scope.js';

/**
 * Makes the issue for a source that did not load.
 *
 * @param id - The id of the source with no prefix.
 * @param source - The source of the document.
 * @param failure - The failure of the load.
 * @returns The issue. It never has the message of the host, because that text can have a value of
 * the user or a secret.
 */
export function issueOfFailedLoad(
  id: string,
  { request }: AppSource,
  { code, error, issueText = error.message }: StepFailure,
): AppRuntimeIssue {
  // Each other code has a message of this package.
  const reason =
    code === 'REQUEST_FAILED'
      ? 'The code of the host threw or rejected. The cause is in the console.'
      : issueText;
  const more =
    code === 'COMPUTATION_TOO_LARGE'
      ? ' The args of all sources that the app computes together share one limit, so each later ' +
        'source can have the same error, with no issue of its own.'
      : '';
  return {
    code,
    severity: 'error',
    message:
      `The source ${quoteText(id)} did not load with the request ` +
      `${quoteText(idOfReference(request))}. ${reason}${more}`,
    path: childPointer(childPointer('', 'sources'), id),
  };
}

/**
 * Makes the issue for a page that stays read-only, because the source of its draft gave no answer.
 *
 * @param id - The id of the source with no prefix.
 * @param pageId - The id of the page.
 * @returns The issue, with the words that a draft with a wrong answer has.
 */
export function issueOfEmptyDraft(id: string, pageId: string): AppRuntimeIssue {
  const pagePointer = childPointer(childPointer('', 'pages'), pageId);
  return {
    code: 'INVALID_REQUEST_RESULT',
    severity: 'error',
    message:
      `The draft of the page ${quoteText(pageId)} needs an object, and the source ` +
      `${quoteText(id)} gave nothing.`,
    path: childPointer(childPointer(pagePointer, 'draft'), 'from'),
    page: `pages.${pageId}`,
  };
}
