import type {
  AppDialog,
  AppDocument,
  AppPage,
  AppPageDraft,
  AppPageEvents,
  AppSource,
} from '../format/app-document.js';
import { appFormatVersion } from '../format/app-document.js';
import type { AppResult } from '../issues/app-issue.js';
import { decodeStep } from './decode-steps.js';
import { decodeWidget } from './decode-widget.js';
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
  reportedIssues,
  required,
  ROOT_PLACE,
  strictObject,
} from './decoders.js';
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

const decodePage = strictObject<AppPage>({
  expected: 'a page object',
  shape: {
    path: required(decodeString),
    title: optional(decodeString),
    uses: optional(decodeUses),
    draft: optional(decodeDraft),
    on: optional(decodePageEvents),
    states: optional(decodeStates),
    body: required(decodeBody),
  },
  otherNames: { form: 'body' },
});

const decodeDialog = strictObject<AppDialog>({
  expected: 'a dialog object',
  shape: {
    title: optional(decodeString),
    uses: optional(decodeUses),
    states: optional(decodeStates),
    body: required(decodeBody),
  },
  otherNames: { form: 'body' },
});

const decodeSource = strictObject<AppSource>({
  expected: 'a source object',
  shape: {
    request: required(reference('requests')),
    auto: optional(decodeBoolean),
    ssr: optional(decodeBoolean),
    pick: optional(arrayOf('item', decodeString)),
    args: optional(mapOf('arg', decodeJson)),
  },
});

/** Checks the form of a document and builds its copy. It checks no rule of the validator. */
export const decodeDocument = strictObject<AppDocument>({
  expected: 'an app document object',
  owner: 'the app document',
  shape: {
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
  },
  otherNames: { state: 'app', version: 'formatVersion' },
});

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
