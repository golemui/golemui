import type { FormatRule } from './format-rule.js';

/** The keys of the document. */
export const DOCUMENT_RULES: readonly FormatRule[] = [
  {
    app: 'The document has `formatVersion`, `start` and `pages`. It can also have `app`, `sources`, `handlers` and `dialogs`.',
  },
  { app: '`formatVersion` is 1. No operation changes it.' },
  {
    app: '`start` names the page that opens when the address matches no page. The path of this page has no param.',
  },
  {
    app: 'An id has only A-Z, a-z, 0-9 and _, with a letter first. It is a key of `app`, `sources`, `handlers`, `pages` or `dialogs`, or the `id` of a step. A page and a dialog cannot have the same id.',
  },
  {
    app: '`app` holds values that all pages share, each with its first value: `{ "status": "open" }`. A step `set` changes them. An expression reads `$app.status`.',
  },
];
