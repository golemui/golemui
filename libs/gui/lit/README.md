# @golemui/gui-lit

[GolemUI](https://golemui.com): dynamic forms from JSON for React, Angular, Vue, Lit and vanilla JS.

## Install

```bash
npm install @golemui/gui-lit
```

npm and pnpm also install the peer dependencies of this package. Yarn does not, so name them:

```bash
yarn add @golemui/gui-lit @golemui/lit @golemui/core @golemui/apps @golemui/gui-shared @golemui/gui-components @golemui/gui-validators lit @lit/context rxjs zod
```

An app that imports from one of these packages, for example in a custom widget, adds that package to
its own dependencies.

Import the stylesheet one time in the entry of the app:

```ts
import '@golemui/gui-lit/styles.css';
```

## Show a page body

A page body is the list of the widgets of one page, as JSON. `createPageRuntime` starts it as a form,
and the element `<gui-app>` shows it. This is a complete example:

```ts
import '@golemui/gui-lit/styles.css';
import { createPageRuntime } from '@golemui/gui-lit';

const body = [
  {
    kind: 'input',
    type: 'textinput',
    path: 'email',
    label: 'Email',
    validator: { type: 'string', required: true, format: 'email' },
  },
  { kind: 'action', type: 'button', label: 'Sign up', actionType: 'submit' },
];

const runtime = createPageRuntime(body, {
  name: 'signup',
  onSubmit: (data) => console.log(data),
});

const app = document.createElement('gui-app');
app.runtime = runtime;
document.body.append(app);
```

In a Lit template it is `` html`<gui-app .runtime=${runtime}></gui-app>` ``.

- The host creates the runtime, and the element starts it and stops it. The typed text is in the
  runtime, so it stays when the element leaves the document and comes back.
- Create the runtime one time and not at each render. Another runtime shows its page from the start.
- One runtime is in one element at a time.
- With the runtime of `createAppRuntime`, the element shows only the page of the app. It draws no dialog,
  no question about unsaved changes and no message, and it does not write `document.title`. Use the
  option `onTitle` for the title.
- Each page body of a web page needs another `name`, because the ids of its inputs start with it.
- A page with a submit button is a `<form>`, so it must not stand inside a `<form>` of the host. A
  page with no submit button has a `<div>` in the place of the `<form>`.
- A host with a strict Content Security Policy needs no new rule for `<gui-app>`.
- Load the packages with `import` and not with `require()`. `@golemui/apps` has only ES modules, so with
  `require()` it uses another copy of `@golemui/core`: a server render of `<gui-app>` is empty, and
  `enableDevMode()` does not reach it.

### The properties

All of them are properties and not attributes, so a Lit template writes them with a dot.

| Property              | Value                                                                      | What it does                                                                            |
| --------------------- | -------------------------------------------------------------------------- | --------------------------------------------------------------------------------------- |
| `runtime`             | the result of `createPageRuntime`, or `undefined`                          | The page to show. With `undefined` the element is empty                                 |
| `customWidgetLoaders` | a map from a widget type to a function that loads the class of its element | The code of the own widgets of the host. A type of the host wins over a type of GolemUI |
| `itemRenderers`       | a map from a name to a function that draws a list item                     | The views of list items, which a widget names with `itemRenderer`                       |
| `dependencies`        | an object with `markdown`, `uploadService` and `charts`, each one optional | The services that the widgets read                                                      |
| `errorView`           | `(health) => unknown`                                                      | Draws what the user sees for a page that has an error                                   |
| `widgetErrorView`     | `(error, widget) => unknown`                                               | Draws what the user sees in the place of one widget that has an error                   |

Set `customWidgetLoaders` before `runtime` or together with it. A page with a type that has no loader
shows the error of the page, and a loader that comes later does not end this error.

An own widget also needs an entry in the option `catalog` of the runtime:
`{ ...guiCatalog, 'acme-badge': { kind: 'display', events: [], props: {} } }`.

### Give the same functions at each render

The element compares `customWidgetLoaders`, `itemRenderers` and `dependencies` by their keys and their
values (`===`). A new object with the same entries changes nothing. With another value, the element
builds the widgets again. The typed text stays, and the input loses the focus.

A function that the template creates is another value at each render:

```ts
// Wrong: each render makes a new function, so each render builds the widgets again.
html`<gui-app
  .runtime=${runtime}
  .customWidgetLoaders=${{
    'acme-badge': () => import('./acme-badge.js').then((module) => module.AcmeBadge),
  }}
></gui-app>`;
```

```ts
// Correct: the function is the same at each render. The object around it can be a new one.
const loadBadge = () => import('./acme-badge.js').then((module) => module.AcmeBadge);

html`<gui-app .runtime=${runtime} .customWidgetLoaders=${{ 'acme-badge': loadBadge }}></gui-app>`;
```

A new `errorView` or `widgetErrorView` builds no widget again.

### Callbacks of the runtime instead of events

The element sends no event of its own. The options of `createPageRuntime` tell the host everything:

| Option           | When the runtime calls it                                                           |
| ---------------- | ----------------------------------------------------------------------------------- |
| `onSubmit`       | After a submit of a valid form, with its data                                       |
| `onEvent`        | For each event of a widget that the page body sends to the host                     |
| `onHealth`       | At the first start and at each change of the health of the page                     |
| `onWidgetErrors` | At the first start and at each change of the list of the widgets that have an error |
| `onIssue`        | One time for each thing that went wrong, such as an expression that throws          |

The native `submit` event of the page does not leave the element. An event of a widget element, such as
`gui-input-error`, goes on to the elements around `<gui-app>`.

### Errors

For a page with an error, the element draws one box with `role="alert"` before the page:

| The health of the page                                             | The text                                  | The page              |
| ------------------------------------------------------------------ | ----------------------------------------- | --------------------- |
| the code `tooManyRowsHealthCode`                                   | The data has too many rows for this page. | hidden                |
| another code below 1000: GolemUI found a fault                     | This page cannot be shown.                | hidden                |
| no code, or a code from 1000: the host called `runtime.setError()` | the message of the host                   | visible, with `inert` |
| the same with an empty message                                     | This page cannot be shown.                | visible, with `inert` |

After `setError`, the user can read the page, and no click and no key reaches it. `setError(null)` ends
the error, and the typed text is still there:

```ts
runtime.setError({ message: 'The server cannot be reached. Your text is kept.' });
runtime.setError(null);
```

In the place of a widget that has an error and no computed values, the element draws the text "This
part cannot be shown.". The rest of the page works.

The technical message of a fault is in the page only after `enableDevMode()` of `@golemui/core`.
`errorView` and `widgetErrorView` replace the two boxes:

```ts
import type { AppErrorView, WidgetErrorView } from '@golemui/gui-lit';
import { html } from 'lit';

const errorView: AppErrorView = (health) => {
  const isMessageForUser = health.code === undefined || health.code >= 1000;
  return html`<p role="alert">${isMessageForUser ? health.message : 'Please try later.'}</p>`;
};
const widgetErrorView: WidgetErrorView = (_error, widget) =>
  html`<p>The part "${widget.uid}" is missing.</p>`;

html`<gui-app
  .runtime=${runtime}
  .errorView=${errorView}
  .widgetErrorView=${widgetErrorView}
></gui-app>`;
```

With an `errorView`, the page is hidden or `inert` in the same cases. When it draws nothing, the user
sees no reason for that. When it throws, the element shows its own box, and the error is in the console.

### The texts

The fixed texts go through the option `localization` of the runtime, as the texts of the page body do.
A page body has three of them:

| Key                       | English text                              |
| ------------------------- | ----------------------------------------- |
| `golemui.app.pageError`   | This page cannot be shown.                |
| `golemui.app.tooManyRows` | The data has too many rows for this page. |
| `golemui.app.widgetError` | This part cannot be shown.                |

The English text shows when a key has no translation, and also when the translation is empty.

## Documentation

- Website: https://golemui.com
- Repository: https://github.com/golemui/golemui
- Source: https://github.com/golemui/golemui/tree/main/libs/gui/lit
- Issues: https://github.com/golemui/golemui/issues

## License

MIT
