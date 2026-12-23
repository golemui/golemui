# GolemUI — Host Services

Some widgets need a service the library deliberately does not ship: a markdown parser, or an HTTP transport for file uploads, or a charts library. The host application injects them through the `dependencies` entry of the form init config (a sibling of `functions`). The object is passed by reference to the widgets that read it and never enters the form state — so it may hold async functions and closures over tokens. Known keys: `markdown` (`{ parse(markdown) => SanitizedHtml }`, read by the `markdown` and `markdownText` widgets), `uploadService` (read by `fileUpload` and `multiFileUpload`) and `charts` (a `ChartRenderer`, or a function that loads one, read by `chart`). This is unrelated to the "dependencies between fields" feature (a field reacting to another field's value), which is expressed with reactive expressions.

## Patterns

### Inject an upload transport for the file upload widgets

`uploadService.upload(file, ctx)` is called as soon as a file is picked; whatever it resolves with is stored verbatim in the field value as `item.data` (a URL, an id, an object). `ctx` carries the item `id`, the form `path`, an `onProgress(percentage)` callback for the progress bar, and an `AbortSignal` that fires when the user cancels. The optional `remove(item)` is awaited when the user removes an uploaded file, before the value is cleared; if it rejects the file stays with the error and a retry. Rejecting `upload` marks the file as failed (the message becomes `item.error`). Server file cleanup is the host's job, not the widget's: `remove` runs on exactly two paths — the explicit user removal above, and the single-file widget replacing its file with a new pick (not awaited, a failure is only logged). Every other way a value disappears leaves the file on the server: a deleted repeater row, a field pruned because its state hid it, `setData` or a config replacement, and a form the user abandons without submitting. The widget cannot tell which of those makes the file unwanted, so treat every `upload` result as provisional and reconcile server files against the submitted value (promote what the payload references, sweep the rest, e.g. with a TTL on unreferenced uploads). `remove` is a courtesy on the two paths above, not the cleanup mechanism.

```json
{
  "$schema": "https://golemui.com/schemas/form.schema.json",
  "form": [
    {
      "kind": "input",
      "type": "fileUpload",
      "path": "cv",
      "label": "CV",
      "validator": {
        "type": "file",
        "required": true
      }
    }
  ]
}
```

Host registration (keep `dependencies` at module scope or memoized):

```ts
import type { GuiFormInitConfig, UploadService } from '@golemui/gui-shared';

const uploadService: UploadService<{ url: string }> = {
  async upload(file, { onProgress, signal }) {
    const body = new FormData();
    body.append('file', file);
    const res = await fetch('/api/uploads', { method: 'POST', body, signal });
    onProgress?.(100);
    return res.json();
  },
  async remove(item) {
    if (item.data?.url) await fetch(item.data.url, { method: 'DELETE' });
  },
};

const config: GuiFormInitConfig = {
  formDef,
  dependencies: { uploadService },
};
```

## Rules

- Keep the `dependencies` object reference stable (module level or memoized): the form re-initializes whenever its `config` identity changes, and an inline object literal in JSX or a template is a new identity on every render.
- The `markdown` and `markdownText` widgets insert the `parse` result as HTML without sanitizing it. When the markdown can come from users or stored data, `parse` must remove raw HTML and `javascript:` links. Snarkdown and Marked keep both, so sanitize their output. Micromark and markdown-it escape both with their default options. In TypeScript, cast the result to `SanitizedHtml` (exported by `@golemui/gui-shared`).
- A widget that needs a missing service does not break the form: `fileUpload` renders disabled with an inline "not configured" error and logs to the console; `markdown` renders blank; `chart` shows "Charts are not configured" in its box.
- `charts` is the host's own code: GolemUI publishes the `ChartRenderer` type (from `@golemui/gui-shared`), not a renderer for any library. `mount(element, spec, context)` draws the chart in `element` with the host's library and returns `{ update, resize?, destroy }`. `spec` holds `chartType`, `rows`, `x` and `series`; `context` holds the theme colours and font, the locale, the direction and `onSelect`, which the renderer calls with `{ index, key }` when the user picks a point: the position of the row in `rows` and the key of the series. `chartType` is `bar`, `line`, `area` or `pie`, so the renderer draws all four: a pie has a slice per row, labelled by `x` and sized by the first series, a colour per slice and its legend, and no axes. Pass a function, `charts: () => import('./charts').then((m) => m.renderer)`, to load the library only when a chart renders.
- Never put a `File` object in the form value — the value is the plain envelope the widget builds from the `upload` result; form events and submit payloads deep-clone data, which turns non-plain objects into `{}`.
- `dependencies` is merged shallowly: the dependencies of the widget set, then the `dependencies` of the form init config. The last one wins per key.
- The host owns server file cleanup. `uploadService.remove` is called only on an explicit user removal and when the single-file widget replaces its file; a deleted repeater row, a hidden-field prune, `setData`, a config replacement or an abandoned form all leave the file on the server. Treat uploads as provisional and reconcile them against the submitted value.
