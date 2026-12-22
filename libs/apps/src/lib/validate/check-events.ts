import type { AppCatalogEntry } from '../catalog/app-catalog.js';
import { widgetOwner } from '../decode/decode-widget.js';
import {
  didYouMean,
  reportCostlyIssue,
  reportIssue,
  reportWrongValue,
  TEMPLATE_HINT,
} from '../decode/decoders.js';
import { describeValue, LONGEST_QUOTED_TEXT, quoteText } from '../decode/describe-value.js';
import { childPointer } from '../decode/json-pointer.js';
import { isId } from './check-ids.js';
import { checkReference } from './check-references.js';
import type { PlacedWidget } from './page-body.js';
import type { DocumentScope, Validation } from './validation.js';
import { addSurfaceOfHandler, didYouMeanKey, splitKeyInState } from './validation.js';

/** A widget sends `load` with no action of the user. So a host event must list it to handle it. */
export const LOAD_EVENT = 'load';
/** In a document, a value of `on` with this start names a handler. */
const HANDLER_REFERENCE_START = 'handlers.';

/** One written key of `on` with its parts, for the issues about it. */
type WrittenEvent = {
  /** The written key, such as `click.busy`. */
  key: string;
  /** The name of the widget event, with no state suffix. */
  event: string;
  /** The value of the key: the name of a host event, or a reference to a handler. */
  hostEvent: string;
  /** The JSON Pointer of the key. */
  pointer: string;
  /** The words for the widget in a message. */
  owner: string;
};

/** The words for a value of `on` in a message about its form. */
function valueWordsOf({ key, owner }: WrittenEvent): string {
  return `value of ${quoteText(key)} on the events of ${owner}`;
}

function checkHostEvent(written: WrittenEvent, validation: Validation): void {
  const { context, document, hostEvents } = validation;
  const { event, hostEvent, pointer, owner } = written;
  const eventWords = `the event ${quoteText(event)} of ${owner}`;
  if (hostEvent.includes('{{')) {
    const place = { pointer, name: valueWordsOf(written) };
    const expected =
      document === undefined
        ? 'the name of a host event'
        : 'the name of a host event or a reference such as "handlers.<id>"';
    const got = describeValue(hostEvent);
    reportWrongValue(context, 'INVALID_VALUE', place, expected, got, TEMPLATE_HINT);
    return;
  }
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
      // Another issue refuses a handler whose id has a wrong form.
      const isHandlerId = isId(hostEvent) && document?.handlers.ids?.has(hostEvent) === true;
      const canRunHandler = isHandlerId && event !== LOAD_EVENT;
      const hint =
        canRunHandler && hostEvent.length <= LONGEST_QUOTED_TEXT
          ? ` Write ${JSON.stringify(`${HANDLER_REFERENCE_START}${hostEvent}`)}.`
          : didYouMean(hostEvent, names);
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

function checkHandler(
  written: WrittenEvent,
  document: DocumentScope,
  validation: Validation,
): void {
  const { event, hostEvent: reference, pointer, owner } = written;
  if (event === LOAD_EVENT) {
    const message =
      `A handler cannot handle the event "load" of ${owner}. A widget sends "load" with no ` +
      'action of the user. Only a host event that lists "load" can handle it.';
    reportIssue(validation.context, 'HANDLER_NOT_ALLOWED', pointer, message);
    return;
  }
  const use = {
    reference,
    pointer,
    valueWords: valueWordsOf(written),
    usage: `the event ${quoteText(event)} of ${owner}`,
  };
  const handlerId = checkReference(use, document.handlers, validation.context);
  if (handlerId !== undefined) {
    addSurfaceOfHandler(document, handlerId, validation.surface);
  }
}

/**
 * Checks the keys of `on` of a widget: the event before a state suffix is an event of the widget
 * type, and the host event of the value can handle it. In a document, a value that starts with
 * `handlers.` names a handler of the document.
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
  const { context, document, surface } = validation;
  const issueCountAtStart = context.issueCount;
  const owner = widgetOwner(widget, widget.kind);
  const eventsPointer = childPointer(pointer, 'on');
  for (const key of Object.keys(on)) {
    const { name: event } = splitKeyInState(key);
    const keyPointer = childPointer(eventsPointer, key);
    if (entry !== undefined && !entry.events.includes(event)) {
      reportCostlyIssue(context, 'UNKNOWN_EVENT', keyPointer, () => {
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
    const written = { key, event, hostEvent: on[key], pointer: keyPointer, owner };
    if (document !== undefined && written.hostEvent.startsWith(HANDLER_REFERENCE_START)) {
      checkHandler(written, document, validation);
    } else {
      checkHostEvent(written, validation);
    }
  }
  const hasFault = context.issueCount > issueCountAtStart;
  if (hasFault && document !== undefined && surface.kind === 'dialog') {
    document.hasWrongEventOfDialog = true;
  }
}
