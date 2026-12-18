# GolemUI — install & framework wiring

The form definition is identical in every framework; only the host wiring changes.

<!-- skillunit:start framework-setup-install -->
## Install (6 packages, versions in lockstep)

```bash
# React
npm i @golemui/core @golemui/react @golemui/gui-react @golemui/gui-components @golemui/gui-shared @golemui/gui-validators
# Angular
npm i @golemui/core @golemui/angular @golemui/gui-angular @golemui/gui-components @golemui/gui-shared @golemui/gui-validators
# Vue
npm i @golemui/core @golemui/vue @golemui/gui-vue @golemui/gui-components @golemui/gui-shared @golemui/gui-validators
# Lit AND vanilla JS (web component)
npm i @golemui/core @golemui/lit @golemui/gui-lit @golemui/gui-components @golemui/gui-shared @golemui/gui-validators
# Lit server rendering (Astro, plain Node) additionally needs the optional peer, 4.1.0 or later:
npm i @lit-labs/ssr@^4.1.0
```
<!-- skillunit:end framework-setup-install -->

<!-- skillunit:start framework-setup-stylesheets -->
Then import the two stylesheets ONCE in the app entry, in this order (mandatory — without them the form renders unstyled):

```ts
import '@golemui/gui-components/index.css';
import '@golemui/gui-shared/forms.css';
```
<!-- skillunit:end framework-setup-stylesheets -->

## Submit event — per-framework matrix

Add a submit button to the form
(`{ "kind": "action", "type": "button", "label": "Submit", "actionType": "submit" }`), then
listen on the host
component. The handler receives a `FormSubmitEvent` (type from `@golemui/core`); `.data` is the
collected form data. **Vue is the ONLY kebab-case event.**

<!-- skillunit:start framework-setup-submit-wiring -->
| Framework | Component                                                  | Submit wiring                                             |
| --------- | ---------------------------------------------------------- | --------------------------------------------------------- |
| React     | `<GuiForm>` from `@golemui/gui-react`                      | `formSubmit={(e: FormSubmitEvent) => e.data}`             |
| Angular   | `<gui-form>` (`FormComponent` from `@golemui/gui-angular`) | `(formSubmit)="onSubmit($event)"`                         |
| Vue       | `<GuiForm>` from `@golemui/gui-vue`                        | `@form-submit="onSubmit"`                                 |
| Lit       | `<gui-form>` (import `@golemui/gui-lit`)                   | `@formSubmit=${(e: CustomEvent) => e.detail.data}`        |
| Vanilla   | `<gui-form>` (import `@golemui/gui-lit`)                   | `el.addEventListener('formSubmit', (e) => e.detail.data)` |
<!-- skillunit:end framework-setup-submit-wiring -->

## Render snippets

In the snippets that pass `{ formDef: form }`, `form` is the whole JSON form document
(`{ "form": [...] }`), not the widget array.

**React**

<!-- skillunit:start framework-setup-react-render -->
```tsx
import '@golemui/gui-components/index.css';
import '@golemui/gui-shared/forms.css';
import { GuiForm } from '@golemui/gui-react';
import type { FormSubmitEvent } from '@golemui/core';

<GuiForm config={{ formDef: form }} formSubmit={(e: FormSubmitEvent) => console.log(e.data)} />;
```
<!-- skillunit:end framework-setup-react-render -->

**React SSR (Next.js App Router)** — same packages and component. Widgets load through dynamic
imports, which a server render cannot wait for, so preload them before the first render on BOTH
the server and the client. In Next.js that is a client component that suspends on a module-scope
promise (`src/app/golemui-provider.tsx`), wrapped around `{children}` in the root layout:

<!-- skillunit:start framework-setup-next-provider -->
```tsx
'use client';
import { preloadFormWidgets } from '@golemui/core';
import { widgetLoaders } from '@golemui/gui-react';
import { use, type ReactNode } from 'react';

const preloadPromise = preloadFormWidgets({ widgetLoaders }); // one per environment

export function GolemuiProvider({ children }: { children: ReactNode }) {
  use(preloadPromise); // server: waits before emitting HTML; client: waits before hydrating
  return <>{children}</>;
}
```
<!-- skillunit:end framework-setup-next-provider -->

Rules that follow from it:

- Pages that render `<GuiForm>` are client components (`'use client'`): the config holds functions.
  Keep `config` at module scope (a new identity per render re-initializes the form).
<!-- skillunit:start framework-setup-react-ssr-formname -->
- `formName` is optional (the adapter derives a stable id on both sides via `useId()`); set it when the id in the markup must be predictable.
<!-- skillunit:end framework-setup-react-ssr-formname -->
- `formSubmit`, `formEvent` and every other handler run in the browser only.
- Custom widgets: ONE module-scope loaders object, spread into the preload call and passed as
  `customWidgetLoaders` in every form config (the registry caches by loader function identity).
