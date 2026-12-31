# @golemui/ui-testing

[Golem UI](https://golemui.com): the declarative form engine.

The component tests that the framework packages run in Cypress. The package is private. A suite is a
function that gets the mount of a framework, so the frameworks can run the same checks. Lit, React
and Vue have the component of a running app today.

## The suites

| Entry                              | Suites of                                              | Gets               |
| ---------------------------------- | ------------------------------------------------------ | ------------------ |
| `@golemui/ui-testing`              | the form component and the widgets                     | `MountComponentFn` |
| `@golemui/ui-testing/app-features` | the component that shows a running app or running page | `AppTestHost`      |

`@golemui/ui-testing/core-features` has only the suites of the form component. The suites of a running
app have their own entry because they load the runtime of an app.

A framework package has its mount in `cypress/support/`, and one spec with one call for each suite:

```ts
import { runPageBodyTests } from '@golemui/ui-testing/app-features';
import { appTestHost } from '../../support/mount-app';

runPageBodyTests(appTestHost);
```

`AppTestHost` describes the mount of a running app.

| Suite of `app-features`   | What it tests                                                             |
| ------------------------- | ------------------------------------------------------------------------- |
| `runPageBodyTests`        | One page body: its form, its widgets, and the life of the component       |
| `runPageErrorTests`       | The error of a page and of a widget                                       |
| `runSeveralRuntimesTests` | Two components in one web page, and another runtime in the same component |
| `runSourcesTests`         | The data of the sources, a save, and the errors of a save                 |
| `runRoutesTests`          | The navigation, the links, the title and the focus after a navigation     |
| `runDialogsTests`         | The dialogs of an app and the question about unsaved changes              |
| `runMessagesTests`        | The messages for the user                                                 |
| `runAgentChangesTests`    | The changes of an agent: the focus, the widgets and the announcement      |

`customers-app.ts` has the app document of the last five suites and its server.

Each title in `src/lib/app-features/` starts with the id of its check, such as `[equal-maps]`. A new check
needs an entry in `check-ids.ts`, and `check-ids.spec.ts` compares this list with the titles.

## Documentation

- Website: https://golemui.com
- Repository: https://github.com/golemui/golemui
- Source: https://github.com/golemui/golemui/tree/main/libs/ui-testing
- Issues: https://github.com/golemui/golemui/issues

## License

MIT
