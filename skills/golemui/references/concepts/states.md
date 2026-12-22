# GolemUI — States

States are named boolean conditions declared at the form root. Each state name maps to a reactive expression string (using `$form`, `$meta`, `$errors`, `$formIsInvalid`, or `$fn`) that the runtime evaluates continuously as the user interacts with the form. Once declared, state names can gate widget visibility (include / exclude) and swap individual widget properties per-state — a capability unique to named states that has no inline `when` equivalent.

## Patterns

### Declare states at the form root

Add a `"states"` object to the top-level form definition. Each key is a state name; each value is a reactive expression string. Expressions are evaluated at runtime — they have access to `$form` (all current form values), `$meta` (host-supplied metadata), `$errors` (validation messages), `$formIsInvalid`, and `$fn` (host-provided pure functions). State names can contain letters, numbers, hyphens, and underscores. Colons enable hierarchical composition — see the "Composed sub-states (colon notation)" pattern below.

```json
{
  "$schema": "https://golemui.com/schemas/form.schema.json",
  "states": {
    "termsAccepted": "$form.terms === true",
    "hasDiscount": "$form.hasDiscountCode === true",
    "limitReached": "$form.users?.length === 5"
  },
  "form": [
    {
      "kind": "input",
      "type": "checkbox",
      "path": "terms",
      "label": "I accept the terms"
    }
  ]
}
```

### Composed sub-states (colon notation)

Colons in a state name denote hierarchy: `"register"`, `"register:adult"`, `"register:minor:tall"`. At runtime the form engine rewrites every child expression by ANDing the full ancestor chain in front of it. This means you write only the *incremental* condition in a child — the parent conditions are inherited automatically. A child state is active only when ALL of its ancestors are also active.

```json
{
  "statesAsAuthored": {
    "register": "$form.agreeTerms === true",
    "register:adult": "$form.user?.age >= 18",
    "register:minor": "$form.user?.age < 18",
    "register:minor:tall": "$form.user?.height > 180"
  },
  "statesAtRuntime": {
    "register": "($form.agreeTerms === true)",
    "register:adult": "($form.agreeTerms === true) && ($form.user?.age >= 18)",
    "register:minor": "($form.agreeTerms === true) && ($form.user?.age < 18)",
    "register:minor:tall": "($form.agreeTerms === true) && ($form.user?.age < 18) && ($form.user?.height > 180)"
  }
}
```

### Conditional rendering with include / exclude (named-state form)

Use `"include": { "in": ["stateName"] }` on any widget to render it only when the named state is active. Use `"exclude": { "from": ["stateName"] }` to render it only when the state is NOT active. Both `in` and `from` are arrays — a widget can be gated on multiple states simultaneously.

```json
{
  "$schema": "https://golemui.com/schemas/form.schema.json",
  "states": {
    "hasDiscount": "$form.hasDiscountCode === true"
  },
  "form": [
    {
      "kind": "input",
      "type": "checkbox",
      "path": "hasDiscountCode",
      "label": "I have a discount code"
    },
    {
      "kind": "input",
      "type": "textinput",
      "path": "discountCode",
      "label": "Discount code",
      "include": {
        "in": [
          "hasDiscount"
        ]
      }
    },
    {
      "kind": "display",
      "type": "alert",
      "props": {
        "text": "No discount applied."
      },
      "exclude": {
        "from": [
          "hasDiscount"
        ]
      }
    }
  ]
}
```

### Inline conditional rendering with `when`

For a one-off condition that applies to a single widget only, use the inline `when` form: `"include": { "when": "expression" }` or `"exclude": { "when": "expression" }`. The expression is evaluated exactly like a state expression — it has access to `$form`, `$meta`, `$errors`, `$formIsInvalid`, and `$fn`, uses the same safe operator subset, and must use optional chaining for nested fields. No entry in the root `states` map is required. Use this form when the condition is not shared with any other widget; use the named-state form (`in`/`from`) when the same condition gates two or more widgets.

```json
{
  "$schema": "https://golemui.com/schemas/form.schema.json",
  "form": [
    {
      "kind": "input",
      "type": "checkbox",
      "path": "agreeTerms",
      "label": "I agree to the terms"
    },
    {
      "kind": "action",
      "type": "button",
      "actionType": "submit",
      "label": "Continue",
      "include": {
        "when": "$form.agreeTerms === true"
      }
    },
    {
      "kind": "input",
      "type": "textinput",
      "path": "companyName",
      "label": "Company name",
      "exclude": {
        "when": "$form.accountType === 'individual'"
      }
    }
  ]
}
```

### State-suffixed props

Override individual widget properties when a named state is active by appending `".<stateName>"` to the property key. The unsuffixed key holds the default value; each suffixed key supplies the override for that state. This works on root-level widget properties (`label`, `disabled`, `readonly`, `validator`, `size`) AND on any key inside the `props` object (`hint`, `placeholder`, `items`, `addLabel`, etc.). There is NO inline `when` equivalent for this — state-suffixed props REQUIRE a named state. Multiple suffixes can coexist on the same property. When more than one matching state is active, the state with more `:` parts wins. For states with the same number of parts, the state declared LATER in the root `states` map wins, so declare general states first and special ones last. `validator` is the exception: the validators of two active states both check the value (see the next section).

