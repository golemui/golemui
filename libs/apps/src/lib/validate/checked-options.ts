import type { AppCatalog } from '../catalog/app-catalog.js';
import type { Place } from '../decode/decoders.js';
import {
  arrayOf,
  decodeString,
  didYouMean,
  mapOf,
  newDecodeContext,
  optional,
  reportedIssues,
  reportWrongValue,
  strictObject,
} from '../decode/decoders.js';
import { describeValue } from '../decode/describe-value.js';
import { childPointer } from '../decode/json-pointer.js';
import type { AppIssue } from '../issues/app-issue.js';
import type { CompiledPatterns } from './check-shape.js';
import { decodeCatalog } from './decode-catalog.js';
import type { HostEvents } from './validation.js';

/** A catalog that passed its check, with what the validator keeps for it between two calls. */
export type CheckedCatalog = {
  /** A copy of the catalog of the host. */
  catalog: AppCatalog;
  /** The widget types of the catalog. */
  types: readonly string[];
  /** The compiled `pattern` texts of the shapes that a call has used. */
  patterns: CompiledPatterns;
};

const FINDER = 'check of the options';
const ALLOWED_WIDGETS_PLACE: Place = { pointer: '', name: 'option "allowedWidgets"' };
const HOST_EVENTS_PLACE: Place = { pointer: '', name: 'option "hostEvents"' };

// The key is the catalog object of the host, so a catalog that the host drops is not kept.
const checkedCatalogs = new WeakMap<object, CheckedCatalog>();

const decodeAllowedWidgets = arrayOf('allowed widget type', decodeString);

const decodeHostEvents = mapOf(
  'host event',
  strictObject<{ events?: string[] }>({
    expected: 'an object',
    owner: 'a host event',
    shape: { events: optional(arrayOf('widget event', decodeString)) },
  }),
);

function faultOfOption(option: string, issues: readonly AppIssue[]): TypeError {
  const faults = issues.map((issue) => `- at "${issue.path}": ${issue.message}`);
  return new TypeError(`Invalid option "${option}" of validatePageBody.\n${faults.join('\n')}`);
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
  const checkedCatalog: CheckedCatalog = {
    catalog: result.value,
    types: Object.keys(result.value),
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

/**
 * Checks the option `hostEvents`: an object with one object for each host event.
 *
 * @param hostEvents - The option.
 * @returns A copy of the host events, or `undefined` when the host gave none.
 * @throws A `TypeError` that lists the faults of the option.
 */
export function checkedHostEvents(hostEvents: unknown): HostEvents | undefined {
  if (hostEvents === undefined) {
    return undefined;
  }
  const context = newDecodeContext();
  const events = decodeHostEvents(hostEvents, HOST_EVENTS_PLACE, context);
  if (events === undefined) {
    throw faultOfOption('hostEvents', reportedIssues(context, FINDER));
  }
  return events;
}
