# GolemUI — String Interpolation

GolemUI supports live data binding in text props via `{{expression}}` template slots. Any string-valued property (e.g. `props.text`, `props.hint`, `label`) can embed one or more `{{...}}` slots. Each slot is a JavaScript-like expression evaluated against the live form state using a safe subset of JavaScript (no side effects; method calls on scope values and host-provided `$fn` functions are the only calls allowed). A prop value that is exactly one `{{...}}` slot, with no character before or after it, gives the result of the expression with its type (a number, a boolean, a list, an object), so a prop that is no text can follow the data too: `"maximum": "{{$form.limit}}"`. i18n translation `params` objects accept a matching bare-expression format — the same expressions but without the `{{}}` delimiters.

## Patterns

### Template slots in display text

Embed `{{expression}}` in any string prop to inject live values. Available scopes: `$form` (all current field values), `$meta` (host-supplied metadata), `$errors` (current validation error messages, an array per input, and the key is its whole `path`: `$errors.email`, `$errors['address.city']`), `$formIsInvalid` (boolean — `true` when any visible input has a message in `$errors`), and `$fn` (host-provided pure functions, called as `$fn.name(...)`). Use optional chaining (`?.`) when accessing nested fields that may not yet exist. Multiple slots can appear in a single string.

```json
{
  "$schema": "https://golemui.com/schemas/form.schema.json",
  "form": [
    {
      "uid": "userName",
      "kind": "input",
      "type": "textinput",
      "path": "userName",
      "validator": {
        "type": "string",
        "required": true
      }
    },
    {
      "uid": "submitBtn",
      "kind": "action",
      "type": "button",
      "label": "Submit",
      "actionType": "submit"
    },
    {
      "uid": "greeting",
      "kind": "display",
      "type": "alert",
      "props": {
        "text": "Hello {{$form.userName}}"
      }
    },
    {
      "uid": "status",
      "kind": "display",
      "type": "alert",
      "props": {
        "text": "Error: {{$errors.userName}} | Form invalid: {{$formIsInvalid}}"
      }
    },
    {
      "uid": "meta-info",
      "kind": "display",
      "type": "alert",
      "props": {
        "text": "Connected as {{$meta.role}} on {{$meta.server}}"
      }
    }
  ]
}
```

### Expressions in slots

Slots support full JavaScript-like expressions: arithmetic, string concatenation, ternary conditionals, and optional chaining. The expression is evaluated against the same scope object (`$form`, `$meta`, `$errors`, `$formIsInvalid`, `$fn`). If the expression evaluates to `null` or `undefined`, the slot renders as an empty string. With the form data `{ firstName: 'Jane', lastName: 'Doe', count: 4, role: 'admin' }` the example renders "Full name: Jane Doe", "Next item: 5", "Role: Administrator" and "City: ".

```json
{
  "$schema": "https://golemui.com/schemas/form.schema.json",
  "form": [
    {
      "uid": "full-name",
      "kind": "display",
      "type": "alert",
      "props": {
        "text": "Full name: {{$form.firstName + ' ' + $form.lastName}}"
      }
    },
    {
      "uid": "next-count",
      "kind": "display",
      "type": "alert",
      "props": {
        "text": "Next item: {{$form.count + 1}}"
      }
    },
    {
      "uid": "role-label",
      "kind": "display",
      "type": "alert",
      "props": {
        "text": "Role: {{$form.role === 'admin' ? 'Administrator' : 'User'}}"
      }
    },
    {
      "uid": "nested",
      "kind": "display",
      "type": "alert",
      "props": {
        "text": "City: {{$form.address?.city}}"
      }
    }
  ]
}
```

### A value that is exactly one slot keeps the type of its result

When the whole value of a prop is one `{{expression}}` slot, with no character before or after it, the widget gets the result of the expression as it is: a number, a boolean, a list, an object, `null` or `undefined`. So a prop that is no text can follow the data: the items of a dropdown, the rows of a table, the `value` of a progress, a boolean flag, and also a prop with a fixed list of texts such as the `level` of an alert. The one exception is the `template` of a repeater, which is always a widget. The same holds for a prop key with a state suffix (`"maximum.vip"`) and for `validator`, where the result is a validator object, or `null` for no validation. Any other text gives a text: one space or one line break outside the slot is enough, and so are two slots. The `label` of an input or an action is always a text. A slot inside the list or the object of a data prop (an item of `items`, a cell of `rows`) is not evaluated: write the whole prop as one slot. The form keeps the result, and evaluates the slot again only when a value that it reads (`$form`, `$meta`, `$errors`, `$item` and so on) changes. With the form data `{ country: 'ES', done: 3, total: 4, isCompany: true }` the example gives the dropdown the list that `$fn.citiesOf` returns, the progress the number 75 and the input a validator that requires a value.

```json
{
  "$schema": "https://golemui.com/schemas/form.schema.json",
  "form": [
    {
      "uid": "city",
      "kind": "input",
      "type": "dropdown",
      "path": "city",
      "props": {
        "items": "{{$fn.citiesOf($form.country)}}"
      }
    },
    {
      "uid": "steps",
      "kind": "display",
      "type": "progress",
      "props": {
        "label": "Steps done",
        "value": "{{$form.done / $form.total * 100}}"
      }
    },
    {
      "uid": "taxId",
      "kind": "input",
      "type": "textinput",
      "path": "taxId",
      "label": "Tax id",
      "validator": "{{$form.isCompany ? { type: 'string', required: true } : null}}"
    }
  ]
}
```

