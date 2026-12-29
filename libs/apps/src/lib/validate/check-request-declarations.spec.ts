import { describe, expect, it, vi } from 'vitest';
import type { AppRequestDeclaration } from '../format/request-declaration.js';
import { faultsOfRequests } from './check-request-declarations.js';

const ARGS = { type: 'object', properties: { id: { type: 'string' } } };
const RESULT = { type: 'object', properties: { name: { type: 'string' } } };

/** A request with every key that can stand beside `readOnly: true`, and one with the other keys. */
function requestsWithEachKey(run: () => unknown): { [id: string]: AppRequestDeclaration } {
  return {
    'customers.get': {
      description: 'One customer.',
      args: ARGS,
      result: RESULT,
      readOnly: true,
      callers: ['user', 'agent'],
      run,
    },
    'customers.update': {
      readOnly: false,
      userGesture: true,
      invalidates: ['customers.get'],
      run,
    },
  };
}

/** Checks one request `a` beside a right request `b`, for the validator and for the runtime. */
function faultsOf(request: unknown): { path: string; message: string }[][] {
  const run = () => undefined;
  const withRun =
    typeof request === 'object' && request !== null && !Array.isArray(request)
      ? { run, ...request }
      : request;
  return [
    faultsOfRequests({ a: request, b: {} }, { run: false }),
    faultsOfRequests({ a: withRun, b: { run } }, { run: true }),
  ];
}

