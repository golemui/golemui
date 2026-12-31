## 3.0.0-alpha.8 (2026-12-31)

This was a version bump only for schemas to align it with other projects, there were no code changes.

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

- ⚠️  **core:** check a value with the validators of all active states ([#724](https://github.com/golemui/golemui/pull/724))
- ⚠️  fail the convert command on a lost field and on a wrong flag ([#720](https://github.com/golemui/golemui/pull/720))
- **apps:** add the catalog of the widgets ([#695](https://github.com/golemui/golemui/pull/695))

### 🩹 Fixes

- resolve the types of the packages with the nodenext module resolution ([#703](https://github.com/golemui/golemui/pull/703))

### ⚠️  Breaking Changes

- **core:** check a value with the validators of all active states  ([#724](https://github.com/golemui/golemui/pull/724))
  when two active states set the same key of a widget, the state with more parts between `:` wins, and then the state that is declared later in `states`. Before, the state with the longer name won, and then the one that was declared first. So check each pair of states that can be active at the same time and set the same key, and declare the special state last. The validators of two active states that are not parent and child both check the value, so a value that passed one of them can now be invalid. A `{ when }` under `disabled.<state>` or `readonly.<state>` is now evaluated while the state is active, so an input that was enabled can now be disabled. The JSON Schema converter writes a state for each condition that constrains an input, so the names of its states can change.
- fail the convert command on a lost field and on a wrong flag  ([#720](https://github.com/golemui/golemui/pull/720))
  the `convert` command of `@golemui/schemas` fails on a lost field and on a wrong flag, and two types of a preset change.
  - `golemui-schemas convert` ends with exit code 1 and writes no form when a diagnostic is an `error`, for example for a field that no widget can edit. Set `skip: true` for such a field, correct a wrong schema, or pass `--fail-on none`.
  - `golemui-schemas` refuses an unknown flag, a flag with no value, a value for `--force` and an argument that the command does not read. Before, it ignored them.
  - `fromJsonSchema` with the gui preset gives the diagnostic `empty-object` the severity `error` for an object that declares no property. It was `warning`. A `$ref` that only points back to itself gives the error `unresolved-ref`, and not the warning `recursive-ref`.
  - The type `Preset` of `@golemui/schemas/json-schema` has no `group`, and the type `GroupOptions` is removed. Delete `group` from a preset. A rule that called it calls a function of the preset module.
  - The type `WidgetBuilder` returns `BuildResult`. Code that calls a builder checks for `null`, `undefined` and a list before it reads the widget.

### ❤️ Thank You

- Joan Llenas @joanllenas

## 3.0.0-alpha.5 (2026-12-15)

This was a version bump only for schemas to align it with other projects, there were no code changes.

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

### ⚠️  Breaking Changes

- **core:** accept a value that is exactly one {{ }} in the types, the JSON Schemas and the MCP validator  ([#681](https://github.com/golemui/golemui/pull/681))
  the type of the `validator` field of an input is `` `{{${string}}}` | V ``, where it was `string | V`. A text that is not exactly one `{{ }}` never gave a validator, and it does not compile now: `validator: 'required'`. Code that passes a variable of type `string` as the validator casts it: ``validator: rules as `{{${string}}}` ``. A widget set whose validator type includes `string` is not affected, and neither is a `formDef` that is a plain object.

### ❤️ Thank You

- Joan Llenas @joanllenas

## 3.0.0-alpha.2 (2026-11-30)

### 🚀 Features

- ⚠️  require a unique uid in the whole form definition ([#644](https://github.com/golemui/golemui/pull/644))

### ⚠️  Breaking Changes

- require a unique uid in the whole form definition  ([#644](https://github.com/golemui/golemui/pull/644))

### ❤️ Thank You

- Joan Llenas

## 3.0.0-alpha.1 (2026-11-23)

This was a version bump only for schemas to align it with other projects, there were no code changes.

## 3.0.0-alpha.0 (2026-11-22)

This was a version bump only for schemas to align it with other projects, there were no code changes.

## 2.3.0 (2026-11-17)

This was a version bump only for schemas to align it with other projects, there were no code changes.

## 2.3.0-rc.0 (2026-11-17)

This was a version bump only for schemas to align it with other projects, there were no code changes.

## 2.2.1 (2026-11-16)

This was a version bump only for schemas to align it with other projects, there were no code changes.

## 2.2.1-rc.0 (2026-11-16)

This was a version bump only for schemas to align it with other projects, there were no code changes.

## 2.2.0 (2026-11-13)

This was a version bump only for schemas to align it with other projects, there were no code changes.

## 2.2.0-rc.2 (2026-11-13)

This was a version bump only for schemas to align it with other projects, there were no code changes.

## 2.2.0-rc.1 (2026-11-12)

This was a version bump only for schemas to align it with other projects, there were no code changes.

## 2.2.0-rc.0 (2026-11-12)

This was a version bump only for schemas to align it with other projects, there were no code changes.

## 2.1.2 (2026-11-10)

This was a version bump only for schemas to align it with other projects, there were no code changes.

## 2.1.2-rc.0 (2026-11-09)

This was a version bump only for schemas to align it with other projects, there were no code changes.

## 2.1.1 (2026-11-04)

This was a version bump only for schemas to align it with other projects, there were no code changes.

## 2.1.1-rc.0 (2026-11-03)

This was a version bump only for schemas to align it with other projects, there were no code changes.

## 2.1.0 (2026-10-30)

This was a version bump only for schemas to align it with other projects, there were no code changes.

## 2.1.0-rc.3 (2026-10-30)

This was a version bump only for schemas to align it with other projects, there were no code changes.

## 2.1.0-rc.2 (2026-10-29)

This was a version bump only for schemas to align it with other projects, there were no code changes.

## 2.1.0-rc.1 (2026-10-23)

This was a version bump only for schemas to align it with other projects, there were no code changes.

## 2.1.0-rc.0 (2026-10-15)

This was a version bump only for schemas to align it with other projects, there were no code changes.

# 2.0.0 (2026-10-13)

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

## 2.0.0-rc.5 (2026-10-13)

This was a version bump only for schemas to align it with other projects, there were no code changes.

## 2.0.0-rc.4 (2026-10-11)

This was a version bump only for schemas to align it with other projects, there were no code changes.

## 2.0.0-rc.3 (2026-10-11)

This was a version bump only for schemas to align it with other projects, there were no code changes.

## 2.0.0-rc.2 (2026-10-10)

This was a version bump only for schemas to align it with other projects, there were no code changes.

## 2.0.0-rc.1 (2026-10-09)

This was a version bump only for schemas to align it with other projects, there were no code changes.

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

This was a version bump only for schemas to align it with other projects, there were no code changes.

## 1.6.0-rc.0 (2026-10-02)

### 🚀 Features

- **schemas:** convert a JSON Schema into a form definition ([#402](https://github.com/golemui/golemui/pull/402))

### ❤️ Thank You

- Mud Scientist @mudscientist

## 1.5.1 (2026-09-23)

This was a version bump only for schemas to align it with other projects, there were no code changes.

## 1.5.1-rc.0 (2026-09-23)

This was a version bump only for schemas to align it with other projects, there were no code changes.

## 1.5.0 (2026-09-14)

This was a version bump only for schemas to align it with other projects, there were no code changes.

## 1.5.0-rc.2 (2026-09-14)

This was a version bump only for schemas to align it with other projects, there were no code changes.

## 1.5.0-rc.1 (2026-09-07)

This was a version bump only for schemas to align it with other projects, there were no code changes.

## 1.5.0-rc.0 (2026-09-04)

This was a version bump only for schemas to align it with other projects, there were no code changes.

## 1.4.0 (2026-08-26)

This was a version bump only for schemas to align it with other projects, there were no code changes.

## 1.4.0-rc.0 (2026-08-26)

This was a version bump only for schemas to align it with other projects, there were no code changes.

## 1.3.0 (2026-08-16)

### 🚀 Features

- **schemas:** layer the published JSON schemas into a core and a gui tree ([#281](https://github.com/golemui/golemui/pull/281))

### 🩹 Fixes

- **schemas:** implementation-neutral size wording and init starter-example note ([#283](https://github.com/golemui/golemui/pull/283))

### ❤️ Thank You

- Mud Scientist @mudscientist

## 1.3.0-rc.0 (2026-08-14)

### 🚀 Features

- **schemas:** layer the published JSON schemas into a core and a gui tree ([#281](https://github.com/golemui/golemui/pull/281))

### ❤️ Thank You

- Mud Scientist @mudscientist