`disabled.<stateName>` and `readonly.<stateName>` also accept `{ "when": "<expression>" }`. While the state is active, this condition replaces the base value.

```json
{
  "$schema": "https://golemui.com/schemas/form.schema.json",
  "states": {
    "termsAccepted": "$form.terms === true",
    "busy": "$meta.submitting === true",
    "limitReached": "$form.users?.length === 5"
  },
  "form": [
    {
      "kind": "input",
      "type": "checkbox",
      "path": "terms",
      "label": "I accept the terms"
    },
    {
      "kind": "action",
      "type": "button",
      "actionType": "submit",
      "label": "Submit",
      "label.termsAccepted": "Submit ✓",
      "label.busy": "Submitting…",
      "disabled": true,
      "disabled.termsAccepted": false,
      "disabled.busy": true
    },
    {
      "kind": "display",
      "type": "alert",
      "props": {
        "level": "warning",
        "text": "Please accept the terms to continue.",
        "text.termsAccepted": "Ready to submit!"
      },
      "exclude": {
        "from": [
          "busy"
        ]
      }
    },
    {
      "kind": "input",
      "type": "repeater",
      "path": "users",
      "label": "Users",
      "props": {
        "addLabel": "Add user",
        "addLabel.limitReached": "Limit reached — can't add more",
        "removeLabel": "Remove",
        "template": {
          "kind": "layout",
          "type": "grid",
          "children": [
            {
              "kind": "input",
              "type": "textinput",
              "path": "users.items.name",
              "label": "Name"
            }
          ]
        }
      }
    }
  ]
}
```

### Validators of two active states

`validator.<stateName>` replaces the base `validator` and the validators of its parent states, so it must repeat each base rule that still applies. When two states that are not parent and child are active, the value must pass the validators of both, and the input shows the messages of both. In this example a company that exports needs a tax number that starts with `ES` and ends with eight digits.

```json
{
  "$schema": "https://golemui.com/schemas/form.schema.json",
  "states": {
    "company": "$form.company === true",
    "export": "$form.export === true"
  },
  "form": [
    {
      "kind": "input",
      "type": "checkbox",
      "path": "company",
      "label": "I buy for a company"
    },
    {
      "kind": "input",
      "type": "checkbox",
      "path": "export",
      "label": "The goods leave the country"
    },
    {
      "kind": "input",
      "type": "textinput",
      "path": "taxId",
      "label": "Tax number",
      "validator.company": {
        "type": "string",
        "required": true,
        "pattern": "^ES",
        "messages": {
          "invalid": "Enter the tax number",
          "required": "Enter the tax number",
          "pattern": "The tax number starts with ES"
        }
      },
      "validator.export": {
        "type": "string",
        "required": true,
        "pattern": "[0-9]{8}$",
        "messages": {
          "invalid": "Enter the tax number",
          "required": "Enter the tax number",
          "pattern": "The tax number ends with 8 digits"
        }
      }
    }
  ]
}
```

## Rules

- Every state name used in `include.in`, `exclude.from`, or as a property suffix MUST be declared in the root `"states"` map.
- Child state expressions must contain only the *additional* (incremental) condition — ancestor conditions are ANDed in automatically by the runtime. Duplicating a parent condition in a child expression is wrong and redundant.
- A sub-state is only ever active when all of its ancestor states are also active. When using `include.in: ["register:adult"]` you do NOT need to also add `"register"` to the array.
- State-suffixed root props — only these support suffixes at the widget root level: `label`, `disabled`, `readonly`, `validator`, `size`. All other overridable properties live inside `props`.
- State-suffixed props inside `props` — any key inside the `props` object can be suffixed: `"hint.<state>"`, `"placeholder.<state>"`, `"items.<state>"`, `"addLabel.<state>"`, etc.
- Suffix names must not contain dots (the dot is the separator between property and state name): `"label.myState"` ✅, `"label.register:adult"` ✅ — `"label.my.state"` ❌.
- Reactive expressions must reference `$form`, `$meta`, `$errors`, `$formIsInvalid`, or `$fn`. A bare identifier like `termsAccepted` without a root reference is invalid.
- Use `===` / `!==` for equality, `&&` / `||` for logic. Avoid `=` (assignment), `==`/`!=` (loose equality), or bitwise `&`/`|`.
- When multiple states are active at the same time and a property has more than one matching suffix, the state with more `:` parts wins, and then the state declared later in `states`. The length of a name does not matter. Example: if both `register` and `register:adult` are active, `"label.register:adult"` overrides `"label.register"`.
- The validators of two active states both check the value. A validator of a state replaces the base `validator` and the ones of its parent states.
- `include.in` and `exclude.from` each accept an Array of state names. A widget included `in: ["a", "b"]` renders when state `a` OR state `b` is active.
- Use optional chaining (`?.`) when accessing nested fields that may not yet exist in the form data: `$form.user?.age >= 18` not `$form.user.age >= 18`.