describe('the check of the requests that a host declares', () => {
  it('accepts each key, and never calls `run`', () => {
    const run = vi.fn(() => {
      throw new Error('The check called the code of the host.');
    });
    const requests = requestsWithEachKey(run);
    const keys = Object.values(requests).flatMap((request) => Object.keys(request));

    // This list has each key of the type, so the case above does not miss a new one.
    const allKeys: Required<{ [Key in keyof AppRequestDeclaration]: true }> = {
      description: true,
      args: true,
      result: true,
      readOnly: true,
      userGesture: true,
      invalidates: true,
      callers: true,
      run: true,
    };
    expect(new Set(keys)).toEqual(new Set(Object.keys(allKeys)));
    expect(faultsOfRequests(requests, { run: false })).toEqual([]);
    expect(faultsOfRequests(requests, { run: true })).toEqual([]);
    expect(run).not.toHaveBeenCalled();
  });

  it('accepts no request, and a key with the value `undefined`', () => {
    expect(faultsOfRequests({}, { run: true })).toEqual([]);
    expect(faultsOf({ args: undefined, readonly: undefined })).toEqual([[], []]);
  });

  it('needs `run` only for a runtime', () => {
    expect(faultsOfRequests({ a: {} }, { run: false })).toEqual([]);
    expect(faultsOfRequests({ a: {} }, { run: true })).toEqual([
      {
        path: '/a',
        message: 'The request "a" must be an object with a function "run", and it is an object.',
      },
    ]);
  });

  it.each([
    [undefined, 'nothing'],
    [null, 'null'],
    [[], 'an array of 0 items'],
    ['a', 'the string "a"'],
    // Its entries are no keys, so it would count as a list with no request.
    [new Map([['a', {}]]), 'an object of the class "Map"'],
  ])('refuses the requests %j', (requests, words) => {
    const fault = { path: '', message: `"requests" must be a plain object, and it is ${words}.` };

    expect(faultsOfRequests(requests, { run: false })).toEqual([fault]);
    expect(faultsOfRequests(requests, { run: true })).toEqual([fault]);
  });

  it.each([
    [null, 'null'],
    [true, 'the boolean true'],
    [[], 'an array of 0 items'],
    [() => undefined, 'a function'],
  ])('refuses the request %j', (request, words) => {
    expect(faultsOf(request)).toEqual([
      [{ path: '/a', message: `The request "a" must be an object, and it is ${words}.` }],
      [
        {
          path: '/a',
          message: `The request "a" must be an object with a function "run", and it is ${words}.`,
        },
      ],
    ]);
  });

  it.each<[string, unknown, string]>([
    ['description', 3, 'a text, and it is the number 3'],
    ['args', ['id'], 'a JSON Schema object, and it is an array of 1 item'],
    ['args', true, 'a JSON Schema object, and it is the boolean true'],
    ['result', [], 'a JSON Schema object, and it is an array of 0 items'],
    ['result', null, 'a JSON Schema object, and it is null'],
    ['readOnly', 'yes', 'true or false, and it is the string "yes"'],
    ['userGesture', 1, 'true or false, and it is the number 1'],
    ['invalidates', 'b', 'a list of request ids, and it is the string "b"'],
    ['callers', 'user', 'a list with "user", "agent" or both, and it is the string "user"'],
    ['callers', [], 'a list with "user", "agent" or both, and it is an array of 0 items'],
    ['callers', ['bot'], 'a list with "user", "agent" or both, and it is an array of 1 item'],
  ])('refuses the key "%s" with the value %j', (key, value, words) => {
    const fault = { path: `/a/${key}`, message: `"${key}" of the request "a" must be ${words}.` };

    expect(faultsOf({ [key]: value })).toEqual([[fault], [fault]]);
  });

  it('refuses a `run` that is no function', () => {
    expect(faultsOfRequests({ a: { run: 1 } }, { run: false })).toEqual([
      {
        path: '/a/run',
        message: '"run" of the request "a" must be a function, and it is the number 1.',
      },
    ]);
  });

  it('refuses an unknown key, and names the key that is near', () => {
    const fault = {
      path: '/a/readonly',
      message: 'The request "a" has the unknown key "readonly". Did you mean "readOnly"?',
    };

    expect(faultsOf({ readonly: true })).toEqual([[fault], [fault]]);
    expect(faultsOf(JSON.parse('{ "__proto__": {}, "toString": 1 }'))[0]).toEqual([
      { path: '/a/__proto__', message: 'The request "a" has the unknown key "__proto__".' },
      { path: '/a/toString', message: 'The request "a" has the unknown key "toString".' },
    ]);
  });

  it('refuses an id in `invalidates` that is no request', () => {
    const messages = ['"c"', 'the number 7'].map(
      (name) => `"invalidates" of the request "a" names ${name}, which is no request.`,
    );
    const faults = messages.map((message) => ({ path: '/a/invalidates', message }));

    expect(faultsOf({ invalidates: ['b', 'c', 7] })).toEqual([faults, faults]);
  });

  it('refuses `userGesture: true` beside `readOnly: true`, because a source loads with no click', () => {
    const fault = {
      path: '/a/userGesture',
      message:
        'The request "a" has "readOnly: true" and "userGesture: true". A source loads a request ' +
        'that is "readOnly" with no click, and "userGesture" needs a click. Remove one of the two ' +
        'keys.',
    };

    expect(faultsOf({ readOnly: true, userGesture: true })).toEqual([[fault], [fault]]);
    expect(faultsOf({ readOnly: true, userGesture: false })).toEqual([[], []]);
    expect(faultsOf({ readOnly: false, userGesture: true })).toEqual([[], []]);
  });

  it('refuses a request in `invalidates` beside `readOnly: true`, and accepts an empty list', () => {
    const fault = {
      path: '/a/invalidates',
      message:
        'The request "a" has "readOnly: true" and "invalidates". "invalidates" says that the ' +
        'request changes data, and "readOnly" says that it changes none. Remove one of the two keys.',
    };

    expect(faultsOf({ readOnly: true, invalidates: ['b'] })).toEqual([[fault], [fault]]);
    expect(faultsOf({ readOnly: true, invalidates: [] })).toEqual([[], []]);
  });

  it('gives each fault of each request, and quotes the id of the request', () => {
    const id = 'x" y\n- z';
    const faults = faultsOfRequests(
      { [id]: { readOnly: 1, args: 2 }, b: { result: 3 } },
      { run: false },
    );

    expect(faults.map(({ path }) => path)).toEqual([`/${id}/args`, `/${id}/readOnly`, '/b/result']);
    expect(faults[0].message).toBe(
      '"args" of the request "x\\" y\\n- z" must be a JSON Schema object, and it is the number 2.',
    );
  });

  it('accepts a list that is an object of a class, when it has a request', () => {
    class Requests {
      a = { readOnly: true, run: () => undefined };
    }

    expect(faultsOfRequests(new Requests(), { run: true })).toEqual([]);
    expect(faultsOfRequests({}, { run: true })).toEqual([]);
  });

  it.each([
    ['Promise', Promise.resolve({ readOnly: true })],
    ['Map', new Map([['readOnly', true]])],
    ['Date', new Date(0)],
  ])('refuses an object of the class "%s", which has no key of a request', (className, request) => {
    expect(faultsOfRequests({ a: request, b: {} }, { run: false })).toEqual([
      {
        path: '/a',
        message: `The request "a" must be an object, and it is an object of the class "${className}".`,
      },
    ]);
  });

  it('gives at most 100 faults, and the number of the others', () => {
    const requests = Object.fromEntries(
      Array.from({ length: 103 }, (_item, index) => [`list${index}`, { readonly: true }]),
    );
    const faults = faultsOfRequests(requests, { run: false });

    expect(faults).toHaveLength(101);
    expect(faults[99].path).toBe('/list99/readonly');
    expect(faults[100]).toEqual({ path: '', message: '"requests" has more faults: 3.' });
    delete requests['list0'];
    delete requests['list1'];
    delete requests['list2'];
    expect(faultsOfRequests(requests, { run: false })).toHaveLength(100);
  });

  it('accepts an object of a class with fields of its own, and checks its known keys', () => {
    class ListOrders {
      readonly readOnly: unknown;
      readonly answer = 'orders';
      constructor(readOnly: unknown) {
        this.readOnly = readOnly;
      }
      run() {
        return this.answer;
      }
    }

    expect(faultsOfRequests({ a: new ListOrders(true) }, { run: true })).toEqual([]);
    expect(faultsOfRequests({ a: new ListOrders(true) }, { run: false })).toEqual([]);
    expect(faultsOfRequests({ a: new ListOrders('yes') }, { run: true })).toHaveLength(1);
  });
});
