import type { FormatRule } from './format-rule.js';

/** The keys of a widget, inputs, repeaters and validators. */
export const WIDGET_RULES: readonly FormatRule[] = [
  {
    both: 'Each widget has `kind` and `type`. The list of the widgets below has the kind and the props of each type. Use only types and props of this list.',
  },
  {
    both: 'In the list, `?` marks a prop that you can leave out. `Text` is a text or a translation: `{ "key": "customer.name", "default": "Name" }`. The words after `input` are the type of its value. `Props of A and {...}` are all props in the line of A, and the ones in `{...}`. `+N` counts N more props that only replace a default text or icon. Never guess the name of such a prop.',
  },
  {
    both: 'Every widget can have `uid`, `size`, `include`, `exclude`, `props` and `on`. An input also has `path`, which is required, `label`, `disabled`, `readonly`, `defaultValue` and `validator`. An action also has `label`, `disabled` and `actionType`. A layout has `children`. A new layout needs it, also when the list is empty.',
  },
  {
    app: 'An input has no prop `value`. Its `path` writes the value into the form, and a handler reads it from `$event.data.<path>`.',
  },
  {
    app: 'In a handler, the value of an input of a row is `$event.data.<path of the repeater>[$event.row.index].<key>`, such as `$event.data.lines[$event.row.index].amount`. `$event.row.index` is the number of the row, from 0.',
    hasNoCheck: true,
  },
  {
    app: 'Give an `id` to each row that you write into a list. When a request gives the rows, choose a request whose rows have an `id`. With no `id`, a handler sometimes does not find its row again after new data comes.',
    page: 'Give an `id` to each row that you write into a list. With no `id`, the page sometimes does not find a row again after new data comes.',
    hasNoCheck: true,
  },
  {
    app: 'An input with the mark `local time` has a value with no time zone in `$form`, such as `2027-03-01T09:30:00`. `$event.data` and a request have it in UTC, such as `2027-03-01T08:30:00.000Z`. A time in UTC from an answer becomes local time in the input. So never add a `Z`, and never compute a time zone. Write a `defaultValue` as local time.',
    page: 'An input with the mark `local time` has a value with no time zone, such as `2027-03-01T09:30:00`. The host gets it in UTC, such as `2027-03-01T08:30:00.000Z`. So never add a `Z`, and never compute a time zone. Write a `defaultValue` as local time.',
    hasNoCheck: true,
  },
  {
    both: 'For a password, a code or the number of a card, use an input with the mark `secret`. An input with the prop `autocomplete` and the value `cc-number` or `cc-csc` is also secret. Never put such a value into another input.',
    hasNoCheck: true,
  },
  {
    app: 'Only the args of a step `request` get the value of a secret input. In each other step, `$event.data` has `[redacted]` in its place.',
    hasNoCheck: true,
  },
  {
    app: 'Show at most 200 rows in one widget. For more rows, load one part of them with the args of the request. Put fewer than 300 widgets into one page.',
    page: 'Show at most 200 rows in one widget. Put fewer than 300 widgets into one page.',
    hasNoCheck: true,
  },
  {
    both: 'The name of a widget is its `uid`. An input with no `uid` has its `path` as its name. A name stands one time in a page. A `uid` has A-Z, a-z, 0-9, _ and -, with a letter first.',
  },
  {
    app: 'Give a `uid` to each display, action and layout widget that you add, also to the layout in `template` of a repeater.',
  },
  {
    page: 'The `path` of an input is its place in the data of the form, such as `address.city`.',
  },
  {
    both: '`include` shows a widget with `{ "when": "<condition>" }` or `{ "in": ["<state>"] }`. `exclude` hides it with `when` or `from`. `disabled` and `readonly` are `true`, `false` or `{ "when": "<condition>" }`.',
  },
  {
    app: 'A hidden input is not checked, and `$event.data` has no key for it, also when it has a value.',
    page: 'A hidden input is not checked, and the host does not get its value.',
    hasNoCheck: true,
  },
  {
    both: 'A widget in a layout that shares a line between its children can have `size`, a number from 1 to 12. It is never a `{{ }}`.',
  },
  {
    app: '`on` maps an event of the type to a handler: `{ "click": "handlers.save" }`. The event `load` cannot name a handler. To load data when a page opens, use a source.',
    page: '`on` maps an event of the type to an event of the host: `{ "click": "save" }`.',
  },
  {
    app: 'One handler can serve many widgets: `$event.widget.path` is the path of the input that sent the event, such as `lines.0.amount` in a row. While the handler runs, only the newest event waits, and the ones before it are lost. So check the complete form, or give each input a handler of its own.',
    hasNoCheck: true,
  },
  {
    both: 'A repeater is an input that edits a list. Its prop `template` is one layout with the inputs of a row. The `path` of an input in a row starts with the path of the repeater and `items`: `lines.items.amount` for the repeater `lines`. Only inside `template`, `$item` is the row and `$index` is its number, from 0.',
  },
  {
    both: '`validator` has the `type` of the value and its rules: `{ "type": "string", "required": true }`. The rules are not JSON Schema. An input with no `validator` accepts everything.',
  },
];
