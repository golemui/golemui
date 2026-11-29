import { collectWidgetUids, writtenUidIssue } from '@golemui/core/internals';
import type { FormattedError } from './errors';

/**
 * Finds the widgets whose written `uid` breaks a uid rule of the form: a name that every
 * JavaScript object has, such as `toString`, or a uid that ends with an index in brackets, such
 * as `phone[0]`. The form gives error code 22 for such a definition. The rules come from
 * `writtenUidIssue` of `@golemui/core`.
 *
 * @param formDefinition - The JSON form definition, `{ form: [...] }`.
 * @returns One `invalidUid` error for each widget with such a uid, on that widget.
 */
export function findInvalidWrittenUids(formDefinition: unknown): FormattedError[] {
  const errors: FormattedError[] = [];
  for (const widget of collectWidgetUids(formDefinition)) {
    // The form checks the written uids only. A position uid never breaks a rule, and a derived uid
    // breaks one only when the widget type ends with an index in brackets.
    if (widget.origin !== 'written') {
      continue;
    }
    const issue = writtenUidIssue(widget.uid);
    if (issue !== undefined) {
      errors.push({
        path: widget.pointer,
        keyword: 'invalidUid',
        message: `${issue} The form reports error code 22 when it starts.`,
        suggestion: 'Give this widget another `uid`.',
        params: { uid: widget.uid },
      });
    }
  }
  return errors;
}