### A rule of a validator object that is exactly one slot

In a validator object, the value of a rule can be one `{{expression}}` slot, with no character before or after it: the rule gets the result of the expression with its type. A result that is `null` or `undefined` leaves the rule out, so a limit that the data does not have is no rule. Every rule takes such a value, also `messages`, but not `type`, which chooses the rules. To choose the `type` from the data, write the whole `validator` as one slot. A text of a rule with other characters around the slot is not evaluated, and neither is a slot inside `messages`: for a message that follows the data, write the whole `messages` as one slot. A new result of a rule does not validate the input: the next validation of the input uses it. With the form data `{ isCompany: true, lowest: 5 }` the example gives the first input a validator that requires a value, and the second input the validator `{ type: 'number', minimum: 5, messages: { minimum: 'At least 5' } }`: the data has no `highest`, so the input has no `maximum`.

```json
{
  "$schema": "https://golemui.com/schemas/form.schema.json",
  "form": [
    {
      "uid": "taxId",
      "kind": "input",
      "type": "textinput",
      "path": "taxId",
      "label": "Tax id",
      "validator": {
        "type": "string",
        "required": "{{$form.isCompany}}"
      }
    },
    {
      "uid": "amount",
      "kind": "input",
      "type": "number",
      "path": "amount",
      "label": "Amount",
      "validator": {
        "type": "number",
        "minimum": "{{$form.lowest}}",
        "maximum": "{{$form.highest}}",
        "messages": "{{ { minimum: 'At least ' + $form.lowest } }}"
      }
    }
  ]
}
```

### i18n param expressions

When using i18n translations, `params` values support the same expression language as `{{}}` slots, but as **bare expressions** without the `{{}}` delimiters. Params that start with a `$` scope prefix are evaluated; others are passed as static strings. The expression has access to `$form`, `$meta`, `$errors`, `$formIsInvalid`, and `$fn`. With the form data `{ firstName: 'Jane', lastName: 'Doe', count: 4 }` and the metadata `{ connectionStatus: 'online' }`, the params resolve to `fullName: 'Jane Doe'`, `n: 5` and `status: 'online'`. `hello` stays the static string `'Hola'`.

```json
{
  "$schema": "https://golemui.com/schemas/form.schema.json",
  "form": [
    {
      "uid": "greeting",
      "kind": "display",
      "type": "alert",
      "props": {
        "text": {
          "key": "user.greeting",
          "params": {
            "hello": "Hola",
            "fullName": "$form.firstName + ' ' + $form.lastName",
            "n": "$form.count + 1",
            "status": "$meta.connectionStatus"
          }
        }
      }
    }
  ]
}
```

## Rules

- Slots must reference at least one of `$form`, `$meta`, `$errors`, `$formIsInvalid`, or `$fn`. A bare identifier without a scope prefix is invalid inside `{{}}`: use `{{$form.name}}` not `{{name}}`. `$formIsInvalid` is a bare boolean — do not chain properties onto it.
- Inside a repeater `props.template`, slots can additionally reference `$item` (the current repeater item object) and `$index` (its zero-based position): `{{($item.quantity ?? 0) * ($item.unitPrice ?? 0)}}`. Outside a template, `$item`/`$index` are undefined and invalid.
- If an expression evaluates to `null` or `undefined`, the slot renders as an empty string in display text.
- A value that is exactly one slot gives the result of the expression with its type, also `null` and `undefined`, in every prop (but not in the `template` of a repeater) and in `validator`. A space or a line break outside the slot makes the value a text: write `"{{$form.count}}"`, not `" {{$form.count}}"`.
- A slot ends at the first `}}`. Inside a slot, put a space between two closing braces of an object, and before the closing `}}`: `{{ { a: { b: 1 } } }}`, not `{{ {a: {b: 1}} }}`.
- A rule of a validator object takes a value that is exactly one slot too: `"validator": { "type": "number", "minimum": "{{$form.lowest}}" }`. A result that is `null` or `undefined` leaves the rule out. The `type` takes no slot, and a slot inside `messages` is not evaluated.
- Use optional chaining (`?.`) when accessing nested fields that may not yet exist: `{{$form.address?.city}}` not `{{$form.address.city}}`.
- Do not use assignment `=` inside a slot — slots are read-only. Use `===` for equality checks.
- Slots cannot be nested: `{{$form.a {{$form.b}}}}` is invalid.
- Every `{{` must have a matching `}}`. Unbalanced delimiters cause a lint warning.
- i18n `params` values are bare expressions — do NOT wrap them in `{{}}`. Write `"$form.name"` not `"{{$form.name}}"`.
- Static string params (not starting with `$`) are passed through as-is — use them for constant values like `"Hola"` or `"px"`.
- The expression language is the same as reactive expressions — see `get_concept({ concept: "reactive-scope" })` for the operator reference and safe-expression constraints.
