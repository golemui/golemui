# @golemui/gui-angular

[GolemUI](https://golemui.com): dynamic forms from JSON for React, Angular, Vue, Lit and vanilla JS.

## Install

```bash
npm install @golemui/gui-angular
```

npm and pnpm also install the peer dependencies of this package. Yarn does not, so name them:

```bash
yarn add @golemui/gui-angular @golemui/angular @golemui/core @golemui/gui-shared @golemui/gui-components @golemui/gui-validators lit rxjs zod
```

An app that imports from one of these packages, for example in a custom widget, adds that package to
its own dependencies.

Add the stylesheet to `styles` in `angular.json`:

```json
"styles": ["@golemui/gui-angular/styles.css"]
```

## Documentation

- Website: https://golemui.com
- Repository: https://github.com/golemui/golemui
- Source: https://github.com/golemui/golemui/tree/main/libs/gui/angular
- Issues: https://github.com/golemui/golemui/issues

## License

MIT
