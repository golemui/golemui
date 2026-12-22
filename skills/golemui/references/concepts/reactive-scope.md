# GolemUI — Reactive Scope

GolemUI reactive expressions (used in `states`, `include.when`, `exclude.when`, and `{{}}` template slots) share a common read-only scope object. The scope exposes five global variables: `$form` (live form data), `$meta` (host-supplied metadata), `$errors` (validation error messages), `$formIsInvalid` (built-in boolean), and `$fn` (host-provided pure functions). Inside a repeater `props.template` two more variables are available: `$item` (the current repeater item object) and `$index` (its zero-based position). All variables are read-only — expressions can only read from them, never write to them.

## Patterns

### $form — live form data

`$form` is a plain object whose keys are the field paths currently registered in the form. Each key equals the `path` property of an input widget. A simple field `path: "firstName"` is accessed as `$form.firstName`. A nested field `path: "address.city"` is accessed as `$form.address?.city` — the dot segments in the path become dot-property accesses, and optional chaining (`?.`) is required at each intermediate segment because the parent object may not yet exist while the user is filling in the form. `$form` itself is always a defined object; only leaf values may be `undefined` before the user fills them in.

```json
{
  "states": {
    "hasName": "$form.firstName !== undefined && $form.firstName !== \"\"",
    "hasCity": "$form.address?.city !== undefined && $form.address?.city !== \"\"",
    "isAdult": "$form.user?.profile?.age >= 18"
  }
}
```

### $meta — host-supplied metadata

`$meta` is a free-form key/value object supplied by the host application at mount time. It is useful for passing server-side flags, the current user's role, locale, or any context that is not part of the form data itself. The host sets the `meta` prop on the GolemUI form component; the MCP tool has no knowledge of which keys the host will supply. Access values with `$meta.keyName`. Use optional chaining if a key may not always be present.

```json
{
  "states": {
    "isAdmin": "$meta.role === 'admin'",
    "isOnline": "$meta.connectionStatus === \"online\""
  },
  "form": [
    {
      "kind": "input",
      "type": "textinput",
      "path": "apiKey",
      "label": "API key",
      "include": {
        "when": "$meta.role === 'admin'"
      }
    }
  ]
}
```

### $errors — validation error messages

`$errors` is a flat object with one key for each input that has a message: its whole `path`, not its `uid`. `$errors.email` is the array of current error messages for the input with `path: "email"`, or `undefined` when that input is valid. A path with dots needs the quotes: `path: "address.city"` -> `$errors['address.city']`. `$errors.address?.city` finds no message. Inside a repeater, the index of the row is a part of the key: `$errors['users.' + $index + '.name']`. The key of the repeater itself has only the messages of the list, not the messages of its rows. In a repeater inside a repeater, `$index` is only the innermost index, so only a `when` condition can read such an input: `$errors['teams.items.devs.items.name']`. An issue that the app injects, or that a widget reports itself (such as an incomplete date), is in the array too, after the messages of the validator. Use `$errors` to display a field's error message inside another widget (e.g. an `alert`). `$errors.email?.[0]` reads the first message.

```json
{
  "$schema": "https://golemui.com/schemas/form.schema.json",
  "form": [
    {
      "uid": "emailField",
      "kind": "input",
      "type": "textinput",
      "path": "email",
      "label": "Email",
      "validator": {
        "type": "string",
        "required": true,
        "format": "email"
      }
    },
    {
      "kind": "display",
      "type": "alert",
      "props": {
        "level": "error",
        "text": "{{$errors.email?.[0]}}"
      },
      "include": {
        "when": "$errors.email !== undefined"
      }
    }
  ]
}
```

### $formIsInvalid — whole-form validity flag

