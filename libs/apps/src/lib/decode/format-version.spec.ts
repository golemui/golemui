import { describe, expect, it } from 'vitest';
import type { AppIssue } from '../issues/app-issue';
import { newDecodeContext } from './decoders';
import { formatVersion, isKnownVersion } from './format-version';

const VERSION_PLACE = {
  pointer: '/formatVersion',
  name: 'value of "formatVersion" on the app document',
};

/** Runs the decoder of a package whose newest format version is `newestVersion`. */
function decodeVersion(
  newestVersion: number,
  input: unknown,
): { value: number | undefined; issues: AppIssue[] } {
  const context = newDecodeContext();
  const value = formatVersion(newestVersion)(input, VERSION_PLACE, context);
  return { value, issues: context.issues };
}

function unsupported(version: number, hint: string): AppIssue {
  return {
    code: 'UNSUPPORTED_FORMAT_VERSION',
    severity: 'error',
    message: `Unsupported format version ${version}. This version of @golemui/apps reads the format version 3.${hint}`,
    path: '/formatVersion',
  };
}

describe('the decoder of the format version, in a package with the newest version 3', () => {
  it('accepts the newest version', () => {
    expect(decodeVersion(3, 3)).toEqual({ value: 3, issues: [] });
  });

  it.each([1, 2])('tells the author of a document of version %d to upgrade it', (version) => {
    expect(decodeVersion(3, version)).toEqual({
      value: undefined,
      issues: [unsupported(version, ' Call upgradeAppDocument first.')],
    });
  });

  it.each([4, 10])('tells that version %d needs a newer package', (version) => {
    expect(decodeVersion(3, version)).toEqual({
      value: undefined,
      issues: [unsupported(version, ' A newer document needs a newer version of the package.')],
    });
  });

  it.each([0, -1, 2.5, 3.5])('gives no hint for %d, which is no version', (version) => {
    expect(decodeVersion(3, version)).toEqual({
      value: undefined,
      issues: [unsupported(version, '')],
    });
  });

  it.each([
    { input: '3', got: 'the string "3"' },
    { input: null, got: 'null' },
    { input: Number.NaN, got: 'the number NaN' },
    { input: Number.NEGATIVE_INFINITY, got: 'the number -Infinity' },
  ])('rejects $got, which is no finite number', ({ input, got }) => {
    expect(decodeVersion(3, input)).toEqual({
      value: undefined,
      issues: [
        {
          code: 'INVALID_TYPE',
          severity: 'error',
          message: `Invalid value of "formatVersion" on the app document: expected the number 3, got ${got}.`,
          path: '/formatVersion',
        },
      ],
    });
  });
});

describe('isKnownVersion', () => {
  it.each([1, 2, 3])('knows version %d when the newest version is 3', (version) => {
    expect(isKnownVersion(version, 3)).toBe(true);
  });

  it.each([0, -1, 4, 1.5, Number.NaN])(
    'does not know %d when the newest version is 3',
    (version) => {
      expect(isKnownVersion(version, 3)).toBe(false);
    },
  );
});
