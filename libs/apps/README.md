# @golemui/apps

[GolemUI](https://golemui.com): dynamic forms from JSON for React, Angular, Vue, Lit and vanilla JS.

The format of a GolemUI app document: an app with its pages, dialogs, data sources and handlers as one JSON object. The package has the TypeScript types of the document, a decoder that checks a JSON value against the format, and the JSON Schema of the format.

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

## Documentation

- Website: https://golemui.com
- Repository: https://github.com/golemui/golemui
- Source: https://github.com/golemui/golemui/tree/main/libs/apps
- Issues: https://github.com/golemui/golemui/issues

## License

MIT
