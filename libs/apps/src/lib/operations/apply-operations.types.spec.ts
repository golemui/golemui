import { describe, expectTypeOf, it } from 'vitest';
import type {
  AppOperation,
  AppOperationIssue,
  AppOperationIssueCode,
  AppOperationsResult,
  ApplyOperationsOptions,
  AppPatchOperation,
} from '../../operations';
import { applyOperations } from '../../operations';
import type { ValidateAppDocumentOptions } from '../../validator';
import type { AppDocument } from '../format/app-document';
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
    expectTypeOf<AppOperation>().toEqualTypeOf<AppPatchOperation>();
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

describe('the type of an issue of a batch', () => {
  it('has the codes of a document, and the codes of an operation with other names', () => {
    expectTypeOf<AppOperationIssue['code']>().toEqualTypeOf<AppIssueCode | AppOperationIssueCode>();
    expectTypeOf<Extract<AppIssueCode, AppOperationIssueCode>>().toEqualTypeOf<never>();
    expectTypeOf<AppOperationIssueCode>().toEqualTypeOf<
      | 'INVALID_POINTER'
      | 'FORBIDDEN_PATH'
      | 'UNKNOWN_PATH'
      | 'EXISTING_PATH'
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
      | { ok: true; value: AppDocument; issues: AppOperationIssue[] }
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

describe('the options of applyOperations', () => {
  it('are the options of validateAppDocument', () => {
    expectTypeOf<ApplyOperationsOptions>().toEqualTypeOf<ValidateAppDocumentOptions>();
  });
});
