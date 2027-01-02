# Form behaviour rules

This file lists the rules for edge cases of the forms engine (`@golemui/core`), the framework
packages, the GolemUI widget set and its validators. Each rule says what must happen and why. A
scenario tells where the case happens in an app, and an example shows the input and the expected
result.

- React, Vue, Angular and Lit follow the same rule, unless the rule says otherwise.
- The examples are JSON form definitions. An example that shows TypeScript around the form (a
  config object, a component or a handler) writes the same form as an object literal.
- **Status: follows** means the code does this, and a test checks it.
- **Status: not yet** means the code does something else today. The status line says what.
- A PR that fixes a "not yet" rule adds its test and sets the status to "follows". A PR that
  changes one of these behaviours changes this file in the same PR.

## Data

The form data is what the user gets in `formSubmit`, in form events and from `setData` and
`defaultValue`. The form copies it often. A copy must never change a value.

### 1. Form data keeps values that are not plain objects

The form copies the data before it sends it in an event or in submit. The copy must keep the type
of each value.

- Scenario: an app edits a saved booking. Its API client turns the date strings of the response
  into `Date` objects, and the app gives the record to the form. No widget shows `createdAt`, so
  the form only passes it through. The user changes the name and submits. The app sends
  `data.createdAt` back to the server.
- Example:

  ```ts
  const config = {
    formDef: {
      form: [
        { kind: 'input', type: 'textinput', path: 'name', label: 'Name' },
        { kind: 'action', type: 'button', label: 'Save', actionType: 'submit' },
      ],
    },
    data: { name: 'Ann', createdAt: new Date('2026-01-01') },
  };
  ```

  -> in `formSubmit`, `event.data.createdAt` is a `Date`.

- Status: follows.

### 2. Removing a repeater row keeps the values of the other rows

When the user removes a row, only that row changes. The other rows keep their exact values.

- Scenario: a custom date widget in a repeater row writes a `Date` and calls `value.getTime()`
  to render it. In Vue, the user removes another row. The custom widget in each remaining row
  now gets a string, and `getTime` throws.
- Example: rows `[{ a: 1 }, { b: undefined, n: NaN, d: new Date() }]`, the user removes row 0 ->
  the remaining row still has the key `b` with `undefined`, `n` is `NaN` and `d` is a `Date`.
- Status: follows.

### 3. A `null` parent acts like a missing parent

APIs often send `null` for an empty object. The form must treat `{ order: null }` like `{}`.

- Scenario: an API returns a customer draft with `order: null`, because the customer has no
  order yet. The app gives the draft to a form that has a repeater for the order lines.
- Example:

  ```ts
  const config = {
    formDef: {
      form: [
        {
          kind: 'input',
          type: 'repeater',
          path: 'order.lines',
          label: 'Order lines',
          props: {
            template: {
              kind: 'layout',
              type: 'grid',
              children: [
                {
                  kind: 'input',
                  type: 'textinput',
                  path: 'order.lines.items.product',
                  label: 'Product',
                },
              ],
            },
          },
        },
      ],
    },
    data: { customer: 'Ann', order: null },
  };
  ```

  -> the form renders the repeater with no rows, and the form health is `ok`.

- Status: follows.

### 4. Data paths read own keys only

A data path is a name chosen by the form author. It must not find the built-in properties of
JavaScript objects.

- Scenario: a form builder app lets its users choose the data key of each question. A user names
  a question `toString`. The same happens with `valueOf`, `hasOwnProperty` and the other names of
  `Object.prototype`.
- Example:

  ```json
  {
    "kind": "input",
    "type": "textinput",
    "path": "toString",
    "label": "Answer",
    "defaultValue": "x"
  }
  ```

  -> the value is `'x'`.

- Status: follows.

### 5. `__proto__` and `constructor` are plain data keys

Data from JSON can have a key named `__proto__`. The form must treat it as data and never change
the prototype of an object.

- Scenario: an app lets the user import a saved draft from a JSON file. The file contains
  `{ "__proto__": { "isAdmin": true } }`. After the form copies the data, app code that reads
  `data.isAdmin` gets `true`, a value that is not a key of the data.
- Example: data `JSON.parse('{ "__proto__": { "a": 1 } }')` -> the copied data has an own key
  `__proto__`, and `copy.a` is `undefined`.
- Scenario: a translated label has params, and its message uses a name that is not one of them,
  for example after a typo in the translation file. The app translator replaces each
  `{name}` with `params[name]`.
- Example: the message of the key `approval` is `'Approved on {date} by {constructor}'`.

  ```json
  {
    "kind": "input",
    "type": "textinput",
    "path": "approval",
    "label": { "key": "approval", "params": { "date": "$form.date" } }
  }
  ```

  -> the `constructor` param is missing. It is not the `Object` function, so the label never
  shows `function Object() { [native code] }`.

- Status: follows.

### 6. Removing hidden data never removes the value of a visible input

When the form removes the data of hidden inputs (before submit), it must keep every path that a
visible input still uses.

- Scenario: a form offers two inputs for the same value, and shows one of them. A dropdown at
  `country` is shown for EU customers, a text input at `country` for all others. The hidden one
  must not remove the value of the visible one.
- Example:

  ```json
  {
    "form": [
      {
        "kind": "input",
        "type": "dropdown",
        "path": "country",
        "label": "Country",
        "validator": { "type": "string" },
        "include": { "when": "$form.region === 'eu'" },
        "props": { "items": ["France", "Spain"] }
      },
      {
        "kind": "input",
        "type": "textinput",
        "path": "country",
        "label": "Country",
        "exclude": { "when": "$form.region === 'eu'" }
      }
    ]
  }
  ```

  -> data `{ region: 'us', country: 'Canada' }`, the user submits -> the submit data still has
  `country: 'Canada'`.

- Scenario: an address search input at `address` writes the whole address object. A checkbox
  "Enter the address by hand" hides it and shows inputs at `address.street` and `address.city`.
  The hidden search input must not remove the city.
- Status: follows.

### 7. A hidden row of a repeater of plain values keeps its position

In a repeater of plain values (strings, numbers), the data of each row is its position in the
array. A hidden row must not move the rows after it.

- Scenario: a list of phone numbers, where the server matches each submitted number to its row by
  position. The input of a row is hidden by an `include.when` that reads `$item`.
- Example: rows `['a', 'b', 'c']`, row 1 hidden, hidden data removed -> the data keeps three
  positions, position 1 is empty and `'c'` is still at position 2.
- Status: follows.

## Form definition errors

An app gets errors in the form definition from `formHealth`. It can show a message or a fallback
from there. An exception instead stops the whole app or the framework render.

### 8. An invalid form definition gives a form health error, never an exception

- Scenario: an app loads JSON forms from its backend, and a form author or a tool saves a broken
  form. The app listens to `formHealth` to show a "This form cannot be shown" message.
- Example: `formDef: null`, `undefined` or the JSON string `'null'`, for example when the backend
  returns no form -> code 22 with the label `root`, the same as for `formDef: 42`.
- Example: `formDef` is the widget array without the document around it, for example `[]` while
  the form loads -> code 23, and the message says to pass `{ form: [...] }`.
- Example: an authoring tool saves a repeater before the author adds its template ->
  `{ "kind": "input", "type": "repeater", "path": "contacts" }` gives code 22.
- Example: a form author writes a repeater as a layout, because it holds other widgets ->
  `{ "kind": "layout", "type": "repeater", "children": [] }` gives code 22 with the label
  `form.children[0].type`. The type `repeater` is an input with a `path` and a row layout in
  `props.template`. A display, a layout or an action with that type is an error, also inside
  the row layout of a repeater.
- Example: a form author gives a widget the uid `toString`, `constructor` or `__proto__` ->
  code 22 with the label `form.children[0].uid`. Every JavaScript object has these names, and
  the form keeps the state of a widget in objects keyed by its uid. The 12 names of
  `Object.prototype` are not allowed as a uid, also inside the row layout of a repeater.
- Example: a form author writes the uid `phone[0]` on an input outside a repeater whose row
  widget is `phone` -> code 22 with the label `form.children[1].uid`. The form adds the row
  index to the uid of each widget of a row, so row 0 of `phone` has the key `phone[0]` too. A
  written uid cannot end with an index in brackets, also when no row widget has its key.
- Example: an app writes the definition as an object and puts a function in it. A function is
  not allowed as a widget, as the value of a widget key such as `label`, `validator` or `on`, or
  as a prop:

  ```ts
  const formDef = {
    form: [
      {
        kind: 'input',
        type: 'textinput',
        path: 'name',
        label: ({ $form }) => ($form.isCompany ? 'Company name' : 'Full name'),
      },
    ],
  };
  ```

  -> code 22 with the label `form.children[0].label`. The form never calls the function. A
  definition is JSON, so this label is `"label": "Full name", "label.company": "Company name"`
  with a state `company`. The form does not look for a function inside a prop value or inside
  a validator object: a function there reaches the widget or the validators of the host as it
  is, and the form never calls it.

- Example: a read of the definition object throws, for example a getter of a prop -> code 22
  with the message `The form definition cannot be read:` and the text of the error.

- Example: a JSON form uses the custom rule `{ "type": "custom", "iban": true }`, and the app
  forgot to register `iban` in `customValidators`. Or a registered rule returns a schema with an
  async check, for example a server call. -> no exception and no form health error. The input
  gets an error with code 60 when the form validates (rule 50), and the form does not submit.
- Status: follows.

### 9. Duplicate uids give error code 21, also inside a repeater template

Each widget needs a unique uid, because the form stores state by uid. The uid is unique in the
whole definition: a widget of a repeater template cannot have the uid of the repeater, of another
widget of the template, of a widget outside the repeater, or of a widget in the template of
another repeater.

- Scenario: a form author copies an input in a JSON repeater template and changes only its path
  and label. The copy keeps the uid.
- Example:

  ```json
  {
    "kind": "input",
    "type": "repeater",
    "path": "contacts",
    "props": {
      "template": {
        "kind": "layout",
        "type": "grid",
        "children": [
          {
            "uid": "phone",
            "kind": "input",
            "type": "textinput",
            "path": "contacts.items.home",
            "label": "Home"
          },
          {
            "uid": "phone",
            "kind": "input",
            "type": "textinput",
            "path": "contacts.items.mobile",
            "label": "Mobile"
          }
        ]
      }
    }
  }
  ```

  -> code 21.

- The message names the first uid that repeats in the order of the document: a widget, then its
  children, then the row layout of a repeater.
- Initialization and definition replacement also check the possible instance uids of empty and
  nested repeaters. For example, an input at `a` with type `b[3]` gets the uid `a-b[3]`.
  A widget named `a-b` in a repeater would have that uid in row 3. Core reports code 21 with
  both widgets and MCP reports `duplicateUid`. Give either widget a unique written uid.
  A generated uid ending in brackets is valid when every possible instance uid is unique.
- A rejected duplicate uid blocks submission until the host supplies a usable definition.
- Status: follows.

### 10. A definition error is the first form health value

An app that waits for the first `formHealth` value must not see `ok` for a broken form.

- Scenario: an app shows a loading indicator until the first `formHealth` value. Then it shows
  the form, or an error page for a broken form.
- Example: a form with a duplicate uid:

  ```ts
  form.addEventListener('formHealth', (event) => {
    if (event.detail.status === 'ok') {
      showForm();
    } else {
      showErrorPage(event.detail.message);
    }
  });
  ```

  -> `formHealth` sends the error only, so the app calls only `showErrorPage`.

- Status: follows.

## Validation

The user sees errors on the inputs. The app reads `isFormValid` and `$formIsInvalid`, for example
to disable the submit button. Both must always agree with what the user sees.

An issue injected with `INJECT_VALIDATION_ISSUES` (by the app, or by a widget through the adapter
method `injectValidationIssues`) counts as a message of a validator does: in `isFormValid`, in
`$formIsInvalid` and in `$errors` (rules 12 and 55).

A widget with an error and no computed values (rule 49) is an exception: `isFormValid` is
false while such a widget is an input or has a visible input below it, but `$formIsInvalid` and
`$errors` do not see it. They come from the messages of the visible inputs, and an
input without computed values is not validated, so it has no message of a validator. An issue
injected on such an input counts. So without an injected issue, a submit button with
`disabled: { when: '$formIsInvalid' }` stays enabled, and a press on it sends no submit event.

### 11. A hidden input never makes the form invalid

- Scenario: a checkout form asks for a VAT number only from companies. The user checks "I buy as
  a company", leaves the VAT number empty, and the error shows. Then the user unchecks the box.
- Example:

  ```json
  {
    "form": [
      {
        "kind": "input",
        "type": "checkbox",
        "path": "isCompany",
        "label": "I buy as a company"
      },
      {
        "kind": "input",
        "type": "textinput",
        "path": "vatNumber",
        "label": "VAT number",
        "validator": { "type": "string", "required": true },
        "include": { "when": "$form.isCompany === true" }
      },
      {
        "kind": "action",
        "type": "button",
        "label": "Pay",
        "actionType": "submit",
        "disabled": { "when": "$formIsInvalid" }
      }
    ]
  }
  ```

  -> when the VAT number is hidden, `$formIsInvalid` is false, `isFormValid` is true and
  `$errors.vatNumber` is not set, at once. The Pay button is enabled.

- Scenario: the server rejects the VAT number, and the app injects the issue. Then the user
  unchecks the box, so the input is hidden. -> `isFormValid` is true, `$formIsInvalid` is false
  and `$errors.vatNumber` is not set, at once.
- Status: follows.

### 12. Injected issues update the validity and the expressions at once

Apps inject issues, for example server errors, with `INJECT_VALIDATION_ISSUES`. The issue of a
visible input makes `isFormValid` false and `$formIsInvalid` true, and it is in `$errors`. The
states, the conditions and the values that read them change in the same update.

The form keeps an injected issue until the app removes it with `issues: null`. An edit of the
input, a validation and a language change keep it. So an app with a submit button that has
`disabled: { when: '$formIsInvalid' }` removes the issue when the user changes the input. It
cannot remove it in the click event of that button, because a disabled button sends no event.

The select and the date and time widgets inject their own errors, such as an incomplete date, and
they send `issues: null` at each change of the user. So an edit of such an input also removes the
issue of the app. `setData` removes an error that a widget injected when the new data has another
value for that input. It keeps an issue of the app.

An input that the form shows again is empty when the form has no value for it. So the error that the
old input injected, such as an incomplete date, ends at that time. An error for a value that the form
has, such as a date after `maxDate`, stays. So does an issue of the app, and the error of a `path`
with two visible inputs, because the other input can still show the incomplete text.

- Example: the user types only the day of a date, hides the input with a checkbox and shows it again
  -> the input is empty, it has no error, and the form can be submitted.

Each action with a new message for a visible input computes the form one time. So the issues of
200 inputs need 200 computations.

- Scenario: the server rejects a sign-up because the email is already registered. The app shows
  the error on the email input.
- Example:

  ```tsx
  <GuiForm
    config={{ formDef }}
    formSubmit={async (event) => {
      const result = await signUp(event.data);
      if (result.emailTaken) {
        event.callback({
          type: 'INJECT_VALIDATION_ISSUES',
          payload: { path: 'email', issues: ['This email is already registered'] },
        });
      }
    }}
  />
  ```

  -> the input shows the issue and `isFormValid` is false, so the submit button gets its invalid
  style. An alert with `"include": { "when": "!!$errors.email" }` appears. Clear the issues with
  `issues: null` -> `isFormValid` is true again, and the alert is hidden.

