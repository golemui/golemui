import type { FormatRule } from './format-rule.js';

/** Handlers and their steps. */
export const HANDLER_RULES: readonly FormatRule[] = [
  {
    app: 'A handler is a list of steps. They run one after the other. Each step has `effect`, and can have `id`, `when` and `onError`. These are the effects with their other keys:',
  },
  {
    app: '`navigate` (`page`, `params`, `query`, `replace`) opens a page. `params` has a value for each param of its path. When the user stays on the page to keep changes that are not saved, the handler stops, and no `onError` runs.',
  },
  { app: '`request` (`request`, `args`) calls a request of the host.' },
  {
    app: '`reload` (`source`) loads a source again. The next step waits for the data, but not for a source of another page.',
  },
  { app: '`set` (`path`, `value`) writes a value of `app`.' },
  {
    app: '`validate` checks the inputs. When one of them is not valid, the handler stops, and no `onError` runs.',
  },
  { app: '`formData` (`path`, `value`) writes a value into the form. It sends no `change`.' },
  {
    app: '`formErrors` (`issues`) shows messages at inputs, with the `path` of an input as the key: `{ "email": "Email is taken" }`.',
  },
  { app: '`formProp` (`uid`, `prop`, `value`) changes a prop of a widget.' },
  {
    app: '`toast` (`level`, `text`) shows a short message. `level` is `info`, `success`, `warning` or `error`.',
  },
  {
    app: '`openDialog` (`dialog`, `context`, `data`) opens a dialog. `data` has the first values of its inputs. `context` has the values that it only reads.',
  },
  { app: '`closeDialog` (`result`) closes the dialog.' },
  { app: '`emit` (`name`, `context`) sends an event to the host.' },
  {
    app: '`$event.data` is the data of the form, also the keys of a record that have no input. In a dialog, it has only the inputs of the dialog. One value is `$event.data.<path>`. For one filter value, write `{{ $event.data.status }}` and not `{{ $event.data }}`.',
    hasNoCheck: true,
  },
  {
    app: 'A request that changes data starts only from `click`, `submit` or `change`. From `blur` it is refused, and also from `filter`, the event of a text that the user types to search in a list.',
    hasNoCheck: true,
  },
  {
    app: 'After a request that changes data, a source keeps its old data, also when its page opens again. So add a step `reload` for each source that shows this data, unless the line of the request says that the request of this source loads again. After a save, put the `reload` of the source of a `draft` before a `navigate`, or the app asks the user about changes that are not saved.',
    hasNoCheck: true,
  },
  {
    app: '`reload` works for a source of the open page or dialog. For a source of another page, it works only when this source loads by itself. The source then loads when its page opens.',
    hasNoCheck: true,
  },
  {
    app: 'After a failed save, show the messages at the inputs and also a toast: `formErrors` with `{{ $error.fields ?? {} }}`, and then `toast` with `{{ $error.message }}`. `formErrors` shows nothing when no field is wrong.',
    hasNoCheck: true,
  },
  {
    app: '`openDialog` with an `id` waits until the dialog closes. Then `$results.<id>` is the `result` of the step `closeDialog`. It is `null` when this step has no `result`, and when the user closed the dialog. So give a `result`, such as `true`, and write `"when": "$results.<id> === true"` at each later step that needs this answer: a `toast`, a `reload` or a `navigate`.',
    hasNoCheck: true,
  },
  {
    app: '`closeDialog` does not check the inputs of the dialog. Put a step `validate` before it.',
    hasNoCheck: true,
  },
  {
    app: 'Start the request that deletes or saves in the handler of the button in the dialog, and not in a later step of the handler that opened the dialog. When a `blur` or a `filter` opened the dialog, the app refuses the request in such a later step.',
    hasNoCheck: true,
  },
  {
    app: 'To delete the record of a page with a `draft`, use this order: `closeDialog`, `navigate` to the other page, `request`. `$dialog` keeps its values after `closeDialog`. With the request first, the app asks the user about changes of a record that is gone.',
    hasNoCheck: true,
  },
  {
    app: '`$event.detail` is what the widget sent. The list of the widgets says what it holds. When it says nothing about the event, as for a `change` or a `blur` of most inputs, do not read `$event.detail`.',
    hasNoCheck: true,
  },
  { app: 'A step cannot read `$form`. It reads `$event.data`.' },
  { app: '`$results.<id>` is the answer of an earlier step `request` with this `id`.' },
  {
    app: 'A step that fails ends the handler, and its `onError` runs. There, `$error.message` is the text, and `$error.fields` has the messages for the inputs.',
  },
  {
    app: 'When no request, function or event of the host fits the task, say it to the user and do not invent one.',
  },
];
