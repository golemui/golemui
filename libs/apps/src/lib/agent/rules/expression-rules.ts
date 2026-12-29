import type { FormatRule } from './format-rule.js';

/** What an expression can have, where it can stand and what it reads. */
export const EXPRESSION_RULES: readonly FormatRule[] = [
  {
    both: 'An expression stands between `{{` and `}}`. A text that is exactly one `{{ }}` gives the value with its type. A text with other characters gives a text.',
  },
  { both: '`when` and the values of `states` are expressions with no `{{ }}`.' },
  {
    both: '`when` and a state are active only when the result is exactly `true`. `"when": "$form.name"` never shows the widget. Write `"when": "!!$form.name"`.',
    hasNoCheck: true,
  },
  {
    app: '`{{ }}` is possible in a `label`, a `title`, a text of `props`, the `data` of a page, the args of a source and the values of a step. In a `validator`, a complete value can be one `{{ }}`. It is not possible inside a list or an object of a prop, so write the complete prop as one `{{ }}`. Only the widgets in a `template` can have it there. It is not possible in `defaultValue`, in `app` and in a translation.',
    page: '`{{ }}` is possible in a `label` and in a text of `props`. In a `validator`, a complete value can be one `{{ }}`. It is not possible inside a list or an object of a prop, so write the complete prop as one `{{ }}`. Only the widgets in a `template` can have it there. It is not possible in `defaultValue` and in a translation.',
  },
  {
    app: 'The widgets and `states` of a page read `$form`, `$errors`, `$formIsInvalid`, `$sources`, `$route`, `$app`, `$handlers` and `$fn`. A `title` reads `$sources`, `$route`, `$app`, `$handlers` and `$fn`. The args of a source and the `data` of a page read `$route`, `$app` and `$fn`. A step reads `$event`, `$results`, `$sources`, `$route`, `$app`, `$handlers` and `$fn`, and in `onError` also `$error`. A dialog, its `title` and a step of its handlers also read `$dialog`. Inside the `template` of a repeater, a widget also reads `$item` and `$index`.',
    page: 'An expression reads `$form`, `$errors`, `$formIsInvalid` and `$fn`. Inside the `template` of a repeater, a widget also reads `$item` and `$index`.',
  },
  {
    both: 'An expression reads and computes. It can have `?.`, `??`, `? :`, `&&`, `||`, `!`, comparisons, arithmetic, lists, objects, texts in single quotes, a function as the argument of a method (`rows.map((row) => row.id)`), and these methods: map, filter, reduce, find, some, every, includes, indexOf, join, slice, at, toFixed, toUpperCase, toLowerCase, trim. `.length` works. There is no assignment, no `new`, no `sort`, and no `Math`, `Date` or `Object`. It has at most 400 characters.',
  },
  {
    app: 'A read of a value that is missing gives `undefined` and no error. This also holds for a key below it: `$sources.customer.data.name` while the data loads. In a text, it shows nothing. Only the operator `+` puts the word `undefined` into a text.',
    page: 'A read of a value that is missing gives `undefined` and no error. This also holds for a key below it: `$form.address.city`. In a text, it shows nothing. Only the operator `+` puts the word `undefined` into a text.',
  },
  {
    app: "In `$form`, an input with no value is `undefined`, and a text that the user deleted is `''`. In `$event.data`, both are `null`. So test a text with `!$form.name`, and not with `$form.name === null`.",
    page: "An input with no value is `undefined`. A text that the user deleted is `''`. So test a text with `!$form.name`, and not with `$form.name === null`.",
    hasNoCheck: true,
  },
  {
    app: '`$handlers.<id>.status` is `running` while the handler runs. Use it to disable a button.',
  },
];
