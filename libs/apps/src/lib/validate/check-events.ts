import type { AppCatalogEntry } from '../catalog/app-catalog.js';
import { widgetOwner } from '../decode/decode-widget.js';
import { didYouMean, reportCostlyIssue, reportIssue } from '../decode/decoders.js';
import { quoteText } from '../decode/describe-value.js';
import { childPointer } from '../decode/json-pointer.js';
import type { PlacedWidget } from './page-body.js';
import type { Validation } from './validation.js';
import { didYouMeanKey, splitKeyInState } from './validation.js';

/** A widget sends `load` with no action of the user. So a host event must list it to handle it. */
const LOAD_EVENT = 'load';

/** One written key of `on` with its parts, for the issues about it. */
type WrittenEvent = {
  /** The name of the widget event, with no state suffix. */
  event: string;
  /** The value of the key: the name of a host event. */
  hostEvent: string;
  /** The JSON Pointer of the key. */
  pointer: string;
  /** The words for the widget in a message. */
  owner: string;
};

function checkHostEvent(written: WrittenEvent, validation: Validation): void {
  const { context, hostEvents } = validation;
  const { event, hostEvent, pointer, owner } = written;
  const eventWords = `the event ${quoteText(event)} of ${owner}`;
  if (hostEvents === undefined) {
    // With no list of the host, the validator cannot check a name.
    if (event === LOAD_EVENT) {
      const message =
        `The event "load" of ${owner} needs a host event that lists "load", and the host ` +
        'gave no list of its events.';
      reportIssue(context, 'HOST_EVENT_NOT_ALLOWED', pointer, message);
    }
    return;
  }
  if (!Object.hasOwn(hostEvents, hostEvent)) {
    reportCostlyIssue(context, 'UNKNOWN_HOST_EVENT', pointer, () => {
      const names = Object.keys(hostEvents);
      const declared =
        names.length === 0 ? ' The host has no events.' : ` Host events: ${names.join(', ')}.`;
      const hint = didYouMean(hostEvent, names);
      return `Unknown host event ${quoteText(hostEvent)} in ${eventWords}.${declared}${hint}`;
    });
    return;
  }
  const handledEvents = hostEvents[hostEvent].events;
  const start = `The host event ${quoteText(hostEvent)} cannot handle ${eventWords}.`;
  if (handledEvents === undefined) {
    if (event === LOAD_EVENT) {
      const message = `${start} Only a host event that lists "load" can handle it.`;
      reportIssue(context, 'HOST_EVENT_NOT_ALLOWED', pointer, message);
    }
    return;
  }
  if (!handledEvents.includes(event)) {
    reportCostlyIssue(context, 'HOST_EVENT_NOT_ALLOWED', pointer, () => {
      const handled =
        handledEvents.length === 0
          ? 'It handles no widget event.'
          : `It handles only: ${handledEvents.join(', ')}.`;
      return `${start} ${handled}`;
    });
  }
}

/**
 * Checks the keys of `on` of a widget: the event before a state suffix is an event of the widget
 * type, and the host event of the value can handle it.
 *
 * @param placed - The widget and its place.
 * @param entry - The catalog entry of the type of the widget. With `undefined`, the function
 * checks only the host events.
 * @param validation - The state of the call.
 */
export function checkEvents(
  placed: PlacedWidget,
  entry: AppCatalogEntry | undefined,
  validation: Validation,
): void {
  const { widget, pointer } = placed;
  const { on } = widget;
  if (on === undefined) {
    return;
  }
  const owner = widgetOwner(widget, widget.kind);
  const eventsPointer = childPointer(pointer, 'on');
  for (const key of Object.keys(on)) {
    const { name: event } = splitKeyInState(key);
    const keyPointer = childPointer(eventsPointer, key);
    if (entry !== undefined && !entry.events.includes(event)) {
      reportCostlyIssue(validation.context, 'UNKNOWN_EVENT', keyPointer, () => {
        const type = quoteText(widget.type);
        const sent =
          entry.events.length === 0
            ? `The widget type ${type} sends no event.`
            : `Events of the widget type ${type}: ${entry.events.join(', ')}.`;
        const hint = didYouMeanKey(key, entry.events);
        return `Unknown event ${quoteText(event)} on ${owner}. ${sent}${hint}`;
      });
      continue;
    }
    checkHostEvent({ event, hostEvent: on[key], pointer: keyPointer, owner }, validation);
  }
}
