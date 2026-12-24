import type { ValidateAppDocumentOptions } from '../validate/validate-app-document.js';
import { applyOperations } from './apply-operations.js';
import type { Json } from './operations.spec.utils.js';
import { deepFreeze, OPTIONS } from './operations.spec.utils.js';

/**
 * Applies a batch, and checks that the call changed neither the document nor the batch. Both are
 * frozen at every level, so a write into them throws.
 *
 * @param document - The document.
 * @param operations - The batch.
 * @param options - The options of the host.
 * @returns The result of `applyOperations`.
 */
export function apply(
  document: Json,
  operations: Json,
  options: ValidateAppDocumentOptions = OPTIONS,
): Json {
  const textBefore = JSON.stringify([document, operations]);
  const result = applyOperations(deepFreeze(document), deepFreeze(operations), options);
  if (JSON.stringify([document, operations]) !== textBefore) {
    throw new Error('The call changed the document or the batch.');
  }
  return result;
}