- Example: the app injects the issue `This email is already registered`, and the validator of the
  input fails too -> `$errors.email` and the input have the message of the validator first, then
  the issue of the app.
- Example: the user types only the day in a date input, and the widget injects an error. Then the
  app calls `setData` with a record that has a date for that input -> the error is gone, and
  `isFormValid` is true.

- Status: follows. Not yet for an error of a text that the form never got, such as April 31, when the
  form has an older value for the input. After the input is hidden and shown again, it shows the older
  value, and the error stays until the user edits the input.

### 13. A language change translates the shown validation messages at once

- Scenario: the page has a language menu. The user sees an error, then selects Spanish.
- Example:

  ```ts
  // `translator` is the MutableI18nTranslator in the `localization` of the form config.
  translator.setLang('es');
  ```

  -> the error "This field is required" is in Spanish without another user action.

- Status: follows. Each input that has an error is validated again, so its message is in the new
  language and `$errors` has the new text. An input that was not validated yet gets no error.

### 14. A limit is a validator rule: the user can go over it and sees an error

A length or count limit goes in the validator. The field lets the user type, paste or add past
the limit, shows that the value is over it, and marks the form invalid. No widget enforces a
limit by blocking input.

- Scenario: a short post has a limit of 280 characters. The user pastes a longer draft and
  shortens it in the field.
- Example:

  ```json
  {
    "kind": "input",
    "type": "textarea",
    "path": "post",
    "label": "Post",
    "validator": { "type": "string", "maxLength": 280 }
  }
  ```

  -> the user can paste 300 characters. The counter shows `-20 / 280` in red, and the input
  shows the `maxLength` error.

- Scenario: a team takes at most 5 members. The user adds a sixth and removes another one.
- Example:

  ```json
  {
    "kind": "input",
    "type": "repeater",
    "path": "members",
    "label": "Members",
    "validator": { "type": "array", "maxItems": 5 },
    "props": {
      "template": {
        "kind": "layout",
        "type": "grid",
        "children": [
          {
            "kind": "input",
            "type": "textinput",
            "path": "members.items.name",
            "label": "Name"
          }
        ]
      }
    }
  }
  ```

  -> the add button stays enabled at 5 rows. With 6 rows the form is invalid, and the repeater
  shows the `maxItems` error once focus leaves it.

- Deprecated, to be removed in v3.0.0 (see [DEPRECATIONS.md](DEPRECATIONS.md)):
  - the `maxLength` prop of the textarea and of the markdown editor. It has no effect. Use
    `validator.maxLength`.
  - the repeater's `limit` prop. It disables the add button with no message. Use
    `validator.maxItems`.

- Skipping a repeated tag is not a limit. The tags input skips a tag that the value already
  holds, because the value does not change. `allowDuplicates: true` lets the same tag in more
  than once.
- Scenario: the tags of a contact come from the server and can hold a duplicate, for example
  `['vip', 'vip']`. The tags input skips a repeat that the user types, but it does not check
  the loaded value.
- Example:
  `{ "kind": "input", "type": "tags", "path": "labels", "label": "Labels", "validator": { "type": "array", "uniqueItems": true } }`
  with the value `['vip', 'vip']` -> the value is invalid.
- Status: follows. The textarea, the repeater, the tags input and the `uniqueItems` rule work
  this way.

### 15. An input with no value

`undefined`, `null` and an empty text mean that an input has no value. The rule is the same for
each validator type of GolemUI:

- An optional input with no value is valid. No other rule of its validator runs.
- A required input with no value shows one message, and no other rule of its validator runs. The
  message is the first text that exists: `messages.required`, `messages.invalid`, "This field is
  required". An empty text does not count, such as a translation that nobody wrote yet.

The validation does not change the data. The form keeps the `null` or the empty text, and the submit
sends it.

`null` is a value in the data of the form, but it is no value for the validation. This includes the
`null` of a picked option whose `value` is `null`. An optional input accepts it, and a required input
shows the message above. The rules `const` and `enum` do not change this, also when they contain
`null` or an empty text.

These values are not empty, so the other rules check them:

- `false` and `0`. A required checkbox accepts `false`.
- A text of only spaces.
- `NaN`, which is no valid number.
- The empty list. It is valid for an optional input. A required input refuses it with
  `messages.required` or "This field is required". The rule `minItems` checks it in both cases.

An input of one date or time, such as `dateInput`, is not empty when the user empties only one part,
such as the day. The form holds `null`, and the input shows its own error, such as "Incomplete date".
A required input shows its message for no value too. The submit is not sent, also when the user
presses Enter inside the input, and also when an app submits the form at each change.

A `custom` validator is a rule of the host, so it gets `null`, the empty text and the empty list, and
it decides what they mean. For an optional input it does not get `undefined`.

A rule with a wrong value does not change this. Examples are the `pattern` `[a-`, which is no
regular expression, and the unknown `format` `phone`. An optional input with no value is valid, and
a required one shows the message above. Rule 50 says what an input with a value shows.

- Scenario: an optional nickname field has a minimum length. The user types a letter, changes
  their mind and deletes it.
- Example:

  ```json
  {
    "kind": "input",
    "type": "textinput",
    "path": "nickname",
    "label": "Nickname",
    "validator": { "type": "string", "minLength": 3 }
  }
  ```

  -> the user types `a`, deletes it and leaves the field -> no error.

- Scenario: a saved contract has no end date, so the server sends `null`. The user opens the
  contract, changes nothing and saves it.
- Example:

  ```json
  {
    "kind": "input",
    "type": "dateInput",
    "path": "contractEnd",
    "label": "Contract end",
    "validator": { "type": "string", "format": "date" }
  }
  ```

  -> no error, and the submit sends `{ "contractEnd": null }`. With `"required": true`, the submit
  is not sent and the input shows "This field is required".

- Status: follows. The validators of GolemUI look for an input with no value before the rules of
  its type run.

### 80. A number with decimals in an `integer` shows the text of `invalid`

The validator `integer` accepts only whole numbers. A number such as `1.5` shows `messages.invalid`,
the same text as a value that is no number. `messages` has no own key for the decimals. With no
`messages.invalid`, the input shows the English text of the validation library.

A number above 9007199254740991 or below -9007199254740991 shows `messages.invalid` too. JavaScript
cannot hold each whole number there exactly, so the form could send another number than the typed
one.

- Scenario: a form asks for the number of guests. The user types 1.5.
- Example:

  ```json
  {
    "kind": "input",
    "type": "number",
    "path": "guests",
    "label": "Guests",
    "validator": {
      "type": "integer",
      "messages": { "invalid": "Write a whole number" }
    }
  }
  ```

  -> the input shows "Write a whole number", and the form does not submit.

- Scenario: a form asks for the number of a parcel, which has 17 digits.
- Example: the same validator, and the user types 12345678901234567. JavaScript reads it as
  12345678901234568 -> the input shows "Write a whole number", and the form does not submit. Use a
  text for such a number: a `textinput` with the validator
  `{ "type": "string", "pattern": "^[0-9]+$" }` keeps each digit.
- Status: follows.

## Visibility

### 16. `include` and `exclude` on one widget

`include.when` shows a widget when its expression is true. `exclude.when` hides a widget when its
expression is true. With both, the widget is visible only when `include` is true and `exclude` is
false.

- Scenario: the VAT number is shown only to companies, and never to customers in the US.
- Example:

  ```json
  {
    "kind": "input",
    "type": "textinput",
    "path": "vatNumber",
    "label": "VAT number",
    "include": { "when": "$form.customerType === 'company'" },
    "exclude": { "when": "$form.country === 'US'" }
  }
  ```

  -> a private customer in Spain: `include` is false and `exclude` is false, so the input is
  hidden.

- Status: not yet. The form uses only the `exclude` result, so the input is visible.

## Repeater

### 17. The state of a row belongs to the row

A row has state besides its data: touched (it decides if the error shows), its errors, and prop
overrides that the app sets by path (for example `readonly` on `people.1.name`). This state
belongs to the item in the row, not to the position. When the user adds, removes or moves a row
with the repeater controls, the state moves with its row.

- Scenario: a team list where the server approves members. The app makes the name of an approved
  member read-only:

  ```ts
  event.callback({
    type: 'OVERRIDE_WIDGET_PROP',
    payload: { path: 'people.1.name', prop: 'readonly', value: true },
  });
  ```

- Example: rows `[Alice, Bob]`, `name` is required. The app makes Bob's name read-only. The user
  clears Bob's name, and the error shows. Then the user removes Alice -> Bob is now row 0. His
  name is still read-only and still shows the error. A new row added later is not read-only.
- `setData` with a new array is different. The form cannot know which new row was which old row,
  so the state stays at the positions.
- When a control removes a row, each survivor keeps its own last computed widget, conditions
  and cached expression results, including those in nested rows. Uids and paths use the new
  position. Expressions reading `$index` see the new index. A survivor whose greeting never
  computed successfully still has no greeting after moving into the removed row's position.
- An error that a widget reports itself stays at its position: a rejected date such as 02/31/2026,
  a date out of bounds, a value that matches no option. A rejected date is text inside the web
  component, and that text stays at the position, so the error stays next to it.
- The Remove button reports the removed row with `rowChange` in `SET_WIDGET_DATA`. Adding a row needs
  no report, because the control appends it and no other row changes its position. No control moves
  a row yet, and `rowChange` has no type for it.
- Status: follows for touched state, validator errors, errors that the app injects and prop
  overrides. Not yet for two cases of an error that a widget reports. A date out of bounds moves
  with its row, but its error does not. A row with a date that moves into the position of a rejected
  date shows the old error until the user edits the date.

### 18. A disabled or readonly repeater locks Add and Remove

A read-only repeater renders its rows with no Add and no Remove button. A disabled repeater renders
both buttons with the `disabled` attribute. With both flags, there are no buttons. Adding and
removing do nothing while either flag is set, also when code calls the handlers. The host element
gets the class `gui-repeater--readonly` or `gui-repeater--disabled`.

The flags do not pass down to the rows. A widget of the template is read-only or disabled by its
own `readonly` or `disabled`, so one state or one `$meta` value drives the repeater and its template
widgets together. No layout passes these flags to its children yet. A rule for every container at
once belongs to v3.0.

- Scenario: an order cannot change after its approval. The author makes the order lines read-only
  when the status is "approved".
- Example: `{ "kind": "input", "type": "repeater", "path": "lines", "readonly": { "when": "$form.status === 'approved'" }, ... }`
  with the same `readonly` on the inputs of the template -> once approved, the rows show their
  values in read-only inputs, and there is no Add and no Remove button.
- Status: follows.

### 19. A repeater blur event fires when the focus leaves the whole repeater

`on: { blur }` on a repeater is for "the user is done with this list". Moving between its inputs
is not leaving it.

- Scenario: the app saves the team list to the server when the user leaves the list.
- Example: a JSON repeater at `team` with Name and Role inputs in its template, and
  `"on": { "blur": "saveTeam" }` -> the focus moves from Name to Role (same repeater), then to an
  input outside -> one `saveTeam` event.

- Status: not yet. Every move between two inputs of the repeater sends a blur event, so this
  example sends two, and the app saves two times.

### 20. Keyboard focus is not lost when the host changes the rows

- Scenario: several users edit the same list. The app polls the server and calls `setData` with
  the new rows while a keyboard user types in the list.
- Example: rows `[Alice, Bob, Carol]`, the focus is in Carol's input, the app calls
  `setData({ rows: [Bob, Carol] })` -> the input of row 2 is removed, and the focus moves to the
  same input of the last row, row 1, which now shows Carol.
- The user removes the last row with its Remove button: the focus is not moved, so it goes to
  `document.body`. A moved focus would let a held Enter key remove one row after another.
- The last row does not have the same element: another element of that row gets the focus, never
  a Remove button. When the row has no such element, the focus goes to `document.body`.
- No row is left: the Add button gets the focus. If there is no enabled Add button, the focus goes
  to `document.body`.
- The rows are keyed by position, so the focus follows a position, not a record. When the host
  removes the record of the focus, the focus stays in the same input at its position, or moves to
  the same input of the new last row when its position is gone. That input shows another record.
- Status: follows.

## Tabs and accordion

### 21. `defaultOpen` is read once, when the layout mounts

`defaultOpen` chooses the first selected tab, or the open sections of an accordion. After that,
only the user changes the selection. The one exception is a refused submit, or a step `validate` of an
app (rule 77).

- Scenario: a customer form opens on the "Company" tab for companies. A state sets
  `defaultOpen`. The user opens the "Address" tab, then changes the customer type above the tabs.
- Example: the state `isCompany` is `"$form.customerType === 'company'"`, and the props of the
  tabs are:

  ```json
  {
    "tabs": [
      { "uid": "person", "label": "Person" },
      { "uid": "company", "label": "Company" },
      { "uid": "address", "label": "Address" }
    ],
    "defaultOpen": "person",
    "defaultOpen.isCompany": "company"
  }
  ```

  -> the user is on "Address" and changes the type to company -> "Address" stays selected.

- Status: follows in Angular and Lit. Not yet in React and Vue. React and Vue switch the tab when
  the state changes, and the Vue accordion can open a section again after the user closed it.

### 22. The selected tab always shows its panel

- Scenario: the app keeps the open tab in the URL (`?tab=billing`) and passes it as
  `defaultOpen`. An old link names a tab that was renamed.
- Example: tabs with `"renderMode": "activeOnly"` and `"defaultOpen": "billing"`, and no tab
  `billing` -> the first tab is selected and its panel is shown.
- Scenario: the child of the "Billing" tab is shown only for paid plans, and the user has a free
  plan.
- Example: the child of the `defaultOpen` tab is hidden at mount -> the tab that is selected shows
  its panel.
- Scenario: an agent gives the form a new definition (rule 35) while the user is on the "Billing"
  tab, and the new definition gives that tab another uid.
- Status: not yet. The `gui-tabs` element selects the first tab, but the form shows no panel. The
  area under the tabs is empty.

### 23. A tab whose child becomes hidden stays selected

- Scenario: the user is on the "Company" tab, then changes the customer type above the tabs to
  person. An `include.when` hides the child of the "Company" tab.
- Example: the user is on tab C, then the child of C is hidden by `include.when` -> tab C stays
  selected and the area under the tabs is empty, until the user selects another tab.
- Why: selecting another tab without a user action would surprise the user.
- Status: follows.

### 24. A moved Lit form keeps its selected tab and open sections

Moving a `gui-form` to another parent element keeps its data. It must keep its layout state too.

- Scenario: a page has a button that opens the form in a larger dialog. The app moves the same
  `gui-form` element into the dialog.
- Example:

  ```ts
  dialog.append(formElement);
  dialog.showModal();
  ```

  -> the user had selected tab B before the move -> tab B is still selected.

- Status: follows.

### 77. A refused submit opens the part with the first wrong input

A part is a tab, a section of an accordion, or the side drawer of a narrow `sidebar`. When the form
refuses a submit and the user sees no wrong input, the form opens the part with the first wrong input
of the document. A wrong input is a visible input (rule 11) with a message, or an input that blocks
the submit with an error (rule 49).

- While one wrong input is in an open part, or outside the parts, nothing opens.
- Parts inside parts open from the outside to the inside, for example a tab, and then the section of
  an accordion in it. In a repeater, only the parts of the row with the wrong input open.
