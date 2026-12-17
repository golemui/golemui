# GolemUI — JSON form definitions

A GolemUI form is a JSON document. It can be stored, transferred, diffed, generated, or served
from a backend. All docs for JSON forms live under `https://golemui.com/json/<page>.md`.

## Document shape

```json
{
  "$schema": "https://golemui.com/schemas/form.schema.json",
  "states": {
    "hasDiscount": "$form.hasDiscountCode === true"
  },
  "form": [
    {
      "kind": "input",
      "type": "textinput",
      "path": "fullName",
      "label": "Full name",
      "validator": { "type": "string", "required": true, "minLength": 2 }
    },
    {
      "kind": "input",
      "type": "textinput",
      "path": "discountCode",
      "label": "Discount code",
      "include": { "in": ["hasDiscount"] }
    },
    { "kind": "action", "type": "button", "label": "Submit", "actionType": "submit" }
  ]
}
```

- Top level: `form` (required widget array) and optional `states` (name -> reactive expression
  string). `states` is a sibling of `form` inside the document. Pass the whole document as
  `formDef` in the config of the form component, as an object or as a string.
- Every widget: `kind` (`input` | `action` | `display` | `layout`) + `type` (the exact widget
  name, case-sensitive, e.g. `textinput`, `datePicker`, `radiogroup`) + for inputs a `path` (the
  data key).
- `label`, `validator`, `include`/`exclude`, and `on` (event handler names) are top-level widget
  keys; widget-specific options (`items`, `options`, `placeholder`, `minDate`, …) go under
  `props`.
<!-- skillunit:start forms-json-layout-types -->
- Layouts (`"kind": "layout"`, types `accordion`/`card`/`grid`/`sidebar`/`tabs`) hold a `children` array of widgets. A `grid` stacks them by default; `"direction": "row"` puts them on one line, `"columns"` wraps them, and `"gap"` is a step (`"sm"`, `"md"`, `"lg"`…), never a number.
<!-- skillunit:end forms-json-layout-types -->
<!-- skillunit:start forms-json-validator-types -->
- Validators in JSON always carry an explicit `"type"` (`string`, `number`, `integer`, `boolean`, `array`, `file`, `files`, `range` or `custom`) plus rules and optional per-rule `messages`.
<!-- skillunit:end forms-json-validator-types -->
- Event handlers are **names** (`"on": { "click": "save" }`). The form sends each event to the
  `formEvent` handler of the form component, with the name in `event.name`. See
  https://golemui.com/json/features/events.md

### Validator gotchas (real-world traps — read before writing validators)

- **Mandatory checkbox**: `"required": true` on a boolean does NOT force it checked — `false` is
  a valid boolean; only `"const": true` rejects `false`. And `const` alone lets the pristine
  `undefined` pass (non-required validators are optional). Use BOTH:
  `"validator": { "type": "boolean", "required": true, "const": true }`.
<!-- skillunit:start forms-json-required-messages -->
- **Custom messages**: add a `"messages"` map (rule name → text) on production forms — defaults are developer-facing. For `string`, `number`, `integer`, `boolean` and `array`, when `"required": true`, ALWAYS also set `"messages": { "invalid": … }`: an `undefined`/`null` value (pristine or cleared field) fails the base type check and shows the `invalid` message, not the `required` one. `string` and `array` also have a `required` message key (pair it with `invalid`, same text); for `number`, `integer` and `boolean`, `invalid` is the only missing-value message (for a mandatory checkbox, pair `invalid` with `const`). By contrast, `file`, `files` and `range` also have a `required` message key and report it directly for `undefined`/`null`.
<!-- skillunit:end forms-json-required-messages -->
- **Pristine-form gap**: validation never runs at mount, so `$formIsInvalid` starts `false` —
  `"disabled": { "when": "$formIsInvalid" }` on a submit button leaves it ENABLED while required
  fields are still empty. Use a compound expression that also checks the data, e.g.
  `"$formIsInvalid || $form.email === undefined"`. (The runtime still blocks the actual submit
  while invalid — this is a UX concern, not data integrity.)

With the MCP available, `get_concept({ "concept": "validation" })` returns the full guide.

## Validation

Definitions validate against published JSON Schemas: entry point
`https://golemui.com/schemas/form.schema.json` (packaged as `@golemui/gui-schemas`). Keep the
`$schema` key in authored files so editors validate live.

With the GolemUI MCP available, ALWAYS finish by calling `json_validate_form_definition` —
fix `errors` and re-validate until `valid: true`. `warnings` (custom widget types without a
hyphen, see [extending.md](extending.md)) and
`expressionWarnings` (linted reactive expressions) are advisory. Without the MCP, run the
same check from the shell: `npx -y @golemui/gui-mcp validate-json <file.json>` (exit 0 =
valid, 1 = fix the reported errors; see [mcp.md](mcp.md)).

## Generating from an existing schema

With the MCP: `json_generate_from_schema` maps a JSON Schema (e.g. Zod-derived) to a validated
form; `json_generate_from_openapi` resolves an OpenAPI 3.x operation (`"POST /users"` or an
operationId) and builds the form from its request body. Both return `diagnostics` and an
`unmapped` list - surface anything left over. `if/then/else`, `dependentRequired` and
discriminated `oneOf` become `include.when` conditions and form `states`. Optional `rules` and
`overrides` choose other widgets. Walkthrough:
https://golemui.com/json/mcp/generating-from-a-schema.md

Without the MCP, the same converter runs in code or from the command line:

- At runtime: `fromJsonSchema(schema, { preset: guiPreset() })` from
  `@golemui/schemas/json-schema` and `@golemui/gui-schemas/json-schema` returns
  `{ formDefinition, diagnostics }`.
- As a file: `npx @golemui/schemas convert schema.json --preset @golemui/gui-schemas/json-schema --out form.json`
  writes the form definition, and does not replace an existing file without `--force`.

## Key docs (fetch as needed)

- Form Definition API overview: https://golemui.com/json/form-definition/overview.md
- How resolution works: https://golemui.com/json/form-definition/how-it-works.md
- States: https://golemui.com/json/form-definition/states.md and
  https://golemui.com/json/features/states.md
- Events: https://golemui.com/json/form-definition/events.md
- Runtime functions: https://golemui.com/json/form-definition/runtime-functions.md
- Custom widgets in definitions: https://golemui.com/json/form-definition/custom-widgets.md
- Per-widget JSON shapes: see [widgets-index.md](widgets-index.md)
