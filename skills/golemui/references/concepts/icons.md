# GolemUI — Icons

GolemUI uses Google Material Icons for all icon props. An icon value is a Material Icons ligature name — a lowercase string with underscores, such as `"search"`, `"home"`, `"arrow_forward"`, or `"check_circle"`. The icon font must be loaded by the host page; without it, the icon value renders as raw text. Several widgets accept a `props.icon` property; `button` additionally has `props.iconPosition`. All icon props support state suffixes for reactive icon swapping.

## Patterns

### Widget icon props

The following widgets accept `props.icon` (a Material Icons ligature name string): `button`, `textinput`, `password`, `select`, `currency`, `tags`, `dateInput`, `datePicker`, `rangeDateInput`, `rangeDatePicker`, `multiRangeCalendar`, `multiRangeDateInput`, `multiRangeDatePicker`. The `button` widget additionally accepts `props.iconPosition` to control where the icon appears relative to the label. All other icon-capable widgets render the icon at a default position determined by the component.

```json
{
  "$schema": "https://golemui.com/schemas/form.schema.json",
  "form": [
    {
      "kind": "action",
      "type": "button",
      "actionType": "submit",
      "label": "Send",
      "props": {
        "icon": "send",
        "iconPosition": "right"
      }
    },
    {
      "kind": "input",
      "type": "textinput",
      "path": "email",
      "label": "Email",
      "props": {
        "icon": "email",
        "placeholder": "you@example.com"
      }
    },
    {
      "kind": "input",
      "type": "select",
      "path": "country",
      "label": "Country",
      "props": {
        "icon": "public",
        "options": [
          {
            "label": "United States",
            "value": "us"
          },
          {
            "label": "Canada",
            "value": "ca"
          }
        ]
      }
    }
  ]
}
```

### Reactive icon swapping with state suffixes

Like other widget props, `icon` supports state suffixes: `"icon.<stateName>": "checkName"` swaps the icon when the named state is active. This is useful for toggling between a default and a confirmation icon, or for indicating a loading state on a button.

```json
{
  "$schema": "https://golemui.com/schemas/form.schema.json",
  "states": {
    "submitted": "$meta.submitting === true"
  },
  "form": [
    {
      "kind": "action",
      "type": "button",
      "actionType": "submit",
      "label": "Submit",
      "label.submitted": "Submitting...",
      "props": {
        "icon": "send",
        "icon.submitted": "hourglass_empty"
      }
    }
  ]
}
```

## Rules

- Icon values are Google Material Icons ligature names — lowercase strings, words separated by underscores: `"search"`, `"arrow_forward"`, `"check_circle"`. Wrong casing or spaces will not render correctly.
- The Material Icons font MUST be loaded in the host page's `<head>`. Without it, `props.icon` renders as the raw string (e.g. the word "search") rather than an icon glyph.
- Widgets that support `props.icon`: `button`, `textinput`, `password`, `select`, `currency`, `tags`, `dateInput`, `datePicker`, `rangeDateInput`, `rangeDatePicker`, `multiRangeCalendar`, `multiRangeDateInput`, `multiRangeDatePicker`.
- `button` is the only widget with `props.iconPosition`. Allowed values: `"left"` (default) and `"right"`.
- All icon props support state suffixes: `"icon.<stateName>": "check"` swaps the icon when that state is active. Call `get_concept({ concept: "states" })` for the full state-suffix pattern.
- Do not set `props.icon` on widgets that do not support it — the schema will reject it and `json_validate_form_definition` will report an error.