- A layout can come to the page after the submit, because its code still loads or because it was in a
  closed part. Its part opens then. It does not open when the input is not wrong any more, or when the
  form sent a later submit.
- An open section of an accordion stays open, unless the accordion has `singleOpen`.
- The layout sends its `change` event, as after a click of the user.
- The focus stays where it is. When it is in the part that closes, it goes to the button of the part
  that opens. The drawer moves the focus to its first control, as after a click on its button.
- It does not matter who starts the submit: a button, the Enter key, or `requestSubmit()` in the code
  of the page.
- A step `validate` of an app opens the part in the same way after a click, for example on a button in
  a dialog. A second click on this button opens it again. The step opens nothing after another event,
  such as `change`, or when the user typed during an earlier step, because the user can work in
  another part then. A text that the input did not send to the form yet, such as an incomplete date or
  a tag, does not count as typed. The step also opens nothing while the record of a page with a
  `draft` loads.
- A message that the app adds later opens nothing, because the user can work in another part then. The
  next refused submit opens its part.
- A step `formErrors` of an app adds such a message. The next submit of an app removes it before the
  validation, so its part stays closed. Add a step `toast` that says what is wrong.
- A layout of a custom widget that hides its children is not part of this rule. The form does not know
  that they are hidden.

- Scenario: an order has the tabs "Customer" and "Address". The user fills in "Customer" and clicks
  "Save", and a required input in "Address" is empty.
- Example:

  ```json
  {
    "form": [
      {
        "kind": "layout",
        "type": "tabs",
        "uid": "order",
        "props": {
          "tabs": [
            { "uid": "customer", "label": "Customer" },
            { "uid": "city", "label": "Address" }
          ]
        },
        "children": [
          { "kind": "input", "type": "textinput", "uid": "customer", "path": "customer" },
          {
            "kind": "input",
            "type": "textinput",
            "uid": "city",
            "path": "city",
            "validator": { "type": "string", "required": true }
          }
        ]
      },
      { "kind": "action", "type": "button", "label": "Save", "actionType": "submit" }
    ]
  }
  ```

  -> a click on "Save" sends no submit event and selects the tab "Address". The input shows its
  message.

- Why: the message in a closed part is not on the screen, so the user sees no reason why nothing
  happens. Rule 23 is different: there the user did not ask the form for anything.
- Status: follows. In a running app, a step `validate` opens no part while the code of its layout
  still loads.

## Form component

### 25. A new config replaces the form completely

When the app passes a new config object, the form starts again from the new config.

- Scenario: a page shows a list of customers and a form for the selected one. When the user
  selects another customer, the app passes a new config:

  ```tsx
  <GuiForm config={{ formDef, formName: `customer-${customer.id}`, data: customer }} />
  ```

- It uses the new `formName`. A new config with no `formName` gets the generated id of the form
  component. Status: follows in React, Angular, Vue and Lit.
- It follows the translator of the new config. For example, the app loads a translator for each
  language and passes the new one in the config. Status: follows in React, Angular, Vue and Lit.
- No field is touched, and the app gets no event for the blur of the removed input. For example,
  the user types in a field and presses a keyboard shortcut that opens the next customer, so the
  focus is still in the field. Status: follows in React, Angular, Vue and Lit.
- It initializes once, and `formHealth` sends one value. For example, a middleware that logs
  each form start logs one start. Status: follows in React, Angular, Vue and Lit.

### 26. `setData` before the form has started keeps the values

The form element exists before it has started (Lit: before its first update, Angular: before its
config is applied). A `setData`, `setMeta` or `setHealth` call in that time must not be lost. The
last call replaces the `data` or `meta` of the config, like a call after the start. A `setHealth`
call is applied when the form has started, so the first health value is the health of the started
form (`ok` or the error of the start), and the health of the call follows.

A new config is a similar case, but the frameworks differ.

In Lit, the form gets the new config when the app assigns the property `config` (or `validators`
of `gui-core-form`), and it starts with it in the next update. A call between these two moments
belongs to the new form and follows the rule above. The old form gets nothing from it. On a form
that has started before, a call that was made for a config that never starts is dropped: when the
app assigns config B, calls `setData` and assigns config C in the same task, the form starts once,
with the data of C. A form that has never started keeps every call for its first start. When no
start follows, because the config became `undefined` again, the form that is there gets the call.

In Angular, React and Vue, the form gets a new config in its next render (Angular: the next change
detection pass, also after `ComponentRef.setInput`). A call before that goes to the old form, and
then the new config replaces that form (rule 25).

In React, the form starts with the new config in an effect after that render. In that effect an
object ref of the app (`useRef`) gets the handle of the new form. So a call from a `useEffect` of
the component that renders the form reaches the new form and follows the rule above. The new form
mounts its widgets after the calls of that effect, so the first render of each widget has the
result of these calls, for example the data of a `setData` call. Each handle calls only its own
form, so a late call through the handle of the old form never reaches the new form.

- Scenario: a page creates the form, fills in a draft that it saved in `localStorage`, and then
  adds the form to the page.
- Scenario: a Lit page shows a form for the selected customer. When the user selects another
  customer, the page assigns the config of that customer and fills in the draft that it saved for
  them.
- Example:

  ```ts
  const form = document.createElement('gui-core-form');
  form.config = { formDef };
  form.setData({ name: 'Ann' });
  document.body.append(form);
  ```

  -> the form starts with `name: 'Ann'`.

- Example, a Lit form that is on the page:

  ```ts
  form.config = { formDef, data: { name: 'Bea' } };
  form.setData({ name: 'Ann' });
  ```

  -> the new form starts with `name: 'Ann'`, and the old form gets no `setData` call.

- Example, a React page that passes the config of the selected customer:

  ```tsx
  useEffect(() => {
    formRef.current?.setData(loadDraft(customer.id));
  }, [config]);
  ```

  -> the form of the new config shows the draft, and the old form gets no `setData` call.

- Status: follows for the first start. For a new config: follows in Lit. Vue starts the form in the
  render in which it gets the new config, so no call can come between. Angular starts the form in
  the change detection pass in which it gets the new config, but after the lifecycle hooks of that
  pass, so a call from `ngOnChanges`, `ngOnInit` or `ngDoCheck` of another directive in that pass
  is lost. React follows for a `useEffect` of the component that renders the form. A call that runs
  before the form has started with the new config is lost: a call from a `useLayoutEffect` of that
  render, and a call from a `useEffect` of a component that renders before the form. A callback ref
  gets the handle of the new form one render later, so a call through a handle that a callback ref
  stored is lost in that effect too.

### 27. The native `submit` event does not reach ancestor elements

The form handles its own `submit` event and reports it with `formSubmit`. A `submit` listener on
an ancestor, for example of an outer page form, must not run for it.

- Scenario: the page has a script that listens to `submit` on `document`, for example to send
  each page form with `fetch` or to track submits. The script must not handle the GolemUI form.
- Example:

  ```ts
  document.addEventListener('submit', (event) => {
    sendWithFetch(event.target);
  });
  ```

  -> the listener is not called when the GolemUI form submits.

- Status: follows in Vue. Not yet in React, Angular and Lit. The page of a running app follows it in
  each app component (rule 68).

### 28. Nothing is sent after the form is removed

- Scenario: a dialog has a dropdown that searches cities on the server. The user types "Bar" and
  closes the dialog before `inputDebounce` ends.
- Example:

  ```json
  {
    "kind": "input",
    "type": "dropdown",
    "path": "city",
    "label": "City",
    "validator": { "type": "string" },
    "on": { "filter": "searchCities" },
    "props": { "items": [], "inputDebounce": 300 }
  }
  ```

  -> the dialog closes 100 ms after the last key press -> no `searchCities` event is sent.

- Status: follows. A pending debounced call is canceled when the widget is removed.

### 29. An unknown `itemRenderer` uses the default renderer

- Scenario: several apps use the same JSON form. One app does not register the item renderer
  that the form names, or the name has a typo.
- Example:

  ```json
  {
    "kind": "input",
    "type": "list",
    "path": "car",
    "label": "Car",
    "props": {
      "items": [{ "model": "Model S" }, { "model": "Corolla" }],
      "labelField": "model",
      "itemRenderer": "carItem"
    }
  }
  ```

  with no `carItem` in the `itemRenderers` of the config -> the items render with the default
  renderer, labelled by `model`. In dev mode the console warns once, naming `carItem` and the
  renderers the form registers.

- Status: follows in React, Vue, Lit and Angular.

### 30. A layout hidden at mount has `children: []`

A custom layout widget of the four frameworks reads `templateData.children`. Its type is an
array, so it must always be one.

- Scenario: an app has a custom "card" layout widget that renders `templateData.children.map(...)`.
  A card has an `include.when` that is false when the form starts.
- Example: a layout that is hidden at mount -> `templateData.children` is `[]`, and a custom
  widget can call `children.map`.
- Status: follows in the four frameworks.

### 31. A submit validates the form once

A form whose health is not `ok` sends no submit event. A form that has no definition it can use
sends none either, also after the app sets the health to `ok`: its first definition was refused, or
a new definition has one uid two times (code 21). After another refused `replaceDefinition` (rule
35) the form keeps the definition of before, and it sends the event again when the health is `ok`.

- Scenario: a sign-up form has a Sign up button. The app has a middleware that logs every store
  action, and a custom validator that counts its runs. The user clicks Sign up once.
- Example:

  ```json
  { "kind": "action", "type": "button", "label": "Sign up", "actionType": "submit" }
  ```

  -> one click gives one `VALIDATE_ALL` action, and each validator runs once. The click event goes
  out first, then the form submit validates. This holds when a widget set that has no form element
  calls `onClick` and then `onSubmit`. A widget that calls only `onClick` does not validate.

- Example: the app calls `form.setHealth({ status: 'errored', code: 10_001, message: 'Offline' })`,
  and the user clicks Sign up -> no submit event. The app calls
  `form.setHealth({ status: 'ok' })`, and the user clicks again -> one submit event.
- Example: the code of one widget cannot be loaded (code 30), and the user clicks Sign up -> no
  submit event. In this state the form computes no condition, so an input that must appear now
  would be missing in the data. Rule 52 says when a load counts as failed.
- Status: follows.

### 32. Two forms on one page share no DOM id

Every DOM id a widget renders starts with the form's `formName`: the control, its label, hint and
errors, popups, list options, tab and accordion parts, and the widget's host element. So a `for`,
`aria-describedby` or `aria-controls` points at the field of its own form. The widget uid does not
change: the store, form events, `after` references and `data-cy` attributes keep it.

- Scenario: a page has a login form and a newsletter form, and both have an `email` field.
- Example:

  ```tsx
  <GuiForm config={{ formDef: login, formName: 'login' }} />
  <GuiForm config={{ formDef: newsletter, formName: 'newsletter' }} />
  ```

  -> the inputs have the ids `login-email-textinput` and `newsletter-email-textinput`, and a click
  on the newsletter label focuses the newsletter input. Both keep
  `data-cy="email-textinput_textinput"`. A form without a `formName` generates one, so its ids are
  scoped too. An element of GolemUI Components used on its own takes no prefix.

- Status: follows.

### 33. `setHealth` with an error freezes the form until `{ status: 'ok' }`

The app can report an error that the form cannot see, for example a server that cannot be
reached. `setHealth` sets the form health from outside, next to `setData` and `setMeta`. The form
shows the error like one of its own.

- Scenario: a form saves each change to the server. The server goes down, and the app must stop the
  user from making changes that cannot be saved.
- Example:

  ```ts
  form.setHealth({ status: 'errored', code: 10_001, message: 'The server cannot be reached' });
  // Later, when the server is back:
  form.setHealth({ status: 'ok' });
  ```

  -> the form sends `formHealth` with the error, shows the `formHealthBoundary` and stops
  updating: a `setData` call does not change the inputs, and a submit sends no event (rule 31).
  `{ status: 'ok' }` hides the boundary, sends `formHealth` again, and the user can type again. It
  also shows what came while the form was frozen: the data of `setData`, the injected issues (rule
  12) and the definition of `replaceDefinition` (rule 35). Codes below 1000 belong to the library:
  the ones below 100 to the core, and the ones from 100 to 999 to the runtime of `@golemui/apps`.

- Status: follows.

### 34. `getData` returns the data a form event would carry

`getData()` returns a copy of the form data without the values of hidden inputs, the same `data`
as a form event sent at that moment. A change to the copy does not change the form. Before the
form has started, it returns the data the form will start with: the data of the last `setData`
call (rule 26), else the `data` of the config, else `{}`. The form has not decided yet which
inputs are hidden, so this data is not pruned.

- Scenario: an app replaces the definition on screen with a new version. A new config starts the
  form again (rule 25), so the app reads the data first and passes it in the new config:

  ```ts
  form.config = { formDef: nextFormDef, data: form.getData() };
  ```

  To keep the form on the screen and what the user did, `replaceDefinition` gives it the new
  definition without a new start (rule 35).

- Example: the user typed `Grace` in `name`, and `secret` is hidden -> `getData()` returns
  `{ name: 'Grace' }`, and the new form shows `Grace`.
- Example: a Lit form that is not in the page yet, `form.config = { formDef, data: { name: 'Ada' } }`
  and `form.setData({ name: 'Bob' })` -> `getData()` returns `{ name: 'Bob' }`.
- Status: follows in React, Angular, Vue and Lit.

### 35. `replaceDefinition` gives the form a new definition and keeps what the user did

`replaceDefinition(formDef)` of the form handle gives the form on the screen a new definition. The
form does not start again (rule 25). It keeps its data, its `meta`, its language and what the user
did.

- A widget of the new definition is the widget of before when it has the same uid. While it stays
  in the same layout, it keeps its DOM node, its focus and the text that the user types, and it
  sends no `load` event. A widget that moves into another layout gets a new component: it keeps
  its value, it loses its focus, and it sends `load` again. A widget whose values are all the same
  does not render again.
- The value, the touched state and the validation result of an input belong to its path. They stay
  while the new definition has an input with that path. An input that keeps its uid and gets
  another path starts as a new input: it shows the value at the new path, and it sends `load`
  again. A widget that gets another type sends `load` again too. So the `load` handler of a widget
  can run more than one time, as in React when a condition hides a widget and shows it again.
- The value of an input that the new definition does not have is removed from the data.
- A definition that cannot be used gives its form health error (rule 8), and the form keeps the
  definition that it has. The next definition that can be used clears the error. While the form
  has an error that only the app clears (rule 33), that error stays the form health, and only a
  `console.error` reports a definition that cannot be used.

The new definition changes the form only when the form can compute it. An error of one widget
(rule 45) does not stop that: the form shows the definition, and that widget has an error. A
definition whose computation fails as a whole (rule 51) waits: the form keeps its widgets and its
data, and the form health is errored. A newer definition takes the place of a definition that
waits.

- Scenario: an agent builds a form in steps. The user types into the first input while the agent
  adds the next one.
- Example:

  ```tsx
  const formRef = useRef<FormComponentHandle>(null);
  // In a handler, when the next step of the agent comes:
  formRef.current?.replaceDefinition({ form: [nameInput, vatInput] });
  ```

  -> the user typed `Ada` in `name`, and the caret is after the `A` -> `name` shows `Ada` with the
  caret at the same place, and the form shows `vat` too.

