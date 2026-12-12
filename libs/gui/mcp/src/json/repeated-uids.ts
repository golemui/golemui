import {
  collectWidgetUids,
  createUidCollisionChecker,
  writtenUidIssue,
} from '@golemui/core/internals';

export type WidgetUidEntry = ReturnType<typeof collectWidgetUids>[number];
export type UidIssue =
  | { widget: WidgetUidEntry; message: string }
  | { widget: WidgetUidEntry; first: WidgetUidEntry; uid: string };

/** Check each definition uid once. Written uid errors precede duplicate uid errors. */
export function collectUidIssues(formDefinition: unknown): UidIssue[] {
  const invalid: UidIssue[] = [];
  const repeated: UidIssue[] = [];
  const register = createUidCollisionChecker<WidgetUidEntry>();
  for (const widget of collectWidgetUids(formDefinition)) {
    if (widget.origin === 'written') {
      const message = writtenUidIssue(widget.uid);
      if (message !== undefined) {
        invalid.push({ widget, message });
      }
    }
    const collision = register(widget.uid, widget.repeaterDepth, widget);
    if (collision !== undefined) {
      repeated.push({ widget, ...collision });
    }
  }
  return invalid.concat(repeated);
}
