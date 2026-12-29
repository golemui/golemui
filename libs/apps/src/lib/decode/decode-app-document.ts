import type {
  AppDialog,
  AppDocument,
  AppPage,
  AppPageDraft,
  AppPageEvents,
  AppSource,
} from '../format/app-document.js';
import { appFormatVersion } from '../format/app-document.js';
import type { AppFirstValues } from '../format/first-values.js';
import type { AppResult } from '../issues/app-issue.js';
import { decodeFirstValues, decodeStep } from './decode-steps.js';
import { decodeWidget } from './decode-widget.js';
import type { Decoder, OtherNames, Shape } from './decoders.js';
import {
  arrayOf,
  decodeBoolean,
  decodeJson,
  decodeString,
  mapOf,
  newDecodeContext,
  oneOf,
  optional,
  reference,
  rejectValue,
  reportedIssues,
  required,
  ROOT_PLACE,
  strictObject,
} from './decoders.js';
import { isPlainObject, valueOfKey } from './describe-value.js';
import { formatVersion } from './format-version.js';

const decodeUses = arrayOf('item', reference('sources'));
/** Decodes the states of a page or dialog. It checks no name and no expression. */
export const decodeStates = mapOf('state', decodeString);
/** Decodes the widgets of a page or dialog. */
export const decodeBody = arrayOf('widget', decodeWidget);

const decodeDraft = strictObject<AppPageDraft>({
  expected: 'a draft object',
  owner: 'a draft',
  shape: {
    from: required(reference('sources')),
    leave: optional(oneOf(['confirm', 'keep', 'discard'])),
  },
});

const decodePageEvents = strictObject<AppPageEvents>({
  expected: 'an events object',
  owner: 'the events of a page',
  shape: { submit: optional(reference('handlers')) },
});

/** Wrong names for a key of a page or of a dialog, each with the right one. */
const otherKeysOfSurface: OtherNames = { form: 'body' };

const pageShape: Shape<AppPage> = {
  path: required(decodeString),
  title: optional(decodeString),
  uses: optional(decodeUses),
  draft: optional(decodeDraft),
  data: optional(decodeFirstValues),
  on: optional(decodePageEvents),
  states: optional(decodeStates),
  body: required(decodeBody),
};

const pageRules = { expected: 'a page object', shape: pageShape, otherNames: otherKeysOfSurface };

const refuseFirstValues: Decoder<AppFirstValues> = (input, place, context) =>
  rejectValue(
    context,
    place,
    'no "data" on a page with a "draft"',
    input,
    ' The source of the draft fills the page. Remove "data" or "draft".',
  );

const decodePageWithNoDraft = strictObject<AppPage>(pageRules);

const decodePageWithDraft = strictObject<AppPage>({
  ...pageRules,
  shape: { ...pageShape, data: optional(refuseFirstValues) },
});

/** Two keys can give the first values of a page, and only one of them can be there. */
const decodePage: Decoder<AppPage> = (input, place, context) => {
  const hasDraft = isPlainObject(input) && valueOfKey(input, 'draft') !== undefined;
  return (hasDraft ? decodePageWithDraft : decodePageWithNoDraft)(input, place, context);
};

const dialogShape: Shape<AppDialog> = {
  title: optional(decodeString),
  uses: optional(decodeUses),
  states: optional(decodeStates),
  body: required(decodeBody),
};

const decodeDialog = strictObject<AppDialog>({
  expected: 'a dialog object',
  shape: dialogShape,
  otherNames: otherKeysOfSurface,
});

const sourceShape: Shape<AppSource> = {
  request: required(reference('requests')),
  auto: optional(decodeBoolean),
  ssr: optional(decodeBoolean),
  pick: optional(arrayOf('item', decodeString)),
  args: optional(mapOf('arg', decodeJson)),
};

const decodeSource = strictObject<AppSource>({ expected: 'a source object', shape: sourceShape });

/** Wrong names for a key of the document, each with the right one. */
const otherKeysOfDocument: OtherNames = { state: 'app', version: 'formatVersion' };

const documentShape: Shape<AppDocument> = {
  $schema: optional(decodeString),
  formatVersion: required(
    formatVersion(appFormatVersion),
    ` Add "formatVersion": ${appFormatVersion}.`,
  ),
  start: required(reference('pages')),
  app: optional(mapOf('app value', decodeJson)),
  sources: optional(mapOf('source', decodeSource)),
  handlers: optional(mapOf('handler', arrayOf('step', decodeStep))),
  pages: required(mapOf('page', decodePage)),
  dialogs: optional(mapOf('dialog', decodeDialog)),
};

/** Checks the form of a document and builds its copy. It checks no rule of the validator. */
export const decodeDocument = strictObject<AppDocument>({
  expected: 'an app document object',
  owner: 'the app document',
  shape: documentShape,
  otherNames: otherKeysOfDocument,
});

/** The keys that the format allows on an object with fixed keys. */
export type FixedKeys = {
  names: readonly string[];
  /** Wrong names that authors often write, each with the right one. */
  otherNames: OtherNames;
};

/**
 * Gives the allowed keys of the document, of a page, of a dialog or of a source.
 *
 * @param parts - The path of the object, as its keys from the document on.
 * @returns `undefined` for each other place.
 */
export function fixedKeysAt(parts: readonly string[]): FixedKeys | undefined {
  if (parts.length === 0) {
    return { names: Object.keys(documentShape), otherNames: otherKeysOfDocument };
  }
  if (parts.length !== 2) {
    return undefined;
  }
  switch (parts[0]) {
    case 'pages':
      return { names: Object.keys(pageShape), otherNames: otherKeysOfSurface };
    case 'dialogs':
      return { names: Object.keys(dialogShape), otherNames: otherKeysOfSurface };
    case 'sources':
      return { names: Object.keys(sourceShape), otherNames: {} };
    default:
      return undefined;
  }
}

/**
 * Checks a parsed JSON value against the format of an app document.
 *
 * The function reads the value and never changes it. The document of the result is a new
 * object at every level. It has the keys of the input in the same order, and no default value.
 * The function evaluates no expression. It checks the prefix of a reference, and not that the
 * entry exists.
 *
 * The function accepts a value with at most 1,000,000 items of arrays and keys of objects, and
 * with at most 100 levels of nesting. A value above one of these limits is an issue. An object
 * or an array that the value holds at several places is read, counted and copied at each place.
 *
 * @param json - The value to check, as `JSON.parse` returns it.
 * @returns The document with `ok: true`, or the issues of the value with `ok: false`. The
 * path of an issue is the JSON Pointer of its value. The list holds the first 100 issues. The
 * function also adds no issue to a list whose paths and messages already hold 1,000,000
 * characters (UTF-16 code units). A list that is not complete ends with an issue of the code
 * `TOO_MANY_ISSUES`.
 * @example
 * const result = decodeAppDocument(JSON.parse(text));
 * if (result.ok) {
 *   console.log(Object.keys(result.value.pages));
 * } else {
 *   console.log(result.issues.map((issue) => `${issue.path}: ${issue.message}`));
 * }
 */
export function decodeAppDocument(json: unknown): AppResult<AppDocument> {
  const context = newDecodeContext();
  const value = decodeDocument(json, ROOT_PLACE, context);
  const issues = reportedIssues(context);
  return value === undefined ? { ok: false, issues } : { ok: true, value, issues };
}