<!-- skillunit:start framework-setup-react-ssr-stylesheets -->
- Import `@golemui/gui-components/index.css` and then `@golemui/gui-shared/forms.css` once in the root layout; nothing is injected.
<!-- skillunit:end framework-setup-react-ssr-stylesheets -->
- To use a `gui-*` element directly in JSX, import its component from
  `@golemui/gui-components/react` (`<GuiSelect options={list} onGuiChange={…} />`). The elements
  fire `gui-*` events (`gui-input`, `gui-change`, `gui-blur`), not `change`.
- The server renders the React layer (`<form>`, layouts, `gui-*` tags with their attributes and
  values); the Lit `gui-*` elements render their internals once the browser upgrades them.

Starter: `templates/nextjs` in the GolemUI repo.

**Angular** — add `FormComponent` (from `@golemui/gui-angular`) to the standalone component's
`imports`, then:

```html
<gui-form [config]="{ formDef: form }" (formSubmit)="onSubmit($event)"></gui-form>
```

**Angular SSR** - standard `@angular/platform-server`, no GolemUI-specific server entry.
Preload before bootstrap on BOTH the server and the client, and pass
`provideClientHydration()` on both sides (the server needs it to emit the hydration
annotations):

<!-- skillunit:start framework-setup-angular-ssr -->
```ts
import { preloadFormWidgets } from '@golemui/core';
import { widgetLoaders } from '@golemui/gui-angular';

await preloadFormWidgets({ widgetLoaders });
// Server: renderApplication(bootstrap, { document }) with provideServerRendering() and
// provideClientHydration() in the providers.
// Client: bootstrapApplication(AppComponent, { providers: [provideClientHydration()] }).
```
<!-- skillunit:end framework-setup-angular-ssr -->

- Set an explicit `formName` - required for SSR. Without one the server and the client mint
  different random ids (hydration still succeeds, but the markup id is not predictable).
- Every handler except `formHealth` runs in the browser only, never during a server render. The
  server render calls the `formHealth` listener once, with `{ status: 'ok' }`, or with the error
  when the form definition has one.
- The server renders the form structure and the native Angular widget internals (tabs,
  grid). `gui-*` element internals stay empty until the browser upgrades them. Each `gui-*`
  element carries `defer-hydration`, removed by the first client change detection pass.
- A widget that was not preloaded logs a warning during a server render and renders empty.

Starter: `templates/analog` in the GolemUI repo (AnalogJS: Vite + Nitro, file-based routes; its
`main.server.ts` awaits the widget preload before delegating to Analog's `render()`, and
`main.ts` awaits it before `bootstrapApplication`).

**Vue**

```vue
<GuiForm :config="{ formDef: form }" @form-submit="onSubmit" />
```

**Vue SSR (Nuxt)** — same packages and component. Widgets load through dynamic imports, which a
server render cannot wait for, so preload them before the first render on BOTH the server and
the client. In Nuxt that is a plugin (`app/plugins/golemui.ts`):

<!-- skillunit:start framework-setup-nuxt-plugin -->
```ts
import { preloadFormWidgets } from '@golemui/core';
import { widgetLoaders } from '@golemui/gui-vue';

export default defineNuxtPlugin(async () => {
  await preloadFormWidgets({ widgetLoaders });
});
```
<!-- skillunit:end framework-setup-nuxt-plugin -->

<!-- skillunit:start framework-setup-nuxt-stylesheets -->
Load the stylesheets through
`css: ['@golemui/gui-components/index.css', '@golemui/gui-shared/forms.css']` in `nuxt.config.ts`
(nothing is injected). Rules that follow from the preload:
<!-- skillunit:end framework-setup-nuxt-stylesheets -->

- Custom widgets: keep their loaders in ONE module-scope object, spread it into the preload call
  and pass the same object as `customWidgetLoaders` — the registry caches by loader function
  identity, so an object literal recreated per component misses the cache.
<!-- skillunit:start framework-setup-vue-ssr-formname -->
- `formName` is optional on Vue ≥ 3.5 (the adapter derives a stable id on both sides); set it when the id in the markup must be predictable.
<!-- skillunit:end framework-setup-vue-ssr-formname -->
- `<GuiForm>` needs no compiler config. Only a component of your own that places a `gui-*` tag
  in its template needs `vue: { compilerOptions: { isCustomElement: (tag) => tag.startsWith('gui-') } }`,
  and object props on such a tag must be bound with `.prop` (an attribute would stringify them).
- Every handler except `formHealth` runs in the browser only, never during the server render.
  That includes `formEvent`, so a widget `load` event reaches the host in the browser only.
  The server render calls the `formHealth` listener once, with `{ status: 'ok' }`,
  or with the error when the form definition has one.
