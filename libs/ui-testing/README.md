# @golemui/ui-testing

[Golem UI](https://golemui.com): the declarative form engine.

The component tests that the framework packages run in Cypress. The package is private. A suite is a
function that gets the mount of a framework, so the frameworks can run the same checks. Only Lit has the
component of a running app today.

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

Each title in `src/lib/app-features/` starts with the id of its check, such as `[equal-maps]`. A new check
needs an entry in `check-ids.ts`, and `check-ids.spec.ts` compares this list with the titles.

## Documentation

- Website: https://golemui.com
- Repository: https://github.com/golemui/golemui
- Source: https://github.com/golemui/golemui/tree/main/libs/ui-testing
- Issues: https://github.com/golemui/golemui/issues

## License

MIT
