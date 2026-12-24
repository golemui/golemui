import { describe, expectTypeOf, it } from 'vitest';
import type {
  AppChange,
  AppOperation,
  AppOperationIssue,
  AppOperationIssueCode,
  AppOperationsResult,
  ApplyOperationsOptions,
  AppPartChange,
  AppPatchOperation,
  AppWidgetChange,
  AppWidgetOperation,
  AppWidgetToWrite,
} from '../../operations';
import { applyOperations, nameWidgets } from '../../operations';
import type { ValidateAppDocumentOptions } from '../../validator';
import type { AppDocument } from '../format/app-document';
import type { AppLayoutWidget, AppPropValue, AppWidget } from '../format/app-widget';
import type { JsonValue } from '../format/json-value';
import type { AppIssueCode } from '../issues/app-issue';

/** Gives the value back. The call checks the value against the type parameter. */
function accept<Value>(value: Value): Value {
  return value;
}

describe('the type of an operation', () => {
  it('is one of the six operations of JSON Patch', () => {
    expectTypeOf<AppPatchOperation>().toEqualTypeOf<
      | { op: 'add'; path: string; value: JsonValue }
      | { op: 'replace'; path: string; value: JsonValue }
      | { op: 'remove'; path: string }
      | { op: 'move'; from: string; path: string }
      | { op: 'copy'; from: string; path: string }
      | { op: 'test'; path: string; value: JsonValue }
    >();
  });

  it('is also one of the three operations on a widget, with a page or with a dialog', () => {
    expectTypeOf<AppOperation>().toEqualTypeOf<AppPatchOperation | AppWidgetOperation>();
    expectTypeOf<AppWidgetOperation['op']>().toEqualTypeOf<
      'upsertWidget' | 'removeWidget' | 'setProps'
    >();
    expectTypeOf<AppWidgetOperation['page']>().toEqualTypeOf<`pages.${string}` | undefined>();
    expectTypeOf<AppWidgetOperation['dialog']>().toEqualTypeOf<`dialogs.${string}` | undefined>();
    expectTypeOf<
      Extract<AppWidgetOperation, { op: 'upsertWidget' }>['widget']
    >().toEqualTypeOf<AppWidgetToWrite>();
    expectTypeOf<Extract<AppWidgetOperation, { op: 'setProps' }>['props']>().toEqualTypeOf<{
      [name: string]: AppPropValue | null;
    }>();
  });

  it('accepts `null` as a value, and rejects an operation with no value', () => {
    accept<AppOperation>({ op: 'add', path: '/app/customer', value: null });
    // @ts-expect-error `value` is required
    accept<AppOperation>({ op: 'add', path: '/app/customer' });
  });

  it('rejects a key of another operation and an unknown operation', () => {
    // @ts-expect-error a `remove` has no `value`
    accept<AppOperation>({ op: 'remove', path: '/app/customer', value: null });
    // @ts-expect-error a `move` has `from`
    accept<AppOperation>({ op: 'move', path: '/app/customer' });
    // @ts-expect-error no operation has this name
    accept<AppOperation>({ op: 'delete', path: '/app/customer' });
  });
});

describe('the type of an operation on a widget', () => {
  const page = 'pages.customer';
  const title: AppWidget = { kind: 'display', type: 'heading', uid: 'title' };

  it('has a page or a dialog, and never both', () => {
    accept<AppOperation>({ op: 'removeWidget', page, uid: 'title' });
    accept<AppOperation>({ op: 'removeWidget', dialog: 'dialogs.confirm', uid: 'title' });
    // @ts-expect-error an operation has a page or a dialog
    accept<AppOperation>({ op: 'removeWidget', uid: 'title' });
    // @ts-expect-error a page needs its prefix
    accept<AppOperation>({ op: 'removeWidget', page: 'customer', uid: 'title' });
    // @ts-expect-error an operation has no page beside a dialog
    accept<AppOperation>({ op: 'removeWidget', page, dialog: 'dialogs.confirm', uid: 'title' });
  });

  it('has at most one of `after` and `before`', () => {
    accept<AppOperation>({ op: 'upsertWidget', page, widget: title });
    accept<AppOperation>({ op: 'upsertWidget', page, widget: title, parent: 'box', after: 'a' });
    accept<AppOperation>({ op: 'upsertWidget', page, widget: title, before: 'a' });
    // @ts-expect-error one operation names one sibling
    accept<AppOperation>({ op: 'upsertWidget', page, widget: title, after: 'a', before: 'b' });
  });

  it('has `children` as an optional key of its layout, and not of a layout inside it', () => {
    accept<AppWidgetToWrite>({ kind: 'layout', type: 'grid', uid: 'box' });
    accept<AppWidgetToWrite>({ kind: 'layout', type: 'grid', uid: 'box', children: [title] });
    accept<AppWidgetToWrite>({
      kind: 'layout',
      type: 'grid',
      // @ts-expect-error a layout inside the widget needs its children
      children: [{ kind: 'layout', type: 'grid' }],
    });
    expectTypeOf<AppWidget>().toExtend<AppWidgetToWrite>();
    expectTypeOf<Exclude<AppWidgetToWrite, { kind: 'layout' }>>().toEqualTypeOf<
      Exclude<AppWidget, AppLayoutWidget>
    >();
  });

  it('writes and removes props', () => {
    accept<AppOperation>({ op: 'setProps', page, uid: 'a', props: { text: 'x', level: null } });
    // @ts-expect-error `props` is required
    accept<AppOperation>({ op: 'setProps', page, uid: 'a' });
    // @ts-expect-error the operation writes no other key
    accept<AppOperation>({ op: 'setProps', page, uid: 'a', props: {}, label: 'x' });
  });
});

