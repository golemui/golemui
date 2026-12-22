import { type FormWidget, type InputWidget, type LayoutWidget } from '../form-widget.js';
import { instancesByUid } from '../instances/instances-by-uid.js';
import { innermostRowIndex } from '../instances/widget-instance.js';
import { type DotPath, type FormEventRow, type Uid } from '../shared.js';
import { type State } from '../store/model.js';

/**
 * A repeater input widget as the core reads it: an input with a layout template under `props.template`.
 */
export type RepeaterTemplateWidget = InputWidget<string> & {
  type: 'repeater';
  props: {
    template: LayoutWidget<string>;
  };
};

export const isRepeaterWidget = (widget: FormWidget<string>): widget is RepeaterTemplateWidget =>
  widget.type === 'repeater';

/**
 * Returns the repeater row a form event carries for a widget, or undefined when the widget is not
 * inside a repeater.
 * @param state - The state the event is dispatched from.
 * @param uid - The uid of the widget that sends the event, with its row indexes.
 * @example
 * getFormEventRow(state, 'devMenu[2][1]'); // { index: 1, indexes: [2, 1], path: 'teams.2.devs.1' }
 * getFormEventRow(state, 'save');          // undefined
 */
export function getFormEventRow(state: State, uid: Uid): FormEventRow | undefined {
  const instance = instancesByUid(state.instances).get(uid);
  if (instance === undefined || instance.rowIndexes.length === 0) {
    return undefined;
  }
  return {
    index: innermostRowIndex(instance),
    // A copy, because the widgets of a row share one list and the host gets this one.
    indexes: [...instance.rowIndexes],
    // An instance in a row always has the path of its row.
    path: instance.itemPath as DotPath,
  };
}

export function toRepeaterItemUid(uid: Uid, repeaterIndexes: readonly number[]): Uid {
  if (repeaterIndexes.length === 0) {
    throw new Error('Repeater indexes cannot be an empty array');
  }
  // converts the array `[1,2,3]` into the string `'[1][2][3]'`
  const indexes = repeaterIndexes.reduce((acc, n) => `${acc}[${n}]`, '');
  return `${uid}${indexes}` as Uid;
}
