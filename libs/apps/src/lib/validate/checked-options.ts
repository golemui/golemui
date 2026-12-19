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
import { describeValue, isPlainObject } from '../decode/describe-value.js';
import { childPointer } from '../decode/json-pointer.js';
import type { AppIssue } from '../issues/app-issue.js';
import type { CompiledPatterns } from './check-shape.js';
import { decodeCatalog, decodeEventName } from './decode-catalog.js';
import type { HostEvents, ValidatorTypes } from './validation.js';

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

/** The requests of the host. Each one can have a JSON Schema for its args. */
export type DeclaredRequests = { readonly [id: string]: { readonly args?: PlainObject } };

/** The options that the validator of a page body and the validator of a document share. */
export type CheckedOptions = {
  checkedCatalog: CheckedCatalog;
  /** `undefined` when the host limits no widget type. */
  allowedWidgets: readonly string[] | undefined;
  /** `undefined` when the host gave no list of its events. */
  hostEvents: HostEvents | undefined;
  /** `undefined` when the host gave no list of its validator types. */
  validators: ValidatorTypes | undefined;
};

/** The options of both functions, as a caller wrote them. */
type WrittenOptions = {
  catalog?: unknown;
  allowedWidgets?: unknown;
  hostEvents?: unknown;
  validators?: unknown;
  requests?: unknown;
};

const FINDER = 'check of the options';
const OPTIONS_OWNER = 'the options';
const ALLOWED_WIDGETS_PLACE: Place = { pointer: '', name: 'option "allowedWidgets"' };
const HOST_EVENTS_PLACE: Place = { pointer: '', name: 'option "hostEvents"' };
const VALIDATORS_PLACE: Place = { pointer: '', name: 'option "validators"' };
const REQUESTS_PLACE: Place = { pointer: '', name: 'option "requests"' };
/** The keys of the options that both functions take. */
const SHARED_OPTIONS = ['catalog', 'allowedWidgets', 'hostEvents', 'validators'];

// The key is the catalog object of the host, so a catalog that the host drops is not kept.
const checkedCatalogs = new WeakMap<object, CheckedCatalog>();

const acceptEachValue: Decoder<unknown> = (input) => input;

const decodeAllowedWidgets = arrayOf('allowed widget type', decodeString);

const decodeHostEvents = mapOf(
  'host event',
  strictObject<{ events?: string[] }>({
    expected: 'an object',
    owner: 'a host event',
    shape: { events: optional(arrayOf('widget event', decodeEventName)) },
  }),
);

const decodeValidators = mapOf(
  'validator type',
  strictObject<{ rules?: string[] }>({
    expected: 'an object',
    owner: 'a validator type',
    shape: { rules: optional(arrayOf('rule', decodeString)) },
  }),
);

/** The function keeps the schema of the host as it is, and reads it when it checks args. */
const decodeArgsSchema: Decoder<PlainObject> = (input, place, context) => {
  return isPlainObject(input) ? input : rejectType(context, place, 'a JSON Schema object', input);
};

const decodeRequests = mapOf(
  'request',
  strictObject<{ args?: PlainObject }>({
    expected: 'an object',
    owner: 'a request',
    shape: { args: optional(decodeArgsSchema) },
  }),
);

function faultOf(subject: string, functionName: string, issues: readonly AppIssue[]): TypeError {
  const faults = issues.map((issue) => `- at "${issue.path}": ${issue.message}`);
  return new TypeError(`Invalid ${subject} of ${functionName}.\n${faults.join('\n')}`);
}

function faultOfOption(
  option: string,
  functionName: string,
  issues: readonly AppIssue[],
): TypeError {
  return faultOf(`option "${option}"`, functionName, issues);
}

/**
 * Checks that the options are an object with no key beside the allowed ones. So a typing
 * mistake in the name of an option gets a message.
 *
 * @param options - The options of the call.
 * @param allowedKeys - The keys that the function takes.
 * @param functionName - The name of the function, for the message.
 * @throws A `TypeError` when the options are no object, or one that lists each unknown key.
 */
function checkKeysOfOptions(
  options: unknown,
  allowedKeys: readonly string[],
  functionName: string,
): void {
  const context = newDecodeContext();
  if (typeof options !== 'object' || options === null || Array.isArray(options)) {
    rejectType(context, ROOT_PLACE, 'an object', options);
  } else {
    const shape = Object.fromEntries(allowedKeys.map((key) => [key, optional(acceptEachValue)]));
    const rules = { shape } as ObjectRules<PlainObject>;
    // An object of a class is also accepted: only the keys that `Object.keys` lists are read.
    decodeKeys(options as PlainObject, ROOT_PLACE, context, OPTIONS_OWNER, rules);
  }
  if (context.issueCount > 0) {
    throw faultOf('options', functionName, reportedIssues(context, FINDER));
  }
}