- Example, a text that the form cannot compute yet: the new definition has an input with the label
  `"Phone of {{ $form.contact.name }}"`, and the data has no `contact` -> the form shows the new
  definition, the form health stays `ok`, and that input has an error with code 40 and no
  computed values (rule 45). When `setData` brings a record with `contact.name`, the input shows
  with its label.
- Example, a definition that waits: the new definition has a repeater `items` whose row input has
  the path `other.items.name`, which is outside the row, and the data has one row in `items` ->
  the form reports code 11 and shows the inputs of before with their values. When `setData` sets
  `items` to an empty list, the form shows the new definition.
- Example, a definition that comes while the form is frozen (rule 33):

  ```ts
  form.setHealth({ status: 'errored', code: 10_001, message: 'The server cannot be reached' });
  form.replaceDefinition(nextFormDef);
  // Later, when the server is back:
  form.setHealth({ status: 'ok' });
  ```

  -> the form keeps the error and the inputs of before. `{ status: 'ok' }` shows the new
  definition.

- Example, the order of a definition and its data: the form shows `name` and `nickname`, and the
  new definition has only `name`. The app sends the definition first, and then the data that must
  stay:

  ```ts
  form.replaceDefinition(definitionWithoutNickname);
  form.setData({ name: 'Ada', nickname: 'Countess' });
  ```

  -> the data is `{ name: 'Ada', nickname: 'Countess' }`, also when the definition waited: a value
  that `setData` sets while a definition waits stays when the form computes that definition. A
  text that the user types into `nickname` in that time is removed. With `setData` before the
  definition, the data is `{ name: 'Ada' }`.

- Example, a definition right after a new config (rule 26): the app passes the config of the
  selected customer, and an effect sends the definition that an agent made for that customer:

  ```tsx
  useEffect(() => {
    formRef.current?.replaceDefinition(definitionOfAgent);
  }, [config]);
  ```

  -> the form of the new config shows the definition of the agent first. An input that only the
  `formDef` of the config has never mounts, and each `load` event has the event name of the
  definition of the agent. A `setHealth({ status: 'ok' })` call before it in that effect does not
  change this result. The form shows the `formDef` of the config, and its widgets send their
  `load` events, when the definition waits (after a `setHealth` call with an error until
  `{ status: 'ok' }`, or for a repeater row that the form cannot build) and when the form cannot
  use the definition (rule 8).

  The effect also runs at the first mount, after the form has rendered the `formDef` of the first
  config. When the widget components are loaded before that render (with `preloadFormWidgets`, as
  in a page that renders on a server), the widgets of that `formDef` mount and send their `load`
  events before the definition of the agent comes. So a definition that must show from the start
  belongs in the `formDef` of the first config.

- Status: follows in React, Angular, Vue and Lit. A call right after a new config goes to the form
  of that config in React (from an effect, as above) and in Lit. In Angular and Vue the new config
  reaches the form at the next change detection or the next update, so a call before that goes to
  the form on the screen, and the new config then starts the form again without it.

## Events and expressions

### 36. An `on` value is an event name

In a form definition, each `on` value is the name of the event, a string. The host handles the
event in its `formEvent` handler.

- Scenario: a widget set built directly on `@golemui/core` chooses the event name with a function:
  `on: { click: ({ $form }) => ($form.isDraft ? 'saveDraft' : 'publish') }`.
- Example: that definition gives code 22 with the label `form.children[0].on.click` (rule 8).
  Use one event name, for example
  `{ "kind": "action", "type": "button", "label": "Publish", "on": { "click": "publish" } }`,
  and read `event.data.isDraft` in the host `formEvent` handler.
- Status: follows.

### 37. `$log` works in every expression

`$log(value)` logs a value and returns it, to debug an expression.

- Scenario: a form author wants to know why a label shows the wrong total.
- Example:

  ```json
  {
    "kind": "input",
    "type": "number",
    "path": "tip",
    "label": "Tip for a total of {{ $log($form.total) }}"
  }
  ```

  -> the form logs the value and shows it in the label, as `$log` does in `when`. The same works
  in an i18n param.

- Status: follows.

### 38. An i18n param keeps the value it has

The translator receives each param with its own value. A literal param keeps its type, and an
expression param gives its result, also when the result is `null` or `undefined`.

- Scenario: one translation key gives "Choose up to 1 topping" or "Choose up to 3 toppings". The
  app uses i18next plural keys, which need the `count` param as a number.
- Example:

  ```json
  {
    "kind": "input",
    "type": "tags",
    "path": "toppings",
    "label": { "key": "toppings.choose", "params": { "count": 3 } }
  }
  ```

  -> the translator receives `{ count: 3 }`, a number, so i18next picks the plural form.

- Scenario: a greeting reads the middle name of the user, and the user has no middle name.
- Example: params `{ middle: '$form.middleName' }` and data `{ middleName: null }` -> the
  translator receives `{ middle: null }`. The text `$form.middleName` never reaches the user.
- Status: follows.

### 39. A form event names the widget that sent it

Every form event carries `widget`: the `uid` and the `type` of the widget that sent it, and its
data `path` when the widget is an input. Inside a repeater, `uid` and `path` are the ones of the
row. The submit event has no `widget`.

- Scenario: a form that a model writes has one generic `load` handler for many inputs. The host
  cannot give each input its own event name, so it reads the sender from the event.
- Example:

  ```json
  {
    "uid": "users",
    "kind": "input",
    "type": "repeater",
    "path": "users",
    "props": {
      "template": {
        "kind": "layout",
        "type": "grid",
        "children": [
          {
            "uid": "name",
            "kind": "input",
            "type": "textinput",
            "path": "users.items.name",
            "on": { "change": "changed" }
          }
        ]
      }
    }
  }
  ```

  -> the user types in the second row, and the event has
  `widget: { uid: 'name[1]', type: 'textinput', path: 'users.1.name' }`. A button has no `path`
  key: `widget: { uid: 'save', type: 'button' }`.

- Status: follows.

### 40. An evaluation that needs too much work stops with the `strict` policy

One evaluation of an expression has two limits: 1000000 steps, and 10000000 built characters,
list items and object keys. With `expressionPolicy: 'strict'`, an evaluation that passes a limit
stops, and its widget gets an error with code 50 (rule 45). For an expression of `states`, the
form health gets that code. With the default policy `'warn'`, the form prints one warning in dev
mode and the expression runs to the end. An expression with `'warn'` that runs
inside an evaluation of an expression with `'strict'` has no count.

A call counts 1 step. Each call of an arrow function counts 1 step, and 1 more for each 8 units
of the function. A parameter, a name, a literal, an operator, a call, a property read and a
template are 1 unit each, and a group, a property name and a comma are no unit. A name that is
not a parameter of the function counts 1 unit for each arrow function around it. A list literal
and an object literal are 3 units, each key of an object literal is 2 units more, and an arrow
function that the call creates is 8 units. A list method whose function is not an arrow
function written in the call, such as `$form.rows.map($fn.format)`, counts 1 step for each
item. A text or a list whose content is read counts 1 step for each 1000 characters or items. A
search, a comparison of two texts, a conversion and the characters that `trim` removes count
more. A list that is converted to a text counts 1 step for each item. A number that is not a
safe integer, such as 19.99, counts 1 step for each 2 characters of its text each time it is
written as a text, and 1 step for each character as an item of a list that is converted to a
text. A text that is converted to a number counts 1 step for each 100 characters, and 1 step more
for a text of 20 or more characters. Two texts that an operator compares count 1 step for each
500 characters of the shorter text. `===`, `!==`, `==` and `!=` count only two texts of the same
length. A search for a text in an array counts 1 step for each 10 items, and the length of the
text for each item, divided by 500. A search of a text in a text counts the places where the
searched text fits in the text, times the length of the searched text, divided by 500. When the
searched text is not empty, the search also counts 1 step for each 25 of these places. These five
counts add up over the evaluation, also when one operation counts less than 1 step: 50
conversions of a text of 2 characters count 1 step.
`trim` counts 1 step for each 100 characters that it removes.
Each text, list and object that the expression builds counts as built, also one that it builds
only to build the next one. A chain of `+`, such as `$form.a + $form.b + $form.c`, counts only the
text of the whole chain. The limits do not bound the work of a host function (`$fn.<name>`).
The result of an expression in a text with `{{ }}` and other text around it, or in the `label` of
an input or of an action, is converted to a text. That conversion counts in the evaluation, before
the text is written: a list counts 1 step for each item, and its text counts as built.
A value that keeps the type of its result (rule 42) is not converted, so no conversion counts. The
limits do not bound the work of a widget on such a result. A result can hold one list at many
places, and a widget that reads each place reads the list each time.

- Scenario: a model writes the expressions of a form. One expression runs three loops, one inside
  the other, over a table of 200 rows. The innermost function runs 8000000 times, and the page
  does not answer while it runs.
- Example:

  ```json
  {
    "kind": "display",
    "type": "app-heading",
    "props": {
      "text": "{{ $form.rows.map(a => $form.rows.map(b => $form.rows.map(c => a.id + b.id + c.id))).length }}"
    }
  }
  ```

  -> with `expressionPolicy: 'strict'` and 200 rows, the heading has an error with code 50, and
  its message names `EXPRESSION_TOO_MANY_STEPS`. With 20 rows the innermost function runs 8000
  times, and the heading shows `20`.

- Scenario: an expression adds the name of each row to one text.
- Example: `{{ $form.rows.reduce((text, row) => text + row.name, '') }}` with 2000 rows and names
  of 20 characters -> each call builds a longer text, 40020000 characters in total, so the
  evaluation stops with `EXPRESSION_BUILDS_TOO_MUCH`.
  `{{ $form.rows.map(row => row.name).join('') }}` gives the same text and builds 42000.
- Scenario: an expression builds a list in steps. The list of each step holds the list of the
  step before two times. A text shows the result.
- Example: `"Rows: {{ [0, 0, 0].reduce((list, zero) => [list, list], []) }}"` with 28 zeros in
  the first list -> the text of the result would have 268435455 commas. With
  `expressionPolicy: 'strict'` the evaluation stops with `EXPRESSION_TOO_MANY_STEPS` before the
  text is written. The same expression as the whole value, `"{{ [0, 0, 0].reduce(...) }}"`, counts
  29 steps and passes no limit. The widget gets a list with 536870910 places for an item.
- Status: follows.

### 41. A config key gives a key of `meta` a scope name of its own

`metaScopeRoots` is a list of names. Each name makes a scope value: with
`metaScopeRoots: ['user']`, an expression reads `meta.user` as `$user`, in each place in which
it can read `$meta`. `$user` is `undefined` when `meta` has no own key `user`. A form without
`metaScopeRoots` has no new scope value.

- Scenario: an app keeps the signed-in user in `meta`, and the texts of its forms name the user.
- Example: the config `{ formDef, meta: { user: { name: 'Ada' } }, metaScopeRoots: ['user'] }`
  and the text `"Hello {{ $user.name }}"` -> `Hello Ada`. `"Hello {{ $meta.user.name }}"` gives
  the same text.
- Example: a param of a translation config,
  `{ "key": "greeting", "params": { "name": "$user.name" } }` -> the translator gets
  `{ name: 'Ada' }`. Without `metaScopeRoots: ['user']` the param is a plain text, and the
  translator gets `{ name: '$user.name' }`.
- Example: a param that starts with a longer name. With `metaScopeRoots: ['user']`, the param
  `$username` is a plain text, because `username` is another name. A letter with an accent
  continues a name too: `$useré` is a plain text.
- Example: a name that cannot be a scope value. `metaScopeRoots: ['$user']` (a name is written
  without the `$`), `['my-user']`, or `['form']` (`$form` is a scope value of the form already)
  -> the form does not throw. It reports form health code 24 when it starts, and it shows no
  widget.
- Example: a read of the list throws, for example a getter of an item, or a list that is a
  revoked `Proxy` -> the form does not throw. It reports form health code 24 with the message
  `metaScopeRoots cannot be read:` and the text of the error.
- Status: follows.

### 42. A value that is exactly one `{{ }}` keeps the type of its result

A text of a form definition can hold expressions between `{{` and `}}`. When the whole value of
a prop or of `validator` is one `{{ }}`, the widget gets the result of the expression as it is:
a list, an object, a number, a boolean, `null` or `undefined`. Any other text with `{{ }}` gives
a text: `null` and `undefined` give no characters, and any other result is written as `String`
writes it. A space or a line break outside the `{{ }}` is other text.

An expression starts at `{{` and ends at the first `}}` after it. So an expression cannot hold
`}}`. Two closing braces of the expression need a space between them, for example the braces of
an object inside an object. A closing brace at the end of the expression needs a space before the
`}}`: `"{{ {a: 1}}}"` ends its expression at the first `}}`, and its widget gets an error with
code 40.

The `label` of an input and of an action is always a text. A prop named `label`, such as the
label of a progress, is a prop, and it keeps the type. A `defaultValue`, an event name of `on`, a
`path`, a param of a translation config and a text inside a list or an object of a prop are not
searched for `{{ }}`. A result that keeps its type is data: the form does not search it for
translation configs.

A `validator` that is a plain object can hold such values as its rules. Each value at the first
level of the object that is exactly one `{{ }}` gives the result of its expression, with its type.
A result that is `null` or `undefined` leaves the key out, so the validators see no rule. The
validators get a new object with the results, and the object of the definition does not change.
The form searches only the first level, so a text of `messages` stays as written. A text of a
rule with other characters around its `{{ }}` stays as written too: the form does not evaluate
it. An object of a class is not a plain object: the validators get it as it is.

The JSON Schemas and the validator of `@golemui/gui-mcp` accept a value that is exactly one
`{{ }}` in every prop and in `validator`, and they cannot check its result. They reject it as
the `template` of a repeater, which is always a widget. In a prop that takes no free text they
reject any other text with `{{ }}`, because the widget would get a text. The TypeScript types
accept such a value in the same places, but they check only that the text starts with `{{` and
ends with `}}`. They reject any other text in a prop that takes a number, a boolean, a list or an
object. In the widget types of `@golemui/core`, a prop that takes a text accepts every text, also
a prop with a fixed list of texts.

In a validator object, the JSON Schemas and the validator of `@golemui/gui-mcp` accept a value
that is exactly one `{{ }}` in every rule, and not in `type`, because the `type` chooses the
rules that they check. In a rule that takes no free text they reject any other text with
`{{ }}`. The TypeScript types accept such a value in every optional key of the validator type of
the widget set, and not in a required key such as `type`. The form itself evaluates every value
of the first level, also the `type`.

The validators of the host get the object of a `validator` that is one `{{ }}` as it is. An
object that they reject gives the input an error with code 60, as a validator of the definition
does (rule 50). The next validation uses the object that the data gives then.

The same is true for the result of a rule: a result that the validators reject gives the input
an error with code 60.
The validators of `@golemui/gui-validators` read a rule with the value `null` as no rule, and a
message with the value `null` as no message of the app. So a validator from one `{{ }}` can hold
a limit that the data does not have. A custom rule of the host gets the `null`.

- Scenario: the cities of a dropdown depend on the country that the user chose. A function of
  the host gives the cities of a country.
- Example:

  ```json
  {
    "kind": "input",
    "type": "dropdown",
    "path": "city",
    "props": { "items": "{{ $fn.citiesOf($form.country) }}" }
  }
  ```

  -> the dropdown gets the list that the function returns.

- Example: a table has 3 rows. `"text": "Rows: {{ $form.rows.length }}"` -> the text `Rows: 3`.
  `"count": "{{ $form.rows.length }}"` -> the number `3`. `"count": " {{ $form.rows.length }}"`,
  with a space before the `{{`, -> the text ` 3`.
