import type { FormatRule } from './format-rule.js';

/** How a document names a thing. */
export const NAME_RULES: readonly FormatRule[] = [
  {
    app: 'A name of a thing outside the page has a prefix: `pages.<id>`, `dialogs.<id>`, `sources.<id>`, `handlers.<id>`, `requests.<id>` or `app.<key>`. It only names the thing. To read a value, write an expression: `{{ $sources.customer.data }}`.',
  },
  {
    app: 'A name inside the page has no prefix: a state, a `uid`, the `path` of an input, the `path` of `formData`, the `uid` of `formProp`, and `uid`, `parent`, `after` and `before` of an operation.',
    page: 'A name is a state, a `uid` or the `path` of an input. It has no prefix.',
  },
  {
    app: 'A key of a map and the path of an operation have the id with no prefix: `/pages/customer`.',
  },
  {
    app: 'The key `path` has four meanings. In an operation such as `add` it is a place in the document: `/pages/customer/title`. In a page it is the address: `/customers/:id`. In an input it is the place of its value in the form: `address.city`. In a step it is what the step writes: `app.status` for `set`, and `address.city` for `formData`.',
  },
];
