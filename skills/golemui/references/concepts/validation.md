# GolemUI — Validation

Input widgets validate through their declarative `validator` object. Three behaviors are non-obvious and cause real bugs when missed: (1) validation NEVER runs at mount — a pristine form has zero recorded errors, so `$formIsInvalid` starts `false` in every `validateOn` mode; (2) on boolean fields `required: true` does NOT force a checkbox to be checked — `false` is a valid boolean; a mandatory checkbox needs `const: true` AND `required: true` together; (3) when a required field is `undefined` or `null` the failure comes from the base type check, not the `required` rule, so the user sees the `invalid` message (a raw "Invalid input: expected string, received undefined" unless you customize it). Always set custom `messages`.

## Patterns

### Custom error messages per rule (`messages`)

Every validator accepts a `messages` object mapping rule names to custom error text. The allowed keys depend on the validator type — string: `invalid`, `required`, `minLength`, `maxLength`, `exactLength`, `pattern`, `format`, `enum`, `const`; number/integer: `invalid`, `minimum`, `maximum`, `exclusiveMinimum`, `exclusiveMaximum`, `multipleOf`, `enum`, `const`; boolean: `invalid`, `const`; array: `invalid`, `required`, `minItems`, `maxItems`, `uniqueItems`; file (the `fileUpload` envelope): `invalid`, `required`, `pendingUploads`; files (the `multiFileUpload` array): `invalid`, `required`, `minItems`, `maxItems`, `pendingUploads`; range: `invalid`, `required`, `order`, `min`, `max`. The special key `invalid` customizes the base type check (wrong type, or `undefined`/`null` on a required `string`, `number`, `integer`, `boolean`, or `array` field). `string` and `array` also have a `required` message key for present-but-empty states (`""` / `[]`), so pair `invalid` and `required` with the same text; `number`, `integer`, and `boolean` have no `required` message key (`invalid` is the only missing-value message); `file`, `files`, and `range` report `messages.required` directly for `undefined`/`null`. Values are plain strings or i18n descriptors `{ key, params?, default? }`. Without `messages`, failures surface library-default text (e.g. "Invalid input: expected string, received undefined") that is not written for end users — production forms should set custom messages for every rule they use, and ALWAYS set `invalid` whenever `required: true` is set (see the next patterns for why).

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
          "invalid": "Email is required",
          "required": "Email is required",
          "format": "Enter a valid email address"
        }
      }
    }
  ]
}
```

### Mandatory checkbox — `const: true` AND `required: true`, never `required` alone

On a boolean validator `required: true` is a silent trap: it only rejects a MISSING value (`undefined`/`null`); an unchecked checkbox holding `false` is a perfectly valid boolean and PASSES. To force the box to be checked you need `const: true` — but `const: true` alone is also not enough: a validator without `required: true` is optional, so a pristine checkbox whose value is still `undefined` skips validation entirely and passes too. The full recipe is BOTH rules together, plus messages for BOTH failure modes: a pristine/never-touched checkbox fails the base type check (`invalid` message) while a checked-then-unchecked checkbox fails the `const` rule (`const` message) — set both keys to the same user-facing text.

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
          "invalid": "You must accept the terms",
          "const": "You must accept the terms"
        }
      }
    }
  ]
}
```

### The `invalid` message — what empty required fields actually show

When a required field holds `undefined` or `null` (pristine, or the widget cleared it), the failure is raised by the BASE TYPE check ("expected string, received undefined"), NOT by the `required` rule — the `required` rule only fires on present-but-empty values such as `""` for strings or `[]` for arrays. Consequence: `messages.required` alone does not cover the most common empty state, and the user sees the raw library default instead. Whenever you set `required: true` on a string or array validator, set BOTH `messages.required` AND `messages.invalid`, normally to the same text — from the user's perspective both mean "this field is required". On number/integer/boolean validators there is no `required` message key at all — `messages.invalid` is the ONLY way to word the missing-value error, so setting it is not optional there. Note `null` is never valid: even on a non-required field, `null` fails the type check and shows the `invalid` message (only `undefined` is treated as "not filled in yet").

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
          "invalid": "Age is required",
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
          "invalid": "Email is required",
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
- `const: true` alone does NOT cover the pristine case — without `required: true` the validator is optional and `undefined` passes. A mandatory checkbox needs BOTH.
- A required field holding `undefined`/`null` fails the base TYPE check, not the `required` rule — the user sees the `invalid` message. The `required` rule only fires on present-but-empty values (`""`, `[]`).
- `string`, `array`, `file`, `files`, and `range` validators accept a `required` message key (`file`/`files`/`range` report it directly for `undefined`/`null`, while `string`/`array` report `invalid` for `undefined`/`null` and `required` for `""`/`[]`). `number`, `integer`, and `boolean` validators do NOT have a `required` message key — `messages.invalid` is the only way to word their missing-value error.
- ALWAYS pair `messages.required` with `messages.invalid` (same text) on string/array validators. For a mandatory checkbox, pair `messages.const` with `messages.invalid`.
- `null` is never a valid value, even for non-required fields — it fails the type check and shows the `invalid` message. Only `undefined` means "not filled in yet".
- Message values are strings or i18n descriptors `{ key, params?, default? }` — the same `Localizable` shape as labels.
- Production forms should define custom `messages` for every rule they use — the library defaults (e.g. "Invalid input: expected string, received undefined") are developer-facing, not user-facing.
- A rule can follow the form data: write its value as exactly one `{{}}` slot, e.g. `"minimum": "{{$form.lowest}}"` or `"required": "{{$form.isCompany}}"`. The whole `validator` can be one slot too. See the `string-interpolation` concept.
- A checkbox that must be checked only under a condition needs the condition in BOTH rules: `"required": "{{$form.isCompany}}"` and `"const": "{{$form.isCompany ? true : null}}"`. A `null` result leaves the `const` out. With a fixed `const: true`, a box that holds `false` fails also when the condition is false.
