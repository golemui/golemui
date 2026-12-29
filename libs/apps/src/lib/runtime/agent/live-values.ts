import { withinPlaces } from '@golemui/core/internals';
import { quoteText, valueOfKey } from '../../decode/describe-value.js';
import { childPointer } from '../../decode/json-pointer.js';
import type { AppDocument } from '../../format/app-document.js';
import type { JsonObject, JsonValue } from '../../format/json-value.js';
import type { AppStateReference } from '../../format/references.js';
import { valueOfPart } from '../../operations/walk-value.js';
import type { AppRuntimeOperationIssue } from '../app-runtime-operation.js';
import type { AppLiveValue } from '../app-runtime-options.js';
import type { CheckedAppOptions } from '../checked-runtime-options.js';
import { withValueAt } from '../handlers/effects/set-effect.js';
import { isSameJson } from '../handlers/same-json.js';
import { idOfReference } from '../state/app-scope.js';
import type { LiveWrite } from './decode-batch.js';
import type { NewDocument } from './new-document.js';

/** The live values after a batch, or why an operation cannot write one. */
export type NewLiveValues =
  | {
      readonly ok: true;
      /** The live values. The object of before when nothing changed. */
      readonly app: JsonObject;
      /** Each written place one time, with its value before the batch and after it. */
      readonly liveValues: AppLiveValue[];
      /** The warnings. */
      readonly issues: AppRuntimeOperationIssue[];
    }
  | { readonly ok: false; readonly issues: AppRuntimeOperationIssue[] };

const keysOf = (path: AppStateReference) => idOfReference(path).split('.');

/**
 * Reads a live value.
 *
 * @param app - The live values.
 * @param path - For example `app.filter`.
 * @returns `undefined` for a place that has no value.
 */
function liveValueAt(app: JsonObject, path: AppStateReference): JsonValue | undefined {
  return keysOf(path).reduce<unknown>(valueOfPart, app) as JsonValue | undefined;
}

/** Each key of the document keeps its live value. A new key gets its first value. */
function appOfDocument(live: JsonObject, { app: first = {} }: AppDocument): JsonObject {
  const keys = Object.keys(first);
  const isSame =
    keys.length === Object.keys(live).length && keys.every((key) => Object.hasOwn(live, key));
  return isSame
    ? live
    : Object.fromEntries(
        keys.map((key) => [key, Object.hasOwn(live, key) ? live[key] : first[key]]),
      );
}

/** Makes the issue of one operation that writes a live value. */
function issueOfWrite(
  { operation }: LiveWrite,
  key: 'path' | 'value',
  code: AppRuntimeOperationIssue['code'],
  message: string,
): AppRuntimeOperationIssue {
  const path = childPointer(childPointer('', operation), key);
  return { code, severity: 'error', message, path, pathIn: 'operations', operation };
}

function isTooLarge(value: JsonValue, valuePlaces: number): boolean {
  try {
    withinPlaces(value, valuePlaces);
    return false;
  } catch {
    return true;
  }
}

function faultOfWrite(
  write: LiveWrite,
  { app = {} }: AppDocument,
  { agentWritable, limits }: Pick<CheckedAppOptions, 'agentWritable' | 'limits'>,
): AppRuntimeOperationIssue | undefined {
  const [key] = keysOf(write.path);
  if (!Object.hasOwn(app, key)) {
    const message = `The document after the batch has no key ${quoteText(key)} of "app".`;
    return issueOfWrite(write, 'path', 'UNKNOWN_APP_KEY', message);
  }
  if (!agentWritable.has(key)) {
    const message =
      `An agent cannot write the key ${quoteText(key)} of "app", because the option ` +
      '"agentWritable" of the host does not have it.';
    return issueOfWrite(write, 'path', 'APP_KEY_NOT_WRITABLE', message);
  }
  if (isTooLarge(write.value, limits.valuePlaces)) {
    return issueOfWrite(write, 'value', 'VALUE_TOO_LARGE', 'The value is too large.');
  }
  return undefined;
}

/** Warns about each first value that changed while the app goes on with another live value. */
function warningsOf(
  live: JsonObject,
  before: AppDocument,
  { document, operationOf }: Extract<NewDocument, { ok: true }>,
  writtenKeys: ReadonlySet<string>,
): AppRuntimeOperationIssue[] {
  const oldFirst = before.app ?? {};
  return Object.entries(document.app ?? {})
    .filter(
      ([key, first]) =>
        Object.hasOwn(live, key) &&
        !writtenKeys.has(key) &&
        !isSameJson(valueOfKey(oldFirst, key), first) &&
        !isSameJson(live[key], first),
    )
    .map(([key]) => {
      const operation = operationOf(key);
      return {
        code: 'LIVE_VALUE_KEPT',
        severity: 'warning',
        message:
          `The first value of the key ${quoteText(key)} of "app" changed, and the running app ` +
          'keeps its live value. The operation "setApp" writes the live value.',
        path: childPointer('/app', key),
        pathIn: 'document',
        ...(operation === undefined ? {} : { operation }),
      };
    });
}

/**
 * Computes the live values of `app` after a batch. The live values that the app has now stay, and
 * then the operations `setApp` write in their order.
 *
 * @param live - The live values now.
 * @param before - The document of the running app.
 * @param after - The document after the operations of the batch.
 * @param writes - The operations `setApp`.
 * @param options - The keys that an agent can write, and the largest size of one value.
 * @returns The new live values with each written place, or the first fault of each operation.
 */
export function newLiveValuesOf(
  live: JsonObject,
  before: AppDocument,
  after: Extract<NewDocument, { ok: true }>,
  writes: readonly LiveWrite[],
  options: Pick<CheckedAppOptions, 'agentWritable' | 'limits'>,
): NewLiveValues {
  const faults = writes.flatMap((write) => faultOfWrite(write, after.document, options) ?? []);
  if (faults.length > 0) {
    return { ok: false, issues: faults };
  }
  let app = appOfDocument(live, after.document);
  for (const write of writes) {
    const next = withValueAt(app, keysOf(write.path), write.value) as JsonObject | undefined;
    if (next === undefined) {
      const message = `The app has no place for a value at ${quoteText(write.path)}.`;
      return { ok: false, issues: [issueOfWrite(write, 'path', 'UNKNOWN_PATH', message)] };
    }
    app = next;
  }
  const liveValues = [...new Set(writes.map(({ path }) => path))].flatMap(
    (path): AppLiveValue[] => {
      const [oldValue, value] = [liveValueAt(live, path), liveValueAt(app, path)];
      // A later operation can remove this place with a new value around it. That one has an entry.
      return value === undefined
        ? []
        : [{ path, ...(oldValue === undefined ? {} : { before: oldValue }), value }];
    },
  );
  const writtenKeys = new Set(writes.map(({ path }) => keysOf(path)[0]));
  return { ok: true, app, liveValues, issues: warningsOf(live, before, after, writtenKeys) };
}
