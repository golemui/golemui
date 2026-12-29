# @golemui/gui-shared

[GolemUI](https://golemui.com): dynamic forms from JSON for React, Angular, Vue, Lit and vanilla JS.

## Install

```bash
npm install @golemui/gui-shared
```

npm and pnpm also install the peer dependencies of this package. Yarn does not, so name them:

```bash
yarn add @golemui/gui-shared @golemui/core @golemui/gui-components @golemui/gui-validators lit rxjs zod
```

A TypeScript app that imports `guiCatalog` from `@golemui/gui-shared/catalog` or `guiCatalogTexts`
from `@golemui/gui-shared/catalog-texts` loses the type of this constant when it does not install
`@golemui/apps`:

```bash
npm install @golemui/gui-shared @golemui/apps
```

`guiCatalogTexts` is for a program that asks a language model to write forms or apps. It says when to
use each widget, what the detail of an event holds and what each validator checks, and it has an
example app. Give it to the functions that describe the format to a model:

```ts
import { describeAppFormat } from '@golemui/apps/agent';
import { guiCatalog } from '@golemui/gui-shared/catalog';
import { guiCatalogTexts } from '@golemui/gui-shared/catalog-texts';

const format = describeAppFormat({ catalog: guiCatalog, texts: guiCatalogTexts });
```

A browser does not need it.

Some widgets show nothing useful without a part of your app: `chart` needs a charts library,
`markdownText` and the preview of `markdown` need a Markdown parser, and `fileUpload` and
`multiFileUpload` need an upload service. The texts do not say it, because a language model cannot
know what your app has. So leave these widgets out when your app does not have the part.

The texts say that an `icon` is a name of [Material Icons](https://fonts.google.com/icons). Your page
must load this font and draw the name with a style, as each app in
[`templates/`](https://github.com/golemui/golemui/tree/main/templates) does.

The entry `@golemui/gui-shared/runtime` also needs `@golemui/apps`, in JavaScript too. It has
`createPageRuntime` and `createAppRuntime` with the widgets and the validation rules of GolemUI.
`@golemui/gui-lit` exports both functions, so a Lit app imports them from there.

## Documentation

- Website: https://golemui.com
- Repository: https://github.com/golemui/golemui
- Source: https://github.com/golemui/golemui/tree/main/libs/gui/shared
- Issues: https://github.com/golemui/golemui/issues

## License

MIT
