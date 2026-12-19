import type { FormattedError } from './errors.js';
import type { UidIssue, WidgetUidEntry } from './repeated-uids.js';

/** These diagnostics are loaded by the browser validator when a uid actually fails a check. */
export function formatUidErrors(issues: UidIssue[]): FormattedError[] {
  return issues.map((issue) => {
    const { widget } = issue;
    if ('first' in issue) {
      return repeatedUidError(widget, issue.first, issue.uid);
    }
    return {
      path: widget.pointer,
      keyword: 'invalidUid',
      message: `${issue.message} The form reports error code 22 when it starts.`,
      suggestion: 'Give this widget another `uid`.',
      params: { uid: widget.uid },
    };
  });
}

function repeatedUidError(
  widget: WidgetUidEntry,
  firstWidget: WidgetUidEntry,
  uid: string,
): FormattedError {
  const uidOrigin =
    widget.origin === 'derived'
      ? ' (this input has no `uid`, so the form derives it from `path` and `type`)'
      : widget.origin === 'position'
        ? ' (this widget has no `uid`, so the form derives it from its position)'
        : '';
  const firstOwner =
    firstWidget.origin === 'formRoot'
      ? 'the root layout that the form creates around the `form` array'
      : `the widget at \`${firstWidget.pointer}\``;
  return {
    path: widget.pointer,
    keyword: 'duplicateUid',
    message: `The uid \`${uid}\`${uidOrigin} ${widget.uid === firstWidget.uid ? 'is already the uid of' : 'can also identify'} ${firstOwner}. The form reports error code 21 when it starts.`,
    suggestion:
      firstWidget.origin === 'formRoot'
        ? 'Give this widget another `uid`.'
        : 'Give one of the two widgets another `uid`.',
    params: { uid, firstWidgetPath: firstWidget.pointer },
  };
}