- Example: `"validator": "{{ $form.isCompany ? { type: 'string', required: true } : null }}"`
  -> the input is required only for a company.
- Example: `"validator": { "type": "string", "required": "{{ $form.isCompany }}" }` -> the input
  is required only for a company too.
- Example: `"validator": { "type": "number", "minimum": "{{ $form.lowest }}", "maximum": "{{ $form.highest }}" }`,
  and the data has a `lowest` of 5 and no `highest` -> the validators get
  `{ type: 'number', minimum: 5 }`.
- Example: a number validator with `"messages": { "minimum": "At least {{ $form.lowest }}" }`
  -> the message is that text, with its braces. With
  `"messages": "{{ { minimum: 'At least ' + $form.lowest } }}"` the message is `At least 5`.
- Example: a number validator with `"minimum": " {{ $form.lowest }}"`, with a space before the
  `{{` -> the validators get that text, and the validator of `@golemui/gui-mcp` reports that
  `minimum` is no number, with the suggestion to remove the space.
- Example: a slider with `"maximum": " {{ $form.limit }}"`, with a space before the `{{` -> the
  validator of `@golemui/gui-mcp` reports that `maximum` is no number, and its suggestion says
  to remove the space.
- Example: `"{{ { a: { b: 1 } } }}"` -> the object `{ a: { b: 1 } }`. The text
  `"{{ {a: {b: 1}} }}"` ends its expression at the first `}}`, so the expression is `{a: {b: 1`,
  and its widget gets an error with code 40.
- Example: an input with `"label": "{{ $form.count }}"` and a count of 0 -> the label is the text
  `0`. A progress has its label in the props: `"props": { "label": "{{ $form.count }}" }` -> the
  prop is the number `0`.
- Example: `"validator": "{{ { type: 'string', pattern: $form.regex } }}"`, the input has the value
  `x`, and the user types `[` into the input `regex`. `[` is no pattern, so the validators throw
  -> the input gets an error with code 60 and the validation message
  `This field cannot be validated` (rule 50), and the other widgets work. The user types `[x]`,
  which is a pattern -> the next validation uses the new pattern, and the error is gone.
- Example: the same input with `"validator": { "type": "string", "pattern": "{{ $form.regex }}" }`
  -> the same results: the error with code 60 after `[`, and the new pattern after `[x]`.
- Example: an app writes the definition as an object, and a getter of a rule of a validator
  object throws. The form reads the values of the first level of a validator object when it
  compiles the definition -> the form does not throw. The input gets an error with code 12 and
  the text of the error (rule 45).
- Status: follows.

### 43. A value that is exactly one `{{ }}` is evaluated again only when a value that it reads changes

The form keeps the result of a value that is exactly one `{{ }}` (rule 42), for each widget and
for each row of a repeater. It evaluates the expression again only in these cases:

- A value that the expression reads is another one. These values are the names of the scope that
  the expression uses: `$form`, `$meta`, `$errors`, `$formIsInvalid`, `$item`, `$index`, `$fn`
  and each name of `metaScopeRoots` (rule 41). The form compares each value with `Object.is`. It
  does not look inside an object.
- The app calls `setData`, and the expression reads `$item`.
- The translator notifies a language, also one that is the language of the form already. The
  form then uses no result that it kept before the notification. This is true also for a value
  that the form evaluates later, such as the value of a state (`"text.vip"`) that is not active
  at the notification.
- The translator has another language than at the evaluation before, also when the form got no
  notification for it.
- The widget is shown again after it was hidden, or a new definition changes the widget.

`$form` is another object after each change of the data, and `$meta` after each `setMeta`.
`$item` is the row object of the data. An input of the row gives the row another object. The app
can change a row object in place and give the same object again, so each `setData` evaluates
every expression that reads `$item` again. A value that is exactly one `{{ }}` reads the same
`$errors` object while the messages, their keys and the order of the keys are the same. A name
of `metaScopeRoots` is the object that the app gave, so it is another one only when the app
gives another object.

The app tells the form of a change of the data with `setData`, and of a change of the meta with
`setMeta`. After a change in place with no such call, a value that is exactly one `{{ }}` keeps
its result: a value that reads `$item` until the next `setData` or until an input of that row
changes, a value that reads `$form` until the next change of the data, and a value that reads
`$meta` until the next `setMeta`. A text with other characters around the `{{ }}` shows the
change at the next computation, so two values of one widget can differ in that time.

So a function of the host (`$fn`) must give the same result for the same arguments. A function
that reads the time, a random number or a variable of the app gives a result that the form keeps.
The function must not change its arguments, for example with `sort` on a list. An argument can be
a part of the data or of the `$errors` that the form keeps.

A text with other characters around the `{{ }}`, the `label` of an input or of an action and a
param of a translation config are evaluated at each computation. Every condition that applies
(rule 59) is evaluated at each computation too, but the computation of a language notification
evaluates no condition.

An evaluation that throws is not kept. When a new result is equal to the kept one (a list or a
plain object with the same content), the widget keeps the object of before. A list or an object
of the data that the app changed in place is the same object as before, so a result that is that
object is equal to the kept one, and the widget does not render again. `$log` (rule 37) prints
only when the expression is evaluated.

A rule of a validator object that is exactly one `{{ }}` (rule 42) follows this rule, each rule
on its own. The input keeps its validator object while the result of every rule is equal to the
result of before. A new result of a rule does not validate the input: a message of the input
stays until the next validation, which uses the new result.

- Scenario: a table shows the active customers of a list of 10,000 customers that the app gave.
  The user types into a search input of another part of the form.
- Example: `"rows": "{{ $sources.customers.filter(customer => customer.active) }}"`, with
  `metaScopeRoots: ['sources']` -> a key press evaluates nothing, and the table keeps its list.
- Example: `"text": "{{ $fn.now() }}"` -> `now` runs one time, and the text keeps the first time.
  `"text": "{{ $fn.minutesSince($form.startedAt, $meta.now) }}"`, and the app calls `setMeta`
  with a new `now` each minute -> the text follows the time. `"text": "Time: {{ $fn.now() }}"`
  -> `now` runs at each computation.
- Example: the app adds a customer to the list `meta.sources.customers` in place and calls
  `setMeta` with the same `sources` object -> the table keeps its rows. With a new `sources`
  object the table gets the new rows.
- Example: `"count": "{{ $item.tags.length }}"` in a row of a repeater. The app adds a tag to
  the row object in place and calls `setData` with the same data object -> the count is the new
  number. With no `setData` call, the count keeps the old number. `"tags": "{{ $item.tags }}"`
  -> the result is the list of before, so the widget does not render again. With
  `row.tags = [...row.tags, 'b']` and `setData` the widget gets the new list.
- Example: `"text": "{{ $fn.formatMoney($form.total) }}"`, where `formatMoney` formats for the
  language of the app -> after a language change the text has the new format.
- Example: `"text": "{{ $fn.greet($meta.name) }}", "text.vip": "{{ $fn.greetVip($meta.name) }}"`
  with a state `vip`, where both functions use the texts that the app loaded. The widget showed
  the text of `vip` one time, and `vip` is not active now. The app loads new texts, and its
  translator notifies the same language -> the widget shows the new text. When `vip` is active
  again, the widget shows the new text of `vip`, and not the text of before.
- Example: `"validator": { "type": "number", "maximum": "{{ $fn.limitOf($meta.plan) }}" }` ->
  `limitOf` runs again only after a `setMeta`. The limit is 50, and the input shows `Too high`
  for the value 80. The app calls `setMeta` with a plan whose limit is 100 -> the message stays.
  The next key press in the input validates with 100, and the message is gone.
- Status: follows. Not yet for a notification of the language that the form has already, when it
  comes while the binding does not listen to the translator: a value that is exactly one `{{ }}`
  keeps its result. React and Vue listen after the mount of the form, and a Lit form does not
  listen while its element is detached.

### 44. A display widget sends only `click`, and its event never validates

A display widget keeps `on` with one event name, `click`, also with a state suffix. A custom
display widget sends it when its component calls a click function: `onClick()` with no detail, or
`emitClick(detail)`, of the hook in React and Vue and of the adapter in Lit and Angular. The
form event names the display as rule 39 says, with no `path`. The event of a display never
validates the form, also with `validateOn: 'eager'`. Of the GolemUI display widgets, only `chart`
and `table` send an event. The detail of a chart is `{ row, index, key }`: the object of `rows` that
the user picked, its position in `rows` from 0, and the key of the series. The detail of a table is
`{ row, index }`.

The user picks a row of a table with a click on it, or with Enter or Space while the row has the
focus. A table with no `click` in `on`, with or without a state suffix, has no row that takes the
focus. Three clicks send nothing: a click that ends a selection of text, a click on the header, and
a click on the row that shows `emptyMessage`. When `rows` changes while a row has the focus, the
focus stays at the same position, and it goes to the last row when there are fewer. In a repeater,
`row` of the form event is the row of the repeater (rule 39), and `detail.row` is the row of the
table.

- Scenario: a custom list of customers opens a customer when the user clicks a row. The host gets
  the event and the key of the row, and the inputs of the form show no new error.
- Example:

  ```json
  {
    "uid": "customers",
    "kind": "display",
    "type": "app-customer-list",
    "on": { "click": "openCustomer" }
  }
  ```

  -> the widget calls `emitClick({ key: '42' })`, and the host gets one event with
  `name: 'openCustomer'`, `detail: { key: '42' }` and
  `widget: { uid: 'customers', type: 'app-customer-list' }`. Another event name in `on`, such as
  `load`, is dropped with no error. A value of `on` that is not an object, or a `click` that is
  not a text, gives code 22 (rule 8).

- Status: follows.

## Errors of one widget

An expression of one widget can fail while the rest of the form works, for example a text that
reads a field that the server did not send. Such a failure belongs to the widget. It must not
stop the other widgets, and the app must get a report that names the widget.

### 45. An expression that fails gives its widget an error, and the other widgets work

A widget has values (its `label`, its props and its validator object) and conditions (`include`,
`exclude`, `disabled`, `readonly`). When the computation of one of them throws, the form health
stays `ok`. The widget gets an error, and the form computes every other widget.

The form has one report with the errors of its widgets: an object with one key for each widget
with an error, by uid, in the order of the document. A form without an error has an empty
object. In `@golemui/core` the selector `widgetErrors` gives the report, and the view model of a
widget has its entry as `widgetError`. An entry has four fields:

- `code`: 11 for a condition that throws. 40 for a `{{ }}` or a param of a translation config
  that throws or cannot be parsed. 50 for an expression that the form rejects (the expression
  check and rule 40). 60 for a validator that throws (rule 50). 12 for another failure of a
  value, for example a translator that throws. When that other failure throws a value with a
  `code` that is a number, the error has that number.
- `message`: the code in square brackets and the text of the failure.
- `field`: the value or the condition that failed, for example `label`, `props.text`,
  `validator` or `include.when`.
- `hasGoodUpdate`: false when the widget is visible and the form has no computed values for it
  (rules 46 and 47). True in every other case.

The report is the same object while no entry changed, and an entry is the same object while its
fields are the same. The app clears nothing: an error leaves the report when the computation
works again, when the widget is removed, or when a widget above it becomes hidden.

- Scenario: an order form has a heading that greets the user by name. The server sends a record
  without the `user` object. The user must still fill in and submit the order.
- Example:

  ```json
  {
    "form": [
      {
        "uid": "title",
        "kind": "display",
        "type": "heading",
        "props": { "text": "Hello {{ $form.user.name }}" }
      },
      { "uid": "amount", "kind": "input", "type": "numberinput", "path": "amount" }
    ]
  }
  ```

  with the data `{}` -> the form health is `{ status: 'ok' }`, the input `amount` works, and the
  report is:

  ```ts
  {
    title: {
      code: 40,
      message:
        "[40] Failed to evaluate '{{$form.user.name}}': Cannot read properties of undefined (reading 'name')",
      field: 'props.text',
      hasGoodUpdate: false,
    },
  }
  ```

- Example: a repeater `users` whose row has a heading `greeting` with the text
  `"Hi {{ $item.name.first }}"`, and the data `{ users: [{ name: { first: 'Ada' } }, {}] }` ->
  `greeting[0]` shows `Hi Ada`, and the report has an error with code 40 for `greeting[1]`.
- Example: an expression that the form rejects, in the row of a repeater with no rows -> no
  error. The first row gives the error with code 50 to the widget of that row.
- Status: follows.

### 46. A widget with an error keeps the values of its last computation without an error

A widget that the form computed before keeps its computed values while one of its values fails,
so the user sees the widget as it was. Its error has `hasGoodUpdate: true`. With
`hasGoodUpdate: false` the form has no computation of the widget without an error, so it has no
values to show for it.

A layout with a previous result keeps its last good title and other values. Its children follow
current visibility. A required input revealed while the layout's title fails appears in the
layout and participates in touching, validation and submission. Hiding it removes it from the
rendered children and from data pruned of hidden inputs.

A language change computes the values of the widgets again and evaluates no condition. So a
widget with an error of a value is computed again, and a widget with an error of a condition
keeps that error. A widget that fails for the new language keeps its texts of the language
before.

- Scenario: a heading shows the name of the customer. The app loads another record, and the
  record has no customer for a moment.
- Example: the form of rule 45 with the data `{ user: { name: 'Ada' } }` shows `Hello Ada`. Then
  `setData({})` -> the heading still shows `Hello Ada`, and its error has `hasGoodUpdate: true`.
  When the data has `user.name` again, the heading shows the new name and the error is gone.
- Example: a translator throws for one key in Spanish, and the app changes the language from
  English to Spanish -> the widget with that key keeps its English text and gets an error with
  code 12. Every other widget shows its Spanish text.
- Status: follows.

### 47. A condition that fails keeps the last result of the conditions of its widget

The conditions of a widget (`include`, `exclude`, `disabled`, `readonly`) give one result. When
one of them throws, the widget keeps the result of the last computation in which none of them
threw: a disabled input stays disabled, and a widget that its own condition hid stays hidden.
Its error has `hasGoodUpdate: true`. The form still computes the values of such a widget with
each change, so it shows its current label and uses its current validators (rule 58).

That result has the fixed values of the active states too (rule 59). When a state ends and the
condition without a suffix fails in the same computation, the input stays as the state made it.

A widget with no such result has no flags, and the form computes no values for it
(`hasGoodUpdate: false`). It counts as visible, so its value stays in the data that `getData()`
and the form events give.

When a condition and a value of one widget fail in the same computation, the report has the
error of the condition.

- Scenario: an amount input is locked by a rule that the server sends with the record. A later
  record comes without the rules.
- Example: an input `amount` with `"disabled": { "when": "$form.rules.locked" }` and the data
  `{ rules: { locked: true } }` is disabled. Then `setData({})` -> the input stays disabled, and
  its error has code 11, `field: 'disabled.when'`, `hasGoodUpdate: true` and the message
  `[11] Cannot read properties of undefined (reading 'locked')`.
- Example: the same form starts with the data `{}` -> `amount` has no computed values, and its
  error has `hasGoodUpdate: false`.
- Example: the input `amount` has `"disabled.owner": false` too, and the state `owner` is active ->
  the input is enabled. Then the state ends and the data has no `rules` -> the input stays
  enabled, with the same error. With `"disabled.owner": true` it stays disabled.
