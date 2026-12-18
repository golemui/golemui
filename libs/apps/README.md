# @golemui/apps

[GolemUI](https://golemui.com): dynamic forms from JSON for React, Angular, Vue, Lit and vanilla JS.

The format of a GolemUI app document: an app with its pages, dialogs, data sources and handlers as one JSON object. The package has the TypeScript types of the document, a decoder that checks a JSON value against the format, the JSON Schema of the format, and the types of a widget catalog. The entry `@golemui/apps/validator` has a validator that checks the widgets of a page against a catalog.

## Install

```bash
npm install @golemui/apps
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

The decoder accepts a value with at most 1,000,000 items of arrays and keys of objects, and with at most 100 levels of nesting. A value above one of these limits is an issue. An object or an array that the value holds at several places counts at each place.

A document has the key `formatVersion`. `upgradeAppDocument` brings a document of an older format version to the newest one. Call it before the decoder for a document that can be old.

The JSON Schema of the format is the raw file `@golemui/apps/schemas/app.schema.json`.

## The widget catalog

A catalog lists the widget types that an app can use. Three types describe it:

- `AppCatalog` maps each widget type to its entry.
- `AppCatalogEntry` is the entry of one widget type: its `kind`, the `events` that the widget sends, the shape of each prop in `props`, the `required` props, the props that another prop needs in `dependentRequired`, and the named shapes in `$defs`. An entry with no `props` says nothing about the props of its type.
- `AppPropShape` is the shape of the value of a prop. It uses keywords of JSON Schema, each with its meaning of draft 2020-12: `type`, `enum`, `const`, `anyOf`, `$ref`, `minLength`, `maxLength`, `pattern`, `minimum`, `maximum`, `exclusiveMinimum`, `exclusiveMaximum`, `items`, `minItems`, `maxItems`, `properties`, `required`, `additionalProperties`, `minProperties` and `maxProperties`. A shape has no other keyword. A `$ref` names a shape in `$defs` of the same entry, so a shape can contain itself.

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
  },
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
- A `uid` has letters, digits, `_` and `-`, with a letter first, and it is not the name of a member of every JavaScript object, such as `toString`. The name of a widget is its `uid`, and the name of an input with no `uid` is its `path`. Two widgets of a page cannot have one name (`DUPLICATE_NAME`).
- The name of a state is one or more names of the form of a uid, joined by `:`, such as `register:adult`. A state in the suffix of a key (`label.business`), in `include.in` or in `exclude.from` is a state of `states` (`UNKNOWN_STATE`).
- A key of `on` is an event of the entry, with or without a state suffix (`UNKNOWN_EVENT`).
- The `path` of an input is a list of keys joined by single dots, such as `address.city`. It holds no `{{ }}` and no key `__proto__`, `constructor` or `prototype`. The path of an input in the row of a repeater starts with the path of the row: `lines.items.` for the repeater with the path `lines`. An input whose path is the name of a member of every JavaScript object, or ends with an index such as `[0]`, needs a `uid`.

The validator checks no expression and no `{{ }}` template. A catalog says nothing about the value of `defaultValue` and the number of `children`, so the validator does not check them.

A fault of an option makes the function throw a `TypeError` whose message lists the faults. Examples are a shape of the catalog with an unknown keyword, and a name in `allowedWidgets` that is no type of the catalog. A key of the options with another name is also a fault, so a typing mistake such as `allowedWidget` gets a message. The options:

- `catalog` is required. The function checks a catalog object at its first use, and it keeps a copy of a catalog that passed. So a change of the object after its first use has no effect.
- `allowedWidgets` lists the widget types that the page can use. A type of the catalog outside the list gives `WIDGET_TYPE_NOT_ALLOWED`. With no list, the page can use every type of the catalog.
- `hostEvents` lists the events of the host, such as `{ saveStarted: {}, countriesNeeded: { events: ['load'] } }`. A value of `on` is then one of these names (`UNKNOWN_HOST_EVENT`). A page body has no handlers, so a reference such as `handlers.save` is an unknown host event. A host event with a list `events` handles only those widget events, and a host event with no list handles every widget event except `load` (`HOST_EVENT_NOT_ALLOWED`). With no `hostEvents`, the function checks no name of a host event, and it reports each `load` key. An item of `events` is the name of an event of a catalog entry, with no state suffix: a host event that lists `click` also handles `click.busy`.
- `validators` lists the validator types of the host, such as `{ string: {}, number: {}, custom: { rules: ['vat'] } }`. The `type` of a validator of an input is then one of these names, and a type with a list `rules` takes only those keys beside `type` (`UNKNOWN_VALIDATOR`). With no `validators`, the function checks no validator.

## The validator of a document

`validateAppDocument` of the same entry checks a whole app document. Its input is a parsed JSON value. Its options are the options of `validatePageBody` and the requests of the host.

```ts
import { validateAppDocument } from '@golemui/apps/validator';
import { guiCatalog } from '@golemui/gui-shared/catalog';

const result = validateAppDocument(JSON.parse(text), {
  catalog: guiCatalog,
  hostEvents: { exportStarted: { events: ['click'] }, customerSaved: { events: [] } },
  validators: { string: {}, number: {}, custom: { rules: ['vat'] } },
  requests: {
    'customers.list': {},
    'customers.get': {
      args: { type: 'object', properties: { id: { type: 'string' } }, required: ['id'] },
    },
  },
});

if (!result.ok) {
  console.log(result.issues.map((issue) => `${issue.path}: ${issue.message}`));
}
```

The function first checks the form of the document, as `decodeAppDocument` does. A document with a wrong form gets the issues of its form, and no other rule runs. Then the rules of a page run for each page and each dialog, and these rules run for the document:

- An id of a page, a dialog, a source, a handler or a step, and a key of `app`, has letters, digits and `_`, with a letter first. It is not the name of a member of every JavaScript object.
- A reference such as `pages.customer` names an entry of the document (`UNKNOWN_PAGE`, `UNKNOWN_DIALOG`, `UNKNOWN_SOURCE`, `UNKNOWN_HANDLER`) or a request of the host (`UNKNOWN_REQUEST`). It holds no `{{ }}`.
- A value of `on` of a widget that starts with `handlers.` names a handler of the document. Every other value is the name of a host event. A handler cannot handle the widget event `load` (`HANDLER_NOT_ALLOWED`).
- The `path` of a page starts with `/`, and its parts are joined by one `/`. A part is a text of letters, digits, `-`, `_`, `.` and `~`, or a param such as `:id`. Two pages cannot have paths that match the same addresses, such as `/customers/:id` and `/customers/:key` (`DUPLICATE_ROUTE`). The path of the `start` page has no param.
- The `params` of a step `navigate` are the params of the path of its page.
- The args of a source and of a step `request` fit the schema of the request: the name of each arg, each arg that the request needs, and the type of each value that the document writes out. A text that is exactly one `{{ }}` passes for every type.
- A list `pick` of a source has one key or more, and no key has a dot. A source with `ssr: true` is one that a page loads when it opens.
- The `path` of a step `set` is below a key that `app` declares (`UNKNOWN_APP_KEY`). No path of a step has a key `__proto__`, `constructor` or `prototype`.
- The `uid` of a step `formProp` is the name of a widget of each page and each dialog that runs the handler (`UNKNOWN_WIDGET`). The function compares the first 100 of them.
- The `name` of a step `emit` is a host event (`UNKNOWN_HOST_EVENT`).

A submit button on a page with no `on.submit` gets the issue `SUBMIT_NOT_HANDLED` with `severity: 'warning'`. A document with warnings and no error has `ok: true`, and its warnings are in `issues`.

The option `requests` lists the requests of the host. A key is the id of a request, as in `requests.customers.get`. The optional key `args` of a request is the JSON Schema of its args. The function reads the keywords `type`, `enum`, `properties`, `required`, `items` and `additionalProperties`, and no other keyword, so the schema can be one that another tool wrote. With no `requests`, the function checks no request. In the same way, it checks no host event with no `hostEvents` and no validator with no `validators`.

## Documentation

- Website: https://golemui.com
- Repository: https://github.com/golemui/golemui
- Source: https://github.com/golemui/golemui/tree/main/libs/apps
- Issues: https://github.com/golemui/golemui/issues

## License

MIT
