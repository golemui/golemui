import { describe, expect, it } from 'vitest';
import { decodeAppDocument } from '../decode/decode-app-document';
import { readValidDocuments } from '../fixtures/fixtures.spec.utils';
import { appFormatVersion } from '../format/app-document';
import type { AppIssue, AppIssueCode } from '../issues/app-issue';
import type { UpgradeStep } from './upgrade-app-document';
import { appUpgradeSteps, upgradeAppDocument, upgradeWithSteps } from './upgrade-app-document';

function error(code: AppIssueCode, path: string, message: string): AppIssue {
  return { code, severity: 'error', message, path };
}

/** A step that writes its name into the list `ran` of the document. */
function namedStep(name: string): UpgradeStep {
  return (document) => {
    const ranBefore = Array.isArray(document['ran']) ? document['ran'] : [];
    return { ...document, ran: [...ranBefore, name] };
  };
}

/** Two steps, so the newest format version is 3. */
const twoSteps = [namedStep('1 to 2'), namedStep('2 to 3')];

describe('upgradeAppDocument', () => {
  it('has one step for each format version before the newest', () => {
    expect(appUpgradeSteps.length + 1).toBe(appFormatVersion);
  });

  it.each(readValidDocuments())(
    'gives the fixture $name back as the same object',
    ({ document }) => {
      const result = upgradeAppDocument(document);

      expect(result).toStrictEqual({ ok: true, value: document, issues: [] });
      expect(result.ok && result.value === document).toBe(true);
    },
  );

  it('gives a value that the decoder accepts', () => {
    const upgraded = upgradeAppDocument({
      formatVersion: 1,
      start: 'pages.home',
      pages: { home: { path: '/', body: [] } },
    });

    expect(upgraded.ok && decodeAppDocument(upgraded.value).ok).toBe(true);
  });

  it('does not check the other keys of the document', () => {
    const document = { formatVersion: 1, pages: 'none', color: 'red' };

    expect(upgradeAppDocument(document)).toStrictEqual({ ok: true, value: document, issues: [] });
  });

  it.each([
    { title: 'null', json: null, got: 'null' },
    { title: 'an array', json: [], got: 'an array of 0 items' },
    {
      title: 'a JSON text',
      json: '{"formatVersion":1}',
      got: 'the string "{\\"formatVersion\\":1}"',
    },
  ])('rejects $title', ({ json, got }) => {
    expect(upgradeAppDocument(json)).toStrictEqual({
      ok: false,
      issues: [error('INVALID_TYPE', '', `Expected an app document object, got ${got}.`)],
    });
  });

  it('rejects a document with no format version', () => {
    expect(upgradeAppDocument({ start: 'pages.home' })).toStrictEqual({
      ok: false,
      issues: [
        error(
          'MISSING_KEY',
          '/formatVersion',
          'Missing required key "formatVersion" on the app document.',
        ),
      ],
    });
  });

  it.each([
    {
      keyKind: 'that the document inherits',
      document: Object.create(Object.assign(Object.create(null), { formatVersion: 1 })),
    },
    {
      keyKind: 'that is an own key and not enumerable',
      document: Object.defineProperty({}, 'formatVersion', { value: 1, enumerable: false }),
    },
  ])('counts a format version $keyKind as absent', ({ document }) => {
    expect(upgradeAppDocument(document)).toStrictEqual({
      ok: false,
      issues: [
        error(
          'MISSING_KEY',
          '/formatVersion',
          'Missing required key "formatVersion" on the app document.',
        ),
      ],
    });
  });

  it.each([
    { version: '1', got: 'the string "1"' },
    { version: Number.NaN, got: 'the number NaN' },
    { version: null, got: 'null' },
  ])('rejects the format version $got', ({ version, got }) => {
    expect(upgradeAppDocument({ formatVersion: version })).toStrictEqual({
      ok: false,
      issues: [
        error(
          'INVALID_TYPE',
          '/formatVersion',
          `Invalid value of "formatVersion" on the app document: expected a number, got ${got}.`,
        ),
      ],
    });
  });

  it('rejects a format version that is newer than the package', () => {
    expect(upgradeAppDocument({ formatVersion: 2 })).toStrictEqual({
      ok: false,
      issues: [
        error(
          'UNSUPPORTED_FORMAT_VERSION',
          '/formatVersion',
          'Unsupported format version 2. This version of @golemui/apps reads the format version 1. A newer document needs a newer version of the package.',
        ),
      ],
    });
  });

  it.each([0, 1.5, -1])('rejects the format version %d, which is no version', (version) => {
    expect(upgradeAppDocument({ formatVersion: version })).toStrictEqual({
      ok: false,
      issues: [
        error(
          'UNSUPPORTED_FORMAT_VERSION',
          '/formatVersion',
          `Unsupported format version ${version}. This version of @golemui/apps reads the format version 1.`,
        ),
      ],
    });
  });
});

