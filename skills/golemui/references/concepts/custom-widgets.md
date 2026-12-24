# GolemUI — Custom Widgets

A custom widget is a widget the app builds and registers itself, under a `type` of its own, with the `customWidgetLoaders` of the form config. The form definition uses it like a built-in widget: the same `kind` values and the fields that the kind requires, with open `props`. A custom `type` has a hyphen, as a custom element has (`acme-mapPicker`): the types without a hyphen are reserved for GolemUI, and no built-in type has one.

## Patterns

### A custom input with a hyphenated type

The `type` is the key of the loader in `customWidgetLoaders`. An input still needs `path`, and it takes `label`, `validator`, `disabled`, `readonly` and `on` as a built-in input does. `props` are not validated by `json_validate_form_definition`: the widget's own component reads them.

```json
{
  "$schema": "https://golemui.com/schemas/form.schema.json",
  "form": [
    {
      "kind": "input",
      "type": "acme-mapPicker",
      "path": "location",
      "label": "Location",
      "validator": {
        "type": "string",
        "required": true
      },
      "props": {
        "zoom": 12
      }
    }
  ]
}
```

Host registration (use the exact same hyphenated key in one module-scope object):

```ts
import type { GuiFormInitConfig } from '@golemui/gui-shared';

const customWidgetLoaders = {
  'acme-mapPicker': () => import('./acme-map-picker'),
};

const config: GuiFormInitConfig = { formDef, customWidgetLoaders };
```

## Rules

- A custom widget `type` has a hyphen, such as `acme-mapPicker` or `app-heading`. Every type without a hyphen is reserved for GolemUI: a later version can add a widget with that name, and the custom widget then collides with it. `json_validate_form_definition` warns about a custom type without a hyphen, and the form warns in dev mode about such a key in `customWidgetLoaders`.
- A type with a hyphen is never taken for a typo of a built-in. A type without one that is close to a built-in type (`datepicker`, `textimput`) is validated as that built-in and is an error, with the built-in type in the suggestion.
- Use the same key in the form definition and in `customWidgetLoaders`. A loader whose key is a built-in type replaces the built-in widget; it is not a custom type.
- A custom widget still has the fields its `kind` requires: an `input` needs `path`, and a `layout` needs `children`. A custom layout can hold built-in widgets in its `children`, and they are validated as usual.
- A custom `display` can have `on` with one event name, `click`, also with a state suffix (`on: { click: "openCustomer", "click.vip": "openVipCustomer" }`). The widget sends it when its component calls the click function of its hook, for example for a click on a row. The form event names the widget in `event.widget`. Of the built-in display widgets, only `chart` and `table` have `on`.
- A repeater `template` must be a built-in layout (`accordion`, `grid`, `sidebar`, `tabs`), never a custom widget.
