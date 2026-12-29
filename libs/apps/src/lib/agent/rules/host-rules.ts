import type { FormatRule } from './format-rule.js';

// The rules that depend on the declarations of the host. They stand in the last part of the text,
// before the list of the requests, so that the parts before it are the same for each host.

/** For a list that says of each request if it changes data. */
export const SOURCE_WITH_MARKS: FormatRule = {
  app: 'Use only a request of this list. In a source, use only a request with the mark `Read only`.',
};

/** For a list that does not say of each request if it changes data. */
export const SOURCE_WITH_NO_MARKS: FormatRule = {
  app: 'Use only a request of this list. The list does not say of each request if it changes data. Use one in a source only when it has no mark, and its name and its description show that it only reads.',
};

/** For a list that names the keys of an answer. */
export const KEYS_OF_ANSWER: FormatRule = {
  app: 'In `$sources.<id>.data` and in `$results.<id>`, name only a key that stands after `Answer`. No check finds a wrong key in the following places, and they stay empty: a text of a widget that names a key of a row, a row in `$event.detail`, `$item`, the `path` of an input of a page with a `draft`, the function of a method such as `map`, and a read after `??`. When no key fits, say it to the user, and do not take another key. Where the list has `any`, `object`, `[key]`, `{...}` or `+N keys`, use a key only when the user or the description names it.',
  hasNoCheck: true,
};

/** For a list where one request needs a click or a submit. */
export const GESTURE: FormatRule = {
  app: 'A request with the mark `Only after a click or a submit` does not start from `change`. Use a button.',
  hasNoCheck: true,
};

/** For a list where the app loads sources again after a request. */
export const LOAD_AGAIN: FormatRule = {
  app: 'The mark `Then these load again` names requests. A source of such a request needs no step `reload` when it loads by itself.',
};
