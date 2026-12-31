## 3.0.0-alpha.8 (2026-12-31)

### 🩹 Fixes

- **apps,gui-validators,gui-shared:** correct a wrong pattern or format and the text of an integer ([#767](https://github.com/golemui/golemui/pull/767))

### ❤️ Thank You

- Joan Llenas @joanllenas
- Raúl Jiménez @Elecash

## 3.0.0-alpha.7 (2026-12-30)

### 🚀 Features

- **gui-shared:** add the texts of the widgets for a language model ([#762](https://github.com/golemui/golemui/pull/762))
- **apps:** give a page its first values ([#755](https://github.com/golemui/golemui/pull/755))
- **gui-lit:** show a complete app with <gui-app> ([#754](https://github.com/golemui/golemui/pull/754))

### 🩹 Fixes

- **core,vue,gui-components,gui-shared,gui-lit,gui-react,gui-vue,gui-angular:** show the label of a dropdown value and the part with a wrong input ([#763](https://github.com/golemui/golemui/pull/763))

### ❤️ Thank You

- Joan Llenas @joanllenas

## 3.0.0-alpha.6 (2026-12-24)

### 🚀 Features

- **apps:** keep secret and typed values inside a running app ([#740](https://github.com/golemui/golemui/pull/740))
- **apps:** follow the address and ask about unsaved changes ([#739](https://github.com/golemui/golemui/pull/739))
- **gui-lit:** show a page of an app with <gui-app> ([#735](https://github.com/golemui/golemui/pull/735))
- **apps:** run one page body ([#734](https://github.com/golemui/golemui/pull/734))
- **apps:** change the widgets of an app document by their names ([#733](https://github.com/golemui/golemui/pull/733))
- send click when the user picks a row of the table widget ([#728](https://github.com/golemui/golemui/pull/728))
- **apps:** change an app document with a batch of JSON Patch operations ([#727](https://github.com/golemui/golemui/pull/727))
- ⚠️  install one package for a framework and import one stylesheet ([#726](https://github.com/golemui/golemui/pull/726))
- send the picked row in the click event of the chart widget ([#725](https://github.com/golemui/golemui/pull/725))
- **apps:** check the first values, the children and the images of a page ([#722](https://github.com/golemui/golemui/pull/722))
- **apps:** check the expressions of a page body and of an app document ([#718](https://github.com/golemui/golemui/pull/718))
- add the pie type to the chart widget ([#716](https://github.com/golemui/golemui/pull/716))
- **apps:** add the validator of an app document ([#701](https://github.com/golemui/golemui/pull/701))
- **apps:** add the validator of a page body ([#699](https://github.com/golemui/golemui/pull/699))
- **apps:** add the catalog of the widgets ([#695](https://github.com/golemui/golemui/pull/695))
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
- add gui-link and the link widget  ([#692](https://github.com/golemui/golemui/pull/692))

### ❤️ Thank You

- Joan Llenas @joanllenas
- Raúl Jiménez @Elecash

## 3.0.0-alpha.5 (2026-12-15)

This was a version bump only for gui-shared to align it with other projects, there were no code changes.

## 3.0.0-alpha.4 (2026-12-14)

### 🚀 Features

- ⚠️  **core:** send a click event from a display widget ([#683](https://github.com/golemui/golemui/pull/683))
- ⚠️  **core:** evaluate a rule of a validator object that is exactly one {{ }} ([#682](https://github.com/golemui/golemui/pull/682))

### ⚠️  Breaking Changes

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
- **core:** read keys of meta as scope values with the config key metaScopeRoots ([#666](https://github.com/golemui/golemui/pull/666))

### ⚠️  Breaking Changes

- **core:** accept a value that is exactly one {{ }} in the types, the JSON Schemas and the MCP validator  ([#681](https://github.com/golemui/golemui/pull/681))
  the type of the `validator` field of an input is `` `{{${string}}}` | V ``, where it was `string | V`. A text that is not exactly one `{{ }}` never gave a validator, and it does not compile now: `validator: 'required'`. Code that passes a variable of type `string` as the validator casts it: ``validator: rules as `{{${string}}}` ``. A widget set whose validator type includes `string` is not affected, and neither is a `formDef` that is a plain object.

### ❤️ Thank You

- Joan Llenas @joanllenas
- Raúl Jiménez @Elecash

## 3.0.0-alpha.2 (2026-11-30)

### 🚀 Features

- add tooltips ([#643](https://github.com/golemui/golemui/pull/643))
- add navigation widgets ([#642](https://github.com/golemui/golemui/pull/642))
- add new ui components and display widgets ([#637](https://github.com/golemui/golemui/pull/637))
- ⚠️  rename the menu action widget to menuButton ([#635](https://github.com/golemui/golemui/pull/635))
- **gui-components:** add range inputs ([#634](https://github.com/golemui/golemui/pull/634))

### ⚠️  Breaking Changes

- rename the menu action widget to menuButton  ([#635](https://github.com/golemui/golemui/pull/635))

### ❤️ Thank You

- Raúl Jiménez @Elecash

## 3.0.0-alpha.1 (2026-11-23)

This was a version bump only for gui-shared to align it with other projects, there were no code changes.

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

### 🚀 Features

- **gui-shared:** convert a gui.* form to a JSON form definition ([#606](https://github.com/golemui/golemui/pull/606))

### 🩹 Fixes

- **dx:** call an onBlur handler of a widget state ([#607](https://github.com/golemui/golemui/pull/607))

### ❤️ Thank You

- Joan Llenas

## 2.3.0-rc.0 (2026-11-17)

### 🚀 Features

- **gui-shared:** convert a gui.* form to a JSON form definition ([#606](https://github.com/golemui/golemui/pull/606))

### 🩹 Fixes

- **dx:** call an onBlur handler of a widget state ([#607](https://github.com/golemui/golemui/pull/607))

### ❤️ Thank You

- Joan Llenas

## 2.2.1 (2026-11-16)

### 🩹 Fixes

- keep the keyboard focus in a repeater when the host removes its row ([#589](https://github.com/golemui/golemui/pull/589))
- **dx:** run a button onClick handler only on click ([#585](https://github.com/golemui/golemui/pull/585))

### ❤️ Thank You

- Joan Llenas

## 2.2.1-rc.0 (2026-11-16)

### 🩹 Fixes

- keep the keyboard focus in a repeater when the host removes its row ([#589](https://github.com/golemui/golemui/pull/589))
- **dx:** run a button onClick handler only on click ([#585](https://github.com/golemui/golemui/pull/585))

### ❤️ Thank You

- Joan Llenas

## 2.2.0 (2026-11-13)

### 🚀 Features

- **gui-components:** add badge, progress, spinner, checkbox group and rating ([#577](https://github.com/golemui/golemui/pull/577))
- the repeater respects readonly and disabled ([#576](https://github.com/golemui/golemui/pull/576))

### ❤️ Thank You

- Raúl Jiménez @Elecash

## 2.2.0-rc.2 (2026-11-13)

### 🚀 Features

- **gui-components:** add badge, progress, spinner, checkbox group and rating ([#577](https://github.com/golemui/golemui/pull/577))

### ❤️ Thank You

- Raúl Jiménez @Elecash

## 2.2.0-rc.1 (2026-11-12)

### 🚀 Features

- the repeater respects readonly and disabled ([#576](https://github.com/golemui/golemui/pull/576))

### ❤️ Thank You

- Raúl Jiménez @Elecash

## 2.2.0-rc.0 (2026-11-12)

This was a version bump only for gui-shared to align it with other projects, there were no code changes.

## 2.1.2 (2026-11-10)

### 🩹 Fixes

- duplicated ids ([#563](https://github.com/golemui/golemui/pull/563))

### ❤️ Thank You

- Raúl Jiménez @Elecash

## 2.1.2-rc.0 (2026-11-09)

### 🩹 Fixes

- duplicated ids ([#563](https://github.com/golemui/golemui/pull/563))

### ❤️ Thank You

- Raúl Jiménez @Elecash

## 2.1.1 (2026-11-04)

### 🩹 Fixes

- **gui-components:** number component issues ([#545](https://github.com/golemui/golemui/pull/545))
- deprecate limits to input fields ([dfc7ad74](https://github.com/golemui/golemui/commit/dfc7ad74))

### ❤️ Thank You

- Raúl Jiménez @Elecash
- Raúl Jiménez @Elecash

## 2.1.1-rc.0 (2026-11-03)

### 🩹 Fixes

- **gui-components:** number component issues ([#545](https://github.com/golemui/golemui/pull/545))
- deprecate limits to input fields ([dfc7ad74](https://github.com/golemui/golemui/commit/dfc7ad74))

### ❤️ Thank You

- Raúl Jiménez @Elecash
- Raúl Jiménez @Elecash

## 2.1.0 (2026-10-30)

### 🚀 Features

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

This was a version bump only for gui-shared to align it with other projects, there were no code changes.

## 2.1.0-rc.2 (2026-10-29)

### 🩹 Fixes

- **gui-components:** add missing aria label and remove dead css ([#490](https://github.com/golemui/golemui/pull/490))

### ❤️ Thank You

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

This was a version bump only for gui-shared to align it with other projects, there were no code changes.

# 2.0.0 (2026-10-13)

### 🚀 Features

- ⚠️  **gui-components:** require SanitizedHtml from the markdown parser ([#422](https://github.com/golemui/golemui/pull/422))
- ⚠️  **gui-components:** Make @golemui/gui-components a standalone project ([#406](https://github.com/golemui/golemui/pull/406))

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
- Raúl Jiménez @Elecash
- Raúl Jiménez @Elecash

## 2.0.0-rc.5 (2026-10-13)

This was a version bump only for gui-shared to align it with other projects, there were no code changes.

## 2.0.0-rc.4 (2026-10-11)

This was a version bump only for gui-shared to align it with other projects, there were no code changes.

## 2.0.0-rc.3 (2026-10-11)

This was a version bump only for gui-shared to align it with other projects, there were no code changes.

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

This was a version bump only for gui-shared to align it with other projects, there were no code changes.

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

### ❤️ Thank You

- Mud Scientist @mudscientist

## 1.6.0-rc.1 (2026-10-02)

This was a version bump only for gui-shared to align it with other projects, there were no code changes.

## 1.6.0-rc.0 (2026-10-02)

### 🚀 Features

- **schemas:** convert a JSON Schema into a form definition ([#402](https://github.com/golemui/golemui/pull/402))

### ❤️ Thank You

- Mud Scientist @mudscientist

## 1.5.1 (2026-09-23)

This was a version bump only for gui-shared to align it with other projects, there were no code changes.

## 1.5.1-rc.0 (2026-09-23)

This was a version bump only for gui-shared to align it with other projects, there were no code changes.

## 1.5.0 (2026-09-14)

### 🚀 Features

- **gui-components:** surface upload errors via validation injection and icon retry button ([#357](https://github.com/golemui/golemui/pull/357))
- **gui-components:** add file upload widgets ([#332](https://github.com/golemui/golemui/pull/332))

### 🩹 Fixes

- **gui-components:** add interrupted message and reconcile file upload queue ([#359](https://github.com/golemui/golemui/pull/359))

### ❤️ Thank You

- Raúl Jiménez @Elecash

## 1.5.0-rc.2 (2026-09-14)

This was a version bump only for gui-shared to align it with other projects, there were no code changes.

## 1.5.0-rc.1 (2026-09-07)

### 🚀 Features

- **gui-components:** surface upload errors via validation injection and icon retry button ([#357](https://github.com/golemui/golemui/pull/357))

### 🩹 Fixes

- **gui-components:** add interrupted message and reconcile file upload queue ([#359](https://github.com/golemui/golemui/pull/359))

### ❤️ Thank You

- Raúl Jiménez @Elecash

## 1.5.0-rc.0 (2026-09-04)

### 🚀 Features

- **gui-components:** add file upload widgets ([#332](https://github.com/golemui/golemui/pull/332))

### ❤️ Thank You

- Raúl Jiménez @Elecash

## 1.4.0 (2026-08-26)

### 🚀 Features

- **angular:** read the store through one widgetViewModel$ subscription per widget ([#296](https://github.com/golemui/golemui/pull/296))
- **gui-components:** in-place pill editing for range inputs ([#291](https://github.com/golemui/golemui/pull/291))
- **gui-components:** add MultiList and MultiDropdown ([#284](https://github.com/golemui/golemui/pull/284))

### 🩹 Fixes

- make tabs and accordion DOM ids unique and keep their aria pairs correct ([#310](https://github.com/golemui/golemui/pull/310))

### ❤️ Thank You

- Mud Scientist @mudscientist
- Raúl Jiménez @Elecash

## 1.4.0-rc.0 (2026-08-26)

### 🚀 Features

- **angular:** read the store through one widgetViewModel$ subscription per widget ([#296](https://github.com/golemui/golemui/pull/296))
- **gui-components:** in-place pill editing for range inputs ([#291](https://github.com/golemui/golemui/pull/291))
- **gui-components:** add MultiList and MultiDropdown ([#284](https://github.com/golemui/golemui/pull/284))

### 🩹 Fixes

- make tabs and accordion DOM ids unique and keep their aria pairs correct ([#310](https://github.com/golemui/golemui/pull/310))

### ❤️ Thank You

- Mud Scientist @mudscientist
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

- **gui-components:** Set default min year to 1900 instead of 1000 ([#277](https://github.com/golemui/golemui/pull/277))
- date time intermediate states and commit on blur ([#265](https://github.com/golemui/golemui/pull/265))

### ❤️ Thank You

- Raúl Jiménez @Elecash

## 1.2.1-rc.0 (2026-08-11)

### 🩹 Fixes

- **gui-components:** Set default min year to 1900 instead of 1000 ([#277](https://github.com/golemui/golemui/pull/277))
- date time intermediate states and commit on blur ([#265](https://github.com/golemui/golemui/pull/265))

### ❤️ Thank You

- Raúl Jiménez @Elecash

## 1.2.0 (2026-08-04)

### 🩹 Fixes

- **gui-shared:** restore the gui dependency typing on the DX types ([6068097d](https://github.com/golemui/golemui/commit/6068097d))
- **components:** use role toolbar in markdown editor and pass missing titles ([88488312](https://github.com/golemui/golemui/commit/88488312))
- **components:** announce calendar month changes and label the year selector ([eca6ad26](https://github.com/golemui/golemui/commit/eca6ad26))
- **components:** accessible date/time pickers ([7e13a999](https://github.com/golemui/golemui/commit/7e13a999))
- **components:** expose segment aria-label props for date/time parts ([3e80ef30](https://github.com/golemui/golemui/commit/3e80ef30))

### ❤️ Thank You

- Mud Scientist @mudscientist
- Raúl Jiménez @Elecash

## 1.1.1-rc.3 (2026-08-04)

This was a version bump only for gui-shared to align it with other projects, there were no code changes.

## 1.1.1-rc.2 (2026-08-03)

### 🩹 Fixes

- **gui-shared:** restore the gui dependency typing on the DX types ([6068097d](https://github.com/golemui/golemui/commit/6068097d))

### ❤️ Thank You

- Mud Scientist @mudscientist

## 1.1.1-rc.1 (2026-08-02)

This was a version bump only for gui-shared to align it with other projects, there were no code changes.

## 1.1.1-rc.0 (2026-08-01)

### 🩹 Fixes

- **components:** use role toolbar in markdown editor and pass missing titles ([88488312](https://github.com/golemui/golemui/commit/88488312))
- **components:** announce calendar month changes and label the year selector ([eca6ad26](https://github.com/golemui/golemui/commit/eca6ad26))
- **components:** accessible date/time pickers ([7e13a999](https://github.com/golemui/golemui/commit/7e13a999))
- **components:** expose segment aria-label props for date/time parts ([3e80ef30](https://github.com/golemui/golemui/commit/3e80ef30))

### ❤️ Thank You

- Raúl Jiménez @Elecash

## 1.1.0 (2026-07-21)

### 🚀 Features

- `$fn` host functions for reactive expressions ([#227](https://github.com/golemui/golemui/pull/227))
- range time and range date time inputs ([#225](https://github.com/golemui/golemui/pull/225))
- add time and date-time inputs and input error localizable messages ([#220](https://github.com/golemui/golemui/pull/220))
- add date time input ([#218](https://github.com/golemui/golemui/pull/218))
- add time input ([#217](https://github.com/golemui/golemui/pull/217))

### ❤️ Thank You

- Mud Scientist @mudscientist
- Raúl Jiménez @Elecash

## 1.0.3 (2026-07-02)

### 🩹 Fixes

- runtime functions were failing on init ([#216](https://github.com/golemui/golemui/pull/216))

### ❤️ Thank You

- Raúl Jiménez @Elecash

## 1.0.2 (2026-06-26)

This was a version bump only for gui-shared to align it with other projects, there were no code changes.

## 1.0.1 (2026-06-15)

This was a version bump only for gui-shared to align it with other projects, there were no code changes.

# 1.0.0 (2026-06-14)

### 🚀 Features

- surface form init errors instead of a silent blank form ([#184](https://github.com/golemui/golemui/pull/184))

### 🩹 Fixes

- **gui-shared:** make dx event handlers function-only ([#190](https://github.com/golemui/golemui/pull/190))
- added license field and copied license to all publishable packages ([#189](https://github.com/golemui/golemui/pull/189))
- **gui-shared:** add missing registered components ([#186](https://github.com/golemui/golemui/pull/186))
- **gui:** repeater + display render correctness ([#183](https://github.com/golemui/golemui/pull/183))
- ⚠️  Clean Public API ([#173](https://github.com/golemui/golemui/pull/173))

### ⚠️  Breaking Changes

- Clean Public API  ([#173](https://github.com/golemui/golemui/pull/173))
  Promoted dx functions, widget props and golemForm to internals API, import now from
  @golemui/gui-shared/internals

### ❤️ Thank You

- alberto-golem-ui
- Mud Scientist @mudscientist
- Raúl Jiménez @Elecash

## 1.0.0-rc.5 (2026-06-14)

This was a version bump only for gui-shared to align it with other projects, there were no code changes.

## 1.0.0-rc.4 (2026-06-14)

### 🚀 Features

- surface form init errors instead of a silent blank form ([#184](https://github.com/golemui/golemui/pull/184))

### 🩹 Fixes

- **gui-shared:** make dx event handlers function-only ([#190](https://github.com/golemui/golemui/pull/190))
- added license field and copied license to all publishable packages ([#189](https://github.com/golemui/golemui/pull/189))

### ❤️ Thank You

- alberto-golem-ui
- Mud Scientist @mudscientist
- Raúl Jiménez @Elecash

## 1.0.0-rc.3 (2026-06-13)

### 🩹 Fixes

- **gui-shared:** add missing registered components ([#186](https://github.com/golemui/golemui/pull/186))
- **gui:** repeater + display render correctness ([#183](https://github.com/golemui/golemui/pull/183))

### ❤️ Thank You

- alberto-golem-ui
- Mud Scientist @mudscientist
- Raúl Jiménez @Elecash

## 1.0.0-rc.2 (2026-06-10)

This was a version bump only for gui-shared to align it with other projects, there were no code changes.

## 1.0.0-rc.1 (2026-06-10)

This was a version bump only for gui-shared to align it with other projects, there were no code changes.

## 1.0.0-rc.0 (2026-06-09)

### 🩹 Fixes

- ⚠️  Clean Public API ([#173](https://github.com/golemui/golemui/pull/173))

### ⚠️  Breaking Changes

- Clean Public API  ([#173](https://github.com/golemui/golemui/pull/173))
  Promoted dx functions, widget props and golemForm to internals API, import now from
  @golemui/gui-shared/internals

### ❤️ Thank You

- Raúl Jiménez @Elecash

## 0.17.0 (2026-06-08)

This was a version bump only for gui-shared to align it with other projects, there were no code changes.

## 0.16.2 (2026-05-30)

This was a version bump only for gui-shared to align it with other projects, there were no code changes.

## 0.16.1 (2026-05-30)

This was a version bump only for gui-shared to align it with other projects, there were no code changes.

## 0.16.0 (2026-05-30)

### 🩹 Fixes

- **shared:** add markdown text shortcut ([#142](https://github.com/golemui/golemui/pull/142))

### ❤️ Thank You

- Raúl Jiménez @Elecash

## 0.15.1 (2026-05-27)

This was a version bump only for gui-shared to align it with other projects, there were no code changes.

## 0.15.0 (2026-05-26)

### 🚀 Features

- add mcp server ([#127](https://github.com/golemui/golemui/pull/127))
- **core:** add actionType: 'submit' to action widgets ([#120](https://github.com/golemui/golemui/pull/120))
- add tags widget ([#121](https://github.com/golemui/golemui/pull/121))

### 🩹 Fixes

- release from 0.0.0 ([#134](https://github.com/golemui/golemui/pull/134))

### ❤️ Thank You

- Mud Scientist
- mudscientist
- Raul Jimenez @Elecash
- Raúl Jiménez @Elecash

## 0.14.0 (2026-05-21)

This was a version bump only for gui-shared to align it with other projects, there were no code changes.

## 0.13.3 (2026-05-19)

### 🩹 Fixes

- first install issues ([#108](https://github.com/golemui/golemui/pull/108))

### ❤️ Thank You

- Raúl Jiménez @Elecash

## 0.13.2 (2026-05-19)

### 🩹 Fixes

- add missing files to npm packages ([#107](https://github.com/golemui/golemui/pull/107))

### ❤️ Thank You

- Raúl Jiménez @Elecash

## 0.13.1 (2026-05-18)

### 🩹 Fixes

- dx layer custom validators ([#95](https://github.com/golemui/golemui/pull/95))

### ❤️ Thank You

- Raúl Jiménez @Elecash

## 0.13.0 (2026-05-18)

### 🚀 Features

- **core,gui-shared:** introduce /internals subpath ([#90](https://github.com/golemui/golemui/pull/90))

### ❤️ Thank You

- mudscientist

## 0.12.2 (2026-05-16)

### 🩹 Fixes

- **schemas:** move archiveSchemas above releaseChangelog ([#89](https://github.com/golemui/golemui/pull/89))

### ❤️ Thank You

- mudscientist

## 0.12.1 (2026-05-16)

This was a version bump only for gui-shared to align it with other projects, there were no code changes.

## 0.12.0 (2026-05-16)

This was a version bump only for gui-shared to align it with other projects, there were no code changes