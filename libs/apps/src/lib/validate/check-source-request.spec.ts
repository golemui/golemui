import { describe, expect, it, vi } from 'vitest';
import { applyOperations } from '../operations/apply-operations.js';
import { type Json, newDocument, OPTIONS } from '../operations/operations.spec.utils.js';
import { validateAppDocument } from './validate-app-document.js';

/** The requests of the example document. One source uses `customers.list`, one `customers.get`. */
const requestsWith = (changes: Json): Json => ({
  'customers.list': {},
  'customers.get': {},
  'customers.update': {},
  ...changes,
});

/** Gives the places and the messages of the issues of the example document. */
function issuesWith(requests: Json): { path: string; message: string }[] {
  const { issues } = validateAppDocument(newDocument(), { ...OPTIONS, requests });
  expect(issues.filter(({ code }) => code !== 'REQUEST_NOT_READ_ONLY')).toEqual([]);
  expect(issues.filter(({ severity }) => severity !== 'error')).toEqual([]);
  return issues.map(({ path, message }) => ({ path, message }));
}

const LIST = '/sources/customers/request';
const GET = '/sources/customer/request';

describe('the request of a source, for a list with no key `readOnly` and no key `run`', () => {
  it.each([
    ['no other key', {}],
    ['an empty list `invalidates`', { invalidates: [] }],
    ['`userGesture: false`', { userGesture: false }],
    ['`readOnly: undefined`', { readOnly: undefined, run: undefined }],
    ['the keys that say nothing about it', { args: {}, result: {}, callers: ['agent'] }],
  ])('can have %s', (_name, request) => {
    expect(issuesWith(requestsWith({ 'customers.list': request }))).toEqual([]);
  });

  it('cannot have `userGesture: true`', () => {
    expect(issuesWith(requestsWith({ 'customers.list': { userGesture: true } }))).toEqual([
      {
        path: LIST,
        message:
          'The source "customers" uses the request "customers.list", which has "userGesture: ' +
          'true". A source loads with no action of the user, so it can never start this request. ' +
          'A source can use: "customers.get", "customers.update".',
      },
    ]);
  });

  it('cannot have a request in `invalidates`', () => {
    const requests = requestsWith({ 'customers.list': { invalidates: ['customers.get'] } });

    expect(issuesWith(requests)).toEqual([
      {
        path: LIST,
        message:
          'The source "customers" uses the request "customers.list", which changes data, because ' +
          'it has "invalidates". A source loads with no action of the user, so its request must ' +
          'change nothing. A source can use: "customers.get", "customers.update".',
      },
    ]);
  });
});

describe('the request of a source, for the list of a running app', () => {
  const run = vi.fn(() => {
    throw new Error('The validator called the code of the host.');
  });

  it.each([
    ['`readOnly: true` at another request', { 'customers.get': { readOnly: true } }],
    [
      '`run` at another request',
      { 'customers.get': { readOnly: true }, 'customers.update': { run } },
    ],
  ])('needs `readOnly: true`, with %s', (_name, requests) => {
    expect(issuesWith(requestsWith(requests))).toEqual([
      {
        path: LIST,
        message:
          'The source "customers" uses the request "customers.list", which has no "readOnly: ' +
          'true". A source loads with no action of the user, so its request must change nothing. ' +
          'A source can use: "customers.get".',
      },
    ]);
    expect(run).not.toHaveBeenCalled();
  });

  it.each([{ 'customers.update': { run } }, { 'customers.update': { readOnly: false } }])(
    'needs it at each source, for %j',
    (requests) => {
      const issues = issuesWith(requestsWith(requests));

      expect(issues.map(({ path }) => path)).toEqual([LIST, GET]);
      expect(issues[0].message).toContain(' The host has no request that a source can use.');
    },
  );

  it('accepts `readOnly: true`, also beside a request that changes data', () => {
    const requests = requestsWith({
      'customers.list': { readOnly: true, run },
      'customers.get': { readOnly: true, run },
      'customers.update': { userGesture: true, invalidates: ['customers.list'], run },
    });

    expect(issuesWith(requests)).toEqual([]);
    expect(applyOperations(newDocument(), [], { ...OPTIONS, requests }).ok).toBe(true);
    expect(run).not.toHaveBeenCalled();
  });

  it('is checked for a source that a batch adds', () => {
    const requests = requestsWith({
      'customers.list': { readOnly: true },
      'customers.get': { readOnly: true },
    });
    const value = { request: 'requests.customers.update' };
    const batch = [{ op: 'add', path: '/sources/touch', value }];

    expect(applyOperations(newDocument(), batch, { ...OPTIONS, requests })).toMatchObject({
      ok: false,
      issues: [{ code: 'REQUEST_NOT_READ_ONLY', operation: 0, path: '/sources/touch/request' }],
    });
  });

  it('gives one issue for a request that the host does not have', () => {
    const { issues } = validateAppDocument(newDocument(), {
      ...OPTIONS,
      requests: { 'customers.get': { readOnly: true }, 'customers.update': {} },
    });

    expect(issues.map(({ code, path }) => `${code} ${path}`)).toEqual([`UNKNOWN_REQUEST ${LIST}`]);
  });

  it('names no request that only an agent can start, because a page loads for the user', () => {
    const requests = requestsWith({
      'customers.get': { readOnly: true, callers: ['user', 'agent'] },
      'customers.update': { readOnly: true, callers: ['agent'] },
    });

    expect(issuesWith(requests)[0].message).toMatch(/ A source can use: "customers\.get"\.$/);
  });

  it('lists at most 20 requests that a source can use', () => {
    const readOnly = Array.from({ length: 21 }, (_item, index) => [
      `list${index}`,
      { readOnly: true },
    ]);
    const requests = requestsWith({ ...Object.fromEntries(readOnly) });

    expect(issuesWith(requests)[0].message).toMatch(
      / A source can use: "list0", .*"list19", and 1 more\.$/,
    );
  });
});
