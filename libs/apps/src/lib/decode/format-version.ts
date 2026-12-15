import type { DecodeContext, Decoder } from './decoders.js';
import { rejectType, reportIssue } from './decoders.js';

/**
 * Tells if a package knows a format version. The versions are the whole numbers from 1.
 *
 * @param version - The version of a document.
 * @param newestVersion - The newest version that the package reads.
 * @returns True for a whole number from 1 to `newestVersion`.
 */
export function isKnownVersion(version: number, newestVersion: number): boolean {
  return Number.isInteger(version) && version >= 1 && version <= newestVersion;
}

/**
 * Reports a format version that the caller cannot read.
 *
 * @param context - The state of the call.
 * @param pointer - The JSON Pointer of the version.
 * @param version - The version of the document.
 * @param newestVersion - The newest version that the package reads.
 */
export function reportUnsupportedVersion(
  context: DecodeContext,
  pointer: string,
  version: number,
  newestVersion: number,
): void {
  let hint = '';
  if (isKnownVersion(version, newestVersion)) {
    hint = ' Call upgradeAppDocument first.';
  } else if (Number.isInteger(version) && version > newestVersion) {
    hint = ' A newer document needs a newer version of the package.';
  }
  const start = `Unsupported format version ${version}.`;
  const message = `${start} This version of @golemui/apps reads the format version ${newestVersion}.${hint}`;
  reportIssue(context, 'UNSUPPORTED_FORMAT_VERSION', pointer, message);
}

/**
 * Makes the decoder of the key `formatVersion`.
 *
 * @param newestVersion - The only version that the decoder accepts.
 * @returns A decoder that accepts only `newestVersion`. For an older version, its issue says to
 *   call `upgradeAppDocument` first.
 */
export function formatVersion<Version extends number>(newestVersion: Version): Decoder<Version> {
  return (input, place, context) => {
    if (typeof input !== 'number' || !Number.isFinite(input)) {
      return rejectType(context, place, `the number ${newestVersion}`, input);
    }
    if (input === newestVersion) {
      return newestVersion;
    }
    reportUnsupportedVersion(context, place.pointer, input, newestVersion);
    return undefined;
  };
}
