import type { JsonValue } from '../format/json-value.js';

/**
 * One of the six operations of JSON Patch (RFC 6902).
 *
 * `path` and `from` are JSON Pointers (RFC 6901) into the document, with the ids of its pages,
 * sources and handlers as they are: `/pages/customer/title`. In a list, the last part is a position
 * such as `0`. In the `path` of an `add`, a `move` and a `copy` it can also be `-`, the end of the
 * list.
 *
 * - `add` writes a new key, or puts an item into a list. The parent exists already. A key that
 *   exists is refused, except a page with an empty `body`: the value replaces that page.
 * - `replace` writes a new value at a place that exists. The order of the keys counts: of two
 *   active states, the one that is declared later wins.
 * - `remove` removes a place that exists.
 * - `move` removes the value at `from` and adds it at `path`, with the rule of `add` for a key that
 *   exists. With the same `from` and `path` it changes nothing. In one list, `path` counts the
 *   positions after the removal.
 * - `copy` adds a separate copy of the value at `from`, with the same rule.
 * - `test` compares the value at `path`, and refuses the batch for another value. The order of the
 *   keys does not count.
 *
 * A `value` is JSON, so none of its keys holds `undefined`. It has at most 98 levels of nesting:
 * the list of operations and the operation are the other two of the 100 levels.
 *
 * @example
 * const operation: AppPatchOperation = {
 *   op: 'add',
 *   path: '/sources/orders',
 *   value: { request: 'requests.orders.list', auto: true },
 * };
 */
export type AppPatchOperation =
  | { op: 'add'; path: string; value: JsonValue }
  | { op: 'replace'; path: string; value: JsonValue }
  | { op: 'remove'; path: string }
  | { op: 'move'; from: string; path: string }
  | { op: 'copy'; from: string; path: string }
  | { op: 'test'; path: string; value: JsonValue };

/** One operation of a batch that changes an app document. */
export type AppOperation = AppPatchOperation;
