## 3.0.0-alpha.8 (2026-12-31)

### 🚀 Features

- **gui-react:** show a complete app with GuiApp ([#769](https://github.com/golemui/golemui/pull/769))

### 🩹 Fixes

- **apps:** keep the typed text after a write of another record ([#768](https://github.com/golemui/golemui/pull/768))
- **apps,gui-validators,gui-shared:** correct a wrong pattern or format and the text of an integer ([#767](https://github.com/golemui/golemui/pull/767))

### ❤️ Thank You

- Joan Llenas @joanllenas
- Raúl Jiménez @Elecash

## 3.0.0-alpha.7 (2026-12-30)

### 🚀 Features

- **apps:** describe the format of an app document to a language model ([#759](https://github.com/golemui/golemui/pull/759))
- **apps:** check the reads of an answer against the declaration of its request ([#758](https://github.com/golemui/golemui/pull/758))
- **apps:** describe the issues of an app document to a language model ([#757](https://github.com/golemui/golemui/pull/757))
- **apps:** give a page its first values ([#755](https://github.com/golemui/golemui/pull/755))
- **gui-lit:** show a complete app with <gui-app> ([#754](https://github.com/golemui/golemui/pull/754))
- **apps:** let an agent change a running app ([#753](https://github.com/golemui/golemui/pull/753))

### ❤️ Thank You

- Joan Llenas @joanllenas

## 3.0.0-alpha.6 (2026-12-24)

### 🚀 Features

- **apps:** keep secret and typed values inside a running app ([#740](https://github.com/golemui/golemui/pull/740))
- **apps:** follow the address and ask about unsaved changes ([#739](https://github.com/golemui/golemui/pull/739))
- **apps:** open and close the dialogs of an app document ([#738](https://github.com/golemui/golemui/pull/738))
- **apps:** run the handlers of an app document ([#737](https://github.com/golemui/golemui/pull/737))
- **apps:** load the sources of an app ([#736](https://github.com/golemui/golemui/pull/736))
- **gui-lit:** show a page of an app with <gui-app> ([#735](https://github.com/golemui/golemui/pull/735))
- **apps:** run one page body ([#734](https://github.com/golemui/golemui/pull/734))
- **apps:** change the widgets of an app document by their names ([#733](https://github.com/golemui/golemui/pull/733))
- **apps:** change an app document with a batch of JSON Patch operations ([#727](https://github.com/golemui/golemui/pull/727))
- ⚠️  install one package for a framework and import one stylesheet ([#726](https://github.com/golemui/golemui/pull/726))
- **apps:** check the first values, the children and the images of a page ([#722](https://github.com/golemui/golemui/pull/722))
- **apps:** check the expressions of a page body and of an app document ([#718](https://github.com/golemui/golemui/pull/718))
- **apps:** add the validator of an app document ([#701](https://github.com/golemui/golemui/pull/701))
- **apps:** add the validator of a page body ([#699](https://github.com/golemui/golemui/pull/699))
- **apps:** add the catalog of the widgets ([#695](https://github.com/golemui/golemui/pull/695))

### 🩹 Fixes

- resolve the types of the packages with the nodenext module resolution ([#703](https://github.com/golemui/golemui/pull/703))

### ⚠️  Breaking Changes

- install one package for a framework and import one stylesheet  ([#726](https://github.com/golemui/golemui/pull/726))
  some packages are peers now, so an app that installs with Yarn or without automatic peers must name them.
  - `@golemui/gui-shared` has the peers `@golemui/core`, `@golemui/gui-components` and `@golemui/gui-validators`, and `@golemui/apps` has the peer `@golemui/core`. npm and pnpm install them. With Yarn, use the install line in the README of the framework package.
  - All `@golemui` packages of an app must have the same version. npm stops the install when `@golemui/core` has another version, and pnpm and Yarn print a warning.
  - `@lit/react` is a peer of `@golemui/gui-react` and an optional peer of `@golemui/gui-components`. An app that imports `@golemui/gui-components/react` without `@golemui/gui-react` adds it: `npm install @lit/react`.
  - `@golemui/apps` is an optional peer of `@golemui/gui-shared`. A TypeScript app that imports `guiCatalog` from `@golemui/gui-shared/catalog` and does not install `@golemui/apps` loses the type of this constant, so it adds the package: `npm install @golemui/apps`.
  - An app that imports `@lit/react`, `lit-html` or `@standard-schema/spec` in its own code adds that package to its own dependencies.

### ❤️ Thank You

- Joan Llenas @joanllenas

## 3.0.0-alpha.5 (2026-12-15)

### 🚀 Features

- **apps:** add the decoder and the JSON Schema of an app document ([#691](https://github.com/golemui/golemui/pull/691))
- **apps:** add the package and the types of an app document ([#690](https://github.com/golemui/golemui/pull/690))

### ❤️ Thank You

- Joan Llenas @joanllenas