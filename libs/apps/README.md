# @golemui/apps

[GolemUI](https://golemui.com): dynamic forms from JSON for React, Angular, Vue, Lit and vanilla JS.

The format of a GolemUI app document: an app with its pages, dialogs, data sources and handlers as one JSON object. The package has the TypeScript types of the document, a decoder that checks a JSON value against the format, the JSON Schema of the format, and the types of a widget catalog.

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

## Documentation

- Website: https://golemui.com
- Repository: https://github.com/golemui/golemui
- Source: https://github.com/golemui/golemui/tree/main/libs/apps
- Issues: https://github.com/golemui/golemui/issues

## License

MIT
