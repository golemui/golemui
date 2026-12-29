import { describe, expectTypeOf, it } from 'vitest';
import type { AppDocument } from '../format/app-document';
import type { AppIssue, AppIssueCode, AppResult } from './app-issue';

/** Checks an object literal against `AppIssue`, with the check for keys that the type lacks. */
function acceptIssue(_issue: AppIssue): void {
  return undefined;
}

/** Checks an object literal against the result of a function that gives a document. */
function acceptResult(_result: AppResult<AppDocument>): void {
  return undefined;
}

const document: AppDocument = { formatVersion: 1, start: 'pages.home', pages: {} };
const issue: AppIssue = { code: 'MISSING_KEY', severity: 'error', message: 'A text', path: '' };

/** Gives a result as a function returns it: the compiler does not know which form it has. */
function someResult(): AppResult<AppDocument> {
  return { ok: false, issues: [issue] };
}

const result = someResult();

describe('the type of an issue', () => {
  it('has a closed list of codes', () => {
    expectTypeOf<AppIssueCode>().toEqualTypeOf<
      | 'INVALID_TYPE'
      | 'INVALID_VALUE'
      | 'MISSING_KEY'
      | 'UNKNOWN_KEY'
      | 'INVALID_REFERENCE'
      | 'UNSUPPORTED_FORMAT_VERSION'
      | 'FORBIDDEN_KEY'
      | 'TOO_MANY_ISSUES'
      | 'UNKNOWN_WIDGET_TYPE'
      | 'WIDGET_TYPE_NOT_ALLOWED'
      | 'UNKNOWN_EVENT'
      | 'UNKNOWN_HOST_EVENT'
      | 'HOST_EVENT_NOT_ALLOWED'
      | 'UNKNOWN_STATE'
      | 'DUPLICATE_NAME'
      | 'UNKNOWN_VALIDATOR'
      | 'INVALID_EXPRESSION'
      | 'ROOT_NOT_ALLOWED'
      | 'UNKNOWN_FUNCTION'
      | 'ORIGIN_NOT_ALLOWED'
      | 'UNKNOWN_PAGE'
      | 'UNKNOWN_DIALOG'
      | 'UNKNOWN_SOURCE'
      | 'UNKNOWN_HANDLER'
      | 'UNKNOWN_REQUEST'
      | 'REQUEST_NOT_READ_ONLY'
      | 'UNKNOWN_ANSWER_KEY'
      | 'UNKNOWN_APP_KEY'
      | 'UNKNOWN_WIDGET'
      | 'DUPLICATE_ROUTE'
      | 'HANDLER_NOT_ALLOWED'
      | 'SUBMIT_NOT_HANDLED'
    >();
  });

  it('has a code, a severity, a message and a path', () => {
    acceptIssue({ code: 'MISSING_KEY', severity: 'error', message: 'A text', path: '/pages' });
    acceptIssue({ code: 'UNKNOWN_KEY', severity: 'warning', message: 'A text', path: '' });
    expectTypeOf<AppIssue>().toEqualTypeOf<{
      code: AppIssueCode;
      severity: 'error' | 'warning';
      message: string;
      path: string;
    }>();
  });

  it('rejects a code or a severity outside its list, and an issue with a missing key', () => {
    // @ts-expect-error `DECODE_ERROR` is not a code
    acceptIssue({ code: 'DECODE_ERROR', severity: 'error', message: 'A text', path: '' });
    // @ts-expect-error `info` is not a severity
    acceptIssue({ code: 'MISSING_KEY', severity: 'info', message: 'A text', path: '' });
    // @ts-expect-error an issue needs the key `path`
    acceptIssue({ code: 'MISSING_KEY', severity: 'error', message: 'A text' });
    // @ts-expect-error the path is a JSON Pointer as a text, not a list of segments
    acceptIssue({ code: 'MISSING_KEY', severity: 'error', message: 'A text', path: ['pages'] });
  });
});

describe('the type of a result', () => {
  it('gives the value only after the check of `ok`', () => {
    if (result.ok) {
      expectTypeOf(result.value).toEqualTypeOf<AppDocument>();
      expectTypeOf(result.issues).toEqualTypeOf<AppIssue[]>();
    } else {
      expectTypeOf(result.issues).toEqualTypeOf<AppIssue[]>();
      expectTypeOf(result).not.toHaveProperty('value');
    }
  });

  it('has two forms, and no other key', () => {
    expectTypeOf<AppResult<AppDocument>>().toEqualTypeOf<
      { ok: true; value: AppDocument; issues: AppIssue[] } | { ok: false; issues: AppIssue[] }
    >();
  });

  it('has the issues in both forms', () => {
    expectTypeOf(result.issues).toEqualTypeOf<AppIssue[]>();
    acceptResult({ ok: true, value: document, issues: [] });
    acceptResult({ ok: false, issues: [issue] });
  });

  it('rejects a result that is ok with no value, and a result with no issues', () => {
    // @ts-expect-error a result that is ok needs the key `value`
    acceptResult({ ok: true, issues: [] });
    // @ts-expect-error a result that is ok needs the key `issues`
    acceptResult({ ok: true, value: document });
    // @ts-expect-error a result that is not ok needs the key `issues`
    acceptResult({ ok: false });
    // @ts-expect-error a result that is not ok has no key `value`
    acceptResult({ ok: false, value: document, issues: [] });
  });
});
