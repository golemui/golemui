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

A TypeScript app that imports `guiCatalog` from `@golemui/gui-shared/catalog` loses the type of this
constant when it does not install `@golemui/apps`:

```bash
npm install @golemui/gui-shared @golemui/apps
```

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
