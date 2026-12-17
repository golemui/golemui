/** The codes that the decoder gives. The validator gives most of them too. */
export const decoderIssueCodes = [
  'INVALID_TYPE',
  'INVALID_VALUE',
  'MISSING_KEY',
  'UNKNOWN_KEY',
  'INVALID_REFERENCE',
  'UNSUPPORTED_FORMAT_VERSION',
  'FORBIDDEN_KEY',
  'TOO_MANY_ISSUES',
] as const;

/** The codes that only the validator gives. */
export const validatorIssueCodes = [
  'UNKNOWN_WIDGET_TYPE',
  'WIDGET_TYPE_NOT_ALLOWED',
  'UNKNOWN_EVENT',
  'UNKNOWN_HOST_EVENT',
  'HOST_EVENT_NOT_ALLOWED',
  'UNKNOWN_STATE',
  'DUPLICATE_NAME',
] as const;

/** The codes of an issue, one for each cause. */
export const appIssueCodes = [...decoderIssueCodes, ...validatorIssueCodes] as const;

/**
 * The code of an issue.
 *
 * - `INVALID_TYPE`: a value has another type than its key needs, or JSON cannot hold it.
 * - `INVALID_VALUE`: a value has the right type, and its key does not allow it.
 * - `MISSING_KEY`: a required key is missing.
 * - `UNKNOWN_KEY`: an object has a key that it does not allow.
 * - `INVALID_REFERENCE`: a reference has no prefix, or the prefix of another collection.
 * - `UNSUPPORTED_FORMAT_VERSION`: the package does not read the format version of the document.
 * - `FORBIDDEN_KEY`: an object has the key `__proto__`.
 * - `TOO_MANY_ISSUES`: the decoder found more issues than the list holds. This issue is the last
 *   one of the list, and its message has the number of the issues that the decoder found.
 *
 * The validator gives these codes, and the codes above except the two about a reference and a
 * format version. Its list of issues ends in the same way as the list of the decoder.
 *
 * - `UNKNOWN_WIDGET_TYPE`: the catalog has no entry for the type of a widget.
 * - `WIDGET_TYPE_NOT_ALLOWED`: the catalog has the type of a widget, and the host does not allow
 *   it.
 * - `UNKNOWN_EVENT`: a key of `on` names an event that the widget type does not send.
 * - `UNKNOWN_HOST_EVENT`: a value of `on` names an event that the host does not have.
 * - `HOST_EVENT_NOT_ALLOWED`: a host event stands on a widget event that it cannot handle.
 * - `UNKNOWN_STATE`: a state suffix, `include.in` or `exclude.from` names a state that the page
 *   does not declare.
 * - `DUPLICATE_NAME`: two widgets of a page have one name.
 */
export type AppIssueCode = (typeof appIssueCodes)[number];

/** One problem in an app document. */
export type AppIssue = {
  code: AppIssueCode;
  /** A document with an `error` is not usable. A `warning` does not stop its use. */
  severity: 'error' | 'warning';
  /** The problem in plain words, for a person or for a model. */
  message: string;
  /** The place of the problem in the document, as a JSON Pointer (RFC 6901). The root is `""`. */
  path: string;
};

/**
 * The result of a function that reads an app document.
 *
 * `ok` is `false` when `issues` holds an issue with the severity `error`. With `ok: true`,
 * `issues` holds warnings only.
 *
 * @example
 * ```ts
 * const result = decodeAppDocument(JSON.parse(text));
 * if (result.ok) {
 *   save(result.value);
 * } else {
 *   show(result.issues);
 * }
 * ```
 */
export type AppResult<Value> =
  | { ok: true; value: Value; issues: AppIssue[] }
  | { ok: false; issues: AppIssue[] };
