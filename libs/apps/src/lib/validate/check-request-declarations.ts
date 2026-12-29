import { didYouMean, MOST_REPORTED_ISSUES } from '../decode/decoders.js';
import type { PlainObject } from '../decode/describe-value.js';
import { describeValue, isPlainObject, quoteText } from '../decode/describe-value.js';
import { childPointer } from '../decode/json-pointer.js';
import type { AppRequestDeclaration } from '../format/request-declaration.js';

/** One fault in the option `requests` of a host. */
export type RequestFault = {
  /** The JSON Pointer of the fault. It starts at the option. */
  readonly path: string;
  /** The fault in plain words. It names the request. */
  readonly message: string;
};

/** The form of the value of one key, with its words for a message. */
type KeyForm = { readonly words: string; readonly accepts: (value: unknown) => boolean };

const TEXT: KeyForm = { words: 'a text', accepts: (value) => typeof value === 'string' };
const SCHEMA: KeyForm = { words: 'a JSON Schema object', accepts: isPlainObject };
const FLAG: KeyForm = { words: 'true or false', accepts: (value) => typeof value === 'boolean' };

const FORMS: { readonly [Key in keyof Required<AppRequestDeclaration>]: KeyForm } = {
  description: TEXT,
  args: SCHEMA,
  result: SCHEMA,
  readOnly: FLAG,
  userGesture: FLAG,
  invalidates: { words: 'a list of request ids', accepts: Array.isArray },
  callers: {
    words: 'a list with "user", "agent" or both',
    accepts: (value) =>
      Array.isArray(value) &&
      value.length > 0 &&
      value.every((caller) => caller === 'user' || caller === 'agent'),
  },
  run: { words: 'a function', accepts: (value) => typeof value === 'function' },
};
const KEYS = Object.keys(FORMS) as (keyof typeof FORMS)[];

/** An object of a class is a request too, because its method `run` can need the class. */
function isObject(value: unknown): value is PlainObject {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

/** Says if a value is an object such as a `Map`, which would count as a list with no request. */
function isEmptyInstance(value: object): boolean {
  return !isPlainObject(value) && Object.keys(value).length === 0;
}

/** Says if a value is an object such as a `Promise`, which would count as a request with no key. */
function isOtherObject(value: PlainObject): boolean {
  return !isPlainObject(value) && KEYS.every((key) => value[key] === undefined);
}

function faultsOfRequest(
  id: string,
  request: unknown,
  requestIds: ReadonlySet<string>,
  needsRun: boolean,
): RequestFault[] {
  const pointer = childPointer('', id);
  const words = `request ${quoteText(id)}`;
  if (
    !isObject(request) ||
    isOtherObject(request) ||
    (needsRun && typeof request['run'] !== 'function')
  ) {
    const form = needsRun ? 'an object with a function "run"' : 'an object';
    const message = `The ${words} must be ${form}, and it is ${describeValue(request)}.`;
    return [{ path: pointer, message }];
  }
  const faults: RequestFault[] = [];
  const report = (key: string, message: string) => {
    faults.push({ path: childPointer(pointer, key), message });
  };
  // An object of a class can have fields of its own.
  for (const key of isPlainObject(request) ? Object.keys(request) : []) {
    if (!Object.hasOwn(FORMS, key) && request[key] !== undefined) {
      report(key, `The ${words} has the unknown key ${quoteText(key)}.${didYouMean(key, KEYS)}`);
    }
  }
  for (const key of KEYS) {
    const value = request[key];
    if (value !== undefined && !FORMS[key].accepts(value)) {
      const form = FORMS[key].words;
      report(key, `"${key}" of the ${words} must be ${form}, and it is ${describeValue(value)}.`);
    }
  }
  const { readOnly, userGesture } = request;
  const invalidates: unknown[] = Array.isArray(request['invalidates'])
    ? request['invalidates']
    : [];
  for (const invalidated of invalidates) {
    if (typeof invalidated !== 'string' || !requestIds.has(invalidated)) {
      const name =
        typeof invalidated === 'string' ? quoteText(invalidated) : describeValue(invalidated);
      report('invalidates', `"invalidates" of the ${words} names ${name}, which is no request.`);
    }
  }
  // `readOnly` says that a source can load the request alone. Each of the two other keys says the
  // contrary, and only the host knows which one is wrong.
  if (readOnly === true && userGesture === true) {
    report(
      'userGesture',
      `The ${words} has "readOnly: true" and "userGesture: true". A source loads a request that is ` +
        '"readOnly" with no click, and "userGesture" needs a click. Remove one of the two keys.',
    );
  }
  if (readOnly === true && invalidates.length > 0) {
    report(
      'invalidates',
      `The ${words} has "readOnly: true" and "invalidates". "invalidates" says that the request ` +
        'changes data, and "readOnly" says that it changes none. Remove one of the two keys.',
    );
  }
  return faults;
}

/**
 * Checks the form of the requests that a host declares. The validator and the runtime have the same
 * rules, so one object is right or wrong for both. The function never calls `run`.
 *
 * A key with the value `undefined` counts as a missing key. A request can be an object of a class
 * with a key of a request. Then its unknown keys are no fault.
 *
 * @param requests - The option `requests` as the host wrote it.
 * @param needs - `run` is `true` for a runtime, which needs the code of each request.
 * @returns The faults in the order of the requests: at most 100, and then one with the number of
 * the others. An empty list for a right option.
 * @example
 * faultsOfRequests({ 'orders.list': { readonly: true } }, { run: false });
 * // [{ path: '/orders.list/readonly', message: 'The request "orders.list" has the unknown key
 * // "readonly". Did you mean "readOnly"?' }]
 */
export function faultsOfRequests(requests: unknown, needs: { run: boolean }): RequestFault[] {
  if (!isObject(requests) || isEmptyInstance(requests)) {
    const message = `"requests" must be a plain object, and it is ${describeValue(requests)}.`;
    return [{ path: '', message }];
  }
  const requestIds = new Set(Object.keys(requests));
  const faults = Object.entries(requests).flatMap(([id, request]) =>
    faultsOfRequest(id, request, requestIds, needs.run),
  );
  const listed = faults.slice(0, MOST_REPORTED_ISSUES);
  const moreCount = faults.length - listed.length;
  return moreCount === 0
    ? faults
    : [...listed, { path: '', message: `"requests" has more faults: ${moreCount}.` }];
}