- Status: follows.

### 48. A widget below a hidden widget has no error

The form evaluates no condition and no value of a widget while a widget above it is hidden. So
such a widget has no error, and an error that it had leaves the report when a widget above it
becomes hidden. It also keeps no result of its own conditions for the time when the widget
above it shows again.

- Scenario: a payment form has a section for bank transfers, which the user opens with a
  checkbox. The IBAN input of the section has a rule from the server.
- Example:

  ```json
  {
    "form": [
      {
        "uid": "box",
        "kind": "layout",
        "type": "flex",
        "include": { "when": "$form.show === true" },
        "children": [
          {
            "uid": "iban",
            "kind": "input",
            "type": "textinput",
            "path": "iban",
            "include": { "when": "$form.rules.visible" }
          }
        ]
      }
    ]
  }
  ```

  with the data `{ show: false }` -> `box` is hidden, the condition of `iban` is not evaluated,
  and the report is empty.

- Example: the same form with the data `{ show: true, rules: { visible: true } }`, then
  `{ show: false, rules: { visible: true } }`, then `{ show: true }` -> `box` shows, and `iban`
  has an error with code 11, `field: 'include.when'` and `hasGoodUpdate: false`. The result of
  the first data is not used for the third data.
- Status: follows.

### 49. A widget with an error and no computed values blocks the submit

The user cannot see or change an input that has no computed values, so the form must not submit
without it. `isFormValid` is false while a widget with `hasGoodUpdate: false` is an input, or has
a visible input below it at any depth. The form then sends no submit event. Such an input is not
validated, and a submit attempt does not mark it as touched. A display widget or an action in
that state never makes the form invalid.

An input with an error and `hasGoodUpdate: true` is validated as before, with the validators of
its computed values (rule 58). For an error of a value these are the values of its last
computation without an error (rule 46). For an error of a condition they are the current values
(rule 47).

`$formIsInvalid` and `$errors` do not see the error of a widget that blocks the submit (see the
section "Validation"). A form whose health is not `ok`, or that has no definition it can use, sends
no submit event either (rule 31).

- Scenario: the required amount input of an order form has a `disabled` rule that reads a record
  of the server, and the record did not come.
- Example: the input `amount` of rule 47 has a `required` validator, and the form starts with the
  data `{}`. The user presses the submit button -> no submit event, `isFormValid` is false, and
  `amount` gets no validation message.
- Status: follows.

### 50. A validator that throws gives its input an error with code 60 and a fixed message

A validator can throw, for example for a custom rule that the app did not register, for a
pattern that is no regular expression, or for a schema with an async check. This is an error of
that input. The form health stays `ok`, the other inputs are validated, and the form goes on
updating.

- The report has the error of the input: code 60, `field: 'validator'`, `hasGoodUpdate: true`,
  and the message `[60] The validator of input "<path>" failed:` with the text of the cause.
- The input gets the validation message `This field cannot be validated`, and shows it as it
  shows every other message. It is the validation result of the path, so `isFormValid`,
  `$formIsInvalid` and `$errors` see it, and the form does not submit while the input is
  visible. The text is fixed English.
- Each validation runs the validator again. When it works, the error and the message are gone.
  The app clears nothing.
- A `pattern` that is no regular expression and an unknown `format` give this error only for an
  input with a value. So the user can empty an optional input and submit the form (rule 15).
- `validateAppDocument` and `validatePageBody` of `@golemui/apps` report a wrong pattern before the
  page runs, when the host names the rule in `regularExpressions` of the option `validators`. The
  issue has the code `INVALID_VALUE`, and its message names the input and the reason. A pattern that
  a `{{ }}` computes is not checked there, and neither is the name of a `format`.
- `createAppRuntime` and `createPageRuntime` make the same check, and there the issue is a warning
  for `onIssue`. The app starts, and only this input shows an error, for a typed value. An older
  browser can refuse a pattern that the server accepted, such as `(?i:es)`.
- The form writes the cause to the console one time for each new cause, not at each validation.
- A schema that returns a Promise or thenable gives the cause `Schema validation must be synchronous`.
  This also applies to nested GUI custom rules and Promises from another JavaScript realm.
  The form observes the rejection immediately and logs its original reason once per input path
  while the cause persists. A changed reason or a new failure after recovery gets a new log entry.
- When an override of a touched input changes a validation message, states, conditions,
  computed values and final validity see the changed validation in the same dispatch. This
  applies to ordinary validation messages and thrown validators, including recovery.
- An error of a condition or of a value of the same input comes first in the report. A hidden
  input has no error of its validator.
- A language change validates the inputs that have a message again. For an input whose
  validator threw before or throws now, the result of that validation replaces the result of
  before.

- Scenario: a payment form uses a custom rule for the IBAN. A new build of the app does not
  register the rule. The user must still see the form, and the developer must see which input
  failed.
- Example: an input `iban` with `"validator": { "type": "custom", "iban": true }`, and the app
  did not register `iban` in `customValidators`. The user presses the submit button -> no submit
  event, the form health is `{ status: 'ok' }`, the input shows
  `This field cannot be validated`, every other input shows its own result, and the report has
  `iban` with code 60 and the message `[60] The validator of input "iban" failed:` with the
  cause.
- Scenario: a language model writes a page with the pattern `[a-` for an optional discount code.
- Example: `"validator": { "type": "string", "pattern": "[a-" }` -> the user types `abc` and presses
  the submit button. The input shows `This field cannot be validated`, and the form does not submit.
  The user deletes the text and presses the button again -> the form submits. The same is true for
  `{ "type": "string", "format": "phone" }`.
- Example: `validatePageBody` checks the same page with the option
  `validators: { string: { regularExpressions: ['pattern'] } }` -> an issue for the rule `pattern`
  on the widget `code`. The reason is the text of the JavaScript engine, such as
  `Unterminated character class`. Each browser has its own text.
- Status: follows.

### 51. A failure that belongs to no widget still stops the whole form

Some failures belong to no widget. They give a form health error: the form keeps the widgets
and the report of before, and computes everything again with the next change.

- A `states` expression that the form rejects: code 50.
- An input in the row of a repeater whose `path` is outside the row, while the repeater has a
  row: code 11.

- Scenario: an agent writes a repeater, and gives the input of its row the path of another list.
- Example: a repeater `items` whose row input has the path `other.items.name`, and the data
  `{ items: [{}] }` -> the form health is errored with code 11 and the message
  `[11] Path "other.items.name" is not inside the repeater row "items.items".` With the data
  `{ items: [] }` the form health is `ok`.
- Status: follows.

### 52. The form component shows a fallback for a widget with no computed values, and sends `widgetErrors`

The user must see that a part of the form is missing, and the app must get the report without a
read of the store. The form component shows a fallback in the place of a widget whose error has
`hasGoodUpdate: false`. A layout or a repeater in that state shows one fallback for all that is
below it. The form component sends the event `widgetErrors` with the report: the report of the
started form first, then each new report.

- The default fallback is the box of a component that throws while it renders: an element
  `<div class="gui-widget-error" role="alert">` with the text `Component <type>[<uid>] failed
  with:` and the message of the error. The prop `widgetErrorFallback` of the form replaces it. It
  gets an `Error` and the widget. For an error of a widget, `error.cause` is the `WidgetError`.
  In React and Vue, the same prop also replaces the box of a component that throws while it
  renders, and then `error` is the thrown error.
- Each new or changed entry of the report writes one line with `console.error`:
  `[GolemUI] The widget "<uid>" failed: <message>`. A render of the host with the same config
  sends no event and writes no line again.
- A server render shows the fallback, sends no `widgetErrors` event and writes no line.
- A widget type that fails to load is not an error of one widget: the form health is code 30. In
  Lit and Angular this is also the case for a component that the form loaded on demand and whose
  constructor throws. In React and Vue such a component shows the box in its place.
  When the form health goes back to `ok`, the form loads that type again one time. Only a change
  to `ok` after the failure counts: an app that sets the health to `ok` in its `formHealth`
  listener of the failure gets the load at its next change to `ok`.

- Scenario: the app of rule 45 sends each error of a widget to its error service, and the user
  sees a box in the place of the heading that the form cannot compute.
- Example: the form of rule 45 with the data `{}` -> a fallback in the place of the heading, and
  one `widgetErrors` event with the report of rule 45.
- Status: follows.

## Rules for form authors

### 53. Menu item values are unique

Two items with the same `value` in one menu are not supported. The form does not check it, and
the items can render or select wrong.

- Scenario: an app builds the items of a row menu from a list of actions, and two actions use the
  value `edit`.
- Example: `items: [{ label: 'Edit', value: 'edit' }, { label: 'Rename', value: 'edit' }]` -> not
  supported. Use a unique value for each item.

### 54. A custom widget type has a hyphen

The widget types without a hyphen are reserved for GolemUI. A custom widget, registered with
`customWidgetLoaders` or in a widget set of its own, has a type with a hyphen, as a custom element
has. No built-in type has a hyphen, so a custom type with one never collides with a widget that a
later version of GolemUI adds, and the validator never takes it for a typo of a built-in type.

- Scenario: an app registers a map picker as `mapPicker`. A later version of GolemUI can add a
  widget with that name, and the validator of `@golemui/gui-mcp` already takes `mapPicker` for a
  typo of `datePicker` when its `kind` is `input`, and rejects its props.
- Example: `customWidgetLoaders: { 'acme-mapPicker': () => import('./map-picker') }` with
  `{ "kind": "input", "type": "acme-mapPicker", "path": "location" }` -> follows the rule.
  `{ "type": "mapPicker" }` -> a warning of `json_validate_form_definition`, and a `console.warn`
  in dev mode for the key `mapPicker` of `customWidgetLoaders`. A key that is a built-in type
  replaces that widget and gets no warning.
- Status: follows. The rule gives a warning, not an error.

### 55. `$errors` has one key for each input: its whole path

`$errors` is a flat object. The key is the `path` of a visible input that has a message, with the
index of each row, and the value is the list of the messages. The messages of the validator come
first, then the injected issues. The keys are in the order of the inputs in the form, but a path
that is a whole number comes first, as in every JavaScript object. An input with no message has
no key, so a read of it gives `undefined`. A path with the name of a method of every object, such
as `toString`, gives that method.

A path with one name has the short form `$errors.email`. Every other path needs the quotes:
`$errors['address.street']`. In the row of a repeater, the index is a part of the key:
`$errors['users.' + $index + '.firstName']`. A row condition can also have `items` in place of
the index: `$errors['users.items.firstName']` (rule 56). In a repeater inside a repeater, `$index`
is the index of the innermost row. So a row condition can read the input of such a row with
`$errors['teams.items.devs.items.name']`, and a `{{ }}` text cannot read it.

A repeater has a key only for the messages of the list itself, such as "At least 2 rows". The
messages of its rows are in the keys of the inputs of the rows.

A read that goes from one part of the path to the next, such as `$errors.address.street`, finds
no message. The expression check reports it, with the correct read in the message: with
`expressionPolicy: 'strict'` the expression fails, and with `warn` it gives a warning in dev mode.
The check does not report `length`, such as `$errors.cart.length`, the method of a call, such as
`$errors.cart.join(', ')`, or an index at the end, such as `$errors.users[0]`. These can be correct
reads of the messages. It also does not find a read through an operator, such as
`($errors.address ?? {}).street`.

- Scenario: a form needs at least two contacts, and each contact needs a name. The user adds one
  contact and leaves its name empty. An alert at the top shows the message of the list, and an
  alert in the row shows the message of the name.
- Example: a repeater `contacts` with an input `contacts.items.name`, both with a message ->
  `$errors` is `{ "contacts": ["At least 2 contacts"], "contacts.0.name": ["Required"] }`. An
  alert with the text `{{ $errors.contacts?.[0] }}` shows `At least 2 contacts`, and an alert in
  the row with the text `{{ $errors['contacts.' + $index + '.name']?.[0] }}` shows `Required`.
- Example: `"include": { "when": "!!$errors.address?.street" }` -> the widget stays hidden, and
  the warning in dev mode has the text `Write "$errors['address.street']".`
- Status: follows.

### 56. Quoted text in an expression stays as written

An expression can read an index with a dot, such as `$form.users.0.name`. The form reads it as
`$form.users[0].name`. This is true only for the code of the expression. The text in quotes, the
text of a template literal and a comment keep their dots and their digits.

In a row condition, the path of the row in a quoted text still gets the index of the row:
`$errors['users.items.name']` is `$errors['users.0.name']` in the first row.

- Scenario: a form shows a note for the users of the version `v1.0` of an API.
- Example: `"include": { "when": "$form.version === 'v1.0'" }` and the data `{ version: 'v1.0' }`
  -> the note is visible.
- Status: follows.

### 57. Of two active states, the one with more parts wins, and then the one declared later

A key with a state suffix, such as `label.busy`, has the value for one state. When two active
states set the same key of one widget, the state with more parts between `:` wins:
`label.register:adult` is used before `label.register` and before `label.busy`. When both states
have the same number of parts, the one that is declared later in `states` wins. The length of a
name does not matter. The key without a suffix is used only when no state with that key is active.

So an author declares the general states first and the special ones last. A state name that is a
whole number, such as `1`, counts as declared before the other names, as in every JavaScript object.

Two keys follow another rule: `validator` (rule 58), and the event names of `on`. Each active state
that has a handler for an event sends its own event, in the order of the declaration.

- Scenario: the button of an order form is enabled when the user accepts the terms. While the form
  is sent, the button must be disabled and show another text.
- Example: the states `{ "termsAccepted": "$form.terms === true", "busy": "$meta.busy === true" }`
  and a button with `"disabled": true`, `"disabled.termsAccepted": false` and
  `"disabled.busy": true`. Both states are active -> the button is disabled.
- Status: follows.

### 58. The validators of two active states both check the value

When two active states have a `validator` for one input, the value must pass both. The input shows
the messages of both, and a message that both give one time. The messages of the state that wins
(rule 57) come first.

- A validator of a state replaces the validator without a suffix. So a state can also make a rule
  weaker.
- A validator of a state replaces the ones of its parent states: `validator.register:adult`
  replaces `validator.register`.
- A validator of a state that gives `null`, such as `"{{ null }}"`, replaces them too, and it checks
  nothing.
- The computed widget has one `validator` object with the rules of both, for what the widget shows,
  such as the mark of a required field or the counter of a `maxLength`. For a rule that both have,
  it has the stricter one: the input is required when one of them requires a value, and it has the
  smaller number of a rule whose name starts with `max` and the larger number of a rule whose name
  starts with `min`. For any other rule, it has the value of the state that wins. A rule with the
  value `null` is no rule. The validation does not use this object.
- A validator can be a schema of a validation library, when the validators of the host take one. The
  form does not know its rules, so the `validator` object has only the rules of the other
  validators. When no validator has known rules, it is the validator of the state that wins.
- When one of the validators throws, the input shows only the message of rule 50.

- Scenario: a tax number must start with the country code for a company, and it must have eight
  digits for an export. A company that exports needs both.
- Example: an input `taxId` with `"validator.company": { "type": "string", "pattern": "^ES" }` and
  `"validator.export": { "type": "string", "pattern": "[0-9]{8}$" }`. Both states are active, and
  the value is `ES12` -> the input shows the message of the second pattern. With `12`, it shows the
  messages of both.
- Status: follows.

### 59. A condition of `disabled` or `readonly` for one state replaces the base value

