# @golemui/vue

[GolemUI](https://golemui.com): dynamic forms from JSON for React, Angular, Vue, Lit and vanilla JS.

## Install

```bash
npm install @golemui/vue
```

## An app component for your own widget set

`createAppComponent` makes a component that shows a running app or a running page body with the widgets
of one widget set. `GuiApp` of `@golemui/gui-vue` is such a component:

```ts
import { createAppComponent } from '@golemui/vue';
import { appParts } from './app-parts.js';
import { initValidators } from './validators.js';
import { widgetLoaders } from './widget-loaders.js';

export const AcmeApp = createAppComponent({
  widgetLoaders,
  validators: initValidators,
  ...appParts,
});
```

The type `AppWidgetSet` has the parts that a widget set gives:

| Part            | What it is                                                                                                        |
| --------------- | ----------------------------------------------------------------------------------------------------------------- |
| `widgetLoaders` | The code of the widgets by widget type, with the entries `grid` and `repeater`                                    |
| `validators`    | A function that makes the validator of the widget set                                                             |
| `dialog`        | A component that draws an open modal dialog with a title                                                          |
| `leaveDialog`   | A component that draws the question about unsaved changes, with the first focus on the button that keeps the page |
| `showMessage`   | A function that shows a short message for the user                                                                |
| `dependencies`  | Optional: the services that the widgets read when the host gives no other ones                                    |

One page body uses only `widgetLoaders` and `dependencies`. `dialog`, `leaveDialog` and `showMessage` are
for an app with several pages. A `dialog` has the props `titleId` and `title`, the event `close`, and the
widgets in its default slot. A `leaveDialog` has the props `titleId` and `texts`, and the event `answer`.
They follow these rules:

- They draw a native `<dialog>` that is open with `showModal()`, with the attribute `aria-labelledby`
  and the `titleId` that they get. The component finds the dialog with this id.
- They call `showModal()` when the element is in the document, for example in `onMounted`.
- They send `close` when the user closes the dialog, and `answer` with `'stay'` when the user closes the
  question. They can send it late or two times: an event of a dialog that is closed does nothing.
- When their code cannot load, they send the event too. Else the app waits for an answer that the user
  cannot give.

`showMessage` gets the root element of the app. Its child with the class `gui-app-messages` is the place
for an element that shows messages. The component draws this child one time for each runtime, so it stays
after a navigation. When its code is loaded, `showMessage` calls its third argument `take()` one time,
directly before it shows the message. With the result `false` it shows nothing, because the component has
another runtime now, which can belong to another user.

The runtime checks the values with its own option `validator`, and `validators` is there because each
widget set has it for its form component.

The host creates the runtime with `createAppRuntime` or `createPageRuntime` of `@golemui/apps/runtime`,
with the catalog and the validator of the widget set, and gives it to the prop `runtime`. The props are
the ones of `GuiApp`, and the README of `@golemui/gui-vue` describes them.

## Documentation

- Website: https://golemui.com
- Repository: https://github.com/golemui/golemui
- Source: https://github.com/golemui/golemui/tree/main/libs/vue
- Issues: https://github.com/golemui/golemui/issues

## License

MIT
