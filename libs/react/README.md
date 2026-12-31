# @golemui/react

[GolemUI](https://golemui.com): dynamic forms from JSON for React, Angular, Vue, Lit and vanilla JS.

## Install

```bash
npm install @golemui/react
```

npm and pnpm also install the peer dependencies of this package. Yarn does not, so name them:

```bash
yarn add @golemui/react @golemui/apps @golemui/core rxjs
```

## A component that shows a running page

`createAppComponent` makes a component that shows a running app or a running page body with the widgets
of one widget set. `GuiApp` of `@golemui/gui-react` is such a component:

```tsx
import { createAppComponent } from '@golemui/react';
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
for an app with several pages. A `dialog` has the props `titleId`, `title`, `children` and `onClose`, and
a `leaveDialog` has the props `titleId`, `texts` and `onAnswer`. They follow these rules:

- They draw a native `<dialog>` that is open with `showModal()`, with the attribute `aria-labelledby`
  and the `titleId` that they get. The component finds the dialog with this id.
- They call `showModal()` in an effect, for example in `useLayoutEffect`. After React changed the page,
  it gives the focus back to the element that had it before, and a dialog must open after that.
- They call `onClose` when the user closes the dialog, and `onAnswer('stay')` when the user closes the
  question. They can call it late or two times: a call for a dialog that is closed does nothing.
- When their code cannot load, they call the function too. Else the app waits for an answer that the
  user cannot give.

`showMessage` gets the root element of the app. Its child with the class `gui-app-messages` is the place
for an element that shows messages. The component draws this child one time for each runtime, so it stays
after a navigation. When its code is loaded, `showMessage` calls its third argument `take()` one time,
directly before it shows the message. With the result `false` it shows nothing, because the component has
another runtime now, which can belong to another user.

The runtime checks the values with its own option `validator`, and `validators` is there because each
widget set has it for its form component.

The host creates the runtime with `createAppRuntime` or `createPageRuntime` of `@golemui/apps/runtime`,
with the catalog and the validator of the widget set, and gives it to the prop `runtime`. The props are
the ones of `GuiApp`, and the README of `@golemui/gui-react` describes them. The component needs a DOM,
so it does not work with `headless`.

## Rendering without a DOM

By default, a form renders its widget tree inside a `div.gui-form` and a `form` element. A React
renderer without a DOM, for example a terminal or a native renderer, cannot render these elements.
Set `headless` to render the widget tree only:

```tsx
import { createFormComponent } from '@golemui/react';

export const NativeForm = createFormComponent(nativeWidgetSet, {
  headless: true,
  widgetErrorFallback: (error, widget) => (
    <Text>
      {widget.type} failed: {error.message}
    </Text>
  ),
  formHealthBoundary: ({ health, children }) => (
    <>
      {health.status === 'errored' && <Text>{health.message}</Text>}
      {children}
    </>
  ),
});
```

In headless mode:

- The default error UI is made of DOM elements, so it renders nothing. The errors are still logged
  to the console. Pass `widgetErrorFallback` and `formHealthBoundary` to show them.
- There is no `form` element to submit. A submit button calls `onSubmit` from `useActionWidget`
  after `onClick`. `onSubmit` does nothing when the action is not a submit action.
- `autocomplete` has no effect.

`react-dom` is not a peer dependency of this package. Install it only when you render to the DOM.

## Setting the form health

The form ref has `setHealth`, next to `setData` and `setMeta`. It reports an error the form cannot
see, for example a server that cannot be reached. An errored health freezes the form and shows the
`formHealthBoundary` until a call with `{ status: 'ok' }` clears it. Until then a submit sends no
`formSubmit`. The form sends `formHealth` for both calls. Codes below 1000 belong to the core.

```tsx
import { useRef } from 'react';
import type { FormComponentHandle } from '@golemui/react';

const form = useRef<FormComponentHandle>(null);

<NativeForm ref={form} config={{ formDef }} />;

form.current?.setHealth({
  status: 'errored',
  code: 10_001,
  message: 'The server cannot be reached',
});
// Later, when the server is back:
form.current?.setHealth({ status: 'ok' });
```

## Documentation

- Website: https://golemui.com
- Repository: https://github.com/golemui/golemui
- Source: https://github.com/golemui/golemui/tree/main/libs/react
- Issues: https://github.com/golemui/golemui/issues

## License

MIT
