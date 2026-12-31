# @golemui/angular

[GolemUI](https://golemui.com): dynamic forms from JSON for React, Angular, Vue, Lit and vanilla JS.

## Install

```bash
npm install @golemui/angular
```

## An app component for your own widget set

`WidgetSetAppComponent` shows a running app or a running page body with the widgets of one widget set. It
reads the widget set of `provideWidgetSet`. A widget set wraps it in a component of its own, as
`@golemui/gui-angular` does in its `GuiApp`:

```ts
import { ChangeDetectionStrategy, Component, input } from '@angular/core';
import { provideWidgetSet, WidgetSetAppComponent } from '@golemui/angular';
import type { AppRuntime, PageRuntime } from '@golemui/apps/runtime';
import { appParts } from './app-parts';
import { initValidators } from './validators';
import { widgetLoaders } from './widget-loaders';

@Component({
  selector: 'acme-app',
  imports: [WidgetSetAppComponent],
  providers: [provideWidgetSet({ widgetLoaders, validators: initValidators, ...appParts })],
  template: `<gui-widget-set-app [runtime]="runtime()" />`,
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'gui-app' },
})
export class AcmeApp {
  runtime = input.required<AppRuntime | PageRuntime | undefined>();
}
```

The wrapper also declares each other input that its hosts need, and gives it on: `customWidgetLoaders`,
`itemRenderers`, `dependencies`, `errorView` and `widgetErrorView`.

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
for an app with several pages, and the component throws when one of them is missing. A `dialog` declares
the inputs of the type `AppDialogInputs`: `titleId`, `title`, `onClose`, and `content`, a `TemplateRef`
with the widgets. A `leaveDialog` declares the ones of `AppLeaveDialogInputs`: `titleId`, `texts` and
`onAnswer`. They follow these rules:

- They draw a native `<dialog>` that is open with `showModal()`, with the attribute `aria-labelledby`
  and the `titleId` that they get. The component finds the dialog with this id.
- They call `showModal()` when the dialog has its name and its content, for example in `afterNextRender`.
- They call `onClose` when the user closes the dialog, and `onAnswer` with `'stay'` when the user closes the
  question. They can call it late or two times: a call for a dialog that is closed does nothing.
- When their code cannot load, they make the call too. Else the app waits for an answer that the user
  cannot give.

`showMessage` gets the root element of the app. Its child with the class `gui-app-messages` is the place
for an element that shows messages. The component draws this child one time for each runtime, so it stays
after a navigation. When its code is loaded, `showMessage` calls its third argument `take()` one time,
directly before it shows the message. With the result `false` it shows nothing, because the component has
another runtime now, which can belong to another user.

The runtime checks the values with its own option `validator`, and `validators` is there because each
widget set has it for its form component.

The host creates the runtime with `createAppRuntime` or `createPageRuntime` of `@golemui/apps/runtime`,
with the catalog and the validator of the widget set, and gives it to the input `runtime`. The README of
`@golemui/gui-angular` describes the inputs.

The styles of `@golemui/gui-shared` give the class `gui-app-part` the value `display: contents`. It stands
on each element that Angular adds around the parts of an app. A widget set with other styles does the same.

## Documentation

- Website: https://golemui.com
- Repository: https://github.com/golemui/golemui
- Source: https://github.com/golemui/golemui/tree/main/libs/angular
- Issues: https://github.com/golemui/golemui/issues

## License

MIT
