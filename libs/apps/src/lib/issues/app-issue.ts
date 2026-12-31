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

/** The codes that only the validator gives, for one page body and for a document. */
export const validatorIssueCodes = [
  'UNKNOWN_WIDGET_TYPE',
  'WIDGET_TYPE_NOT_ALLOWED',
  'UNKNOWN_EVENT',
  'UNKNOWN_HOST_EVENT',
  'HOST_EVENT_NOT_ALLOWED',
  'UNKNOWN_STATE',
  'DUPLICATE_NAME',
  'UNKNOWN_VALIDATOR',
  'INVALID_EXPRESSION',
  'ROOT_NOT_ALLOWED',
  'UNKNOWN_FUNCTION',
  'ORIGIN_NOT_ALLOWED',
] as const;

/** The codes for a whole document. For one page body, the validator does not give them. */
export const documentIssueCodes = [
  'UNKNOWN_PAGE',
  'UNKNOWN_DIALOG',
  'UNKNOWN_SOURCE',
  'UNKNOWN_HANDLER',
  'UNKNOWN_REQUEST',
  'REQUEST_NOT_READ_ONLY',
  'UNKNOWN_ANSWER_KEY',
  'UNKNOWN_APP_KEY',
  'UNKNOWN_WIDGET',
  'DUPLICATE_ROUTE',
  'HANDLER_NOT_ALLOWED',
  'SUBMIT_NOT_HANDLED',
] as const;

/** The codes of an issue, one for each cause. */
export const appIssueCodes = [
  ...decoderIssueCodes,
  ...validatorIssueCodes,
  ...documentIssueCodes,
] as const;

/**
 * The code of an issue.
 *
 * - `INVALID_TYPE`: a value has another type than its key needs, or JSON cannot hold it.
 * - `INVALID_VALUE`: a value has the right type, and its key does not allow it.
 * - `MISSING_KEY`: a required key is missing.
 * - `UNKNOWN_KEY`: an object has a key that it does not allow.
 * - `INVALID_REFERENCE`: a reference has no prefix, or the prefix of another collection. From
 *   the validator: a reference holds a `{{ }}` template.
 * - `UNSUPPORTED_FORMAT_VERSION`: the package does not read the format version of the document.
 * - `FORBIDDEN_KEY`: an object has the key `__proto__`.
 * - `TOO_MANY_ISSUES`: the decoder found more issues than the list holds. This issue is the last
 *   one of the list, and its message has the number of the issues that the decoder found.
 *
 * The validators give these codes, and the codes above. `validatePageBody` never gives
 * `INVALID_REFERENCE` and `UNSUPPORTED_FORMAT_VERSION`, because a page body has no reference and
 * no format version. The list of issues of a validator ends in the same way as the list of the
 * decoder. When a validator found warnings only, the issue `TOO_MANY_ISSUES` is a warning too.
 *
 * - `UNKNOWN_WIDGET_TYPE`: the catalog has no entry for the type of a widget.
 * - `WIDGET_TYPE_NOT_ALLOWED`: the catalog has the type of a widget, and the host does not allow
 *   it.
 * - `UNKNOWN_EVENT`: a key of `on` names an event that the widget type does not send.
 * - `UNKNOWN_HOST_EVENT`: a value of `on`, or the `name` of a step with the effect `emit`, names
 *   an event that the host does not have.
 * - `HOST_EVENT_NOT_ALLOWED`: a host event stands on a widget event that it cannot handle.
 * - `UNKNOWN_STATE`: a state suffix, `include.in` or `exclude.from` names a state that the page
 *   or dialog does not declare.
 * - `DUPLICATE_NAME`: two widgets of a page or dialog have one name.
 * - `UNKNOWN_VALIDATOR`: a validator names a type or a rule that the host does not have.
 * - `INVALID_EXPRESSION`: an expression does not parse, it uses syntax or a method that the form
 *   does not run, it is above a limit of its size, it is empty, or it has nothing after a `;` or
 *   after the `:` of `a ? b :`. Also a `{{` with no `}}`, and a `when` or a state that can give
 *   neither `true` nor `false`.
 * - `ROOT_NOT_ALLOWED`: an expression reads a name that its place does not have, such as `$form`
 *   in a handler, `$item` outside the row of a repeater, or `Math`.
 * - `UNKNOWN_FUNCTION`: an expression reads `$fn.<name>`, and the host has no function with that
 *   name.
 * - `ORIGIN_NOT_ALLOWED`: the address of an image has an origin that the host does not allow, or a
 *   form that the validators refuse, such as a `blob:` address. A running app gives it also for an
 *   address that an expression computed: one time when the fault starts, and again after it ended.
 *
 * For an expression, the validators also give `INVALID_VALUE` for a `{{ }}` at a place where
 * nothing evaluates it and for a wrong number of args of a function. They give `INVALID_TYPE` for
 * an arg of a function with a wrong type. The validator of a document also gives `UNKNOWN_KEY` for
 * a read of a field that never exists, such as `$event.foo`.
 *
 * For a rule of an input that the host names in `regularExpressions`, the validators give
 * `INVALID_VALUE` for a text that is no regular expression, and `INVALID_TYPE` for another value. It
 * is an error. At the start of an app or of a page body it is a warning.
 *
 * Only the validator of a document gives these codes. `applyOperations` gives `UNKNOWN_PAGE`,
 * `UNKNOWN_DIALOG`, `UNKNOWN_WIDGET` and `DUPLICATE_NAME` also for an operation with such a name.
 *
 * - `UNKNOWN_PAGE`, `UNKNOWN_DIALOG`, `UNKNOWN_SOURCE`, `UNKNOWN_HANDLER`: a reference names an
 *   entry that the document does not have. Also an expression that reads such a source or handler,
 *   or a source that its page or dialog names neither in `uses` nor in `draft.from`.
 * - `UNKNOWN_REQUEST`: a reference names a request that the host does not have.
 * - `REQUEST_NOT_READ_ONLY`: a source uses a request that it can never load, because the request
 *   has no `readOnly: true`, or because it has `userGesture: true` or `invalidates`.
 * - `UNKNOWN_ANSWER_KEY`: an expression reads a key that the `result` of a request does not
 *   declare, or an item of the `pick` of a source names such a key. It is an error. At the start of
 *   an app it is a warning.
 * - `UNKNOWN_APP_KEY`: a step with the effect `set` writes to a key that `app` does not have, or
 *   below one. Also an expression that reads such a key.
 * - `UNKNOWN_WIDGET`: a step with the effect `formProp` names a widget that a page or dialog
 *   which runs the handler does not have. For a step with `when`, none of them has it.
 * - `DUPLICATE_ROUTE`: the paths of two pages match the same addresses.
 * - `HANDLER_NOT_ALLOWED`: the value of the widget event `load` is a reference to a handler.
 * - `SUBMIT_NOT_HANDLED`: a page has a submit button and no `on.submit`, or a dialog has a submit
 *   button that handles no action of the user. It is a warning.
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
