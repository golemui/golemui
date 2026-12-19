import { widgetOwner } from '../decode/decode-widget.js';
import { didYouMean, reportCostlyIssue } from '../decode/decoders.js';
import { quoteText } from '../decode/describe-value.js';
import { childPointer } from '../decode/json-pointer.js';
import { isStateName } from './check-names.js';
import type { PlacedWidget } from './page-body.js';
import type { Validation } from './validation.js';
import { namesForHint, splitKeyInState } from './validation.js';

/** At most this number of declared states stands in one message. */
export const MOST_LISTED_STATES = 100;

function declaredStatesSentence(validation: Validation): string {
  const { declaredStates, listedStates, surface } = validation;
  if (declaredStates.size === 0) {
    const owner = surface.kind === 'pageBody' ? 'page body' : surface.kind;
    return ` The ${owner} declares no state.`;
  }
  const names = listedStates.map(quoteText).join(', ');
  const moreCount = declaredStates.size - listedStates.length;
  const more = moreCount === 0 ? '' : `, and ${moreCount} more`;
  return ` Declared states: ${names}${more}.`;
}

function checkUsedState(
  state: string,
  pointer: string,
  usage: string,
  validation: Validation,
): void {
  if (validation.declaredStates.has(state)) {
    return;
  }
  reportCostlyIssue(validation.context, 'UNKNOWN_STATE', pointer, () => {
    const declared = declaredStatesSentence(validation);
    const hint = didYouMean(state, namesForHint(validation.declaredStates).filter(isStateName));
    return `Unknown state ${quoteText(state)} in ${usage}.${declared}${hint}`;
  });
}

function checkStatesOfKeys(
  keys: readonly string[],
  objectPointer: string,
  owner: string,
  validation: Validation,
): void {
  for (const key of keys) {
    const { state } = splitKeyInState(key);
    if (state !== undefined) {
      const usage = `the key ${quoteText(key)} on ${owner}`;
      checkUsedState(state, childPointer(objectPointer, key), usage, validation);
    }
  }
}

function checkListedStates(
  states: readonly string[],
  listPointer: string,
  usage: string,
  validation: Validation,
): void {
  states.forEach((state, index) => {
    checkUsedState(state, childPointer(listPointer, index), usage, validation);
  });
}

/**
 * Checks that the page body declares each state that a widget names: in the state suffix of a
 * key of the widget, of its props or of its events, and in `include.in` and `exclude.from`.
 *
 * @param placed - The widget and its place.
 * @param validation - The state of the call.
 */
export function checkStatesOfWidget(placed: PlacedWidget, validation: Validation): void {
  const { widget, pointer } = placed;
  const owner = widgetOwner(widget, widget.kind);
  checkStatesOfKeys(Object.keys(widget), pointer, owner, validation);
  const { include, exclude, props, on } = widget;
  if (include !== undefined && 'in' in include) {
    const listPointer = childPointer(childPointer(pointer, 'include'), 'in');
    checkListedStates(include.in, listPointer, `"include.in" on ${owner}`, validation);
  }
  if (exclude !== undefined && 'from' in exclude) {
    const listPointer = childPointer(childPointer(pointer, 'exclude'), 'from');
    checkListedStates(exclude.from, listPointer, `"exclude.from" on ${owner}`, validation);
  }
  if (props !== undefined) {
    const propsPointer = childPointer(pointer, 'props');
    checkStatesOfKeys(Object.keys(props), propsPointer, `the props of ${owner}`, validation);
  }
  if (on !== undefined) {
    const eventsPointer = childPointer(pointer, 'on');
    checkStatesOfKeys(Object.keys(on), eventsPointer, `the events of ${owner}`, validation);
  }
}
