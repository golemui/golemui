import { describe, expect, it } from 'vitest';
import type { AppDocument, AppSource } from '../../format/app-document.js';
import type { CheckedRequest } from '../checked-runtime-options.js';
import type { AppRuntimeIssue } from '../app-runtime-issue.js';
import { issuesOfSourceRequests, withIssuesOfSourceRequests } from './check-source-requests.js';

/** A document with these sources. The key is the id, and the value is the id of the request. */
function documentWith(sources: { [id: string]: string }): AppDocument {
  const entries = Object.entries(sources).map(([id, request]): [string, AppSource] => [
    id,
    { request: `requests.${request}` },
  ]);
  return {
    formatVersion: 1,
    start: 'pages.home',
    pages: { home: { path: '/', body: [] } },
    sources: Object.fromEntries(entries),
  };
}

/** The requests of a host. The value says if the request is `readOnly`. */
function requestsWith(requests: { [id: string]: boolean }): Map<string, CheckedRequest> {
  return new Map(
    Object.entries(requests).map(([id, readOnly]) => [id, { readOnly } as CheckedRequest]),
  );
}

describe('issuesOfSourceRequests', () => {
  it('has no issue for sources whose requests are `readOnly`, and for a document with none', () => {
    const requests = requestsWith({ 'orders.list': true, 'orders.add': false });

    expect(issuesOfSourceRequests(documentWith({ orders: 'orders.list' }), requests)).toEqual([]);
    expect(issuesOfSourceRequests({ ...documentWith({}), sources: undefined }, requests)).toEqual(
      [],
    );
  });

  it('names the source, the request and the requests that a source can use', () => {
    const requests = requestsWith({ 'orders.list': true, 'orders.add': false, stock: true });
    const document = documentWith({ orders: 'orders.list', added: 'orders.add' });

    expect(issuesOfSourceRequests(document, requests)).toEqual([
      {
        code: 'REQUEST_NOT_READ_ONLY',
        severity: 'error',
        message:
          'The source "added" uses the request "orders.add", which has no "readOnly: true". A ' +
          'source loads with no action of the user, so its request must change nothing. A source ' +
          'can use: "orders.list", "stock".',
        path: '/sources/added/request',
      },
    ]);
  });

  it('says that the host has no request for a source', () => {
    const [issue] = issuesOfSourceRequests(
      documentWith({ added: 'orders.add' }),
      requestsWith({ 'orders.add': false }),
    );

    expect(issue.message).toContain('The host has no request with "readOnly: true".');
  });

  it('lists at most 20 requests', () => {
    const ids = Array.from({ length: 21 }, (_, index) => [`list${index}`, true]);
    const [issue] = issuesOfSourceRequests(
      documentWith({ added: 'orders.add' }),
      requestsWith(Object.fromEntries(ids)),
    );

    expect(issue.message).toMatch(/"list19", and 1 more\.$/);
  });

  it('gives at most 100 issues, and then one with the number of all', () => {
    const sources = (count: number) =>
      documentWith(
        Object.fromEntries(Array.from({ length: count }, (_, index) => [`s${index}`, 'add'])),
      );
    const requests = requestsWith({ add: false });

    expect(issuesOfSourceRequests(sources(100), requests)).toHaveLength(100);

    const issues = issuesOfSourceRequests(sources(101), requests);
    expect(issues).toHaveLength(101);
    expect(issues[100]).toEqual({
      code: 'TOO_MANY_ISSUES',
      severity: 'error',
      message:
        '101 sources use a request that has no "readOnly: true", and this list has 100 of them.',
      path: '',
    });
  });
});

describe('withIssuesOfSourceRequests', () => {
  const requests = requestsWith({ save: false, list: true });
  const issue = (
    code: AppRuntimeIssue['code'],
    severity: 'error' | 'warning',
  ): AppRuntimeIssue => ({
    code,
    severity,
    message: code,
    path: '',
  });
  const ERROR = issue('MISSING_KEY', 'error');
  const WARNING = issue('UNUSED_STATE' as AppRuntimeIssue['code'], 'warning');
  const codesOf = (input: unknown, issues = [ERROR, WARNING]) =>
    withIssuesOfSourceRequests(issues, input, requests).map(({ code }) => code);

  it('adds its issues after the errors and before the warnings', () => {
    const input = { sources: { orders: { request: 'requests.save' } } };

    expect(codesOf(input)).toEqual([ERROR.code, 'REQUEST_NOT_READ_ONLY', WARNING.code]);
    expect(codesOf(input, [ERROR])).toEqual([ERROR.code, 'REQUEST_NOT_READ_ONLY']);
  });

  it.each([
    undefined,
    null,
    'a text',
    [],
    {},
    { sources: null },
    { sources: [{ request: 'requests.save' }] },
    { sources: { orders: null } },
    { sources: { orders: {} } },
    { sources: { orders: { request: 7 } } },
    { sources: { orders: { request: 'save' } } },
    { sources: { orders: { request: 'requests.nothing' } } },
    { sources: { orders: { request: 'requests.list' } } },
  ])('adds nothing for the document %j, whose faults the validator reports', (input) => {
    expect(codesOf(input)).toEqual([ERROR.code, WARNING.code]);
  });

  it('keeps the list of the validator when the two lists have more than 100 issues', () => {
    const sourcesOf = (count: number) => ({
      sources: Object.fromEntries(
        Array.from({ length: count }, (_, index) => [`s${index}`, { request: 'requests.save' }]),
      ),
    });

    expect(codesOf(sourcesOf(98))).toHaveLength(100);
    expect(codesOf(sourcesOf(99))).toEqual([ERROR.code, WARNING.code]);
    const cut = [ERROR, issue('TOO_MANY_ISSUES', 'error')];
    expect(codesOf(sourcesOf(1), cut)).toEqual([ERROR.code, 'TOO_MANY_ISSUES']);
  });
});