describe('upgradeWithSteps, with two steps', () => {
  it('runs every step in order for a document of version 1', () => {
    const result = upgradeWithSteps({ formatVersion: 1, start: 'pages.home' }, twoSteps);

    expect(result).toStrictEqual({
      ok: true,
      value: { formatVersion: 3, start: 'pages.home', ran: ['1 to 2', '2 to 3'] },
      issues: [],
    });
  });

  it('runs only the last step for a document of version 2', () => {
    const result = upgradeWithSteps({ formatVersion: 2, start: 'pages.home' }, twoSteps);

    expect(result).toStrictEqual({
      ok: true,
      value: { formatVersion: 3, start: 'pages.home', ran: ['2 to 3'] },
      issues: [],
    });
  });

  it('runs no step for a document of version 3, and gives the same object back', () => {
    const document = { formatVersion: 3, start: 'pages.home' };

    const result = upgradeWithSteps(document, twoSteps);

    expect(result).toStrictEqual({ ok: true, value: document, issues: [] });
    expect(result.ok && result.value === document).toBe(true);
  });

  it('gives each step the document of the version before it', () => {
    const versionsSeen: unknown[] = [];
    const recordVersion: UpgradeStep = (document) => {
      versionsSeen.push(document['formatVersion']);
      return document;
    };

    upgradeWithSteps({ formatVersion: 1 }, [recordVersion, recordVersion]);

    expect(versionsSeen).toEqual([1, 2]);
  });

  it('keeps the position of the key of the format version', () => {
    const result = upgradeWithSteps({ start: 'pages.home', formatVersion: 1, pages: {} }, twoSteps);

    expect(result.ok && Object.keys(result.value as object)).toEqual([
      'start',
      'formatVersion',
      'pages',
      'ran',
    ]);
  });

  it('does not change its input', () => {
    const document = Object.freeze({ formatVersion: 1, start: 'pages.home' });

    upgradeWithSteps(document, twoSteps);

    expect(document).toStrictEqual({ formatVersion: 1, start: 'pages.home' });
  });

  it('rejects version 4 and names version 3 as the newest', () => {
    expect(upgradeWithSteps({ formatVersion: 4 }, twoSteps)).toStrictEqual({
      ok: false,
      issues: [
        error(
          'UNSUPPORTED_FORMAT_VERSION',
          '/formatVersion',
          'Unsupported format version 4. This version of @golemui/apps reads the format version 3. A newer document needs a newer version of the package.',
        ),
      ],
    });
  });

  it('rejects version 2.5 with no hint', () => {
    expect(upgradeWithSteps({ formatVersion: 2.5 }, twoSteps)).toStrictEqual({
      ok: false,
      issues: [
        error(
          'UNSUPPORTED_FORMAT_VERSION',
          '/formatVersion',
          'Unsupported format version 2.5. This version of @golemui/apps reads the format version 3.',
        ),
      ],
    });
  });
});