`disabled.<state>` and `readonly.<state>` accept a boolean or a condition, as the key without a
suffix. While the state is active, only its own value decides. The form evaluates only that
condition, so a condition that throws gives an error only while its state is active. The error
names the key, for example `disabled.locked.when`.

- Scenario: a record is locked while another user edits it, and only its owner can change it then.
- Example: `"disabled": { "when": "$form.sent" }` and
  `"disabled.locked": { "when": "$form.owner !== $meta.user" }`. The state `locked` is active, the
  form is sent and the user is the owner -> the input is enabled. The state ends -> it is disabled.
- Status: follows.

## Page body of `createPageRuntime`

### 60. A wrong page body throws at the creation, and a JSON text is no page body

`createPageRuntime` of `@golemui/apps/runtime` gets the list of the widgets of one page. This is not
rule 8: a form that `formDef` describes gives a form health error for a wrong definition, and its
definition can be a JSON text. A page body is checked before the form exists, so the call throws an
`AppDocumentError` with every issue. The host knows at once that there is no form to show, also on a
server. The host parses a JSON text itself, so a text that is no JSON is an error of its own code.

- Scenario: an app gets a page body from a language model as a JSON text, and gives the text to
  `createPageRuntime` with no `JSON.parse`.
- Example: `createPageRuntime('[]', options)` -> an `AppDocumentError` with one issue for the path
  `/body`. `createPageRuntime([], options)` -> a form with no widgets.
- Example: a page body with a widget type that the catalog does not have, and with an unknown prop
  at another widget -> one `AppDocumentError` whose `issues` has both faults. No callback of the host
  is called.
- Status: follows.

## Running apps and page bodies

`createPageRuntime` and `createAppRuntime` start a page body or an app without a form component. The
app component shows the running page: `<gui-app>` in Lit, and `GuiApp` in React, Vue and Angular. The
status of each rule below is about these components.

### 61. The app component starts the runtime after its first draw, and stops it when it leaves

The host creates the runtime, and only the component calls `start()` and `stop()`. The page exists
since the creation of the runtime, so the component draws it first. Then it follows the runtime, and
then it calls `start()`. When the component leaves the document, it calls `stop()`. When it comes
back, it calls `start()` again.

- A move to another place of the document is one `stop()` and one `start()` in Lit. A component of
  React, Vue or Angular gets no notice of a move, so the runtime stays started. In all of them, the
  typed text, the shown errors and the elements stay.
- A `<KeepAlive>` of Vue takes the component out of the document and brings it back. In Angular, a
  `RouteReuseStrategy` does this with the view of a route. This is one `stop()` and one `start()` too.
- The runtime keeps the typed text. So a new component for the same runtime shows it too.
- The component never calls `dispose()`. An error that `start()` throws goes to the host.
- One runtime is in one component at a time. A host can move it to another component in one render, and
  the runtime is started after it.
- The start does not wait for the code of the widgets (rule 64). So it can come before the page is in
  the document.
- A server render calls neither `start()` nor `stop()`.

- Scenario: a host shows a sign-up page in a side panel. The user types a name, closes the panel and
  opens it again.
- Example: `const runtime = createPageRuntime(body, { name: 'signup' })`, and
  `<gui-app .runtime=${runtime}>` in the panel. The panel removes the element and later draws a new
  one with the same `runtime` -> the name is in the input. The runtime got `start`, `stop` and
  `start`.
- Status: follows.

### 62. Another runtime keeps no element of the runtime before, and `undefined` shows nothing

A new `runtime` stops the old one, draws the page of the new one and starts it. All elements are new,
also when both pages have the same body and the same names. Else the text of the old page can stay in
an input of the new one. With `undefined` the component is empty, and nothing fails.

- Scenario: a host shows one page body for each customer, with the option `data`. The user goes from
  one customer to the next one.
- Example: the runtime of Ada has `{ name: 'Ada' }`, and the user typed `Ada L.`. The host gives the
  component the runtime of Grace, with the same body -> the input shows `Grace`, and it is another
  element. The runtime of Ada got `stop` before the runtime of Grace got `start`.
- Status: follows.

### 63. An equal map builds no widget again

A host often writes its maps in the template, so each render gives new objects. The component compares
`customWidgetLoaders`, `itemRenderers` and `dependencies` by their keys and their values (`===`). A
new object with the same entries changes nothing. With another value, the component builds the widgets
again with the new value. The typed text stays, but the input loses the focus.

- A function that the template creates is another value at each render. Define a loader and a renderer
  one time, outside the template.
- A new `errorView` or `widgetErrorView` builds no widget again.
- A new loader does not end the error 30 of a page (rule 65). So the host gives `customWidgetLoaders`
  before the runtime or together with it.

- Scenario: the host renders again at each key press, for example to show the number of characters
  beside the app.
- Example: `.dependencies=${{ markdown }}` -> the user goes on typing in the same input.
  `.customWidgetLoaders=${{ 'acme-map': () => import('./map').then((module) => module.AcmeMap) }}` ->
  the function is new at each render, so each render builds the widgets again. The correct form is
  `const loadMap = () => import('./map').then((module) => module.AcmeMap)` outside the template, and
  `{ 'acme-map': loadMap }` in it.
- Status: follows.

### 64. A page appears complete, and after two seconds in any case

The component loads the code of all widgets of a page before it draws the page, also of the hidden
ones and of the ones in a repeater. So the widgets do not appear one after the other. A slow or
broken widget must not hide the page for long.

- When `preloadFormWidgets` loaded the code before, the page is in the first draw. A server render
  shows a page only in this case.
- After two seconds the component draws the page without the widgets that are missing. Each one
  appears when its code comes.
- A page waits only one time. A page that the user sees does not disappear for a second wait.
- When the code of a widget cannot load, the component draws the page, and the form loads that code
  again. When it fails again, the runtime waits half a second and draws the page one more time from
  the start. In this time the user sees the page without the widget, and no error. When it still
  fails, the page has the error 30 and rule 65 applies.
- The error of a page shows also while the code loads.

- Scenario: a page has an own map widget of the host, and the server of the map has a problem.
- Example: `customWidgetLoaders: { 'acme-map': loadMap }`, and the promise of `loadMap` stays open
  -> nothing of the page shows for two seconds, then the page shows without the map.
- Status: follows.

### 65. A page with an error shows one text, and keeps what the user typed

The component draws the error view before the page. The page stays in the document, so a view of the
host cannot destroy the typed text. When the error ends, the user goes on with the same text.

- The default view is one box with `role="alert"`:

  | The health of the page                               | The text                                  | The page                       |
  | ---------------------------------------------------- | ----------------------------------------- | ------------------------------ |
  | the code 100: the first data makes too many widgets  | The data has too many rows for this page. | hidden                         |
  | another code below 1000, such as 30                  | This page cannot be shown.                | hidden                         |
  | `setError` of the host: no code, or a code from 1000 | the message of the host                   | visible, and nobody can use it |
  | `setError` with an empty message                     | This page cannot be shown.                | visible, and nobody can use it |

- "Nobody can use it" is the attribute `inert`: the user can read the page, and no click and no key
  reaches it.
- An input of the page loses the focus while the page is hidden or `inert`. When the error ends, it
  gets the focus back at the same place in the text. It does not when the user moved the focus in the
  meantime, for example into a chat beside the app.
- The message of a code below 1000 is for a developer. It is in the page only after
  `enableDevMode()`, below the text.
- The prop `errorView` replaces the box in each case. It gets the complete health. The column "The
  page" does not change.
- Each text is text and never HTML.

- Scenario: the server of a sign-up page stops while the user types.
- Example: `runtime.setError({ message: 'The server cannot be reached' })` -> the box shows this text
  before the page, and the page is `inert`. `runtime.setError(null)` -> the box is gone, and the
  typed text is there.
- Status: follows.

### 66. A widget with no computed values shows a fixed text in a running app

It is rule 52 for a running app. The user of the app cannot do anything with a technical message. So
the component shows "This part cannot be shown." in the place of the widget. After `enableDevMode()`
the type, the uid and the message stand below it. The box has no `role="alert"`, because a page with
ten such widgets would interrupt a screen reader ten times.

- The prop `widgetErrorView` replaces the box. It gets the error and the widget, as
  `widgetErrorFallback` of a form does.
- A widget that worked before keeps its last values (rule 46).

- Scenario: a text of the page calls a function of the host that throws.
- Example: `{ "kind": "display", "type": "typography", "props": { "text": "{{ $fn.price() }}" } }`,
  and `price` throws at the first computation -> the box in the place of the text. The rest of the
  page works.
- Status: follows.

### 67. The fixed texts of the app component have public keys

The component translates its own texts with the `localization` of the runtime. A host gives them in
the same place as the texts of its page.

- The keys for an error: `golemui.app.pageError`, `golemui.app.tooManyRows` and
  `golemui.app.widgetError`.
- The keys for the question about unsaved changes: `golemui.app.leaveTitle`, `golemui.app.leaveText`,
  `golemui.app.stay` and `golemui.app.leave`.
- The key for the button of a dialog with an error: `golemui.app.close` (rule 69).
- The key for the message of a step that fails with no `onError`: `golemui.app.stepFailed` (rule 73).
- The key for the sentence after a change of an agent: `golemui.app.pageChanged` (rule 74).
- The English text shows when the translation is empty, when the translator gives the key back, and
  when it throws.
- Only `golemui.app.pageChanged` can be empty. An empty text turns the sentence off.
- A change of the language changes a text that is on the screen.

- Scenario: a host has its texts in Spanish and forgets one key.
- Example: the translator gives `Esta pagina no se puede mostrar.` for `golemui.app.pageError` and
  the key itself for `golemui.app.widgetError` -> the box of the page is Spanish, and the box of a
  widget says "This part cannot be shown.".
- Status: follows.

### 68. No event of a page leaves the app component, except the ones of a widget element

The callbacks of the runtime, such as `onSubmit` and `onEvent`, tell the host everything. The native
`submit` event of the page stops at the page (rule 27), and so do `formEvent`, `formSubmit`,
`formHealth` and `widgetErrors`. An event of a widget element, such as `gui-input-error`, goes on to
the elements around the app.

- The submit of an own `<form>` that a widget draws is no submit of the page. The component does not
  stop it. The same holds for the events of a form component inside an own widget.

- Scenario: a script of the web page listens to `submit` on `document` and sends each form with
  `fetch`. It must not send the page of the app too.
- Example: the user submits a page in `<gui-app>` -> `onSubmit` of the runtime gets the data, and the
  listener on `document` gets no call.
- Status: follows.

### 69. The app decides which dialog is open, and the component draws it as a modal dialog

A step of the app opens and closes a dialog. The component draws it as a native modal `<dialog>`
beside the page, so nobody can use the page behind it. The page keeps its elements and its text.

- The key Escape closes the dialog, and the component tells the runtime. A click beside the dialog
  closes nothing.
- One dialog is open at a time. A dialog that opens another one is closed first, and the late close
  event of the old one does not close the new one.
- The dialog has its `title` as its name for a screen reader. With no title, the name is its id.
- An error of the dialog shows inside the dialog, and an error of the page behind it. Rules 64 to 66
  hold for each of them. A dialog with an error has a button "Close", because its own buttons are
  hidden and a phone has no key Escape.
- The first control of a dialog gets the focus when the dialog opens.
- While the host hides the app, for example in a closed tab, the component draws no dialog. A modal
  dialog that nobody sees would block the complete web page. The dialog opens when the app is visible
  again. This is also true for an app in a `Suspense` of React that waits, in a `<KeepAlive>` of Vue, and
  in a view that a `RouteReuseStrategy` of Angular keeps.
- The question about unsaved changes is a dialog too. The first focus is on the button "Stay", and
  Escape means "Stay".
- When the code of the dialog element cannot load, the runtime gets the close, and the question gets
  the answer "Stay". The error is in the console.

- Scenario: a user deletes a customer and must confirm it.
- Example: a button runs `{ "effect": "openDialog", "dialog": "dialogs.confirmDelete" }` -> the dialog
  is open, and its name is "Delete customer". The user presses Escape -> the dialog is closed, a step
  that waits for its result gets `null`, and the button has the focus.
- Status: follows.

### 70. The focus follows the page, and it never comes into the app from outside

A change of the page can remove the element that has the focus. Then a user of a keyboard or a screen
reader is at the start of the web page again. So the component gives the focus to the right element.

| What happens                                 | What gets the focus                                                               |
| -------------------------------------------- | --------------------------------------------------------------------------------- |
| The user opens another page of the app       | the first visible heading of the new page, or the page after one second with none |
| A dialog opens                               | its first control, or its button "Stay" for the question about unsaved changes    |
| A dialog closes                              | the element that had it before. When that one is gone, the heading of the page    |
| The component draws a page or a dialog again | the same element, in an input also at the same place in the text                  |
| An error of the page ends                    | the same element, in an input also at the same place in the text (rule 65)        |

- When the user works outside the app, for example in a chat beside it, no change of the app moves the
  focus. The start of the app moves no focus either. There is one exception: a dialog that opens takes
  the focus, because it is modal. Then the dialog itself has it and not its first input, so the next
  keys of the user write nothing into the app. After the dialog closes, the element outside the app
  has the focus again.
- The component waits at most five seconds for the element. When the user moves the focus in this
  time, the component does nothing.
- A heading with a new text keeps the focus. When another heading replaces it in these five seconds,
  for example after the data loaded, the new one gets the focus.
- A page with no heading gets the attributes `role="group"` and `aria-label` with its title, so that a
  screen reader says something. Give each page a heading.
- An own widget with a shadow root loses the focus when its page is drawn again.

- Scenario: a user of a screen reader opens a customer from a list.
- Example: the user presses Enter on a row -> the focus is on the `<h1>` "Customer Grace Hopper" of the
  new page, and the key Tab goes to the first input after it.
- Status: follows.

### 71. The title of the page is the title of the document

The component writes the `title` of the open page into `document.title`, and it writes each change of
it. A page with no title, and the end of the component, give the title back that the document had
before.

- When somebody else wrote another title in the meantime, the component does not give the old one
  back.
- Two apps in one web page write the same title, and the last change wins. When one of them ends, the
  title of the other one comes back. Give `onTitle` to each app but one, so that the title belongs to
  one app.
- With the option `onTitle` of the runtime, the host gets the title, and the component writes nothing.
- A page body of `createPageRuntime` has no title.

- Scenario: a user has three customers open in three tabs of the browser.
- Example: `"title": "Customer {{ $sources.customer.data?.name }}"` -> the tab shows "Customer Grace
  Hopper" after the source loaded.
- Status: follows.

### 72. A normal click on a link to a page of the app opens the page in the app

An author writes a normal address in `href`. The component gives the click to the runtime. When the
address is a page of the app, the app opens the page, and the browser loads nothing.

- The browser gets each other click: one with Ctrl, Cmd, Shift or Alt, one with the middle button, one
  on a link with `download` or with a `target` other than `_self`, and one whose event got
  `preventDefault()` before.
- The browser also gets a link to another site and a link to a place in a page, such as `#notes`.
- A link in a Markdown text, and a link of an own widget, work in the same way for a normal click. For
  each other click, they need the complete address in `href`. The runtime adds the `basePath` of the
  router only to the `href` of a widget such as `link`.
- The component does not read the `target` of a `<base>` element.
- The component never changes the address itself.

- Scenario: the user wants two customers beside each other.
- Example: a link with the `href` `/customers/42` -> a click opens the page in the app. A click with
  Ctrl opens it in a new tab, and the page of the app stays.