- The server renders the Vue layer (`<form>`, layouts, `gui-*` tags with their attributes and
  values); the Lit `gui-*` elements render their internals once the browser upgrades them.

Starter: `templates/nuxt` in the GolemUI repo.

**Lit** — `import '@golemui/gui-lit'` registers the `<gui-form>` custom element:

<!-- skillunit:start framework-setup-lit-render -->
```ts
html`<gui-form
  .config=${{ formDef: form }}
  @formSubmit=${(e: CustomEvent) => e.detail.data}
></gui-form>`;
```
<!-- skillunit:end framework-setup-lit-render -->

**Lit SSR (Astro, or any Node server)** — unlike the Vue and React hosts, this renders the WHOLE
form on the server, widget internals included (inputs, labels, values are in the HTML), through
the server-only subpath `@golemui/lit/ssr` (needs `@lit-labs/ssr` >= 4.1.0). The client does not hydrate
that markup: it replaces it with one live render before the next paint. Keep the form config in a
module both sides import; nothing in it may touch the DOM.

Server (Astro frontmatter, or a request handler):

<!-- skillunit:start framework-setup-lit-ssr-server -->
```ts
import { preloadFormWidgets } from '@golemui/core';
import { widgetLoaders } from '@golemui/gui-lit'; // also registers <gui-form>
import { renderTemplate } from '@golemui/lit/ssr';
import { html } from 'lit';
import { config } from './form'; // MUST set formName

await preloadFormWidgets({ widgetLoaders }); // the render is synchronous: no awaiting loaders
const formHtml = await renderTemplate(html`<gui-form .config=${config}></gui-form>`);
// Astro: <Fragment set:html={formHtml} />. Every element carries `defer-hydration` and stays inert.
```
<!-- skillunit:end framework-setup-lit-ssr-server -->

