# GolemUI — Validation

Input widgets validate through their declarative `validator` object. Three behaviors are non-obvious and cause real bugs when missed: (1) validation NEVER runs at mount — a pristine form has zero recorded errors, so `$formIsInvalid` starts `false` in every `validateOn` mode; (2) on boolean fields `required: true` does NOT force a checkbox to be checked — `false` is a valid boolean; a mandatory checkbox needs `const: true` AND `required: true` together; (3) `undefined`, `null` and `""` all mean "no value": an optional field with no value is valid, and a required one shows `messages.required`. Always set custom `messages`.

## Patterns

### Custom error messages per rule (`messages`)

Every validator accepts a `messages` object mapping rule names to custom error text. The allowed keys depend on the validator type — string: `invalid`, `required`, `minLength`, `maxLength`, `exactLength`, `pattern`, `format`, `enum`, `const`; number/integer: `invalid`, `required`, `minimum`, `maximum`, `exclusiveMinimum`, `exclusiveMaximum`, `multipleOf`, `enum`, `const`; boolean: `invalid`, `required`, `const`; array: `invalid`, `required`, `minItems`, `maxItems`, `uniqueItems`; file (the `fileUpload` envelope): `invalid`, `required`, `pendingUploads`; files (the `multiFileUpload` array): `invalid`, `required`, `minItems`, `maxItems`, `pendingUploads`; range: `invalid`, `required`. The key `required` is the text of a required field with no value, and it is the same for every type. The special key `invalid` customizes the base type check (a value of the wrong type). It is also the text of a required field with no value when there is no `messages.required`. Values are plain strings or i18n descriptors `{ key, params?, default? }`. Without `messages`, failures surface library-default text (e.g. "Too small: expected string to have >=3 characters") that is not written for end users — production forms should set custom messages for every rule they use.

```json
{
  "$schema": "https://golemui.com/schemas/form.schema.json",
  "form": [
    {
      "kind": "input",
      "type": "textinput",
      "path": "email",
      "label": "Email",
      "validator": {
        "type": "string",
        "required": true,
        "format": "email",
        "messages": {
          "required": "Email is required",
          "format": "Enter a valid email address"
        }
      }
    }
  ]
}
```

### Mandatory checkbox — `const: true` AND `required: true`, never `required` alone

On a boolean validator `required: true` is a silent trap: it only rejects a MISSING value (`undefined`/`null`); an unchecked checkbox holding `false` is a perfectly valid boolean and PASSES. To force the box to be checked you need `const: true` — but `const: true` alone is also not enough: a validator without `required: true` is optional, so a pristine checkbox whose value is still `undefined` (or a loaded `null`) skips validation entirely and passes too. The full recipe is BOTH rules together, plus messages for BOTH failure modes: a pristine/never-touched checkbox has no value (`required` message) while a checked-then-unchecked checkbox fails the `const` rule (`const` message) — set both keys to the same user-facing text.

```json
{
  "$schema": "https://golemui.com/schemas/form.schema.json",
  "form": [
    {
      "kind": "input",
      "type": "checkbox",
      "path": "termsAccepted",
      "label": "I accept the terms",
      "validator": {
        "type": "boolean",
        "required": true,
        "const": true,
        "messages": {
          "required": "You must accept the terms",
          "const": "You must accept the terms"
        }
      }
    }
  ]
}
```

### A field with no value - `undefined`, `null` and `""`

A pristine field holds `undefined`, a cleared text holds `""`, and a cleared date or a saved record holds `null`. All three mean "no value", and the rule is the same for every validator type except `custom`. An optional field with no value is valid, and no other rule of its validator runs, so a cleared optional date does not block the submit. A required field with no value shows ONE message, the first that exists: `messages.required`, `messages.invalid`, "This field is required". A message that is an empty text does not count. The data does not change: the submit still sends the `null` or the `""`. Three values are NOT empty: `false` on a boolean, `0` on a number, and a text of only spaces. An empty list `[]` is valid when the field is optional. When the field is required it shows `messages.required` or "This field is required", never `messages.invalid`. The rule `minItems` checks an empty list also when the field is optional. A picked option whose value is `null` is "no value" too: a required field refuses it. A `custom` validator gets `null` and `""` and decides itself.

