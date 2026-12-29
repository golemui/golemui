import { MOST_REPORTED_TEXT_LENGTH } from '../decode/decoders.js';
import { childPointer } from '../decode/json-pointer.js';
import type { AppDocument } from '../format/app-document.js';
import type { AppIssue } from '../issues/app-issue.js';
import type { ValidateAppDocumentOptions } from '../validate/validate-app-document.js';
import { documentValidatorOf } from '../validate/validate-app-document.js';
import type { AppOperation } from './app-operation.js';
import { applyPatchOperation } from './apply-patch.js';
import { applyWidgetOperation } from './apply-widget.js';
import { checkNewNames } from './check-new-names.js';
import { decodeOperations } from './decode-operations.js';
import { listChanges } from './list-changes.js';
import { OperationFault } from './operation-fault.js';
import type { AppOperationIssue, AppOperationsResult } from './operation-issue.js';
import { partsOfPointer } from './parse-pointer.js';
import { surfaceOfPlace, widgetNameAt } from './place-of-issue.js';
import type { WorkingCopy } from './working-copy.js';
import { newWorkingCopy, writerOfPlace } from './working-copy.js';

const FUNCTION_NAME = 'applyOperations';

/**
 * The options of {@link applyOperations}: the catalog and the declarations of the host, as in
 * {@link validateAppDocument}. The author of the batch can be a model, so a host gives the list of
 * its requests, events, functions, validators and image origins. With no list, the function does
 * not check these names.
 */
export type ApplyOperationsOptions = ValidateAppDocumentOptions;

/** Makes the issue of the operation that cannot apply. */
function issueOfFault(fault: OperationFault, operation: number): AppOperationIssue {
  const parts = [...(fault.key === undefined ? [] : [fault.key]), ...fault.partsInside];
  return {
    code: fault.code,
    severity: 'error',
    message: fault.message,
    path: parts.reduce(childPointer, childPointer('', operation)),
    pathIn: 'operations',
    operation,
  };
}

function applyOperation(copy: WorkingCopy, operation: AppOperation): void {
  switch (operation.op) {
    case 'upsertWidget':
    case 'removeWidget':
    case 'setProps':
      return applyWidgetOperation(copy, operation);
    default:
      return applyPatchOperation(copy, operation);
  }
}

/**
 * Applies the operations in their order.
 *
 * @param copy - The working copy of the batch. It has a part of the changes after an issue.
 * @param operations - The operations with a right form.
 * @returns The issue of the first operation that cannot apply, or `undefined`.
 */
export function applyInOrder(
  copy: WorkingCopy,
  operations: readonly AppOperation[],
): AppOperationIssue | undefined {
  for (const [index, operation] of operations.entries()) {
    copy.operation = index;
    try {
      applyOperation(copy, operation);
    } catch (error) {
      if (error instanceof OperationFault) {
        return issueOfFault(error, index);
      }
      throw error;
    }
  }
  return undefined;
}

/**
 * Adds to each issue of a document the operation, the page and the widget of its place.
 *
 * @param copy - The working copy after the last operation.
 * @param issues - The issues, each with its place in the document.
 * @returns New issues in the same order.
 */
export function issuesOfDocument(
  copy: WorkingCopy,
  issues: readonly AppIssue[],
): AppOperationIssue[] {
  // The path holds the id of the page already, but it does not hold the name of the widget. Many
  // issues of one widget with a very long name would make a very large list.
  let nameLength = 0;
  return issues.map((issue) => {
    const parts = partsOfPointer(issue.path);
    const operation = writerOfPlace(copy, parts);
    const name = widgetNameAt(copy.root.document, parts);
    nameLength += name?.length ?? 0;
    const hasName = name !== undefined && nameLength <= MOST_REPORTED_TEXT_LENGTH;
    return {
      ...issue,
      pathIn: 'document',
      ...(operation === undefined ? {} : { operation }),
      ...surfaceOfPlace(parts),
      ...(hasName ? { uid: name } : {}),
    };
  });
}

/**
 * Changes an app document with a batch of operations. All of them apply, or none does.
 *
 * The function first checks the form of every operation. Then it applies them in their order to a
 * copy, and the first operation that cannot apply ends the batch. Between two operations the
 * document can be invalid. At the end, the rules of `validateAppDocument` run on the whole
 * document, and an error refuses the batch. So a document that had an error before the batch
 * needs an operation that corrects it.
 *
 * An operation is one of the six of JSON Patch (RFC 6902), or `upsertWidget`, `removeWidget` or
 * `setProps`, which name a widget of a page or of a dialog. Each display, action and layout widget
 * that a batch brings needs a `uid`. The operations of JSON Patch have three differences from the
 * RFC:
 *
 * - An unknown key of an operation is an error.
 * - An `add` at a key that exists is an error, and so is the target of a `move` and of a `copy`.
 *   `replace` changes a value that exists. Only a page with an empty `body` is replaced. A `move`
 *   of a value to its own place is accepted and changes nothing.
 * - No path writes the whole document, `/$schema`, `/formatVersion` or a place below a `body`, and
 *   no path has a part `__proto__`, `constructor` or `prototype`. A `replace` can write a whole
 *   `body`.
 *
 * One batch visits at most 1,000,000 places. The README of the package says what counts.
 *
 * @param document - The document before the batch. The function does not change it.
 * @param operations - The list of operations. Nobody checked it before.
 * @param options - The catalog and the declarations of the host.
 * @returns With `ok: true`, the new document, the list `changes` and the warnings. The new document
 * shares every part that no operation wrote with the old one, so do not write into either of them.
 * It is the old document itself when no operation changed anything. With `ok: false`, the issues,
 * with the errors before the warnings.
 * @throws A `TypeError` when an option has a fault, as `validateAppDocument` does.
 * @example
 * const result = applyOperations(
 *   document,
 *   [
 *     { op: 'test', path: '/pages/customer/title', value: 'Customer' },
 *     { op: 'replace', path: '/pages/customer/title', value: 'Client' },
 *   ],
 *   { catalog, requests, hostEvents, functions, validators, imageOrigins },
 * );
 * if (result.ok) {
 *   show(result.value);
 * }
 */
export function applyOperations(
  document: AppDocument,
  operations: unknown,
  options: ApplyOperationsOptions,
): AppOperationsResult {
  const checkDocument = documentValidatorOf(options, FUNCTION_NAME);
  const batch = decodeOperations(operations);
  if (!batch.ok) {
    return batch;
  }
  const copy = newWorkingCopy(document);
  const issueOfBatch = applyInOrder(copy, batch.operations);
  if (issueOfBatch !== undefined) {
    return { ok: false, issues: [issueOfBatch] };
  }
  const newDocument = copy.root.document;
  const result = checkDocument(newDocument, (context) => checkNewNames(copy, context));
  const issues = issuesOfDocument(copy, result.issues);
  // The checked copy of the validator shares nothing with the old document, so it is not the
  // result.
  return result.ok
    ? {
        ok: true,
        value: newDocument as AppDocument,
        changes: listChanges(document, newDocument),
        issues,
      }
    : { ok: false, issues };
}
