import type { JsonObject } from '../format/json-value.js';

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
 * A request of the host: the code that a document names as `requests.<id>`.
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
export type AppRequest = {
  /**
   * Does the work and gives the answer, or a promise of it. The answer is JSON or `undefined`, and
   * the app gets a copy. A rejection with `message`, `fields` or `code` gives these three values to
   * the app and nothing else. The app has no time limit for it, see `AbortSignal.timeout`.
   */
  run(args: JsonObject, context: AppRequestContext): unknown;
  /**
   * The JSON Schema of the args. The app checks `type`, `enum`, `properties`, `required`, `items`,
   * `additionalProperties` and `nullable` before it calls `run`. It checks no other keyword, such
   * as `pattern` or `maxLength`, so `run` checks them. An arg can come from the address of the
   * browser or from an agent. An input with no value gives `null`, so its schema needs
   * `nullable: true`.
   */
  args?: object;
  /**
   * Who can cause a call of the request. The default is `['user']`, so a step of an agent reaches
   * only a request that the host opened for it. The app loads the sources of a page for the user.
   * After an allowed request of an agent, a source loads again with the caller `agent`, also when
   * its request has no `agent` here.
   */
  callers?: readonly ('user' | 'agent')[];
  /**
   * `true` says that the request changes nothing. Only such a request can load a source, because a
   * source loads with no action of the user. Do not write it at a request that changes data.
   */
  readOnly?: boolean;
  /**
   * `true` allows the request only after a click or a submit. It cannot stand beside
   * `readOnly: true`, because a source loads with no click.
   */
  userGesture?: boolean;
  /**
   * The ids of the requests whose data this one makes out of date. After a success, the sources of
   * these requests load again when they have `auto: true` or give a `draft` its values. Another
   * source needs a step `reload`. The key cannot stand beside `readOnly: true`.
   */
  invalidates?: readonly string[];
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
      /** The args in the order of a call, each with its JSON Schema. */
      args?: readonly { name: string; schema: object; optional?: boolean }[];
    };