`$formIsInvalid` is a built-in boolean that the runtime maintains automatically. It is `true` when ANY field currently has a RECORDED validation failure; `false` otherwise. CAVEAT: validation never runs at mount, so on a pristine form the flag is `false` even when required fields are empty — it flips only after the first validated interaction. An issue that the app injects makes it `true` too, until the app removes the issue. So does an error that a widget reports itself, such as an incomplete date or a `select` value that matches no option, also on a pristine form. To disable a submit button from the start, combine it with a data check (see `get_concept({ concept: "validation" })` for the full explanation). It is NOT a property of `$form` — use it as a bare identifier. Do NOT chain properties onto it: `$formIsInvalid.something` is invalid.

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
        "format": "email"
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
    },
    {
      "kind": "display",
      "type": "alert",
      "props": {
        "level": "warning",
        "text": "Please fix the errors above before submitting."
      },
      "include": {
        "when": "$formIsInvalid"
      }
    }
  ]
}
```

### $fn — host-provided pure functions

`$fn` is a namespace of pure functions that the host application passes to the form component via the `functions` entry of the init config (a sibling of `dependencies`). Call them as `$fn.functionName(arg1, arg2)`; arguments can be any scope value, including `$form` paths and `$item`/`$index` inside a repeater template, and the returned value is substituted like any other expression result. Use `$fn` to keep complex derivations (totals, currency conversion, formatting) out of the expression string and inside typed, testable host code. The MCP tool has no knowledge of which function names the host supplies. Calling a name the host did not provide throws at evaluation time: a template slot or a `when` condition gives its widget an error while the other widgets work, and `states` treat the expression as `false`. Host functions MUST be pure: derive the result only from the arguments, no side effects. The form keeps the result of a value that is exactly one `{{}}` slot, and evaluates the slot again only when a value that it reads changes. So a function that reads the clock or a random number keeps its first result there: give the value that changes as an argument, e.g. `{{$fn.minutesSince($form.startedAt, $meta.now)}}`.

```json
{
  "$schema": "https://golemui.com/schemas/form.schema.json",
  "form": [
    {
      "kind": "display",
      "type": "markdownText",
      "props": {
        "md": "**Grand Total:** {{$fn.grandTotal($form.lineItems)}}"
      },
      "include": {
        "when": "$fn.grandTotal($form.lineItems) > 0"
      }
    }
  ]
}
```

### $item / $index — current repeater item (template scope only)

`$item` is the data object of the repeater item a widget belongs to, and `$index` is that item's zero-based position in the array. They are available ONLY to widgets inside a repeater `props.template` — in `include`/`exclude`/`disabled`/`readonly` `when` conditions, `{{}}` template slots, and i18n params. Outside a template they are `undefined` and the linter flags them. For nested repeaters, `$item`/`$index` refer to the INNERMOST enclosing item; to address an outer level, use the `items` path token through `$form` instead (e.g. `$form.teams.items.name` resolves against each item of the `teams` repeater). `$item` leaf values may be `undefined` while the user fills in the row, so guard them; `$index` is always a defined number.

```json
{
  "$schema": "https://golemui.com/schemas/form.schema.json",
  "form": [
    {
      "kind": "input",
      "type": "repeater",
      "path": "lineItems",
      "label": "Line Items",
      "props": {
        "template": {
          "kind": "layout",
          "type": "grid",
          "children": [
            {
              "kind": "input",
              "type": "number",
              "path": "lineItems.items.quantity",
              "label": "Quantity {{$index + 1}}"
            },
            {
              "kind": "display",
              "type": "markdownText",
              "props": {
                "md": "**Total:** {{(($item.quantity ?? 0) * ($item.unitPrice ?? 0)).toFixed(2)}}"
              },
              "include": {
                "when": "$item.quantity !== undefined"
              }
            }
          ]
        }
      }
    }
  ]
}
```

## Rules

- All scope variables are read-only. Expressions may only read values, never assign them.
- `$item` and `$index` exist only for widgets inside a repeater `props.template`. In `states` and in widgets outside a template they are undefined and invalid.
- For nested repeaters `$item`/`$index` bind to the innermost enclosing item. Use the `items` path token through `$form` to address outer levels.
- `$item` leaf values (`$item.someField`) may be `undefined` until the user fills them in — guard with `??` or explicit comparisons. `$index` is always a defined number.
- `$form` is always a defined object. Its leaf values (`$form.someField`) may be `undefined` until the user fills them in.
- Use optional chaining (`?.`) at every intermediate segment of a nested path. `$form.address?.city` is safe; `$form.address.city` throws if `address` is undefined.
- A widget's `path` value maps directly to a `$form` key path using the same dot segments. `path: "shipping.address.zip"` -> `$form.shipping?.address?.zip`.
- `$formIsInvalid` is a built-in bare boolean — use it directly: `disabled: { when: "$formIsInvalid" }` or `states: { formValid: "!$formIsInvalid" }`. Never chain: `$formIsInvalid.value` is invalid.
- `$errors` does NOT have the shape of `$form`. It has one key for each input that has a message: its whole `path`, not its `uid`. `path: "address.city"` -> `$errors['address.city']`. In a repeater row: `$errors['users.' + $index + '.name']`. Each entry is an array of message strings, and a valid input has no entry.
- `$meta` keys are arbitrary — they depend entirely on what the host application passes to the form component. Use optional chaining if a key may be absent.
- Supported operators across all expressions: arithmetic (`+`, `-`, `*`, `/`, `%`), comparison (`===`, `!==`, `<`, `>`, `<=`, `>=`), logical (`&&`, `||`, `!`), ternary (`? :`), optional chaining (`?.`), nullish coalescing (`??`).
- Use `===` / `!==` for equality. Avoid `==` / `!=` (loose equality causes unexpected coercions with `undefined`).
- Expressions may call methods on scope values (e.g. `.includes()`, `.toFixed()`) and host functions via `$fn.name(...)`. Everything must stay a pure read: no `eval`, no assignments, no side effects.
- `$fn` names are defined by the host through the `functions` init config. Calling a name the host did not provide errors the expression at evaluation time — coordinate names with the host.