describe('the type of an issue of a batch', () => {
  it('has the codes of a document, and the codes of an operation with other names', () => {
    expectTypeOf<AppOperationIssue['code']>().toEqualTypeOf<AppIssueCode | AppOperationIssueCode>();
    expectTypeOf<Extract<AppIssueCode, AppOperationIssueCode>>().toEqualTypeOf<never>();
    expectTypeOf<AppOperationIssueCode>().toEqualTypeOf<
      | 'INVALID_POINTER'
      | 'FORBIDDEN_PATH'
      | 'UNKNOWN_PATH'
      | 'EXISTING_PATH'
      | 'INVALID_POSITION'
      | 'TEST_FAILED'
      | 'LIMIT_EXCEEDED'
    >();
  });

  it('has exactly these keys', () => {
    expectTypeOf<{ [Key in keyof AppOperationIssue]: AppOperationIssue[Key] }>().toEqualTypeOf<{
      code: AppIssueCode | AppOperationIssueCode;
      severity: 'error' | 'warning';
      message: string;
      path: string;
      pathIn: 'document' | 'operations';
      operation?: number;
      page?: `pages.${string}`;
      dialog?: `dialogs.${string}`;
      uid?: string;
    }>();
  });
});

describe('the type of the result of a batch', () => {
  it('has the new document only with `ok: true`', () => {
    expectTypeOf<AppOperationsResult>().toEqualTypeOf<
      | { ok: true; value: AppDocument; changes: AppChange[]; issues: AppOperationIssue[] }
      | { ok: false; issues: AppOperationIssue[] }
    >();
  });

  it('is what `applyOperations` gives for a batch that nobody checked', () => {
    expectTypeOf(applyOperations).parameters.toEqualTypeOf<
      [AppDocument, unknown, ApplyOperationsOptions]
    >();
    expectTypeOf(applyOperations).returns.toEqualTypeOf<AppOperationsResult>();
  });
});

describe('the type of a change', () => {
  it('is about a widget or about another part of the document', () => {
    expectTypeOf<AppChange>().toEqualTypeOf<AppWidgetChange | AppPartChange>();
    expectTypeOf<AppPartChange>().toEqualTypeOf<{
      path: string;
      change: 'added' | 'changed' | 'removed';
    }>();
    expectTypeOf<AppWidgetChange['change']>().toEqualTypeOf<
      'added' | 'changed' | 'moved' | 'removed'
    >();
    accept<AppChange>({ page: 'pages.customer', uid: 'title', change: 'moved' });
    accept<AppChange>({ dialog: 'dialogs.confirm', uid: 'yes', change: 'added' });
    // @ts-expect-error a widget has a page or a dialog
    accept<AppWidgetChange>({ uid: 'title', change: 'moved' });
  });

  it('has the key `uid` only for a widget, so a host can tell the two apart', () => {
    const change = accept<AppChange>({ path: '/start', change: 'changed' });
    if ('uid' in change) {
      expectTypeOf(change).toEqualTypeOf<AppWidgetChange>();
    } else {
      expectTypeOf(change).toEqualTypeOf<AppPartChange>();
    }
  });
});

describe('nameWidgets', () => {
  it('takes a document and gives a document', () => {
    expectTypeOf(nameWidgets).toEqualTypeOf<(document: AppDocument) => AppDocument>();
  });
});

describe('the options of applyOperations', () => {
  it('are the options of validateAppDocument', () => {
    expectTypeOf<ApplyOperationsOptions>().toEqualTypeOf<ValidateAppDocumentOptions>();
  });
});
