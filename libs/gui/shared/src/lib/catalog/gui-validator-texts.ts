/**
 * For each validator type of the gui widgets: when to use it, its rules, and what a rule does not
 * check. Each text is one line for a language model.
 */
export const guiValidatorTexts = {
  string:
    'For a text, a date or a time. Rules: `required` (without it, an empty input is valid), `minLength`, `maxLength`, `exactLength`, `pattern` (a regular expression with no slashes, and with ^ and $ for the complete text), `format` (email, hostname, ipv4, ipv6, url, uuid, date, time, date-time or duration), `const`, `enum`. `messages` has a text for each rule and for `invalid` (a value of another type). An empty required input shows the text of `required`, or the text of `invalid` when `required` has no text.',
  number:
    'For a number. Rules: `required` (without it, an empty input is valid), `minimum`, `maximum`, `exclusiveMinimum`, `exclusiveMaximum`, `multipleOf`, `const`, `enum`. `messages` has a text for each rule and for `invalid`.',
  integer:
    'For a whole number. Rules: `required` (without it, an empty input is valid), `minimum`, `maximum`, `exclusiveMinimum`, `exclusiveMaximum`, `multipleOf`, `const`, `enum`. `messages` has a text for each rule and for `invalid`, but not for a number such as 1.5. For an own text there, write `{"type":"number","multipleOf":1}` with a text for `multipleOf`.',
  boolean:
    'For yes or no. Rules: `required`, `const`. The value `false` passes `required`. For a box that the user must check, write `{"type":"boolean","required":true,"const":true}`. `messages` has a text for `required` (a box before the first click), `const` (a box that is not checked) and `invalid`.',
  array:
    'For an input whose value is a list. Rules: `required` (one item or more), `minItems`, `maxItems`, `uniqueItems`. An input that the user did not fill passes `minItems`, so write `required` too. No rule checks the items. `messages` has a text for each rule and for `invalid`.',
  file: 'For one uploaded file. The rule is `required`. A file that still uploads or that failed does not pass, and shows the text of `pendingUploads`. With `"blockPendingUploads":false`, the user can submit while a file uploads, but not with a failed file. No rule checks the size or the type. `messages` has a text for `required`, `pendingUploads` and `invalid`.',
  files:
    'For a list of uploaded files. Rules: `required`, `minItems`, `maxItems`. An input that the user did not fill passes `minItems`, so write `required` too. A file that still uploads or that failed does not pass, and shows the text of `pendingUploads`. With `"blockPendingUploads":false`, the user can submit while a file uploads. No rule checks the size or the type. `messages` has a text for each rule, `pendingUploads` and `invalid`.',
  range:
    'For an input whose value is one object with `start` and `end`. The rule is `required`. `messages` has a text for `required` and `invalid`. A `start` after the `end` does not pass, and shows the text of `invalid`.',
  custom:
    'For a rule of the host, with its name as a key: `{"type":"custom","vat":true}`. Use only a rule that the host names. `required` alone checks nothing, and `messages` is not possible.',
} as const;
