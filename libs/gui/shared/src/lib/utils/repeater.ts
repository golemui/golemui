import { message } from '@golemui/gui-components/internals';

/**
 * @internal Used by framework layout components, not part of the end-user public API.
 *
 * Returns the repeater row indexes a widget uid carries, as the string to append to a template
 * uid to address the same widget inside that row. Empty when the widget is not inside a repeater.
 *
 * Layout components need it because their children arrive from the store with the row indexes
 * already applied, while the uids in their own props (a tab's `uid`, an accordion section's
 * `uid`) come from the form definition and carry none.
 *
 * Only the trailing run of `[n]` groups counts, an index elsewhere in the uid is part of the name.
 *
 * @param uid - The layout widget's own uid.
 * @returns The index suffix, for example `[0]` or `[2][1]`, or an empty string.
 * @example
 * repeaterIndexSuffix('tabs[0]'); // '[0]'
 * repeaterIndexSuffix('tabs');    // ''
 */
export function repeaterIndexSuffix(uid: string): string {
  return uid.match(/(\[\d+\])+$/)?.[0] ?? '';
}

/**
 * @internal Used by the framework repeater widgets, not part of the end-user public API.
 *
 * The `aria-label` of an Add or Remove button with no text, such as a button that shows only its
 * icon. Screen readers do not read the icon, so without it the button has no name.
 *
 * @param label - The label of the button, already translated. A boolean counts as no text, because
 * React draws nothing for it.
 * @param button - Which button it is: the Components' message with this key is the name, and
 * `configureMessages` translates it.
 * @returns The name for a label with no text. `undefined` leaves the attribute out, because the
 * text of the button is its name.
 * @example
 * repeaterButtonAriaLabel('', 'remove'); // 'Remove'
 * repeaterButtonAriaLabel('Remove line', 'remove'); // undefined
 */
export function repeaterButtonAriaLabel(
  label: unknown,
  button: 'add' | 'remove',
): string | undefined {
  const hasNoText =
    typeof label === 'boolean' || (typeof label === 'string' && label.trim() === '');
  return hasNoText ? message(button) : undefined;
}
