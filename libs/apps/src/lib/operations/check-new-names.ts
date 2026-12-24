import type { DecodeContext } from '../decode/decoders.js';
import { countInFullList, reportMissingKey } from '../decode/decoders.js';
import { isPlainObject, valueOfKey } from '../decode/describe-value.js';
import { childPointer } from '../decode/json-pointer.js';
import { needsUid } from './name-widgets.js';
import { OperationFault } from './operation-fault.js';
import type { BatchWork } from './walk-value.js';
import { newBatchWork, valueOfPart } from './walk-value.js';
import { walkWidgets } from './walk-widgets.js';
import type { WorkingCopy } from './working-copy.js';
import { isNewValue } from './working-copy.js';

const RULE_OF_NEW_WIDGETS =
  ' Each display, action and layout widget that an operation brings needs a "uid", so that a ' +
  'later operation can name it.';

/** Reports each new widget of a `body` that has no name. */
function checkBody(
  copy: WorkingCopy,
  work: BatchWork,
  body: readonly unknown[],
  isNewBody: boolean,
  trail: string[],
  context: DecodeContext,
): void {
  const visit = (value: unknown, isNewAround: boolean, parts: readonly string[]): boolean => {
    if (!isPlainObject(value)) {
      return isNewAround;
    }
    const isNew = isNewValue(copy, value, isNewAround);
    if (isNew && needsUid(value) && !countInFullList(context)) {
      const owner = `a new ${String(valueOfKey(value, 'kind'))} widget`;
      const pointer = parts.reduce(childPointer, '');
      reportMissingKey(context, pointer, 'uid', owner, RULE_OF_NEW_WIDGETS);
    }
    // An old layout keeps its children when an operation replaces it.
    return isNewValue(copy, valueOfKey(value, 'children'), isNew);
  };
  walkWidgets(work, body, isNewBody, visit, trail);
}

/**
 * Reports each display, action and layout widget with no `uid` that the batch brought. A widget
 * with no name that comes from the old document is no error, also not in a page that an operation
 * moved or copied.
 *
 * @param copy - The working copy after the last operation.
 * @param context - The state of the check of the new document. It gets the issues.
 */
export function checkNewNames(copy: WorkingCopy, context: DecodeContext): void {
  // One count for all pages: one object can stand in each of them a million times.
  const work = newBatchWork();
  for (const collection of ['pages', 'dialogs']) {
    const surfaces = valueOfPart(copy.root.document, collection);
    const areNew = isNewValue(copy, surfaces, false);
    for (const [id, surface] of Object.entries(isPlainObject(surfaces) ? surfaces : {})) {
      const body = valueOfPart(surface, 'body');
      const isNewBody = isNewValue(copy, body, isNewValue(copy, surface, areNew));
      try {
        checkBody(
          copy,
          work,
          Array.isArray(body) ? body : [],
          isNewBody,
          [collection, id, 'body'],
          context,
        );
      } catch (error) {
        // The validator refuses a page with so many widgets or levels, and it says why.
        if (!(error instanceof OperationFault)) {
          throw error;
        }
      }
    }
  }
}
