import type { AppCatalog } from '../catalog/app-catalog.js';
import type { DecodeContext, Decoder, ObjectRules, Place } from '../decode/decoders.js';
import {
  arrayOf,
  decodeKeys,
  decodeString,
  didYouMean,
  mapOf,
  newDecodeContext,
  optional,
  rejectType,
  reportedIssues,
  reportWrongValue,
  ROOT_PLACE,
  strictObject,
} from '../decode/decoders.js';
import type { PlainObject } from '../decode/describe-value.js';
import { describeValue } from '../decode/describe-value.js';
import { childPointer } from '../decode/json-pointer.js';
import type { AppIssue } from '../issues/app-issue.js';
import type { CompiledPatterns } from './check-shape.js';
import { decodeCatalog, decodeEventName } from './decode-catalog.js';
import type { HostEvents } from './validation.js';

/** A catalog that passed its check, with what the validator keeps for it between two calls. */
export type CheckedCatalog = {
  /** A copy of the catalog of the host. */
  catalog: AppCatalog;
  /** The widget types of the catalog. */
  types: readonly string[];
  /** The names of the events of all entries, each one time. */
  events: readonly string[];
  /** The compiled `pattern` texts of the shapes that a call has used. */
  patterns: CompiledPatterns;
};

/** The keys that the options can have. The check of the keys accepts every value. */
type OptionKeys = { catalog?: unknown; allowedWidgets?: unknown; hostEvents?: unknown };

const FINDER = 'check of the options';
const OPTIONS_OWNER = 'the options';
const ALLOWED_WIDGETS_PLACE: Place = { pointer: '', name: 'option "allowedWidgets"' };
const HOST_EVENTS_PLACE: Place = { pointer: '', name: 'option "hostEvents"' };

// The key is the catalog object of the host, so a catalog that the host drops is not kept.
const checkedCatalogs = new WeakMap<object, CheckedCatalog>();

const acceptEachValue: Decoder<unknown> = (input) => input;

const optionRules: ObjectRules<OptionKeys> = {
  shape: {
    catalog: optional(acceptEachValue),
    allowedWidgets: optional(acceptEachValue),
    hostEvents: optional(acceptEachValue),
  },
};

const decodeAllowedWidgets = arrayOf('allowed widget type', decodeString);

const decodeHostEvents = mapOf(
  'host event',
  strictObject<{ events?: string[] }>({
    expected: 'an object',
    owner: 'a host event',
    shape: { events: optional(arrayOf('widget event', decodeEventName)) },
  }),
);

function faultOf(subject: string, issues: readonly AppIssue[]): TypeError {
  const faults = issues.map((issue) => `- at "${issue.path}": ${issue.message}`);
  return new TypeError(`Invalid ${subject} of validatePageBody.\n${faults.join('\n')}`);
}

function faultOfOption(option: string, issues: readonly AppIssue[]): TypeError {
  return faultOf(`option "${option}"`, issues);
}

/**
 * Checks that the options are an object with no key beside `catalog`, `allowedWidgets` and
 * `hostEvents`. So a typing mistake in the name of an option gets a message.
 *
 * @param options - The options of the call.
 * @throws A `TypeError` when the options are no object, or one that lists each unknown key.
 */
export function checkKeysOfOptions(options: unknown): void {
  const context = newDecodeContext();
  if (typeof options !== 'object' || options === null || Array.isArray(options)) {
    rejectType(context, ROOT_PLACE, 'an object', options);
  } else {
    // An object of a class is also accepted: only the keys that `Object.keys` lists are read.
    decodeKeys(options as PlainObject, ROOT_PLACE, context, OPTIONS_OWNER, optionRules);
  }
  if (context.issueCount > 0) {
    throw faultOf('options', reportedIssues(context, FINDER));
  }
}

/**
 * Checks the catalog of the host at its first use, and gives the checked copy at each later use
 * of the same object.
 *
 * @param catalog - The option `catalog`.
 * @returns The checked catalog.
 * @throws A `TypeError` that lists the faults of the catalog with their JSON Pointers.
 */
