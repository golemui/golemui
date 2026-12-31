## 3.0.0-alpha.8 (2026-12-31)

This was a version bump only for gui-mcp to align it with other projects, there were no code changes.

## 3.0.0-alpha.7 (2026-12-30)

### 🚀 Features

- ⚠️  **gui-validators:** use one rule for an input with no value ([#761](https://github.com/golemui/golemui/pull/761))

### ⚠️  Breaking Changes

- **gui-validators:** use one rule for an input with no value  ([#761](https://github.com/golemui/golemui/pull/761))
  an optional input accepts `null` and an empty text, and no other rule of its validator checks them. Add `required: true` where the form must refuse them, for example for a checkbox with `const: true`. A required input with no value shows `messages.required`, then `messages.invalid`, then "This field is required". An empty text in `messages` counts as no text. An input of one date or time with an incomplete entry stops the submit, also when it has no validator. The submitted data and the `custom` validators do not change.

### ❤️ Thank You

- Joan Llenas @joanllenas

## 3.0.0-alpha.6 (2026-12-24)

### 🚀 Features

- send click when the user picks a row of the table widget ([#728](https://github.com/golemui/golemui/pull/728))
- ⚠️  install one package for a framework and import one stylesheet ([#726](https://github.com/golemui/golemui/pull/726))
- send the picked row in the click event of the chart widget ([#725](https://github.com/golemui/golemui/pull/725))
- ⚠️  **core:** check a value with the validators of all active states ([#724](https://github.com/golemui/golemui/pull/724))
- ⚠️  **core:** key $errors by the whole path of an input and add the injected issues ([#721](https://github.com/golemui/golemui/pull/721))
- ⚠️  fail the convert command on a lost field and on a wrong flag ([#720](https://github.com/golemui/golemui/pull/720))
- add the pie type to the chart widget ([#716](https://github.com/golemui/golemui/pull/716))
- add the chart widget ([#694](https://github.com/golemui/golemui/pull/694))
- add the card component and widget ([#693](https://github.com/golemui/golemui/pull/693))
- ⚠️  add gui-link and the link widget ([#692](https://github.com/golemui/golemui/pull/692))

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
- **core:** check a value with the validators of all active states  ([#724](https://github.com/golemui/golemui/pull/724))
  when two active states set the same key of a widget, the state with more parts between `:` wins, and then the state that is declared later in `states`. Before, the state with the longer name won, and then the one that was declared first. So check each pair of states that can be active at the same time and set the same key, and declare the special state last. The validators of two active states that are not parent and child both check the value, so a value that passed one of them can now be invalid. A `{ when }` under `disabled.<state>` or `readonly.<state>` is now evaluated while the state is active, so an input that was enabled can now be disabled. The JSON Schema converter writes a state for each condition that constrains an input, so the names of its states can change.
- **core:** key $errors by the whole path of an input and add the injected issues  ([#721](https://github.com/golemui/golemui/pull/721))
  `$errors` has one key for each visible input with a message, its whole path. A read from part to part, such as `$errors.address?.street` or `$errors.users?.[0]?.name`, finds no message: write `$errors['address.street']`, `$errors['users.0.name']`, or `$errors['users.' + $index + '.name']` in a row. The `strict` policy rejects such a read, and `warn` prints a warning in dev mode. A host function that gets `$errors` gets the flat object. `$errors` and `$formIsInvalid` also have the issues that the app or a widget injects, so a submit button with `disabled: { when: '$formIsInvalid' }` stays disabled until the app removes its issue with `issues: null`: remove it when the user changes the input, because a disabled button sends no click event.
- fail the convert command on a lost field and on a wrong flag  ([#720](https://github.com/golemui/golemui/pull/720))
  the `convert` command of `@golemui/schemas` fails on a lost field and on a wrong flag, and two types of a preset change.
  - `golemui-schemas convert` ends with exit code 1 and writes no form when a diagnostic is an `error`, for example for a field that no widget can edit. Set `skip: true` for such a field, correct a wrong schema, or pass `--fail-on none`.
  - `golemui-schemas` refuses an unknown flag, a flag with no value, a value for `--force` and an argument that the command does not read. Before, it ignored them.
  - `fromJsonSchema` with the gui preset gives the diagnostic `empty-object` the severity `error` for an object that declares no property. It was `warning`. A `$ref` that only points back to itself gives the error `unresolved-ref`, and not the warning `recursive-ref`.
  - The type `Preset` of `@golemui/schemas/json-schema` has no `group`, and the type `GroupOptions` is removed. Delete `group` from a preset. A rule that called it calls a function of the preset module.
  - The type `WidgetBuilder` returns `BuildResult`. Code that calls a builder checks for `null`, `undefined` and a list before it reads the widget.
- add gui-link and the link widget  ([#692](https://github.com/golemui/golemui/pull/692))

### ❤️ Thank You

- Joan Llenas @joanllenas
- Raúl Jiménez @Elecash

## 3.0.0-alpha.5 (2026-12-15)

This was a version bump only for gui-mcp to align it with other projects, there were no code changes.

## 3.0.0-alpha.4 (2026-12-14)

### 🚀 Features

- ⚠️  **core:** give an expression error to its widget and keep the form health ok ([#684](https://github.com/golemui/golemui/pull/684))
- ⚠️  **core:** send a click event from a display widget ([#683](https://github.com/golemui/golemui/pull/683))
- ⚠️  **core:** evaluate a rule of a validator object that is exactly one {{ }} ([#682](https://github.com/golemui/golemui/pull/682))

### ⚠️  Breaking Changes

- **core:** give an expression error to its widget and keep the form health ok  ([#684](https://github.com/golemui/golemui/pull/684))
  an expression of one widget that fails no longer sets the form health. Before, a `{{ }}`, a condition or a translation that threw gave `formHealth` an error with the code 11, 12, 40 or 50, the form kept the widgets of before, and a new definition of `replaceDefinition` waited. Now the form health stays `ok`, the other widgets are computed, the new definition is shown, and the widget has an error in `state.instances.errors` (selector `widgetErrors`). An app that showed an error from `formHealth` for these failures reads that report. A validator that throws no longer gives `formHealth` the code 60 and no longer stops the form until `setHealth({ status: 'ok' })`: its input gets an error with code 60 and the validation message `This field cannot be validated`, and the next validation runs the validator again. A translator that throws a value with a `code` that is a number, for example `code: 77`, gives that code to the error of its widget, and no longer stops the form until the app clears the health. `isFormValid` is `false` while an input has an error and no computed values, so the form sends no submit event then. The form health still gets the error of a `states` expression that the form rejects (code 50) and of a repeater row input with a path outside its row (code 11). Types: `WidgetViewModel` has the required key `widgetError`, and `State` has `validatorErrors` and `instances.errors`. A definition whose generated uid can coincide with a repeater row uid now gives health code 21 at initialization or replacement, even with no rows. Give either widget a unique written uid to restore submission.
- **core:** send a click event from a display widget  ([#683](https://github.com/golemui/golemui/pull/683))
  a value of `on` of a display widget that is not an object (such as `null` or a list), or a `click` that is not a text, gives form health code 22. Before, the form dropped `on` of a display with no error.
- **core:** evaluate a rule of a validator object that is exactly one {{ }}  ([#682](https://github.com/golemui/golemui/pull/682))
  in a validator object, a value at the first level that is a text which is exactly one `{{ }}` is an expression now. The validators get its result, and a result that is `null` or `undefined` leaves the key out. Before, the validators got the text as written, for example as the `pattern` of a string validator, as a `const` or as the value of a rule of a custom validator.

### ❤️ Thank You

- Joan Llenas @joanllenas

## 3.0.0-alpha.3 (2026-12-08)

### 🚀 Features

- ⚠️  **core:** accept a value that is exactly one {{ }} in the types, the JSON Schemas and the MCP validator ([#681](https://github.com/golemui/golemui/pull/681))
- **gui-mcp:** warn about a custom widget type without a hyphen, and name the closest built-in type ([#669](https://github.com/golemui/golemui/pull/669))
- ⚠️  **core:** stop an expression evaluation that needs too much work ([#664](https://github.com/golemui/golemui/pull/664))

### ⚠️  Breaking Changes

- **core:** accept a value that is exactly one {{ }} in the types, the JSON Schemas and the MCP validator  ([#681](https://github.com/golemui/golemui/pull/681))
  the type of the `validator` field of an input is `` `{{${string}}}` | V ``, where it was `string | V`. A text that is not exactly one `{{ }}` never gave a validator, and it does not compile now: `validator: 'required'`. Code that passes a variable of type `string` as the validator casts it: ``validator: rules as `{{${string}}}` ``. A widget set whose validator type includes `string` is not affected, and neither is a `formDef` that is a plain object.
- **core:** stop an expression evaluation that needs too much work  ([#664](https://github.com/golemui/golemui/pull/664))
  a form with `expressionPolicy: 'strict'` fails in four new cases, each with an errored `formHealth` of code 50. (1) One evaluation of an expression uses more than 1000000 steps, or builds more than 10000000 characters, list items and object keys. (2) An arrow function has a destructured parameter, a parameter with a default value, or a rest parameter that is not the last parameter. (3) A call has a spread argument. (4) An arrow function has a body in braces. Before, the first case ran to the end, and the other three gave a wrong value. Also with `strict`, a text over 400 characters that does not parse reports `EXPRESSION_TOO_LARGE`, not a parse error. A form with the default policy `'warn'` gives the same results as before, and prints a warning for these cases in dev mode.

### ❤️ Thank You

- Joan Llenas @joanllenas
- Raúl Jiménez @Elecash

## 3.0.0-alpha.2 (2026-11-30)

### 🚀 Features

- ⚠️  remove the widget records from the form state and reject two kinds of written uid ([#649](https://github.com/golemui/golemui/pull/649))
- ⚠️  require a unique uid in the whole form definition ([#644](https://github.com/golemui/golemui/pull/644))
- add tooltips ([#643](https://github.com/golemui/golemui/pull/643))
- add navigation widgets ([#642](https://github.com/golemui/golemui/pull/642))
- add new ui components and display widgets ([#637](https://github.com/golemui/golemui/pull/637))
- ⚠️  rename the menu action widget to menuButton ([#635](https://github.com/golemui/golemui/pull/635))
- **gui-components:** add range inputs ([#634](https://github.com/golemui/golemui/pull/634))

### ⚠️  Breaking Changes

- remove the widget records from the form state and reject two kinds of written uid  ([#649](https://github.com/golemui/golemui/pull/649))
  the form state has no maps of the widgets by uid any more, and a form definition cannot use two kinds of written uid.
  - `State` no longer has `flatForm`, `resolvedSources`, `calculatedWidgets`, `widgetFlags`, `repeaterItemScopes` and `repeaterRows`. A middleware that read them reads `state.instances`: each widget instance has its `uid`, `source`, `flags`, `calculated` and `rowIndexes`, with its `children` and the `rows` of a repeater below it.
  - A written `uid` cannot be a name that every JavaScript object has: `toString`, `constructor`, `__proto__` and the other members of `Object.prototype`. Such a form now starts with error code 22. Inside a repeater row such a uid started with no error before.
  - A written `uid` cannot end with an index in brackets, such as `phone[0]`. Such a form now starts with error code 22. Give the widget a uid without the index.
- require a unique uid in the whole form definition  ([#644](https://github.com/golemui/golemui/pull/644))
- rename the menu action widget to menuButton  ([#635](https://github.com/golemui/golemui/pull/635))

### ❤️ Thank You

- Joan Llenas
- Raúl Jiménez @Elecash

## 3.0.0-alpha.1 (2026-11-23)

This was a version bump only for gui-mcp to align it with other projects, there were no code changes.

## 3.0.0-alpha.0 (2026-11-22)

### 🚀 Features

- ⚠️  remove functions from form definitions ([#612](https://github.com/golemui/golemui/pull/612))
- ⚠️  remove the gui.* builder and the @golemui/dx package ([#610](https://github.com/golemui/golemui/pull/610))

### ⚠️  Breaking Changes

- remove functions from form definitions  ([#612](https://github.com/golemui/golemui/pull/612))
  A form definition cannot contain a function.
  - `@golemui/core` rejects a function in a form definition: as a widget, as the value of a widget key such as `label`, `validator`, `disabled`, `defaultValue` or `on`, as an event name, as a prop or as a state. The form health is `errored` with code 22, and its message has the location of the function. Core no longer calls a widget function or a prop function. Write a computed text as a template (`'Hello {{ $form.name }}'`), a condition as a `when` rule, a value for one state as a suffixed key (`'label.company': 'Company name'`), and an event handler as an event name (`on: { click: 'save' }`) that the host handles in `formEvent`.
  - `@golemui/core` no longer exports the types `NonFunctionWidget`, `FunctionWidgetParams` and `WidgetPropertyFunctionParams`. `FormWidget` is the union of the four widget kinds: use it in place of `NonFunctionWidget`.
  - The `renderer` display widget is removed from `@golemui/gui-react`, `@golemui/gui-vue`, `@golemui/gui-lit`, `@golemui/gui-angular` and `@golemui/gui-shared`. Register a custom display widget with `customWidgetLoaders` in its place.
- remove the gui.* builder and the @golemui/dx package  ([#610](https://github.com/golemui/golemui/pull/610))
  the `gui.*` builder and the package `@golemui/dx` are removed. Write the form as a JSON document.
  - Forms: convert a builder form with `toJsonFormDefinition` of 2.3.0 before the upgrade.
  - `@golemui/gui-shared`: `gui`, `toJsonFormDefinition` and the builder types are removed.
  - `GuiFormInitConfig`: `formSelectors` and `formConfig` are removed. `formDef` is the JSON document, as an object or as a string.
  - Widget sets: the `resolveFormInput` hook is removed. The widget set types are in `@golemui/core/internals`.
  - `@golemui/gui-mcp`: the tools `dx_list_factories`, `dx_get_spec` and `dx_check_code` and the command `check-dx` are removed.

### ❤️ Thank You

- Joan Llenas

## 2.3.0 (2026-11-17)

This was a version bump only for gui-mcp to align it with other projects, there were no code changes.

## 2.3.0-rc.0 (2026-11-17)

This was a version bump only for gui-mcp to align it with other projects, there were no code changes.

## 2.2.1 (2026-11-16)

### 🩹 Fixes

- **dx:** run a button onClick handler only on click ([#585](https://github.com/golemui/golemui/pull/585))
- **gui-mcp:** report a repeated widget uid in the form validator ([#581](https://github.com/golemui/golemui/pull/581))

### ❤️ Thank You

- Joan Llenas

## 2.2.1-rc.0 (2026-11-16)

### 🩹 Fixes

- **dx:** run a button onClick handler only on click ([#585](https://github.com/golemui/golemui/pull/585))
- **gui-mcp:** report a repeated widget uid in the form validator ([#581](https://github.com/golemui/golemui/pull/581))

### ❤️ Thank You

- Joan Llenas

## 2.2.0 (2026-11-13)

### 🚀 Features

- **gui-components:** add badge, progress, spinner, checkbox group and rating ([#577](https://github.com/golemui/golemui/pull/577))
- the repeater respects readonly and disabled ([#576](https://github.com/golemui/golemui/pull/576))

### 🩹 Fixes

- teach the dropdown load and filter events in the MCP, and give inputDebounce one default ([#578](https://github.com/golemui/golemui/pull/578))

### ❤️ Thank You

- Raúl Jiménez @Elecash

## 2.2.0-rc.2 (2026-11-13)

### 🚀 Features

- **gui-components:** add badge, progress, spinner, checkbox group and rating ([#577](https://github.com/golemui/golemui/pull/577))

### 🩹 Fixes

- teach the dropdown load and filter events in the MCP, and give inputDebounce one default ([#578](https://github.com/golemui/golemui/pull/578))

### ❤️ Thank You

- Raúl Jiménez @Elecash

## 2.2.0-rc.1 (2026-11-12)

### 🚀 Features

- the repeater respects readonly and disabled ([#576](https://github.com/golemui/golemui/pull/576))

### ❤️ Thank You

- Raúl Jiménez @Elecash

## 2.2.0-rc.0 (2026-11-12)

This was a version bump only for gui-mcp to align it with other projects, there were no code changes.

## 2.1.2 (2026-11-10)

### 🔥 Performance

- **gui-mcp:** split the form validator into lazy-loaded modules ([#572](https://github.com/golemui/golemui/pull/572))

### ❤️ Thank You

- Raúl Jiménez @Elecash

## 2.1.2-rc.0 (2026-11-09)

### 🔥 Performance

- **gui-mcp:** split the form validator into lazy-loaded modules ([#572](https://github.com/golemui/golemui/pull/572))

### ❤️ Thank You

- Raúl Jiménez @Elecash

## 2.1.1 (2026-11-04)

### 🩹 Fixes

- keep the state of a repeater row when another row is removed ([#562](https://github.com/golemui/golemui/pull/562))
- **gui-validators:** accept an empty string in an optional string field and check uniqueItems ([#557](https://github.com/golemui/golemui/pull/557))
- deprecate limits to input fields ([dfc7ad74](https://github.com/golemui/golemui/commit/dfc7ad74))

### ❤️ Thank You

- Mud Scientist @mudscientist
- Raúl Jiménez @Elecash

## 2.1.1-rc.0 (2026-11-03)

### 🩹 Fixes

- keep the state of a repeater row when another row is removed ([#562](https://github.com/golemui/golemui/pull/562))
- **gui-validators:** accept an empty string in an optional string field and check uniqueItems ([#557](https://github.com/golemui/golemui/pull/557))
- deprecate limits to input fields ([dfc7ad74](https://github.com/golemui/golemui/commit/dfc7ad74))

### ❤️ Thank You

- Mud Scientist @mudscientist
- Raúl Jiménez @Elecash

## 2.1.0 (2026-10-30)

### 🚀 Features

- **core:** add the repeater row to form events ([#481](https://github.com/golemui/golemui/pull/481))
- add OTP widget and exactLength validator ([#467](https://github.com/golemui/golemui/pull/467))
- add slider and range slider widgets ([#464](https://github.com/golemui/golemui/pull/464))
- **gui-components:** add toast and radiogroup segmented appearence ([#462](https://github.com/golemui/golemui/pull/462))
- add the menu action widget ([#460](https://github.com/golemui/golemui/pull/460))

### 🩹 Fixes

- **gui-components:** add missing aria label and remove dead css ([#490](https://github.com/golemui/golemui/pull/490))
- **core:** reject code execution paths in reactive expressions ([#466](https://github.com/golemui/golemui/pull/466))
- **core:** translate nested string properties in objects and arrays ([#458](https://github.com/golemui/golemui/pull/458))

### ❤️ Thank You

- Mud Scientist @mudscientist
- Raúl Jiménez @Elecash

## 2.1.0-rc.3 (2026-10-30)

This was a version bump only for gui-mcp to align it with other projects, there were no code changes.

## 2.1.0-rc.2 (2026-10-29)

### 🚀 Features

- **core:** add the repeater row to form events ([#481](https://github.com/golemui/golemui/pull/481))

### 🩹 Fixes

- **gui-components:** add missing aria label and remove dead css ([#490](https://github.com/golemui/golemui/pull/490))

### ❤️ Thank You

- Mud Scientist @mudscientist
- Raúl Jiménez @Elecash

## 2.1.0-rc.1 (2026-10-23)

### 🚀 Features

- add OTP widget and exactLength validator ([#467](https://github.com/golemui/golemui/pull/467))
- add slider and range slider widgets ([#464](https://github.com/golemui/golemui/pull/464))
- **gui-components:** add toast and radiogroup segmented appearence ([#462](https://github.com/golemui/golemui/pull/462))
- add the menu action widget ([#460](https://github.com/golemui/golemui/pull/460))

### 🩹 Fixes

- **core:** reject code execution paths in reactive expressions ([#466](https://github.com/golemui/golemui/pull/466))
- **core:** translate nested string properties in objects and arrays ([#458](https://github.com/golemui/golemui/pull/458))

### ❤️ Thank You

- Mud Scientist @mudscientist
- Raúl Jiménez @Elecash

## 2.1.0-rc.0 (2026-10-15)

This was a version bump only for gui-mcp to align it with other projects, there were no code changes.

# 2.0.0 (2026-10-13)

### 🚀 Features

- ⚠️  **gui-components:** require SanitizedHtml from the markdown parser ([#422](https://github.com/golemui/golemui/pull/422))
- ⚠️  **gui-components:** Make @golemui/gui-components a standalone project ([#406](https://github.com/golemui/golemui/pull/406))

### 🩹 Fixes

- **gui-mcp:** bundle subscript and declare the core deps the bundle imports ([#427](https://github.com/golemui/golemui/pull/427))
- **gui-mcp:** correct the $errors, state-suffix and SSR guidance ([#426](https://github.com/golemui/golemui/pull/426))

### ⚠️  Breaking Changes

- **gui-components:** require SanitizedHtml from the markdown parser  ([#422](https://github.com/golemui/golemui/pull/422))
  MarkdownParser.parse must return SanitizedHtml instead of string
  * chore(apps-shared): use one markdown parser with a placeholder sanitizer in the playgrounds
  The placeholder returns the HTML unchanged. Its comment says that a real app must use a proper HTML sanitizer
  * docs(gui-mcp): document that the markdown parser output is inserted without sanitizing
  The host-services concept, the markdownText notes and the skill reference name the parsers that are safe by default
  * docs(gui-mcp): add the markdown parser note to the DX markdown spec
  The note says that the preview needs a parser and inserts its output without sanitizing it. forms-dx.md is regenerated
  * docs(gui-mcp): add the markdown parser note to the JSON markdown widget
  * docs: remove migration guide as it has been moved to the website
- **gui-components:** Make @golemui/gui-components a standalone project  ([#406](https://github.com/golemui/golemui/pull/406))
  Deprecate Flex layout
  * fix(gui-components): add migration guide to v2.0
  BREAKING CHANGE: GolemUI 2.0 makes @golemui/gui-components a standalone project.
  - Styles: index.css no longer includes the form container, repeater and
    invalid submit button styles. Import @golemui/gui-shared/forms.css after it.
  - Styles: every rule is in a golemui.* cascade layer, so unlayered app CSS,
    including global resets, now overrides component styles.
  - Styles: component selectors are no longer nested under .gui-form, and
    narrow layouts query the gui-container container instead of gui-form.
  - Layouts: a grid without direction is now a stack instead of a row. Add
    direction: 'row' to keep a row.
  - Layouts: flex is deprecated and renders as a grid. Grid gaps are tokens
    (none to xl) instead of pixels, justify places children along a row, and
    autoFit, columnGap, rowGap and align are deprecated. The root layout is grid.
  - Markup: tabs, accordions and alerts render gui-tabs, gui-accordion and
    gui-alert. Their old classes (.gui-accordion__section,
    .gui-alert-notification--*, .active) are gone, as are the .gui-flex and
    .gui-grid__widget classes. Errors render as divs instead of a ul.
  - Elements: every event is prefixed with gui- (input/change -> gui-input and
    gui-change, blur -> gui-blur, inputError -> gui-input-error, and so on),
    bubbles and is composed.
  - Elements: multi-word attributes are kebab-case (autogrow -> auto-grow).
  - Elements: gui-button's actionType is now type, and invalid is removed.
  - Elements: touched is unset by default, so errors show as soon as they are set.
  - Packages: @golemui/gui-components only peers on lit, and @golemui/gui-shared
    now depends on it. @golemui/gui-components/internals no longer exports
    createIntersectionObserver or NO_AVAILABLE_TIMES_MESSAGE.
  * chore: update gitignore
  * refactor(lit): move ssr to lit-utils
  move ssr to lit-utils
  * docs: update readme
  * refactor(lit): move ssr to lit-utils, add ssr to components
  * fix(gui-components): report missing upload service when dependencies are set
  * fix(gui-components): avoid duplicated ids in all pickers
  * fix(gui-components): set caret icon as a CSS property
  * test: check ssr parity across frameworks with components
  * ci: add workflow to test lit-labs/ssr against our implementation
  * feat(gui-components): add timeLabel prop to date-time inputs
  * chore: fix lint errors
  * chore: improve ssr performance
  * docs: move components ssr docs to website
  * fix(gui-components): send value in numeric inputs
  * feat(gui-components): add nitro plugin for nuxt users
  * fix(gui-components): avoid ssr rendering for time lists
  * chore: reset harnesses
  * docs: update components readme
  * fix(gui-components): misc issues related with required, aria and styling
  * test(gui-components): fix tests
  * test(gui-components): fix firefox test failing by 0.000001
  * fix(gui-components): fix layout issues with pickers
  * fix(schemas): make grid a the reserved root
  * fix(schemas): make grid a the reserved root
  * docs: fix astro template, update migration guide
  * fix(gui-components): avoid double hints in pickers
  * fix(gui-react): fix singleOpen in react accordion
  * fix(gui-components): fix currency stepping
  * fix(gui-components): reset value on form reset
  * fix(gui-components): Segmented date and time inputs keep an outdated validity
  * fix(gui-components): block pickers submissions with partly typed or impossible dates
  * fix(gui-components): Dates and times outside their bounds now block a native submit
  * fix(gui-components): block native submit with pending uploads in progress
  * test: fix typing issues with specs

### ❤️ Thank You

- Mud Scientist @mudscientist
- Raúl Jiménez @Elecash
- Raúl Jiménez @Elecash

## 2.0.0-rc.5 (2026-10-13)

### 🩹 Fixes

- **gui-mcp:** bundle subscript and declare the core deps the bundle imports ([#427](https://github.com/golemui/golemui/pull/427))

### ❤️ Thank You

- Raúl Jiménez @Elecash

## 2.0.0-rc.4 (2026-10-11)

### 🩹 Fixes

- **gui-mcp:** correct the $errors, state-suffix and SSR guidance ([#426](https://github.com/golemui/golemui/pull/426))

### ❤️ Thank You

- Mud Scientist @mudscientist

## 2.0.0-rc.3 (2026-10-11)

This was a version bump only for gui-mcp to align it with other projects, there were no code changes.

## 2.0.0-rc.2 (2026-10-10)

### 🚀 Features

- ⚠️  **gui-components:** require SanitizedHtml from the markdown parser ([#422](https://github.com/golemui/golemui/pull/422))

### ⚠️  Breaking Changes

- **gui-components:** require SanitizedHtml from the markdown parser  ([#422](https://github.com/golemui/golemui/pull/422))
  MarkdownParser.parse must return SanitizedHtml instead of string
  * chore(apps-shared): use one markdown parser with a placeholder sanitizer in the playgrounds
  The placeholder returns the HTML unchanged. Its comment says that a real app must use a proper HTML sanitizer
  * docs(gui-mcp): document that the markdown parser output is inserted without sanitizing
  The host-services concept, the markdownText notes and the skill reference name the parsers that are safe by default
  * docs(gui-mcp): add the markdown parser note to the DX markdown spec
  The note says that the preview needs a parser and inserts its output without sanitizing it. forms-dx.md is regenerated
  * docs(gui-mcp): add the markdown parser note to the JSON markdown widget
  * docs: remove migration guide as it has been moved to the website

### ❤️ Thank You

- Mud Scientist @mudscientist
- Raúl Jiménez @Elecash

## 2.0.0-rc.1 (2026-10-09)

This was a version bump only for gui-mcp to align it with other projects, there were no code changes.

## 2.0.0-rc.0 (2026-10-08)

### 🚀 Features

- ⚠️  **gui-components:** Make @golemui/gui-components a standalone project ([#406](https://github.com/golemui/golemui/pull/406))

### ⚠️  Breaking Changes

- **gui-components:** Make @golemui/gui-components a standalone project  ([#406](https://github.com/golemui/golemui/pull/406))
  Deprecate Flex layout
  * fix(gui-components): add migration guide to v2.0
  BREAKING CHANGE: GolemUI 2.0 makes @golemui/gui-components a standalone project.
  - Styles: index.css no longer includes the form container, repeater and
    invalid submit button styles. Import @golemui/gui-shared/forms.css after it.
  - Styles: every rule is in a golemui.* cascade layer, so unlayered app CSS,
    including global resets, now overrides component styles.
  - Styles: component selectors are no longer nested under .gui-form, and
    narrow layouts query the gui-container container instead of gui-form.
  - Layouts: a grid without direction is now a stack instead of a row. Add
    direction: 'row' to keep a row.
  - Layouts: flex is deprecated and renders as a grid. Grid gaps are tokens
    (none to xl) instead of pixels, justify places children along a row, and
    autoFit, columnGap, rowGap and align are deprecated. The root layout is grid.
  - Markup: tabs, accordions and alerts render gui-tabs, gui-accordion and
    gui-alert. Their old classes (.gui-accordion__section,
    .gui-alert-notification--*, .active) are gone, as are the .gui-flex and
    .gui-grid__widget classes. Errors render as divs instead of a ul.
  - Elements: every event is prefixed with gui- (input/change -> gui-input and
    gui-change, blur -> gui-blur, inputError -> gui-input-error, and so on),
    bubbles and is composed.
  - Elements: multi-word attributes are kebab-case (autogrow -> auto-grow).
  - Elements: gui-button's actionType is now type, and invalid is removed.
  - Elements: touched is unset by default, so errors show as soon as they are set.
  - Packages: @golemui/gui-components only peers on lit, and @golemui/gui-shared
    now depends on it. @golemui/gui-components/internals no longer exports
    createIntersectionObserver or NO_AVAILABLE_TIMES_MESSAGE.
  * chore: update gitignore
  * refactor(lit): move ssr to lit-utils
  move ssr to lit-utils
  * docs: update readme
  * refactor(lit): move ssr to lit-utils, add ssr to components
  * fix(gui-components): report missing upload service when dependencies are set
  * fix(gui-components): avoid duplicated ids in all pickers
  * fix(gui-components): set caret icon as a CSS property
  * test: check ssr parity across frameworks with components
  * ci: add workflow to test lit-labs/ssr against our implementation
  * feat(gui-components): add timeLabel prop to date-time inputs
  * chore: fix lint errors
  * chore: improve ssr performance
  * docs: move components ssr docs to website
  * fix(gui-components): send value in numeric inputs
  * feat(gui-components): add nitro plugin for nuxt users
  * fix(gui-components): avoid ssr rendering for time lists
  * chore: reset harnesses
  * docs: update components readme
  * fix(gui-components): misc issues related with required, aria and styling
  * test(gui-components): fix tests
  * test(gui-components): fix firefox test failing by 0.000001
  * fix(gui-components): fix layout issues with pickers
  * fix(schemas): make grid a the reserved root
  * fix(schemas): make grid a the reserved root
  * docs: fix astro template, update migration guide
  * fix(gui-components): avoid double hints in pickers
  * fix(gui-react): fix singleOpen in react accordion
  * fix(gui-components): fix currency stepping
  * fix(gui-components): reset value on form reset
  * fix(gui-components): Segmented date and time inputs keep an outdated validity
  * fix(gui-components): block pickers submissions with partly typed or impossible dates
  * fix(gui-components): Dates and times outside their bounds now block a native submit
  * fix(gui-components): block native submit with pending uploads in progress
  * test: fix typing issues with specs

### ❤️ Thank You

- Raúl Jiménez @Elecash

## 1.6.0 (2026-10-03)

### 🚀 Features

- **schemas:** convert a JSON Schema into a form definition ([#402](https://github.com/golemui/golemui/pull/402))

### 🩹 Fixes

- **gui-mcp:** validate forms without runtime schema compilation for Workers ([#403](https://github.com/golemui/golemui/pull/403))

### ❤️ Thank You

- Mud Scientist @mudscientist

## 1.6.0-rc.1 (2026-10-02)

### 🩹 Fixes

- **gui-mcp:** validate forms without runtime schema compilation for Workers ([#403](https://github.com/golemui/golemui/pull/403))

### ❤️ Thank You

- Mud Scientist @mudscientist

## 1.6.0-rc.0 (2026-10-02)

### 🚀 Features

- **schemas:** convert a JSON Schema into a form definition ([#402](https://github.com/golemui/golemui/pull/402))

### ❤️ Thank You

- Mud Scientist @mudscientist

## 1.5.1 (2026-09-23)

### 🩹 Fixes

- **gui-mcp:** declare @golemui/dx as a dependency ([5d43a4f0](https://github.com/golemui/golemui/commit/5d43a4f0))
- **gui-components:** show a restored mid-upload file as failed without emitting a change at mount ([f3597275](https://github.com/golemui/golemui/commit/f3597275))

### ❤️ Thank You

- Raúl Jiménez @Elecash

## 1.5.1-rc.0 (2026-09-23)

### 🩹 Fixes

- **gui-mcp:** declare @golemui/dx as a dependency ([5d43a4f0](https://github.com/golemui/golemui/commit/5d43a4f0))
- **gui-components:** show a restored mid-upload file as failed without emitting a change at mount ([f3597275](https://github.com/golemui/golemui/commit/f3597275))

### ❤️ Thank You

- Raúl Jiménez @Elecash

## 1.5.0 (2026-09-14)

### 🚀 Features

- **gui-components:** surface upload errors via validation injection and icon retry button ([#357](https://github.com/golemui/golemui/pull/357))
- **lit:** shim querySelector and export safeDefine for SSR ([#351](https://github.com/golemui/golemui/pull/351))
- **vue:** nuxt support ([#335](https://github.com/golemui/golemui/pull/335))
- **gui-components:** add file upload widgets ([#332](https://github.com/golemui/golemui/pull/332))

### 🩹 Fixes

- **gui-components:** add interrupted message and reconcile file upload queue ([#359](https://github.com/golemui/golemui/pull/359))

### ❤️ Thank You

- Raúl Jiménez @Elecash

## 1.5.0-rc.2 (2026-09-14)

This was a version bump only for gui-mcp to align it with other projects, there were no code changes.

## 1.5.0-rc.1 (2026-09-07)

### 🚀 Features

- **gui-components:** surface upload errors via validation injection and icon retry button ([#357](https://github.com/golemui/golemui/pull/357))

### 🩹 Fixes

- **gui-components:** add interrupted message and reconcile file upload queue ([#359](https://github.com/golemui/golemui/pull/359))

### ❤️ Thank You

- Raúl Jiménez @Elecash

## 1.5.0-rc.0 (2026-09-04)

### 🚀 Features

- **lit:** shim querySelector and export safeDefine for SSR ([#351](https://github.com/golemui/golemui/pull/351))
- **vue:** nuxt support ([#335](https://github.com/golemui/golemui/pull/335))
- **gui-components:** add file upload widgets ([#332](https://github.com/golemui/golemui/pull/332))

### ❤️ Thank You

- Raúl Jiménez @Elecash

## 1.4.0 (2026-08-26)

### 🚀 Features

- **gui-components:** in-place pill editing for range inputs ([#291](https://github.com/golemui/golemui/pull/291))
- **gui-components:** add MultiList and MultiDropdown ([#284](https://github.com/golemui/golemui/pull/284))

### ❤️ Thank You

- Raúl Jiménez @Elecash

## 1.4.0-rc.0 (2026-08-26)

### 🚀 Features

- **gui-components:** in-place pill editing for range inputs ([#291](https://github.com/golemui/golemui/pull/291))
- **gui-components:** add MultiList and MultiDropdown ([#284](https://github.com/golemui/golemui/pull/284))

### ❤️ Thank You

- Raúl Jiménez @Elecash

## 1.3.0 (2026-08-16)

### 🚀 Features

- **schemas:** layer the published JSON schemas into a core and a gui tree ([#281](https://github.com/golemui/golemui/pull/281))

### ❤️ Thank You

- Mud Scientist @mudscientist

## 1.3.0-rc.0 (2026-08-14)

### 🚀 Features

- **schemas:** layer the published JSON schemas into a core and a gui tree ([#281](https://github.com/golemui/golemui/pull/281))

### ❤️ Thank You

- Mud Scientist @mudscientist

## 1.2.1 (2026-08-11)

### 🩹 Fixes

- date time intermediate states and commit on blur ([#265](https://github.com/golemui/golemui/pull/265))
- **gui-mcp:** warn on half-configured boolean validators; document validation traps ([#262](https://github.com/golemui/golemui/pull/262))

### ❤️ Thank You

- Raúl Jiménez @Elecash

## 1.2.1-rc.0 (2026-08-11)

### 🩹 Fixes

- date time intermediate states and commit on blur ([#265](https://github.com/golemui/golemui/pull/265))
- **gui-mcp:** warn on half-configured boolean validators; document validation traps ([#262](https://github.com/golemui/golemui/pull/262))

### ❤️ Thank You

- Raúl Jiménez @Elecash

## 1.2.0 (2026-08-04)

### 🚀 Features

- **mcp:** add golemui-mcp CLI subcommands for skills ([58b9c21f](https://github.com/golemui/golemui/commit/58b9c21f))

### 🩹 Fixes

- dependencies and type graph ([#241](https://github.com/golemui/golemui/pull/241))
- **gui-mcp:** resolve @golemui/dx in the dx_check_code type graph ([8afa41db](https://github.com/golemui/golemui/commit/8afa41db))
- **gui-validators:** make initValidators fail loudly on unknown configs ([#237](https://github.com/golemui/golemui/pull/237))
- **mcp:** correct lit and vanilla submit event names in DX grounding ([47cf777f](https://github.com/golemui/golemui/commit/47cf777f))
- **core:** make WithWidget and WidgetLoaders public-only ([#228](https://github.com/golemui/golemui/pull/228))

### ❤️ Thank You

- Mud Scientist @mudscientist
- Raúl Jiménez @Elecash
- Raúl Jiménez @Elecash

## 1.1.1-rc.3 (2026-08-04)

This was a version bump only for gui-mcp to align it with other projects, there were no code changes.

## 1.1.1-rc.2 (2026-08-03)

### 🩹 Fixes

- dependencies and type graph ([#241](https://github.com/golemui/golemui/pull/241))

### ❤️ Thank You

- Raúl Jiménez @Elecash

## 1.1.1-rc.1 (2026-08-02)

### 🩹 Fixes

- **gui-mcp:** resolve @golemui/dx in the dx_check_code type graph ([8afa41db](https://github.com/golemui/golemui/commit/8afa41db))

### ❤️ Thank You

- Mud Scientist @mudscientist

## 1.1.1-rc.0 (2026-08-01)

### 🚀 Features

- **mcp:** add golemui-mcp CLI subcommands for skills ([58b9c21f](https://github.com/golemui/golemui/commit/58b9c21f))

### 🩹 Fixes

- **gui-validators:** make initValidators fail loudly on unknown configs ([#237](https://github.com/golemui/golemui/pull/237))
- **mcp:** correct lit and vanilla submit event names in DX grounding ([47cf777f](https://github.com/golemui/golemui/commit/47cf777f))
- **core:** make WithWidget and WidgetLoaders public-only ([#228](https://github.com/golemui/golemui/pull/228))

### ❤️ Thank You

- Mud Scientist @mudscientist
- Raúl Jiménez @Elecash

## 1.1.0 (2026-07-21)

### 🚀 Features

- `$fn` host functions for reactive expressions ([#227](https://github.com/golemui/golemui/pull/227))
- range time and range date time inputs ([#225](https://github.com/golemui/golemui/pull/225))
- add $item / $index scope to repeater templates ([#222](https://github.com/golemui/golemui/pull/222))
- add time and date-time inputs and input error localizable messages ([#220](https://github.com/golemui/golemui/pull/220))
- add date time input ([#218](https://github.com/golemui/golemui/pull/218))
- add time input ([#217](https://github.com/golemui/golemui/pull/217))

### ❤️ Thank You

- Mud Scientist @mudscientist
- Raúl Jiménez @Elecash

## 1.0.3 (2026-07-02)

This was a version bump only for gui-mcp to align it with other projects, there were no code changes.

## 1.0.2 (2026-06-26)

### 🩹 Fixes

- **schemas:** add custom widget fallback to the JSON form schema ([#208](https://github.com/golemui/golemui/pull/208))

### ❤️ Thank You

- Mud Scientist @mudscientist

## 1.0.1 (2026-06-15)

### 🩹 Fixes

- **mcp:** resolve the @golemui type graph in a published install ([#206](https://github.com/golemui/golemui/pull/206))

### ❤️ Thank You

- alberto-golem-ui

# 1.0.0 (2026-06-14)

### 🚀 Features

- **mcp:** add type-checked gui.* DX authoring surface ([#185](https://github.com/golemui/golemui/pull/185))

### 🩹 Fixes

- **gui-mcp:** defer DX createRequire and add portable /json export ([#193](https://github.com/golemui/golemui/pull/193))
- **gui-shared:** make dx event handlers function-only ([#190](https://github.com/golemui/golemui/pull/190))
- added license field and copied license to all publishable packages ([#189](https://github.com/golemui/golemui/pull/189))

### ❤️ Thank You

- alberto-golem-ui
- Mud Scientist @mudscientist
- Raúl Jiménez @Elecash

## 1.0.0-rc.5 (2026-06-14)

### 🩹 Fixes

- **gui-mcp:** defer DX createRequire and add portable /json export ([#193](https://github.com/golemui/golemui/pull/193))

### ❤️ Thank You

- Mud Scientist @mudscientist

## 1.0.0-rc.4 (2026-06-14)

### 🚀 Features

- **mcp:** add type-checked gui.* DX authoring surface ([#185](https://github.com/golemui/golemui/pull/185))

### 🩹 Fixes

- **gui-shared:** make dx event handlers function-only ([#190](https://github.com/golemui/golemui/pull/190))
- added license field and copied license to all publishable packages ([#189](https://github.com/golemui/golemui/pull/189))

### ❤️ Thank You

- alberto-golem-ui
- Mud Scientist @mudscientist
- Raúl Jiménez @Elecash

## 1.0.0-rc.3 (2026-06-13)

This was a version bump only for gui-mcp to align it with other projects, there were no code changes.

## 1.0.0-rc.2 (2026-06-10)

This was a version bump only for gui-mcp to align it with other projects, there were no code changes.

## 1.0.0-rc.1 (2026-06-10)

This was a version bump only for gui-mcp to align it with other projects, there were no code changes.

## 1.0.0-rc.0 (2026-06-09)

This was a version bump only for gui-mcp to align it with other projects, there were no code changes.

## 0.17.0 (2026-06-08)

### 🩹 Fixes

- **mcp:** fill documentation gaps and deduplicate get_concept/get_widget_spec tools ([#153](https://github.com/golemui/golemui/pull/153))

### ❤️ Thank You

- Mud Scientist @mudscientist
- Raúl Jiménez @Elecash

## 0.16.2 (2026-05-30)

### 🩹 Fixes

- **mcp:** add missing rollup-generated chunk files ([#147](https://github.com/golemui/golemui/pull/147))

### ❤️ Thank You

- Mud Scientist @mudscientist

## 0.16.1 (2026-05-30)

### 🚀 Features

- **mcp:** expose tool functions as an importable library alongside the CLI ([#146](https://github.com/golemui/golemui/pull/146))

### ❤️ Thank You

- Mud Scientist

## 0.16.0 (2026-05-30)

### 🚀 Features

- **core:** improved string interpolation with full expression support ([#143](https://github.com/golemui/golemui/pull/143))
- **mcp:** add get_concept tool and fix reactive-expression lint ([#138](https://github.com/golemui/golemui/pull/138))

### 🩹 Fixes

- **schemas:** clean up and enrich JSON schema definitions ([#145](https://github.com/golemui/golemui/pull/145))

### ❤️ Thank You

- mudscientist
- Raúl Jiménez @Elecash

## 0.15.1 (2026-05-27)

This was a version bump only for gui-mcp to align it with other projects, there were no code changes.

## 0.15.0 (2026-05-26)

### 🩹 Fixes

- release from 0.0.0 ([#134](https://github.com/golemui/golemui/pull/134))

### ❤️ Thank You

- Mud Scientist
- Raúl Jiménez @Elecash