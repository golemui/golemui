import { collectWidgetUids } from '@golemui/core/internals';
import type { FormattedError } from './errors';

type WidgetUidEntry = ReturnType<typeof collectWidgetUids>[number];

/**
 * Finds the widgets whose uid an earlier widget of the definition already has, outside or inside
 * repeater templates. The form gives error code 21 for such a definition. The uids come from
 * `collectWidgetUids` of `@golemui/core`.
 *
 * @param formDefinition - The JSON form definition, `{ form: [...] }`.
 * @returns One `duplicateUid` error for each widget whose uid repeats, on that widget.
 */
export function findRepeatedUids(formDefinition: unknown): FormattedError[] {
  const errors: FormattedError[] = [];
  const firstWidgets = new Map<string, WidgetUidEntry>();
  for (const widget of collectWidgetUids(formDefinition)) {
    const firstWidget = firstWidgets.get(widget.uid);
    if (firstWidget === undefined) {
      firstWidgets.set(widget.uid, widget);
    } else {
      errors.push(repeatedUidError(widget, firstWidget));
    }
  }
  return errors;
}

function repeatedUidError(widget: WidgetUidEntry, firstWidget: WidgetUidEntry): FormattedError {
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
    message: `The uid \`${widget.uid}\`${uidOrigin} is already the uid of ${firstOwner}. The form reports error code 21 when it starts.`,
    suggestion:
      firstWidget.origin === 'formRoot'
        ? 'Give this widget another `uid`.'
        : 'Give one of the two widgets another `uid`.',
    params: { uid: widget.uid, firstWidgetPath: firstWidget.pointer },
  };
}
