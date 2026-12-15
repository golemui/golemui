import { describe, expectTypeOf, it } from 'vitest';
import type { AppDocument } from '../format/app-document';
import type { AppIssue, AppResult } from '../issues/app-issue';
import { upgradeAppDocument } from '../upgrade/upgrade-app-document';
import { decodeAppDocument } from './decode-app-document';

// `JSON.parse` returns a value of a type that the compiler does not know.
const json: unknown = JSON.parse('{}');

describe('the type of decodeAppDocument', () => {
  it('takes one value of any type', () => {
    expectTypeOf(decodeAppDocument).parameters.toEqualTypeOf<[json: unknown]>();
    decodeAppDocument('a text');
    decodeAppDocument(null);
    // @ts-expect-error the function needs the value to check
    decodeAppDocument();
  });

  it('gives a result with an app document', () => {
    expectTypeOf(decodeAppDocument).returns.toEqualTypeOf<AppResult<AppDocument>>();
  });

  it('gives the document only after the check of `ok`', () => {
    const result = decodeAppDocument(json);

    if (result.ok) {
      expectTypeOf(result.value).toEqualTypeOf<AppDocument>();
      expectTypeOf(result.value.formatVersion).toEqualTypeOf<1>();
    } else {
      expectTypeOf(result.issues).toEqualTypeOf<AppIssue[]>();
      expectTypeOf(result).not.toHaveProperty('value');
    }
  });
});

describe('the type of upgradeAppDocument', () => {
  it('takes one value of any type', () => {
    expectTypeOf(upgradeAppDocument).parameters.toEqualTypeOf<[json: unknown]>();
    // @ts-expect-error the function needs the document to upgrade
    upgradeAppDocument();
  });

  it('gives a result with a value that is not checked', () => {
    expectTypeOf(upgradeAppDocument).returns.toEqualTypeOf<AppResult<unknown>>();
  });

  it('gives a value that the decoder takes, and that is no app document yet', () => {
    const upgraded = upgradeAppDocument(json);

    if (upgraded.ok) {
      expectTypeOf(upgraded.value).toBeUnknown();
      expectTypeOf(decodeAppDocument(upgraded.value)).toEqualTypeOf<AppResult<AppDocument>>();
      // @ts-expect-error the value is not checked, so it is no app document
      const document: AppDocument = upgraded.value;
      expectTypeOf(document).toEqualTypeOf<AppDocument>();
    }
  });
});
