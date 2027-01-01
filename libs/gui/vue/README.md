# @golemui/gui-vue

[GolemUI](https://golemui.com): dynamic forms from JSON for React, Angular, Vue, Lit and vanilla JS.

## Install

```bash
npm install @golemui/gui-vue
```

npm and pnpm also install the peer dependencies of this package. Yarn does not, so name them:

```bash
yarn add @golemui/gui-vue @golemui/vue @golemui/core @golemui/apps @golemui/gui-shared @golemui/gui-components @golemui/gui-validators lit rxjs zod
```

An app that imports from one of these packages, for example in a custom widget, adds that package to
its own dependencies.

Import the stylesheet one time in the entry of the app:

```ts
import '@golemui/gui-vue/styles.css';
```

## Show a page body

A page body is the list of the widgets of one page, as JSON. `createPageRuntime` starts it as a form,
and the component `GuiApp` shows it. This is a complete example:

```vue
<script setup lang="ts">
import '@golemui/gui-vue/styles.css';
import { createPageRuntime, GuiApp } from '@golemui/gui-vue';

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
</script>

<template>
  <GuiApp :runtime="runtime" />
</template>
```

- The host creates the runtime, and the component starts it and stops it. The typed text is in the
  runtime, so it stays when Vue removes `GuiApp` and draws it again, and also in a `<KeepAlive>`.
- Another runtime shows its page from the start, and the typed text is lost. So create a new runtime only
  for a new page body, as in the example below.
- One runtime is in one component at a time.
- Each page body of a web page needs another `name`, because the ids of its inputs start with it.
- A page with a submit button is a `<form>`, so it must not stand inside a `<form>` of the host. A
  page with no submit button has a `<div>` in the place of the `<form>`.
- A host with a strict Content Security Policy needs no new rule for `GuiApp`.
- Load the packages with `import` and not with `require()`. `@golemui/apps` has only ES modules, so
  `require('@golemui/gui-vue')` needs Node 22.12 or newer. It then uses another copy of
  `@golemui/core`: a server render of `GuiApp` is empty, and `enableDevMode()` does not reach it.

When the page body comes from a prop, a `watch` creates the runtime again:

```vue
<script setup lang="ts">
import { createPageRuntime, GuiApp } from '@golemui/gui-vue';
import { shallowRef, watch } from 'vue';

const props = defineProps<{ body: unknown[] }>();
const createRuntime = () => createPageRuntime(props.body, { name: 'signup' });

const runtime = shallowRef(createRuntime());
watch(
  () => props.body,
  () => (runtime.value = createRuntime()),
);
</script>

<template>
  <GuiApp :runtime="runtime" />
</template>
```

Do not create a runtime in a `computed`. A `computed` follows each `ref` that its function reads, also the
ones for a start value or for a text. A change of one of them then gives another runtime, and the typed
text is lost.

## Show an app with several pages

`createAppRuntime` starts an app document: pages, dialogs, sources of data and handlers. The same
component shows it. This is a complete example:

```vue
<script setup lang="ts">
import '@golemui/gui-vue/styles.css';
import { createAppRuntime, createHistoryRouter, GuiApp } from '@golemui/gui-vue';

const appDocument = {
  formatVersion: 1,
  start: 'pages.customers',
  sources: { customers: { request: 'requests.customers.list', auto: true } },
  handlers: {
    cancel: [{ effect: 'closeDialog' }],
    askDelete: [
      {
        effect: 'openDialog',
        dialog: 'dialogs.confirmDelete',
        context: { id: '{{ $event.detail.row.id }}', name: '{{ $event.detail.row.name }}' },
      },
    ],
    delete: [
      { effect: 'request', request: 'requests.customers.delete', args: { id: '{{ $dialog.id }}' } },
      { effect: 'closeDialog' },
      { effect: 'toast', level: 'success', text: 'Deleted {{ $dialog.name }}' },
    ],
  },
  pages: {
    customers: {
      path: '/customers',
      title: 'Customers',
      uses: ['sources.customers'],
      body: [
        {
          uid: 'heading',
          kind: 'display',
          type: 'typography',
          props: { text: 'Customers', variant: 'h1' },
        },
        {
          uid: 'list',
          kind: 'display',
          type: 'table',
          on: { click: 'handlers.askDelete' },
          props: {
            caption: 'All customers',
            columns: [{ key: 'name', label: 'Name' }],
            rows: '{{ $sources.customers.data ?? [] }}',
          },
        },
      ],
    },
  },
  dialogs: {
    confirmDelete: {
      title: 'Delete {{ $dialog.name }}?',
      body: [
        {
          uid: 'delete',
          kind: 'action',
          type: 'button',
          label: 'Delete',
          on: { click: 'handlers.delete' },
        },
        {
          uid: 'cancel',
          kind: 'action',
          type: 'button',
          label: 'Cancel',
          on: { click: 'handlers.cancel' },
        },
      ],
    },
  },
};

/** `fetch` does not reject for a status such as 403, and a request that failed must reject. */
const send = async (url: string, options?: RequestInit) => {
  const response = await fetch(url, options);
  if (!response.ok) {
    throw new Error(`The server answered with ${response.status}.`);
  }
  return response;
};

const runtime = createAppRuntime(appDocument, {
  name: 'crm',
  router: createHistoryRouter(),
  requests: {
    'customers.list': {
      readOnly: true,
      run: async () => (await send('/api/customers')).json(),
    },
    'customers.delete': {
      invalidates: ['customers.list'],
      run: async ({ id }) => {
        await send(`/api/customers/${id}`, { method: 'DELETE' });
      },
    },
  },
});
</script>

<template>
  <GuiApp :runtime="runtime" />
</template>
```

What the component does for an app:

- **Dialogs.** It draws the open dialog and the question about unsaved changes as modal dialogs. Their
  code loads at the first dialog. A click beside a dialog closes nothing, and a phone has no key
  Escape. So give each dialog a button that closes it. While the host hides the app, a dialog waits.
- **Focus.** After a navigation, the first heading of the new page gets the focus. So give each page a
  heading. After a dialog, the element that opened it gets the focus back. While the user works in
  another part of the web page, only a modal dialog that opens takes the focus.
- **Title.** It writes the title of the page into `document.title`. With the option `onTitle` of the
  runtime, it writes nothing, and the host gets the title.
- **Links.** A normal click on a link to a page of the app opens the page in the app, also for a link
  in a Markdown text and in an own widget. The browser gets each other click.
- **Messages.** It shows the messages of the app as toasts.

### The messages

A toast goes to the `<gui-toaster>` of the web page. With none, the component adds one to the app. So a
host that wants another position writes its own toaster one time:

```vue
<template>
  <GuiApp :runtime="runtime" />
  <gui-toaster placement="top-end" />
</template>
```

Vue writes a warning for a tag that it does not know. Set the option `isCustomElement` of its compiler to
`(tag) => tag.startsWith('gui-')`.

Write it also when the web page has several apps. Else the messages of all apps go to the toaster inside
the first one, and nobody sees them while this app is hidden.

A toast in the toaster of the host stays there after `GuiApp` leaves the web page or gets another
`runtime`. When another user signs in with no new load of the web page, replace the toaster with a new
element, so that this user does not see the toasts of the user before.

With the option `onToast`, the host shows the messages itself, and the component shows none:

```ts
const runtime = createAppRuntime(appDocument, {
  requests,
  onToast: ({ level, text }) => notifications.show(text, { kind: level }),
});
```

### Links in a Markdown text

The function `markdown` in `dependencies` makes the HTML of a Markdown text, and it is code of the
host. When another person or an agent writes the text, this function must remove what is not allowed:
a script, a link to another site that looks like the app, and an image whose address sends data away.
The component does not check this HTML.

With `createHistoryRouter({ basePath: '/crm' })`, this function must also write the complete address into
each link to a page of the app: `/crm/customers/42` and not `/customers/42`. The function `hrefOf` of the
router gives it. Without the `/crm`, a normal click works, and a click that opens a new tab goes to an
address outside the app.

## The component

### The props

| Prop                  | Value                                                                      | What it does                                                                            |
| --------------------- | -------------------------------------------------------------------------- | --------------------------------------------------------------------------------------- |
| `runtime`             | the result of `createPageRuntime` or `createAppRuntime`, or `undefined`    | The page or the app to show. With `undefined` the root is empty                         |
| `customWidgetLoaders` | a map from a widget type to a function that loads its component            | The code of the own widgets of the host. A type of the host wins over a type of GolemUI |
| `itemRenderers`       | a map from a name to a component that draws a list item                    | The views of list items, which a widget names with `itemRenderer`                       |
| `dependencies`        | an object with `markdown`, `uploadService` and `charts`, each one optional | The services that the widgets read                                                      |
| `errorView`           | a component with the prop `health`                                         | Draws what the user sees for a page that has an error                                   |
| `widgetErrorView`     | a component with the props `error` and `widget`                            | Draws what the user sees in the place of one widget that has an error                   |

Each other attribute goes to the root element, a `<div class="gui-app">`: `class`, `style`, `id`,
`data-*` and so on.

Give `customWidgetLoaders` before `runtime` or together with it. A page with a type that has no loader
shows the error of the page, and a loader that comes later does not end this error.

An own widget also needs an entry in the option `catalog` of the runtime:
`{ ...guiCatalog, 'acme-badge': { kind: 'display', events: [], props: {} } }`.

### Give the same functions in each render

The component compares `customWidgetLoaders`, `itemRenderers` and `dependencies` by their keys and
their values (`===`). A new object with the same entries changes nothing. With another value, the
component builds the widgets again. The typed text stays, and the input loses the focus. So define each
function one time, and not in the template:

```vue
<script setup lang="ts">
const loadBadge = () => import('./AcmeBadge.vue').then((module) => module.default);
</script>

<template>
  <GuiApp :runtime="runtime" :custom-widget-loaders="{ 'acme-badge': loadBadge }" />
</template>
```

Keep these functions and the services in a constant or in a `shallowRef`. A `ref` gives a proxy of each
object in it, and a class with private fields does not work as a proxy.

### Callbacks of the runtime

The component has no event of its own. The options of the runtime tell the host everything:

| Option            | When the runtime calls it                                                           |
| ----------------- | ----------------------------------------------------------------------------------- |
| `onSubmit`        | After a submit of a valid form, with its data. Only `createPageRuntime` has it      |
| `onEvent`         | For each event of a widget that the page body sends to the host                     |
| `onHealth`        | At the first start and at each change of the health of the page                     |
| `onWidgetErrors`  | At the first start and at each change of the list of the widgets that have an error |
| `onIssue`         | One time for each thing that went wrong, such as an expression that throws          |
| `onRequestFailed` | For each failed request of an app, with what the user saw of the failure            |
| `onTitle`         | At the first start and at each change of the title of the page of an app            |
| `onToast`         | For each message of an app                                                          |

The native `submit` event of the page does not leave the component. An event of a widget element, such as
`gui-input-error`, goes on to the elements around it.

### Errors

For a page with an error, the component draws one box with `role="alert"` before the page:

| The health of the page                                             | The text                                  | The page              |
| ------------------------------------------------------------------ | ----------------------------------------- | --------------------- |
| the code `tooManyRowsHealthCode`                                   | The data has too many rows for this page. | hidden                |
| another code below 1000: GolemUI found a fault                     | This page cannot be shown.                | hidden                |
| no code, or a code from 1000: the host called `runtime.setError()` | the message of the host                   | visible, with `inert` |
| the same with an empty message                                     | This page cannot be shown.                | visible, with `inert` |

After `setError`, the user can read the page, and no click and no key reaches it. `setError(null)` ends
the error. The typed text is still there, and the input of the user gets the focus back:

```ts
runtime.setError({ message: 'The server cannot be reached. Your text is kept.' });
runtime.setError(null);
```

In the place of a widget that has an error and no computed values, the component draws the text "This
part cannot be shown.". The rest of the page works.

The technical message of a fault is in the page only after `enableDevMode()` of `@golemui/core`.
`errorView` and `widgetErrorView` replace the two boxes:

```vue
<!-- PageError.vue -->
<script setup lang="ts">
import type { AppHealth } from '@golemui/gui-vue';
import { computed } from 'vue';

const props = defineProps<{ health: AppHealth }>();
const isMessageForUser = computed(() => (props.health.code ?? 1000) >= 1000);
</script>

<template>
  <p role="alert">{{ isMessageForUser ? health.message : 'Please try later.' }}</p>
</template>
```

```vue
<!-- WidgetError.vue -->
<script setup lang="ts">
defineProps<{ error: Error; widget: { uid: string } }>();
</script>

<template>
  <p>The part "{{ widget.uid }}" is missing.</p>
</template>
```

```vue
<template>
  <GuiApp :runtime="runtime" :error-view="PageError" :widget-error-view="WidgetError" />
</template>
```

With an `errorView`, the page is hidden or `inert` in the same cases. When it draws nothing, the user
sees no reason for that. When it throws while Vue draws it, the component shows its own box and writes the
error to the console. An error in a handler of the view, for example of a button that tries again, goes to
the host, and the view stays.

### The texts

The fixed texts go through the option `localization` of the runtime, as the texts of the page do:

| Key                       | English text                              |
| ------------------------- | ----------------------------------------- |
| `golemui.app.pageError`   | This page cannot be shown.                |
| `golemui.app.tooManyRows` | The data has too many rows for this page. |
| `golemui.app.widgetError` | This part cannot be shown.                |
| `golemui.app.leaveTitle`  | Leave this page?                          |
| `golemui.app.leaveText`   | Your changes on this page are not saved.  |
| `golemui.app.stay`        | Stay                                      |
| `golemui.app.leave`       | Leave                                     |
| `golemui.app.close`       | Close                                     |
| `golemui.app.stepFailed`  | This did not work. Please try again.      |
| `golemui.app.pageChanged` | The page has changed.                     |

The English text shows when a key has no translation, and also when the translation is empty. Only
`golemui.app.pageChanged` can be empty. A screen reader says this text after an agent changed the page,
and an empty translation turns it off.

## Documentation

- Website: https://golemui.com
- Repository: https://github.com/golemui/golemui
- Source: https://github.com/golemui/golemui/tree/main/libs/gui/vue
- Issues: https://github.com/golemui/golemui/issues

## License

MIT
