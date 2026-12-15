import { newDecodeContext, rejectType, reportMissingKey, ROOT_PLACE } from '../decode/decoders.js';
import type { PlainObject } from '../decode/describe-value.js';
import { isPlainObject, valueOfKey } from '../decode/describe-value.js';
import { isKnownVersion, reportUnsupportedVersion } from '../decode/format-version.js';
import { childPointer } from '../decode/json-pointer.js';
import type { AppResult } from '../issues/app-issue.js';

const VERSION_KEY = 'formatVersion';
const DOCUMENT_OWNER = 'the app document';

/**
 * Turns a document of one format version into a document of the next version.
 *
 * A step returns a new object and does not change its input. It leaves a part that it does not
 * know as it is, because the document is not checked before the upgrade.
 */
export type UpgradeStep = (document: PlainObject) => PlainObject;

/**
 * The steps between the format versions, in order. The step at index 0 turns version 1 into
 * version 2. The list is empty because 1 is the only format version.
 */
export const appUpgradeSteps: readonly UpgradeStep[] = [];

/**
 * Brings a document to the newest format version of a list of steps.
 *
 * @param json - The document, as `JSON.parse` returns it.
 * @param steps - The steps between the versions. The newest version is their count plus 1.
 * @returns The document of the newest version, or the issue of its format version.
 */
export function upgradeWithSteps(json: unknown, steps: readonly UpgradeStep[]): AppResult<unknown> {
  const context = newDecodeContext();
  const newestVersion = steps.length + 1;
  if (!isPlainObject(json)) {
    rejectType(context, ROOT_PLACE, 'an app document object', json);
    return { ok: false, issues: context.issues };
  }
  const version = valueOfKey(json, VERSION_KEY);
  const versionPlace = {
    pointer: childPointer(ROOT_PLACE.pointer, VERSION_KEY),
    name: `value of "${VERSION_KEY}" on ${DOCUMENT_OWNER}`,
  };
  if (version === undefined) {
    reportMissingKey(context, ROOT_PLACE.pointer, VERSION_KEY, DOCUMENT_OWNER);
    return { ok: false, issues: context.issues };
  }
  if (typeof version !== 'number' || !Number.isFinite(version)) {
    rejectType(context, versionPlace, 'a number', version);
    return { ok: false, issues: context.issues };
  }
  if (!isKnownVersion(version, newestVersion)) {
    reportUnsupportedVersion(context, versionPlace.pointer, version, newestVersion);
    return { ok: false, issues: context.issues };
  }
  let document = json;
  for (let stepVersion = version; stepVersion < newestVersion; stepVersion += 1) {
    document = { ...steps[stepVersion - 1](document), [VERSION_KEY]: stepVersion + 1 };
  }
  return { ok: true, value: document, issues: [] };
}

/**
 * Brings an app document of an older format version to the newest version.
 *
 * Call it before `decodeAppDocument` for a document that can be old. The function reads only
 * the key `formatVersion`. It does not check the rest of the document. A document of the
 * newest version comes back as the same object.
 *
 * @param json - The document, as `JSON.parse` returns it.
 * @returns The document of the newest version with `ok: true`. With `ok: false`, the issue
 * says why the format version cannot be read.
 * @example
 * const upgraded = upgradeAppDocument(JSON.parse(text));
 * const result = upgraded.ok ? decodeAppDocument(upgraded.value) : upgraded;
 */
export function upgradeAppDocument(json: unknown): AppResult<unknown> {
  return upgradeWithSteps(json, appUpgradeSteps);
}