Client (Astro `<script>`, or the page's module):

<!-- skillunit:start framework-setup-lit-ssr-client -->
```ts
import { preloadFormWidgets } from '@golemui/core';
import { widgetLoaders, type FormElement } from '@golemui/gui-lit';
import { initValidators } from '@golemui/gui-validators';
import { resumeServerRenderedForm, type FormElement as CoreFormElement } from '@golemui/lit';
import { config } from './form';

await preloadFormWidgets({ widgetLoaders }); // same preload, or the first render resolves no widgets
const form = document.querySelector<FormElement>('gui-form')!;
form.addEventListener('formSubmit', (e) => console.log((e as CustomEvent).detail.data)); // BEFORE the resume
resumeServerRenderedForm(form as unknown as CoreFormElement, {
  config: config as never, // typed for the core element; <gui-form> follows the same contract
  validators: initValidators(), // <gui-form> builds its own; the value is ignored
});
```
<!-- skillunit:end framework-setup-lit-ssr-client -->

Rules that follow from it:

<!-- skillunit:start framework-setup-lit-ssr-formname -->
- `formName` is mandatory. Without it the form element generates a random name, so the server markup and the client render use different ids. `renderForm` throws when it is missing. `renderTemplate` does not check it.
<!-- skillunit:end framework-setup-lit-ssr-formname -->
- `renderForm({ config, validators })` from the same entry renders one form without a
  surrounding template. `renderTemplate` is the general entry point.
- Listeners and properties (`formHealthBoundary`, `autocomplete`) go on the element BEFORE
  `resumeServerRenderedForm`; the resume removes `defer-hydration`, which triggers the render.
- Custom widgets must be registered with `safeDefine('my-tag', MyElement)` from `@golemui/lit`,
  NOT `@customElement`/`customElements.define`: only safeDefine-registered elements run
  `connectedCallback` on the server and honor `defer-hydration` on the client. Their loaders: ONE
  module-scope object, spread into both preload calls and passed as `customWidgetLoaders`.
- `@golemui/lit/ssr` has no browser build; import it only in server code.
- `formEvent` and every other handler run in the browser only.
- Known limitation: calendar widgets read the server clock, so their markup depends on when the
  server rendered.

Starter: `templates/astro` in the GolemUI repo (`output: 'server'` + `@astrojs/node`; the same
code prerenders at build time under Astro's default static output).

**Vanilla JS**

<!-- skillunit:start framework-setup-vanilla -->
```ts
import '@golemui/gui-lit';
import type { FormElement } from '@golemui/gui-lit';

const el = document.querySelector<FormElement>('gui-form');
if (el) {
  el.config = { formDef: form };
  el.addEventListener('formSubmit', (e) => console.log((e as CustomEvent).detail.data));
}
```
<!-- skillunit:end framework-setup-vanilla -->

(In TypeScript the `FormElement` type parameter is required: the published types do not
register `gui-form` in `HTMLElementTagNameMap`, so an untyped `querySelector` yields
`Element` and `el.config` fails to compile. In plain JavaScript, drop the types.)

In every case `formDef` is the whole JSON document (`{ "form": [...], "states": { ... } }`), as
an object or as a string. Named `states` go in the document.

<!-- skillunit:start framework-setup-validate-on -->
`validateOn` goes in the config, next to `formDef` (`config={{ formDef, validateOn: 'blur' }}`). `validateOn` is one of `eager` | `change` | `blur` | `submit`, or an array of `change` | `blur` | `submit`.
<!-- skillunit:end framework-setup-validate-on -->

There is also a `formHealth` callback/event and a
`formEvent` event for host-dispatched widget events. `formHealth` sends `{ status: 'ok' }` or an
error of the form itself, for example an error in the form definition. It does not report the
validity of the data. Its first value is `{ status: 'ok' }`, or the error
(`{ status: 'errored', code, message }`) when the form definition has one.

<!-- skillunit:start framework-setup-runtime-methods -->
## Runtime methods — getData, setData, setMeta, setHealth, replaceDefinition

The form component has 5 methods. A call made before the form has started is kept.
<!-- skillunit:end framework-setup-runtime-methods -->

<!-- skillunit:start framework-setup-get-data -->
- `getData()` returns a copy of the form data, the `data` a form event would carry now: the values of hidden inputs are left out. Before the form has started, it returns the data the form will start with (the last `setData` call, else `config.data`, else `{}`). To keep what the user typed across a new config, pass `getData()` as the `data` of the new config.
<!-- skillunit:end framework-setup-get-data -->
<!-- skillunit:start framework-setup-set-data -->
- `setData(data)` / `setMeta(meta)` replace the form data / meta.
<!-- skillunit:end framework-setup-set-data -->
<!-- skillunit:start framework-setup-set-health -->
- `setHealth(health: FormHealth)` sets the form health from outside, for an error the form cannot see (e.g. the server is unreachable). `{ status: 'errored', code, message }` freezes the form, shows the `formHealthBoundary` and sends `formHealth`; `{ status: 'ok' }` clears it. Codes below 1000 belong to the core, so use a code of 1000 or more.
<!-- skillunit:end framework-setup-set-health -->
<!-- skillunit:start framework-setup-replace-definition -->
- `replaceDefinition(formDef)` gives the form a new definition while keeping its data and user interaction state; widgets with the same `uid`, `type`, and `path` keep their component.
<!-- skillunit:end framework-setup-replace-definition -->

<!-- skillunit:start framework-setup-handles -->
| Framework       | Handle                                                                       |
| --------------- | ---------------------------------------------------------------------------- |
| React           | `ref` on `<GuiForm>`, typed `FormComponentHandle` from `@golemui/react`      |
| Angular         | `viewChild(FormComponent)` (`FormComponent` from `@golemui/gui-angular`)     |
| Vue             | template `ref` on `<GuiForm>`, typed `GuiFormHandle` from `@golemui/gui-vue` |
| Lit and vanilla | the `<gui-form>` element itself                                              |
<!-- skillunit:end framework-setup-handles -->

<!-- skillunit:start framework-setup-set-health-example -->
```ts
form.setHealth({ status: 'errored', code: 10_001, message: 'The server cannot be reached' });
form.setHealth({ status: 'ok' }); // later, when the server is back
```
<!-- skillunit:end framework-setup-set-health-example -->

## SSR rules shared by every framework

- Keep custom widget loaders in ONE module-scope object, reused by the preload call and the
  form config. The registry caches by loader function identity, so an object literal recreated
  per component misses the cache.
- The registry cache is process-global and shared across requests. That is safe (the entries
  are widget modules), and it means one preload warms every later render in the process.
- Anything passed as `dependencies` (for example a markdown parser) must work in Node and
  produce the same output on the server and the client.
- Validation runs on triggers and error display waits for `touched`, so a server render of an
  untouched form never contains error markup.
- Server runtime: Node 20 or newer. Runtimes with standard `crypto` and `Intl` are expected to work
  but are not tested.
<!-- skillunit:start framework-setup-ci-node-version -->
- CI tests on Node 24 (pinned in `.nvmrc`).
<!-- skillunit:end framework-setup-ci-node-version -->

## Full component reference

Everything `<gui-form>`/`<GuiForm>` accepts (data inputs, engine config, callbacks), the single
biggest API page: https://golemui.com/json/integration/configuration.md

Per-framework guides: `https://golemui.com/json/integration/{react|angular|vue|lit|vanilla}.md`

<!-- skillunit:start framework-setup-ssr-starters -->
SSR starters in the GolemUI repo: `templates/nextjs` (React), `templates/analog` (Angular), `templates/nuxt` (Vue), `templates/astro` (Lit).
<!-- skillunit:end framework-setup-ssr-starters -->