```json
{
  "$schema": "https://golemui.com/schemas/form.schema.json",
  "form": [
    {
      "kind": "input",
      "type": "number",
      "path": "age",
      "label": "Age",
      "validator": {
        "type": "integer",
        "required": true,
        "minimum": 18,
        "messages": {
          "required": "Age is required",
          "minimum": "You must be at least 18"
        }
      }
    }
  ]
}
```

### When validation runs — `validateOn` and the pristine-form gap

Validation runs only in response to user interaction, filtered by the form-level `validateOn` config: `"eager"` (the default — the first change OR blur on any field validates the WHOLE form), `"change"`, `"blur"`, `"submit"`, or an array of those. NOTHING validates at mount in ANY mode, so on a pristine form the error map is empty and `$formIsInvalid` is `false` — a submit button with `disabled: { when: "$formIsInvalid" }` starts out ENABLED even when required fields are empty. Clicking a submit button always validates the whole form and the runtime refuses to emit the submit event while invalid — data integrity is safe — but the disabled-until-valid UX needs a compound expression that also checks the data directly, because `$formIsInvalid` only reflects validations that have already run.

```json
{
  "$schema": "https://golemui.com/schemas/form.schema.json",
  "form": [
    {
      "kind": "input",
      "type": "textinput",
      "path": "email",
      "label": "Email",
      "validator": {
        "type": "string",
        "required": true,
        "format": "email",
        "messages": {
          "required": "Email is required"
        }
      }
    },
    {
      "kind": "action",
      "type": "button",
      "actionType": "submit",
      "label": "Submit",
      "disabled": {
        "when": "$formIsInvalid || $form.email === undefined"
      }
    }
  ]
}
```

## Rules

- Validation NEVER runs at mount. A pristine form has an empty error map and `$formIsInvalid === false` in every `validateOn` mode, including the default `"eager"`. An issue that the app injects, or that a widget reports itself (a `select` whose value matches no option), is the exception: it makes `$formIsInvalid` `true` at once.
- `disabled: { when: "$formIsInvalid" }` on a submit button leaves it ENABLED on the pristine form. For disabled-until-valid UX, use a compound expression that also checks the data: `"$formIsInvalid || $form.email === undefined"`.
- The runtime always re-validates everything on submit click and blocks the submit event while invalid — the pristine gap is a UX issue, not a data-integrity issue.
- `validateOn` values: `"eager"` (default; first change or blur anywhere validates the whole form), `"change"`, `"blur"`, `"submit"`, or an array of `"change"`/`"blur"`/`"submit"`.
- Boolean `required: true` does NOT force a checkbox to be checked — `false` is a valid boolean. Only `const: true` rejects `false`.
- `const: true` alone does NOT cover the pristine case — without `required: true` the validator is optional, and `undefined` and `null` pass. A mandatory checkbox needs BOTH.
- `undefined`, `null` and `""` mean "no value". An optional field with no value is valid, and no other rule of its validator runs. This is the same for every validator type except `custom`.
- A required field with no value shows the first text that exists: `messages.required`, `messages.invalid`, "This field is required". Every validator type except `custom` accepts the `required` message key.
- With `required: true`, set `messages.required`. `messages.invalid` with the same text is not necessary. For a mandatory checkbox, pair `messages.const` with `messages.required`.
- An optional field that holds `null` does not block the submit, and the submit sends the `null`.
- Message values are strings or i18n descriptors `{ key, params?, default? }` — the same `Localizable` shape as labels.
- Production forms should define custom `messages` for every rule they use — the library defaults (e.g. "Too small: expected string to have >=3 characters") are developer-facing, not user-facing.
- A rule can follow the form data: write its value as exactly one `{{}}` slot, e.g. `"minimum": "{{$form.lowest}}"` or `"required": "{{$form.isCompany}}"`. The whole `validator` can be one slot too. See the `string-interpolation` concept.
- A checkbox that must be checked only under a condition needs the condition in BOTH rules: `"required": "{{$form.isCompany}}"` and `"const": "{{$form.isCompany ? true : null}}"`. A `null` result leaves the `const` out. With a fixed `const: true`, a box that holds `false` fails also when the condition is false.