/**
 * Checks the catalog of the host at its first use, and gives the checked copy at each later use
 * of the same object.
 *
 * @param catalog - The option `catalog`.
 * @param functionName - The name of the function, for the message.
 * @returns The checked catalog.
 * @throws A `TypeError` that lists the faults of the catalog with their JSON Pointers.
 */
function checkedCatalogOf(catalog: unknown, functionName: string): CheckedCatalog {
  if (typeof catalog !== 'object' || catalog === null) {
    throw faultOfOption('catalog', functionName, decodeCatalog(catalog).issues);
  }
  const knownCatalog = checkedCatalogs.get(catalog);
  if (knownCatalog !== undefined) {
    return knownCatalog;
  }
  const result = decodeCatalog(catalog);
  if (!result.ok) {
    throw faultOfOption('catalog', functionName, result.issues);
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
 * @param functionName - The name of the function, for the message.
 * @returns The types, each one time, or `undefined` when the host gave no list.
 * @throws A `TypeError` that lists the faults of the option.
 */
function checkedAllowedWidgets(
  allowedWidgets: unknown,
  checkedCatalog: CheckedCatalog,
  functionName: string,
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
    throw faultOfOption('allowedWidgets', functionName, reportedIssues(context, FINDER));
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
 * @param functionName - The name of the function, for the message.
 * @returns A copy of the host events, or `undefined` when the host gave none.
 * @throws A `TypeError` that lists the faults of the option.
 */
function checkedHostEvents(
  hostEvents: unknown,
  checkedCatalog: CheckedCatalog,
  functionName: string,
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
    throw faultOfOption('hostEvents', functionName, reportedIssues(context, FINDER));
  }
  return events;
}

/** Checks an option that is an object with one object for each name, and gives its copy. */
function checkedMap<Entry>(
  option: unknown,
  place: Place,
  decodeMap: Decoder<{ [name: string]: Entry }>,
  optionName: string,
  functionName: string,
): { [name: string]: Entry } | undefined {
  if (option === undefined) {
    return undefined;
  }
  const context = newDecodeContext();
  const entries = decodeMap(option, place, context);
  if (entries === undefined || context.issueCount > 0) {
    throw faultOfOption(optionName, functionName, reportedIssues(context, FINDER));
  }
  return entries;
}

/**
 * Checks the options that the validator of a page body and the validator of a document share:
 * the keys of the options, then `catalog`, `allowedWidgets`, `hostEvents` and `validators`.
 *
 * @param options - The options of the call.
 * @param otherKeys - The keys that the function takes beside the shared ones.
 * @param functionName - The name of the function, for the message.
 * @returns The checked options.
 * @throws A `TypeError` that lists the faults of the first option with a fault.
 * @example
 * const checkedOptions = checkedOptionsOf(options, ['requests'], 'validateAppDocument');
 */
export function checkedOptionsOf(
  options: unknown,
  otherKeys: readonly string[],
  functionName: string,
): CheckedOptions {
  checkKeysOfOptions(options, [...SHARED_OPTIONS, ...otherKeys], functionName);
  const written = options as WrittenOptions;
  const checkedCatalog = checkedCatalogOf(written.catalog, functionName);
  return {
    checkedCatalog,
    allowedWidgets: checkedAllowedWidgets(written.allowedWidgets, checkedCatalog, functionName),
    hostEvents: checkedHostEvents(written.hostEvents, checkedCatalog, functionName),
    validators: checkedMap(
      written.validators,
      VALIDATORS_PLACE,
      decodeValidators,
      'validators',
      functionName,
    ),
  };
}

/**
 * Checks the option `requests`: an object with one object for each request of the host. The
 * key `args` of a request is a JSON Schema object, which the function does not copy.
 *
 * @param requests - The option.
 * @param functionName - The name of the function, for the message.
 * @returns A copy of the requests, or `undefined` when the host gave none.
 * @throws A `TypeError` that lists the faults of the option.
 */
export function checkedRequests(
  requests: unknown,
  functionName: string,
): DeclaredRequests | undefined {
  return checkedMap(requests, REQUESTS_PLACE, decodeRequests, 'requests', functionName);
}
