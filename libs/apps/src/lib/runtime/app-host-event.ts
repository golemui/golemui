import type { FormEventRow } from '@golemui/core';
import type { JsonObject } from '../format/json-value.js';
import type { DialogReference, PageReference } from '../format/references.js';

/**
 * An event for the host: a widget sent it, or a step with the effect `emit`.
 *
 * @example
 * // A click on the button "Remove" in the second row of the repeater `lines`.
 * const event: AppHostEvent = {
 *   name: 'lineRemoved',
 *   data: { lines: [{ product: 'pen' }, { product: 'ink' }] },
 *   widget: { uid: 'remove', type: 'button' },
 *   row: { index: 1, indexes: [1], path: 'lines.1' },
 * };
 */
export type AppHostEvent = {
  /** The name of the host event. */
  name: string;
  /** The `payload` of a step with the effect `emit`. */
  payload?: unknown;
  /**
   * The data of the page or dialog at the moment of the event. The value of an input for a
   * password, a one-time code, a card number or a card code is `'[redacted]'`. `getData()` and
   * `onSubmit` give the value itself.
   */
  data: JsonObject;
  /**
   * What the widget sends with the event. Each widget type has its own form. The event of an input
   * with a secret value has no detail. Another widget can have a secret value in its detail, when
   * an expression of the page writes the value into a prop of this widget.
   */
  detail?: unknown;
  /** The page of the event. One page body has no such key. */
  page?: PageReference;
  /** The dialog of the event. */
  dialog?: DialogReference;
  /** The widget that sent the event. */
  widget?: {
    /**
     * The name of the widget: its `uid`, or the `path` of an input with no `uid`. Each other widget
     * with no `uid` has a name that the runtime gave it, such as `button_1`.
     */
    uid: string;
    type: string;
    /** The path of an input, with the index of each row, such as `lines.1.product`. */
    path?: string;
  };
  /** The row of the repeater around the widget. */
  row?: FormEventRow;
};