export function checkedCatalogOf(catalog: unknown): CheckedCatalog {
  if (typeof catalog !== 'object' || catalog === null) {
    throw faultOfOption('catalog', decodeCatalog(catalog).issues);
  }
  const knownCatalog = checkedCatalogs.get(catalog);
  if (knownCatalog !== undefined) {
    return knownCatalog;
  }
  const result = decodeCatalog(catalog);
  if (!result.ok) {
    throw faultOfOption('catalog', result.issues);
  }
  const entries = Object.values(result.value);
  const checkedCatalog: CheckedCatalog = {
    catalog: result.value,
    types: Object.keys(result.value),
    events: [...new Set(entries.flatMap((entry) => entry.events))],
    patterns: new Map(),
  };
  checkedCatalogs.set(catalog, checkedCatalog);
  return checkedCatalog;
}

/**
 * Checks the option `allowedWidgets`: a list of widget types of the catalog.
 *
 * @param allowedWidgets - The option.
 * @param checkedCatalog - The checked catalog of the call.
 * @returns The types, each one time, or `undefined` when the host gave no list.
 * @throws A `TypeError` that lists the faults of the option.
 */
export function checkedAllowedWidgets(
  allowedWidgets: unknown,
  checkedCatalog: CheckedCatalog,
): readonly string[] | undefined {
  if (allowedWidgets === undefined) {
    return undefined;
  }
  const context = newDecodeContext();
  const types = decodeAllowedWidgets(allowedWidgets, ALLOWED_WIDGETS_PLACE, context);
  (types ?? []).forEach((type, index) => {
    if (!Object.hasOwn(checkedCatalog.catalog, type)) {
      const place = {
        pointer: childPointer(ALLOWED_WIDGETS_PLACE.pointer, index),
        name: `allowed widget type at index ${index}`,
      };
      const hint = didYouMean(type, checkedCatalog.types);
      const got = describeValue(type);
      reportWrongValue(context, 'INVALID_VALUE', place, 'a widget type of the catalog', got, hint);
    }
  });
  if (types === undefined || context.issueCount > 0) {
    throw faultOfOption('allowedWidgets', reportedIssues(context, FINDER));
  }
  return [...new Set(types)];
}

/** Reports each item of a list `events` that is the event of no entry of the catalog. */
function reportEventsOfNoEntry(
  hostEvents: HostEvents,
  checkedCatalog: CheckedCatalog,
  context: DecodeContext,
): void {
  for (const [hostEvent, { events: handledEvents }] of Object.entries(hostEvents)) {
    const hostEventPointer = childPointer(HOST_EVENTS_PLACE.pointer, hostEvent);
    const listPointer = childPointer(hostEventPointer, 'events');
    (handledEvents ?? []).forEach((event, index) => {
      if (checkedCatalog.events.includes(event)) {
        return;
      }
      const place = {
        pointer: childPointer(listPointer, index),
        name: `widget event at index ${index}`,
      };
      const hint = didYouMean(event, checkedCatalog.events);
      const got = describeValue(event);
      reportWrongValue(context, 'INVALID_VALUE', place, 'an event of a catalog entry', got, hint);
    });
  }
}

/**
 * Checks the option `hostEvents`: an object with one object for each host event. An item of a
 * list `events` is the name of an event of a catalog entry, with no state suffix.
 *
 * @param hostEvents - The option.
 * @param checkedCatalog - The checked catalog of the call.
 * @returns A copy of the host events, or `undefined` when the host gave none.
 * @throws A `TypeError` that lists the faults of the option.
 */
export function checkedHostEvents(
  hostEvents: unknown,
  checkedCatalog: CheckedCatalog,
): HostEvents | undefined {
  if (hostEvents === undefined) {
    return undefined;
  }
  const context = newDecodeContext();
  const events = decodeHostEvents(hostEvents, HOST_EVENTS_PLACE, context);
  if (events !== undefined) {
    reportEventsOfNoEntry(events, checkedCatalog, context);
  }
  if (events === undefined || context.issueCount > 0) {
    throw faultOfOption('hostEvents', reportedIssues(context, FINDER));
  }
  return events;
}
