# @golemui/gui-lit

[GolemUI](https://golemui.com): dynamic forms from JSON for React, Angular, Vue, Lit and vanilla JS.

## Install

```bash
npm install @golemui/gui-lit
```

npm and pnpm also install the peer dependencies of this package. Yarn does not, so name them:

```bash
yarn add @golemui/gui-lit @golemui/lit @golemui/core @golemui/gui-shared @golemui/gui-components @golemui/gui-validators lit @lit/context rxjs zod
```

An app that imports from one of these packages, for example in a custom widget, adds that package to
its own dependencies.

Import the stylesheet one time in the entry of the app:

```ts
import '@golemui/gui-lit/styles.css';
```

## Documentation

- Website: https://golemui.com
- Repository: https://github.com/golemui/golemui
- Source: https://github.com/golemui/golemui/tree/main/libs/gui/lit
- Issues: https://github.com/golemui/golemui/issues

## License

MIT
