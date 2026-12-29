import { quoteText } from '../../decode/describe-value.js';
import { childPointer } from '../../decode/json-pointer.js';
import type { AppDocument } from '../../format/app-document.js';
import type { AppIssue } from '../../issues/app-issue.js';
import { applyInOrder, issuesOfDocument } from '../../operations/apply-operations.js';
import { checkNewNames } from '../../operations/check-new-names.js';
import { listChanges } from '../../operations/list-changes.js';
import type { AppChange } from '../../operations/operation-issue.js';
import { newWorkingCopy, writerOfPlace } from '../../operations/working-copy.js';
import type { ValidateAppDocumentOptions } from '../../validate/validate-app-document.js';
import { documentValidatorOf } from '../../validate/validate-app-document.js';
import type { AppRuntimeIssue } from '../app-runtime-issue.js';
import type { AppRuntimeOperationIssue } from '../app-runtime-operation.js';
import type { CheckedAppOptions } from '../checked-runtime-options.js';
import { missingValidatorMessage, pointerOfFirstValidatorIn } from '../compile/find-validator.js';
import { isSameJson } from '../handlers/same-json.js';
import { issuesOfSourceRequests } from '../sources/check-source-requests.js';
import { type AgentBatch, withCompleteNumbers } from './decode-batch.js';

/** The document after a batch, or why the batch cannot apply. */
export type NewDocument =
  | {
      readonly ok: true;
      /** The old document itself when no operation changed anything. */
      readonly document: AppDocument;
      readonly changes: AppChange[];
      /** The warnings. */
      readonly issues: AppRuntimeOperationIssue[];
      /** Says which operation wrote a key of `app`. */
      operationOf(appKey: string): number | undefined;
    }
  | { readonly ok: false; readonly issues: AppRuntimeOperationIssue[] };

type PlacedIssue = AppRuntimeIssue & { path: string };

/** Finds the existing first values of `app` that a batch changes and that no agent can change. */
function issuesOfFirstValues(
  { app: oldApp = {} }: AppDocument,
  { app: newApp = {} }: AppDocument,
  agentWritable: ReadonlySet<string>,
): PlacedIssue[] {
  const isKept = (key: string) =>
    Object.hasOwn(newApp, key) && isSameJson(oldApp[key], newApp[key]);
  return Object.keys(oldApp)
    .filter((key) => !agentWritable.has(key) && !isKept(key))
    .map((key) => ({
      code: 'APP_KEY_NOT_WRITABLE',
      severity: 'error',
      message:
        `The batch changes the first value of the key ${quoteText(key)} of "app". An agent can ` +
        'change only a key that the option "agentWritable" of the host has. A batch can add a new ' +
        'key.',
      path: childPointer('/app', key),
    }));
}

/**
 * Applies the operations for the document of one batch, and checks what only a running app knows:
 * the requests of the host, its validator and the keys of `app` that an agent can write.
 *
 * @param before - The document of the running app.
 * @param batch - The checked batch.
 * @param options - The options of the host.
 * @returns The new document with its changes, or the issues with the numbers of the complete batch.
 * @throws A `TypeError` when an option has a fault, as `validateAppDocument` does.
 */
export function newDocumentOf(
  before: AppDocument,
  { documentOperations, numbers }: AgentBatch,
  options: Pick<CheckedAppOptions, 'agentWritable' | 'requests' | 'validator'> & {
    readonly validation: ValidateAppDocumentOptions;
  },
): NewDocument {
  if (documentOperations.length === 0) {
    // The host knows the warnings of the old document already.
    return { ok: true, document: before, changes: [], issues: [], operationOf: () => undefined };
  }
  const checkDocument = documentValidatorOf(options.validation, 'applyOperations');
  const copy = newWorkingCopy(before);
  const issueOfBatch = applyInOrder(copy, documentOperations);
  if (issueOfBatch !== undefined) {
    return { ok: false, issues: withCompleteNumbers([issueOfBatch], numbers) };
  }
  const result = checkDocument(copy.root.document, (context) => checkNewNames(copy, context));
  const issues = withCompleteNumbers(issuesOfDocument(copy, result.issues), numbers);
  if (!result.ok) {
    return { ok: false, issues };
  }

  const document = copy.root.document as AppDocument;
  const placed: PlacedIssue[] = issuesOfFirstValues(before, document, options.agentWritable);
  placed.push(...(issuesOfSourceRequests(document, options.requests) as PlacedIssue[]));
  const validatorPointer =
    options.validator === undefined ? pointerOfFirstValidatorIn(document) : undefined;
  if (validatorPointer !== undefined) {
    placed.push({
      code: 'VALIDATOR_MISSING',
      severity: 'error',
      // The agent reads this message too, and it cannot change the code of the host.
      message:
        `${missingValidatorMessage('The new document', validatorPointer)} A batch cannot give ` +
        'this option, so leave the rule out of the batch.',
      path: validatorPointer,
    });
  }
  // The function reads only the place of an issue, so the codes of a running app are right here.
  const placedIssues: AppRuntimeOperationIssue[] = issuesOfDocument(copy, placed as AppIssue[]);
  const errors = withCompleteNumbers(placedIssues, numbers);
  if (errors.length > 0) {
    return { ok: false, issues: [...errors, ...issues] };
  }
  return {
    ok: true,
    document,
    changes: listChanges(before, document),
    issues,
    operationOf(appKey) {
      const operation = writerOfPlace(copy, ['app', appKey]);
      return operation === undefined ? undefined : numbers[operation];
    },
  };
}
