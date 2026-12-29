import type { FormatRule } from './format-rule.js';

/** Pages and dialogs. */
export const PAGE_RULES: readonly FormatRule[] = [
  {
    app: 'A page has `path` and `body`. It can also have `title`, `uses`, `draft`, `data`, `on` and `states`.',
  },
  {
    app: '`body` is the list of the widgets. All inputs of a page are one form. Its widgets read the data of the form as `$form`.',
    page: 'A page body is an object with `body`, the list of the widgets, and `states`: `{ "states": {}, "body": [] }`. All its inputs are one form. A widget reads the data of the form as `$form`.',
  },
  {
    app: 'A page that edits a record needs a `draft`: `"draft": { "from": "sources.customer" }`. Without it, a save with `{{ $event.data }}` sends `null` for each input that the user did not fill, and the stored values are lost.',
    hasNoCheck: true,
  },
  {
    app: 'With a `draft`, the inputs start with the data of the source, and they are read-only until the data is there. The `path` of each input is the place of its value in the record.',
  },
  {
    app: '`"on": { "submit": "handlers.save" }` of a page runs this handler after a click on a button with `"actionType": "submit"`, when every input is valid. Name the handler only there. When `on.click` of the button names it too, it also runs when an input is not valid, and one click can run it two times.',
    hasNoCheck: true,
  },
  {
    page: 'A click on an action with `"actionType": "submit"` sends the data of the form to the host, when every input is valid.',
  },
  {
    app: 'A page that creates a record has no `draft`. Its inputs start empty, or with the values of `data`: `"data": { "category": "{{ $app.category }}" }`. The input `address.city` gets its value from `"address": { "city": "Rome" }`. A key with a dot, or with the name of no input, fills no input.',
    hasNoCheck: true,
  },
  {
    app: 'The page computes `data` one time, when it opens. An input with a value in `data` does not use its `defaultValue`. A page can have `draft` or `data`, but not both.',
  },
  {
    app: 'The `path` of a page starts with `/`: `/customers/:id`. The page reads this param as `$route.params.id`, and the query of the address as `$route.query.<name>`. Two paths cannot differ only in the names of their params. `/customers/new` can stand beside `/customers/:id`.',
  },
  {
    app: '`uses` lists each source that the page, or a handler of the page, reads as `$sources.<id>`.',
  },
  {
    app: 'The key `leave` of a `draft` says what happens to changes that are not saved: `confirm` asks the user (the default), `keep` keeps them for the next visit, and `discard` drops them.',
  },
  {
    both: '`states` are conditions with a name: `{ "business": "$form.type === \'business\'" }`. `include.in` and `exclude.from` of a widget name them. A key with a suffix, such as `label.business`, has its value only in this state. It can be a `label`, `size`, `disabled`, `readonly`, `validator`, a prop or an event, and no other key. A state with more parts in its name, such as `register:adult`, is active only when `register` is active too. When two active states change the same key, the widget uses the value for the name with more parts, and else the one for the state that stands later in `states`.',
  },
  {
    app: 'A dialog has `body`, and can have `title`, `uses` and `states`. It has no `path`, no `draft` and no `on.submit`, so its buttons name handlers in `on.click`. A step `openDialog` opens it. It reads the `context` of this step as `$dialog.<key>`.',
  },
];
