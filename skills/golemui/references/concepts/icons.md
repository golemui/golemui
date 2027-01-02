# GolemUI — Icons

GolemUI uses Google Material Icons for all icon props. An icon value is a Material Icons ligature name — a lowercase string with underscores, such as `"search"`, `"home"`, `"arrow_forward"`, or `"check_circle"`. The host page draws the icon: it needs the icon font and a style rule, see [Setup of the host page](#setup-of-the-host-page). Several widgets accept a `props.icon` property; `button` additionally has `props.iconPosition`. All icon props support state suffixes for reactive icon swapping.

## Setup of the host page

GolemUI loads no icon font, and it does not draw the icon of an icon prop. It makes an empty element that has the name. An input with `"icon": "search"` gets this element:

```html
<span class="gui-widget-icon search" data-icon="search" aria-hidden="true"></span>
```

The host page needs two parts. The first part is the font:

```html
<link rel="stylesheet" href="https://fonts.googleapis.com/icon?family=Material+Icons" />
```

The second part is a style rule that writes the name into the element. The font then shows the icon in the place of the name:

```css
.gui-widget-icon[data-icon]::before {
  content: attr(data-icon);
  font-family: 'Material Icons';
  font-size: var(--gui-font-lg);
  font-style: normal;
  font-weight: normal;
  line-height: 1;
  -webkit-font-smoothing: antialiased;
}
```

| The host page has | The user sees |
| --- | --- |
| The font and the rule | The icon. |
| The font and no rule | An empty space, with no icon and no word. |
| The rule and no font | The name as a word, such as "search". A long word can cover the text next to it. |
| The rule, and the font has not arrived yet | An empty space for up to about three seconds, and then the name as a word. The icon replaces the word when the font arrives. |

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

- Icon values are Google Material Icons ligature names — lowercase strings, words separated by underscores: `"search"`, `"arrow_forward"`, `"check_circle"`. Wrong casing or spaces will not render correctly. A name with a hyphen can show another icon: `"lock-open"` shows the closed lock of `"lock"`, and the open lock is `"lock_open"`.
- The host page MUST load the Material Icons font and MUST have the style rule of [Setup of the host page](#setup-of-the-host-page). Without the rule, the user sees an empty space. With the rule and without the font, the user sees the name as a word (e.g. "search").
- Widgets that support `props.icon`: `button`, `textinput`, `password`, `select`, `currency`, `tags`, `dateInput`, `datePicker`, `rangeDateInput`, `rangeDatePicker`, `multiRangeCalendar`, `multiRangeDateInput`, `multiRangeDatePicker`.
- `button` is the only widget with `props.iconPosition`. Allowed values: `"left"` (default) and `"right"`.
- All icon props support state suffixes: `"icon.<stateName>": "check"` swaps the icon when that state is active. Call `get_concept({ concept: "states" })` for the full state-suffix pattern.
- Do not set `props.icon` on widgets that do not support it — the schema will reject it and `json_validate_form_definition` will report an error.
