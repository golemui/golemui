/**
 * What a host says about one of its requests. Each function of the package takes this form: the
 * validator, `applyOperations` and the runtime. So a host writes one object for all of them. Every
 * key is optional here, and only the runtime needs `run`.
 *
 * @example
 * const requests: { [id: string]: AppRequestDeclaration } = {
 *   'customers.get': {
 *     description: 'One customer. It fails with the code "NOT_FOUND" for an unknown id.',
 *     readOnly: true,
 *     args: { type: 'object', properties: { id: { type: 'string' } }, required: ['id'] },
 *     result: {
 *       type: 'object',
 *       properties: { id: { type: 'string' }, name: { type: 'string' } },
 *     },
 *   },
 *   'customers.update': { invalidates: ['customers.get'] },
 * };
 */
export type AppRequestDeclaration = {
  /**
   * What the request does, for the author of a document. Say in which cases it fails, if a failure
   * has messages for the fields of a form, and which arg has a secret value. No function checks a
   * document with this text.
   */
  description?: string;
  /**
   * The JSON Schema of the args. It can be the input schema of a tool or of an operation that the
   * host already has. The validator checks the args that a document writes out, and the runtime
   * checks the computed args before it calls `run`. Both check `type`, `enum`, `properties`,
   * `required`, `items`, `additionalProperties`, and `nullable` of OpenAPI 3.0. They check no other
   * keyword, such as `pattern` or `maxLength`, so `run` checks them. An arg can come from the
   * address of the browser or from an agent. An input with no value gives `null`, so its schema
   * needs `nullable: true`.
   *
   * An arg is a key of `properties` or a name in `required`, unless `additionalProperties` is
   * `true` or a schema, or another keyword can declare more args, such as `allOf`. With no `args`,
   * a request can get every arg.
   */
  args?: object;
  /**
   * The JSON Schema of the value that `run` returns. **`properties` lists all keys of an object, at
   * each depth.** An expression that reads another key of the answer is an error of the document.
   * Write `"additionalProperties": true` when you do not know all keys.
   *
   * The validator reads it for `$sources.<id>.data.<key>` and for `$results.<id>.<key>`. It decides
   * nothing below a `$ref` and below another keyword that it does not read, such as `allOf`, so
   * resolve each `$ref` before. With no `result`, it checks no key of the answer. The runtime does
   * not compare an answer with this schema.
   *
   * It describes the answer before the `pick` of a source.
   *
   * @example
   * // `$sources.orders.data.rows[0].total` passes. `$sources.orders.data.rows[0].sum` and
   * // `$sources.orders.data.map(...)` are errors.
   * const result = {
   *   type: 'object',
   *   properties: {
   *     rows: {
   *       type: 'array',
   *       items: {
   *         type: 'object',
   *         properties: { id: { type: 'string' }, total: { type: 'number' } },
   *       },
   *     },
   *   },
   * };
   */
  result?: object;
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
  /**
   * Who can cause a call of the request. The default is `['user']`, so a step of an agent reaches
   * only a request that the host opened for it. The app loads the sources of a page for the user.
   * After an allowed request of an agent, a source loads again with the caller `agent`, also when
   * its request has no `agent` here.
   */
  callers?: readonly ('user' | 'agent')[];
  /** The code of the request. Only the runtime calls it. */
  run?: (...args: never[]) => unknown;
};
