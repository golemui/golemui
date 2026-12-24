import type {
  AppActionWidget,
  AppDisplayWidget,
  AppInputWidget,
  AppPropValue,
  AppWidget,
  AppWidgetBase,
} from '../format/app-widget.js';
import type { JsonValue } from '../format/json-value.js';
import type { DialogReference, PageReference } from '../format/references.js';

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

/**
 * The page or the dialog of a widget. An operation on a widget and the entry of a widget in the
 * changes have exactly one of the two keys.
 */
export type SurfaceOfWidget =
  | { page: PageReference; dialog?: never }
  | { dialog: DialogReference; page?: never };

/**
 * The widget of an `upsertWidget`. A layout can leave out `children`: an existing layout then keeps
 * the widgets inside it. A new layout needs the key. A display, an action and a layout need a
 * `uid`. The type does not check it, so that it accepts each `AppWidget`.
 */
export type AppWidgetToWrite =
  | AppInputWidget
  | AppActionWidget
  | AppDisplayWidget
  | (AppWidgetBase & { kind: 'layout'; children?: AppWidget[] });

/**
 * An operation on one widget of a page or of a dialog. It finds that widget by its name, never by a
 * position in a list.
 * The name of a widget is its `uid`, and the name of an input with no `uid` is its `path`.
 *
 * - `upsertWidget` puts a widget into the page. A new widget goes after the widget `after`, before
 *   the widget `before`, to the end of the layout `parent`, or to the end of the body. With
 *   `parent` and a sibling, the sibling is a child of `parent`. When the page has a widget with
 *   the name, the operation replaces that widget at its place, or it moves it to the position that
 *   it names.
 *   Each key that the operation does not send is removed, with two exceptions: an existing layout
 *   keeps its `children`, and an existing repeater keeps the `template` in its `props`.
 *   An input with a new, a changed or a missing `uid` is a new widget, and so is an input with no
 *   `uid` and another `path`. The old one stays.
 * - `removeWidget` removes a widget with everything inside it.
 * - `setProps` writes the given props and keeps the other ones. `null` removes a prop that
 *   the widget has. It writes no other key of the widget, such as `label`.
 *
 * Each display, action and layout widget that an operation brings has a `uid`.
 *
 * @example
 * const operation: AppWidgetOperation = {
 *   op: 'upsertWidget',
 *   page: 'pages.customer',
 *   widget: { kind: 'input', type: 'textinput', path: 'vat', label: 'Company VAT' },
 *   after: 'name',
 * };
 */
export type AppWidgetOperation = SurfaceOfWidget &
  (
    | {
        op: 'upsertWidget';
        widget: AppWidgetToWrite;
        parent?: string;
        after?: string;
        before?: never;
      }
    | {
        op: 'upsertWidget';
        widget: AppWidgetToWrite;
        parent?: string;
        before?: string;
        after?: never;
      }
    | { op: 'removeWidget'; uid: string }
    | { op: 'setProps'; uid: string; props: { [name: string]: AppPropValue | null } }
  );

/** One operation of a batch that changes an app document. */
export type AppOperation = AppPatchOperation | AppWidgetOperation;