- Status: follows.

### 73. The component shows each message of the app one time

A step `toast` and a step that fails with no `onError` make a message. The component shows it as a
toast, in the `<gui-toaster>` of the web page. With none in the page, the component adds one to the
app. A toast stays on the screen when the app opens another page.

- A step that fails with no `onError` has the message "This did not work. Please try again.", with the
  key `golemui.app.stepFailed`.
- With the option `onToast` of the runtime, the host gets each message, and the component shows none.
- While a dialog is open, the toasts are inside the dialog, so the user can close them.
- The component shows no message of a runtime that it does not have any more. A toast that is already
  in the toaster of the host stays there.
- When the code of the toasts cannot load, the error is in the console. The text of the message is in
  the console only after `enableDevMode()`, because it can have data of the user.

- Scenario: a save works, and the app goes back to the list.
- Example: the steps `{ "effect": "toast", "level": "success", "text": "Saved" }` and
  `{ "effect": "navigate", "page": "pages.customers" }` -> the list is open, and the toast "Saved" is on
  the screen one time.
- Status: follows.

### 74. A screen reader says one sentence after an agent changed the page

A change of an agent comes with no action of the user. So a screen reader says nothing about it. The
component writes "The page has changed." into an element with `role="status"`, which nobody sees.

- The sentence comes one second after the last change. Several changes of an agent give one sentence.
- A navigation, and a new form for another record, are changes of the user. They give no sentence.
- While a dialog is open, the component moves the element into the dialog before it writes the text,
  because a screen reader cannot read the page behind it.
- The text has the key `golemui.app.pageChanged` (rule 67). An empty translation turns it off, for a
  host that tells the user about the change itself.

- Scenario: the user asks an agent for a new input, and goes on typing.
- Example: the agent sends three batches in one second -> the text is there one time, one second after
  the third one. After seven more seconds the element is empty again.
- Status: follows.

### 79. A request of another record keeps the typed text

A page with a `draft` loads its record again after a request whose `invalidates` names the request
of this record. Such a request is a save, and then the sent values are no unsaved changes any more.
It is no save when it has another `id` than the page.

- After a request of another record, each typed value stays as an unsaved change. So a step `navigate`
  directly after it asks, and `leave: "keep"` keeps the text for the next visit.
- When the request has only one arg, such as `{ "order": { "id": "2" } }`, the `id` can be in this
  object. `7` and `"7"` are equal.
- In each doubt the request is a save, also when it changed another record:
  - The request or the loaded record has no `id`, for example because `pick` leaves it out. An id in
    an inner object or under another name, such as `orderId`, is not enough. A new order whose `id` is
    `null`, `0` or a text of zeros has no `id` yet.
  - Another id in the request is the `id` of the page, in an arg whose name ends with `Id`, `ID` or
    `_id`, or in an object with no other key, such as `"order": { "id": "1" }`. An `id` that has more
    than digits counts in each arg, such as `"order": "r_1"`. A list of ids does not count. For
    example, `{ "id": "line_9", "orderId": "1" }` adds a line to the order 1.
  - An id in the request is in the `args` of the source, such as `"id": "me"` or `"userId": "me"`, and
    no id in these `args` is the one of the page.
  - The request has all `args` of the source with the same values, such as `"slug": "my-post"`.
  - The user or a step changed the `id` of the page.
  - The other record is a part of this one, such as `"customer": { "id": "c_1", "name": "Ada" }` in
    the order, and the request sends a value of this part and not only its `id`, or an earlier step
    `formData` wrote one. It is the same for a row of a repeater, also with a value of another row. A
    request that sends the complete list `$event.data.lines` with more than one row to another order
    is no save.

- Scenario: the user opens the order 1 and types a note. They do not save. Then they click on "Copy
  the note to the order 2".
- Example: the source of the order has the `args` `{ "id": "{{ $route.params.id }}" }`,
  `orders.update` has `invalidates: ['orders.get']`, and the button starts this step:

  ```json
  {
    "effect": "request",
    "request": "requests.orders.update",
    "args": { "id": "2", "order": { "notes": "{{ $event.data.notes }}" } }
  }
  ```

  -> the order 2 has the note. The input of the order 1 still shows the typed note, and the app asks
  when the user leaves the page.

- Why: typed text that disappears without a question is lost work.
- Status: follows.

### 83. The host knows what the user saw of a failed request

The option `onRequestFailed` of `createAppRuntime` gets one call for each request that failed, of a
step or of a source, at the end of the run. `shown` has what the user saw of the failure. An empty
list means that the app knows no message for it on the screen, so the host can show its own one then.

- `toast`: a step `toast` with a text, or the fixed message for a step with no `onError`.
- `inputMessage`: a message of a step `formErrors` at an input that the user can see. An input that is
  hidden, in a closed tab or behind a dialog does not count, and nothing on the page counts behind the
  question about unsaved changes.
- `dialog`: a dialog of a step `openDialog` is open, or the step waited until the user closed it.
- `widget`: only for a source. A `display` widget on the screen, such as an alert, appeared or got
  another text when the source failed. Its condition is true only with an error of the source, or its text
  reads the message of the error. A list that comes back after the load with its old rows does not count.
- A widget that a step changed does not count, because the app does not know what its text means. The app
  also does not know if the user scrolled to a message, or if the code of the first toast or dialog could
  load with no connection.
- An `onError` that corrects the failure with a second request still gives a call with an empty list.
- A `draft` whose request gives no object counts as a failed request.
- The call has the request, the code of an issue, and the place in the document. It has no text of the
  server and no value of the user.
- A host with no `onRequestFailed` gets no new call.
- A failure with the code `REQUEST_FAILED` or `STEP_FAILED` that an `onError` handles still gives no
  issue. Any other code gives an issue and a call.

- Scenario: a language model writes the `onError` of each page, and the host wants that no failure
  stays without a message.
- Example: the `onError` of `requests.orders.save` is
  `[{ "effect": "formErrors", "issues": "{{ $error.fields }}" }]`. The server refuses with a message for
  `title` -> `shown` is `["inputMessage"]`. The server is down -> `shown` is `[]`, and the host shows
  "Not saved".
- Status: follows.

## Values and events of the inputs

### 75. A picked option gives the form its exact value

The user picks an option, and the form gets the value that the option has in the definition. This is
also true when two options have the same text as value, and when the value is `null`.

- The `null` of an option goes into the form data as it is. The form does not change it to `undefined`
  or to an empty text. An input with no saved value that nobody touched has `undefined`.
- This rule says what the data holds. The validator of the input says if the form accepts it.
- When the data holds `null`, the input shows the option with the value `null` as picked. An emptied
  `dropdown` gives `null` too, so its list marks the same option.
- The number `1` and the text `'1'` are two values. When only the option `1` exists, a form value `'1'`
  still shows it as picked, because a URL or an HTML attribute gives a text.
- When the value of an option is an object, the form gets the object of the picked option. An object
  from saved data is another object, so it shows no option as picked.
- `null` and an object work as the value of an option in a JSON form definition. The TypeScript types,
  and `defaultValue` in the JSON Schema, allow only texts and numbers.

- Scenario: a task can have an owner or nobody. The list of owners starts with "Nobody", and its value
  is `null`. The user picks "Nobody", and then picks "Ann".
- Example: a `select`, `radiogroup`, `checkboxGroup`, `list` or `dropdown` with the options
  `[{ "label": "Nobody", "value": null }, { "label": "Ann", "value": "ann" }]` -> "Nobody" gives `null`
  (`[null]` in the checkbox group), and "Ann" gives `'ann'`. After a reload with `null` in the data,
  "Nobody" is picked.
- Status: follows.

### 76. The blur event of a range input comes once, when the focus leaves the complete input

A range input has several parts, such as the day, the month and the year of two dates. The event
`blur` comes when the focus leaves all of them. It does not come when the focus goes from one part
to the next.

- The inputs are `rangeDateInput`, `rangeDateTimeInput`, `rangeTimeInput`, `multiRangeDateInput`,
  `multiRangeDateTimeInput` and `multiRangeTimeInput`.
- The event has no `detail`.
- With `validateOn: 'blur'`, the error of an empty required input shows when the user leaves the input,
  and not before.

- Scenario: a booking form saves a draft on the `blur` event of its dates. The user types the six
  parts, and the focus goes from part to part. The form saves one time, when the user leaves the input.
- Example: `{ "kind": "input", "type": "rangeDateInput", "path": "stay", "on": { "blur": "stayLeft" } }`
  -> one form event `stayLeft` for each time that the focus leaves the input.
- Status: follows. A repeater has its own rule (19).

### 81. A time range that the user empties gives the form `null`

The user can empty the four parts of a `rangeTimePicker` with the prop `allowCustomTime`. The value
is then `null`, and the times of before are gone. An optional input submits the `null`, and a
required input shows its message for no value (rule 15).

- With no `allowCustomTime`, the parts are read-only. The user changes a time with a pick in the
  list, and cannot empty the input.

- Scenario: a shop saves its opening hours. The owner closes on Sundays, and empties the hours of
  that day.
- Example: `{ "kind": "input", "type": "rangeTimePicker", "path": "sunday", "props": { "allowCustomTime": true } }`
  with the value `{ "start": "09:00:00", "end": "17:00:00" }` -> the user empties the hour and the
  minute of the start and of the end, and leaves the input. The submit sends `{ "sunday": null }`.
- Status: follows.

### 78. The field of a dropdown shows the label of its value

The field of a `dropdown` shows the label of the item that has the value. It does not matter what
comes first, the value or the items, and it follows each later change of both.

- The text that the user types stays while the user is in the dropdown, also when the value or the
  items change. After a pick, or after the user leaves the dropdown, the field shows the label of the
  value again. Then the event `filter` comes at once with an empty text, because the search has ended.
  A typed text that still waits for the time of `inputDebounce` is not sent any more.
- When new items do not have the value any more, the form keeps the value, and the field keeps its last
  label. So a picked item keeps its label when a search on the server gives other items.
- The dropdown keeps this label only while it is on the page. A dropdown in a closed tab with
  `renderMode: 'activeOnly'` leaves the page, and a repeater moves only the values when a row is
  removed. So the items must have the item of each saved value, or the field shows the value itself.
- When two items have the same value, the field shows the label of the item that the user picked.
- When the value is an object from saved data, the field shows the label of the item with the same
  content. The list still shows no option as picked (rule 75).
- When no item had the value since it is in the form, the field shows the value itself.
- An input with no value has an empty field, unless an item has the value `null` (rule 75).

- Scenario: an edit page shows one order after the other. The app loads the customers one time, and
  calls `setData` for each order.
- Example:

  ```json
  {
    "kind": "input",
    "type": "dropdown",
    "path": "customer",
    "label": "Customer",
    "props": {
      "items": [
        { "label": "Ada", "value": "c1" },
        { "label": "Cid", "value": "c3" }
      ]
    }
  }
  ```

  -> `setData({ customer: 'c1' })` shows "Ada", and then `setData({ customer: 'c3' })` shows "Cid".
  `setData({ customer: 'c9' })` shows "c9".

- Status: follows.

## Tables

### 82. A `dateTime` column shows the day and the time of the browser

A column of a `table` with the type `dateTime` shows the day and the time of a value, in the language
of the form and in the time zone of the browser. A column with the type `date` shows only the day.

With the language `en-US` and a browser in New York:

| Value in the row                    | `dateTime`           | `date`      |
| ----------------------------------- | -------------------- | ----------- |
| `2026-01-07T09:30:00.000Z`          | Jan 7, 2026, 4:30 AM | Jan 7, 2026 |
| `2026-01-07T02:30:00.000Z`          | Jan 6, 2026, 9:30 PM | Jan 6, 2026 |
| `2026-01-07T09:30:00`, with no zone | Jan 7, 2026, 9:30 AM | Jan 7, 2026 |
| `2026-01-07`, only a day            | Jan 7, 2026          | Jan 7, 2026 |
| `null`, an empty text or no value   | an empty cell        | the same    |
| `soon`, a text that is no time      | soon                 | soon        |

- A value with no zone is a local time, as a date and time input gives it. The cell shows the hour of
  the value in each time zone. A day with no time is the same day in each time zone, and the cell
  shows no time.
- The cell shows no seconds, and it does not round them: `09:30:59` is 9:30 AM.
- A text with a space and no zone, such as `2026-01-07 09:30:00`, stays as it is in a `dateTime`
  column. Databases often write a UTC time in this form, and the text does not say it. With a zone,
  such as `2026-01-07 09:30:00+00:00`, it is a time.
- A day that does not exist, such as `2026-02-30`, and a number stay as they are in a `dateTime`
  column.
- Only the cell shows the text. A `filter` in an expression, a function that sorts, and the
  `detail.row` of a click get the value of the row.
- A server can write another text into a `number`, a `date` or a `dateTime` column, because its time
  zone or its language data is another one. For example, Node writes "Jan 7, 2026, 9:30 AM", and
  Safari writes "Jan 7, 2026 at 9:30 AM". The browser replaces the text with its own one when the
  form starts there, with no hydration error.
- When the user changes the time zone of the computer, the cells show the new zone after the page
  loads again.

- Scenario: a page lists the visits of a customer. The server sends each time in UTC, and the user
  wants to read the time of their own place.
- Example: `"columns": [{ "key": "at", "label": "Time", "type": "dateTime" }]` with the rows
  `[{ "at": "2026-01-07T09:30:00.000Z" }]` -> a browser in Madrid shows "Jan 7, 2026, 10:30 AM".
- Status: follows.

## Icons

A prop such as `icon` or `removeButtonIcon` has the name of an icon. The widget makes an empty
element with this name in `class` and in `data-icon`, and the page draws the icon.

### 84. A screen reader does not read the name of an icon

An icon only decorates. A page with an icon font writes the name of the icon into the element, such
as `delete`. A screen reader reads the label of the button, and not this name.

- This is true for each icon of each widget.
- An Add or Remove button of a `repeater` with an empty label shows only its icon. A screen reader
  reads "Add" or "Remove". The app translates these two names with `configureMessages` and the keys
  `add` and `remove`.
- A `button`, a `link` or a `menuButton` with no label needs an `ariaLabel` or a `tooltip` in the
  form definition. The library does not know what the button does, so it has no default name for it.

- Scenario: an invoice form has a button with a bin icon and the text "Remove line" in each row. A
  screen reader says "Remove line, button", and not "delete Remove line, button".
- Example: a `repeater` with `"removeLabel": "Remove line"` and `"removeButtonIcon": "delete"` in
  its props -> the name of the button is "Remove line". With `"removeLabel": ""`, the name is
  "Remove".
- Status: follows.

### 85. No name of an icon stops a widget

A person, a model or the app writes the name of an icon, and it can be any text. A widget with a
wrong name can have no icon to see, and everything else of the widget works.

- A name with spaces or tabs goes into `data-icon` as it is. Each word of it is a class of the
  element.
- A number is a name like its text. An empty text and the number 0 give no icon.
- The library does not compare the name with a list of icons, and a wrong name gives no error.

- Scenario: a model writes the name "Arrow Back" in the place of `arrow_back` for a state of an
  input.
- Example: an input with `"props": { "icon": "home", "icon.typed": "Arrow Back" }` -> when the state
  `typed` starts, the element of the icon has `data-icon="Arrow Back"`, and the input still shows
  each new label, value and error.
- Status: follows.
