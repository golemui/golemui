# @golemui/lit

[GolemUI](https://golemui.com): dynamic forms from JSON for React, Angular, Vue, Lit and vanilla JS.

## Install

```bash
npm install @golemui/lit
```

npm and pnpm also install the peer dependencies of this package. Yarn does not, so name them:

```bash
yarn add @golemui/lit @golemui/apps @golemui/core lit @lit/context rxjs
```

## An element that shows a running page

`createAppComponent` makes the class of an element that shows a running app or a running page body with
the widgets of one widget set. `<gui-app>` of `@golemui/gui-lit` is such an element. The class has no tag, so the
package of the widget set registers it:

```ts
import { createAppComponent, safeDefine } from '@golemui/lit';
import { appParts } from './app-parts.js';
import { initValidators } from './validators.js';
import { widgetLoaders } from './widget-loaders.js';

export class AcmeAppElement extends createAppComponent({
  widgetLoaders,
  validators: initValidators,
  ...appParts,
}) {}

safeDefine('acme-app', AcmeAppElement);
```

The type `AppWidgetSet` has the parts that a widget set gives:

| Part            | What it is                                                                                       |
| --------------- | ------------------------------------------------------------------------------------------------ |
| `widgetLoaders` | The code of the widgets by widget type, with the entries `grid` and `repeater`                   |
| `validators`    | A function that makes the validator of the widget set                                            |
| `dialog`        | Draws an open modal dialog with a title                                                          |
| `leaveDialog`   | Draws the question about unsaved changes, with the first focus on the button that keeps the page |
| `showMessage`   | Shows a short message for the user                                                               |
| `dependencies`  | Optional: the services that the widgets read when the host gives no other ones                   |

One page body uses only `widgetLoaders` and `dependencies`. `dialog`, `leaveDialog` and `showMessage` are
for an app with several pages. A `dialog` and a `leaveDialog` follow these rules:

- They draw a native `<dialog>` that is open with `showModal()`, with the attribute `aria-labelledby`
  and the `titleId` that they get. The element finds the dialog with this id.
- They call `onClose` when the user closes the dialog, and `onAnswer('stay')` when the user closes the
  question. They can call it late or two times: the element ignores a call for a dialog that is closed.
- When their code cannot load, they call the function too. Else the app waits for an answer that the
  user cannot give.

`showMessage` gets the root element of the app. Its child with the class `gui-app-messages` is the place
for an element that shows messages. The element draws this child one time for each runtime, so it stays
after a navigation. When its code is loaded, `showMessage` calls its third argument `take()` one time,
directly before it shows the message. With the result `false` it shows nothing, because the element has
another runtime now, which can belong to another user.

The runtime checks the values with its own option `validator`, and `validators` is there because each
widget set has it for its form component.

The host creates the runtime with `createAppRuntime` or `createPageRuntime` of `@golemui/apps/runtime`,
with the catalog and the validator of the widget set, and gives it to the property `runtime`. The properties are the ones of
`<gui-app>`, and the README of `@golemui/gui-lit` describes them.

## Documentation

- Website: https://golemui.com
- Repository: https://github.com/golemui/golemui
- Source: https://github.com/golemui/golemui/tree/main/libs/lit
- Issues: https://github.com/golemui/golemui/issues

## License

MIT
