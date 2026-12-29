import type { JsonObject } from '../format/json-value.js';
import type { AppRequestDeclaration } from '../format/request-declaration.js';

/** What a request of the host knows about its call. */
export type AppRequestContext = {
  /** `agent` for a load that a change of an agent caused, until the next action of the user. */
  caller: 'user' | 'agent';
  /** `true` when a click or a submit of the user started the request. */
  userGesture: boolean;
  /** It is aborted when nobody needs the answer any more. */
  signal: AbortSignal;
};

/**
 * A request of the host: the code that a document names as `requests.<id>`, and what the host says
 * about it.
 *
 * @example
 * const requests: { [id: string]: AppRequest } = {
 *   'customers.get': {
 *     readOnly: true,
 *     args: { type: 'object', properties: { id: { type: 'string' } }, required: ['id'] },
 *     run: ({ id }, { signal }) => api.get(`/customers/${id}`, { signal }),
 *   },
 *   'customers.update': {
 *     invalidates: ['customers.get'],
 *     run: (args, { signal }) => api.put('/customers', args, { signal }),
 *   },
 * };
 */
export type AppRequest = Omit<AppRequestDeclaration, 'run'> & {
  /**
   * Does the work and gives the answer, or a promise of it. The answer is JSON or `undefined`, and
   * the app gets a copy. A rejection with `message`, `fields` or `code` gives these three values to
   * the app and nothing else. The app has no time limit for it, see `AbortSignal.timeout`.
   */
  run(args: JsonObject, context: AppRequestContext): unknown;
};

/**
 * A function of the host, which an expression calls as `$fn.<name>(...)`. It gives its result at
 * once. A function that gives a promise throws an error. The second form also declares its args, so
 * the validator checks each call.
 *
 * A function only computes its result. It must not call the runtime, because it runs while the page
 * is computed. A value that it writes with `updateData` can be lost.
 *
 * @example
 * const functions: { [name: string]: AppFunction } = {
 *   today: () => new Date().toISOString().slice(0, 10),
 *   format: {
 *     args: [{ name: 'value', schema: { type: 'number' } }],
 *     run: (value: number) => value.toFixed(2),
 *   },
 * };
 */
export type AppFunction =
  | ((...args: any[]) => unknown)
  | {
      run(...args: any[]): unknown;
      /** What the function gives, for the author of a document. */
      description?: string;
      /** The args in the order of a call, each with its JSON Schema. */
      args?: readonly { name: string; schema: object; optional?: boolean }[];
    };
