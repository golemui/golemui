import type { FormatRule } from './format-rule.js';

/** The operations of a list. */
export const OPERATION_RULES: readonly FormatRule[] = [
  {
    app: 'Six operations use a `path`: `add`, `replace`, `remove`, `move`, `copy` and `test`. `add`, `replace` and `test` have `value`. `move` and `copy` have `from`: `move` takes the value away there, and `copy` keeps it. `test` changes nothing. When the value at `path` is not equal to `value`, the complete list is refused.',
  },
  {
    app: 'Three operations change a widget. `upsertWidget` (`page` or `dialog`, `widget`, `parent`, `after`, `before`) adds a widget, or replaces the widget with the same name. `removeWidget` (`page` or `dialog`, `uid`) removes a widget and everything inside it. `setProps` (`page` or `dialog`, `uid`, `props`) changes some props and keeps the others.',
  },
  {
    app: '`upsertWidget` removes each key that you do not send, such as `label`, `on` and `include`. Send the complete widget. A missing `include` shows a hidden widget to every user. Two things stay when you do not send them: `children` of a layout, and `template` of a repeater. `"children": []` removes each child.',
    hasNoCheck: true,
  },
  {
    app: 'When you change the `uid` of a widget, `upsertWidget` adds a second widget. The same holds for the `path` of an input with no `uid`. Send a `removeWidget` for the old one.',
    hasNoCheck: true,
  },
  {
    app: 'When you remove a widget, also remove the handler, the source and the dialog that only this widget used.',
    hasNoCheck: true,
  },
  {
    app: '`add` writes a key that is not there, and `replace` changes a key that is there. Each other case is refused, with one exception: an `add` of a page replaces a page with an empty `body`, such as the start page of a new app.',
  },
  {
    app: 'Look into the document first. When it has no key `sources`, add the map one time: `{ "op": "add", "path": "/sources", "value": { "customers": { ... } } }`. When the key is there, also as `{}`, add only the new source: `{ "op": "add", "path": "/sources/customers", "value": { ... } }`. The same holds for `app`, `handlers` and `dialogs`.',
  },
  {
    app: 'No `path` changes a part of a `body`. Change widgets with the three operations for a widget, or `replace` the complete `body` or the complete page.',
  },
  {
    app: 'In a list that is not a `body`, a path can end with a position: `/handlers/save/0`. An `add` puts the new entry there and moves the later ones. With `-`, it puts the entry at the end: `/handlers/save/-`. A `replace` changes the entry.',
  },
  { app: '`page` and `dialog` have the prefix: `"page": "pages.customer"`.' },
  {
    app: '`after` or `before` names a widget of the page, and the widget that you send goes beside it, into the same layout. An old widget moves there. Never send both, and send no `parent` with them. With only `parent`, a new widget goes to the end of this layout. With none of the three, a new widget goes to the end of the `body`, and an old one stays at its place.',
  },
  {
    app: '`setProps` changes only keys of `props`, and `null` removes a prop. To change another key of a widget, such as `label`, `on` or `include`, send the complete widget with `upsertWidget`.',
  },
];
