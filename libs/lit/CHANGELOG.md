## 3.0.0-alpha.8 (2026-12-31)

### 🚀 Features

- **gui-react:** show a complete app with GuiApp ([#769](https://github.com/golemui/golemui/pull/769))

### ❤️ Thank You

- Raúl Jiménez @Elecash

## 3.0.0-alpha.7 (2026-12-30)

### 🚀 Features

- **gui-lit:** show a complete app with <gui-app> ([#754](https://github.com/golemui/golemui/pull/754))

### ❤️ Thank You

- Joan Llenas @joanllenas

## 3.0.0-alpha.6 (2026-12-24)

### 🚀 Features

- **gui-lit:** show a page of an app with <gui-app> ([#735](https://github.com/golemui/golemui/pull/735))
- show a started form store in the form components ([#731](https://github.com/golemui/golemui/pull/731))
- ⚠️  **core:** send no submit event of a stopped form and limit a computation ([#730](https://github.com/golemui/golemui/pull/730))
- ⚠️  type the validator and the filter text of a custom input widget ([#719](https://github.com/golemui/golemui/pull/719))
- ⚠️  one API for a custom widget in React, Vue, Lit and Angular ([#717](https://github.com/golemui/golemui/pull/717))
- render as a div the root of a form without a submit button ([#696](https://github.com/golemui/golemui/pull/696))

### 🩹 Fixes

- resolve the types of the packages with the nodenext module resolution ([#703](https://github.com/golemui/golemui/pull/703))

### ⚠️  Breaking Changes

- **core:** send no submit event of a stopped form and limit a computation  ([#730](https://github.com/golemui/golemui/pull/730))
- type the validator and the filter text of a custom input widget  ([#719](https://github.com/golemui/golemui/pull/719))
- one API for a custom widget in React, Vue, Lit and Angular  ([#717](https://github.com/golemui/golemui/pull/717))

### ❤️ Thank You

- Joan Llenas @joanllenas
- Raúl Jiménez @Elecash

## 3.0.0-alpha.5 (2026-12-15)

This was a version bump only for lit to align it with other projects, there were no code changes.

## 3.0.0-alpha.4 (2026-12-14)

### 🚀 Features

- ⚠️  show a fallback for a widget with an error, and send the widgetErrors event ([#685](https://github.com/golemui/golemui/pull/685))
- ⚠️  **core:** give an expression error to its widget and keep the form health ok ([#684](https://github.com/golemui/golemui/pull/684))
- ⚠️  **core:** send a click event from a display widget ([#683](https://github.com/golemui/golemui/pull/683))

### ⚠️  Breaking Changes

- show a fallback for a widget with an error, and send the widgetErrors event  ([#685](https://github.com/golemui/golemui/pull/685))
  a widget with an error and no computed values now shows a fallback in its place, in React, Vue, Lit and Angular: `<div class="gui-widget-error" role="alert">` with the text `Component <type>[<uid>] failed with: <message>`. Before, React and Vue rendered the widget without values, and Lit and Angular rendered it with the values of its definition, for example a `{{ }}` text as it is written. A layout or a repeater in that state shows one fallback and none of its children or rows. The React prop `widgetErrorFallback` is now also called for such a widget, with an `Error` whose `cause` is the `WidgetError`. A fallback that expected only a component that threw while it rendered can read `error.cause` to see which of the two cases it is. A widget type whose load failed (code 30) now loads again one time when the form health goes back to `ok`. Before, React, Vue and Angular showed nothing for that widget after the health went back to `ok`, until a new config or a change of the type, uid or path of the widget. In Lit, `<gui-widget>` now stays in the DOM as the parent of the element of a widget also when its component was not preloaded, as it was already with a preloaded component. A CSS selector that expects that element as a direct child of a layout element no longer matches it.
- **core:** give an expression error to its widget and keep the form health ok  ([#684](https://github.com/golemui/golemui/pull/684))
  an expression of one widget that fails no longer sets the form health. Before, a `{{ }}`, a condition or a translation that threw gave `formHealth` an error with the code 11, 12, 40 or 50, the form kept the widgets of before, and a new definition of `replaceDefinition` waited. Now the form health stays `ok`, the other widgets are computed, the new definition is shown, and the widget has an error in `state.instances.errors` (selector `widgetErrors`). An app that showed an error from `formHealth` for these failures reads that report. A validator that throws no longer gives `formHealth` the code 60 and no longer stops the form until `setHealth({ status: 'ok' })`: its input gets an error with code 60 and the validation message `This field cannot be validated`, and the next validation runs the validator again. A translator that throws a value with a `code` that is a number, for example `code: 77`, gives that code to the error of its widget, and no longer stops the form until the app clears the health. `isFormValid` is `false` while an input has an error and no computed values, so the form sends no submit event then. The form health still gets the error of a `states` expression that the form rejects (code 50) and of a repeater row input with a path outside its row (code 11). Types: `WidgetViewModel` has the required key `widgetError`, and `State` has `validatorErrors` and `instances.errors`. A definition whose generated uid can coincide with a repeater row uid now gives health code 21 at initialization or replacement, even with no rows. Give either widget a unique written uid to restore submission.
- **core:** send a click event from a display widget  ([#683](https://github.com/golemui/golemui/pull/683))
  a value of `on` of a display widget that is not an object (such as `null` or a list), or a `click` that is not a text, gives form health code 22. Before, the form dropped `on` of a display with no error.

### ❤️ Thank You

- Joan Llenas @joanllenas

## 3.0.0-alpha.3 (2026-12-08)

### 🚀 Features

- ⚠️  **core:** keep the result of a value that is exactly one {{ }} ([#680](https://github.com/golemui/golemui/pull/680))
- **lit:** replace the definition of a form with the method replaceDefinition ([081737cf](https://github.com/golemui/golemui/commit/081737cf))
- **core:** read keys of meta as scope values with the config key metaScopeRoots ([#666](https://github.com/golemui/golemui/pull/666))

### ⚠️  Breaking Changes

- **core:** keep the result of a value that is exactly one {{ }}  ([#680](https://github.com/golemui/golemui/pull/680))
  the form keeps the result of a prop or a `validator` whose whole value is one `{{ }}`. It evaluates the expression again only when a value that the expression reads (`$form`, `$meta`, `$errors`, `$item` and so on) is another one, after each `setData` when the expression reads `$item`, after each language notification of the translator, when the widget is shown again, or when a new definition changes the widget. Before, it evaluated the expression at each computation of the widgets. So a host function that does not give the same result for the same arguments keeps its result: `"{{ $fn.now() }}"` gave a new time after each change of the form, and it now keeps the first time. Pass the value that changes as an argument, such as `"{{ $fn.minutesSince($form.startedAt, $meta.now) }}"` with a `setMeta` call that gives a new `now`, or write a text with other characters around the `{{ }}`, which is evaluated at each computation. An app that changes its data or its meta in place must call `setData` or `setMeta` after the change: before, the next computation of the form showed the change. The type `State` has the new fields `expressionScopeErrors`, `setDataCount` and `setLanguageCount`, so code that builds a `State` object by hand must add them.

### ❤️ Thank You

- Joan Llenas @joanllenas
- Raúl Jiménez @Elecash

## 3.0.0-alpha.2 (2026-11-30)

### 🚀 Features

- ⚠️  require Vue 3.5 and move the internal helpers out of the main entry of @golemui/core ([#639](https://github.com/golemui/golemui/pull/639))

### 🔥 Performance

- **core:** build the row widgets of a repeater only when its rows change ([#633](https://github.com/golemui/golemui/pull/633))

### ⚠️  Breaking Changes

- require Vue 3.5 and move the internal helpers out of the main entry of @golemui/core  ([#639](https://github.com/golemui/golemui/pull/639))
  two changes of the package surface.
  @golemui/core: filterTap, assertNoPropCollisions, cloneObject and shortUUID are internal helpers in @golemui/core/internals, which is not public API. makeRepeaterItemConfig is removed. Copy a helper into your code if you used it.
  @golemui/vue and @golemui/gui-vue need Vue 3.5 or later. The optional vue peer of @golemui/gui-components is ^3.5.0, which its generated Vue typings already needed.

### ❤️ Thank You

- Joan Llenas

## 3.0.0-alpha.1 (2026-11-23)

### 🚀 Features

- add getData to the form components ([#627](https://github.com/golemui/golemui/pull/627))

### ❤️ Thank You

- Joan Llenas
- Raúl Jiménez @Elecash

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

This was a version bump only for lit to align it with other projects, there were no code changes.

## 2.3.0-rc.0 (2026-11-17)

This was a version bump only for lit to align it with other projects, there were no code changes.

## 2.2.1 (2026-11-16)

### 🩹 Fixes

- **lit:** give a call right after a new config to the new form ([#593](https://github.com/golemui/golemui/pull/593))
- **lit,angular:** ignore a late call of a widget after a new config ([#591](https://github.com/golemui/golemui/pull/591))
- **angular:** apply an early setHealth call after the form has started ([#587](https://github.com/golemui/golemui/pull/587))
- **lit:** do not report ok before an error of the form start ([#580](https://github.com/golemui/golemui/pull/580))

### ❤️ Thank You

- Joan Llenas

## 2.2.1-rc.0 (2026-11-16)

### 🩹 Fixes

- **lit:** give a call right after a new config to the new form ([#593](https://github.com/golemui/golemui/pull/593))
- **lit,angular:** ignore a late call of a widget after a new config ([#591](https://github.com/golemui/golemui/pull/591))
- **angular:** apply an early setHealth call after the form has started ([#587](https://github.com/golemui/golemui/pull/587))
- **lit:** do not report ok before an error of the form start ([#580](https://github.com/golemui/golemui/pull/580))

### ❤️ Thank You

- Joan Llenas

## 2.2.0 (2026-11-13)

### 🚀 Features

- **gui-components:** add setHealth method ([#573](https://github.com/golemui/golemui/pull/573))

### ❤️ Thank You

- Raúl Jiménez @Elecash

## 2.2.0-rc.2 (2026-11-13)

This was a version bump only for lit to align it with other projects, there were no code changes.

## 2.2.0-rc.1 (2026-11-12)

This was a version bump only for lit to align it with other projects, there were no code changes.

## 2.2.0-rc.0 (2026-11-12)

### 🚀 Features

- **gui-components:** add setHealth method ([#573](https://github.com/golemui/golemui/pull/573))

### ❤️ Thank You

- Raúl Jiménez @Elecash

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

- keep the state of a repeater row when another row is removed ([#562](https://github.com/golemui/golemui/pull/562))
- **angular,lit:** keep setData calls made before the form starts ([#559](https://github.com/golemui/golemui/pull/559))
- add resolveItemRenderer to fall back to the default renderer for an unknown name ([b74e0e6a](https://github.com/golemui/golemui/commit/b74e0e6a))

### ❤️ Thank You

- Mud Scientist @mudscientist
- Raúl Jiménez @Elecash

## 2.1.1-rc.0 (2026-11-03)

### 🩹 Fixes

- keep the state of a repeater row when another row is removed ([#562](https://github.com/golemui/golemui/pull/562))
- **angular,lit:** keep setData calls made before the form starts ([#559](https://github.com/golemui/golemui/pull/559))
- add resolveItemRenderer to fall back to the default renderer for an unknown name ([b74e0e6a](https://github.com/golemui/golemui/commit/b74e0e6a))

### ❤️ Thank You

- Mud Scientist @mudscientist
- Raúl Jiménez @Elecash

## 2.1.0 (2026-10-30)

### 🚀 Features

- add the menu action widget ([#460](https://github.com/golemui/golemui/pull/460))

### 🩹 Fixes

- **lit:** keep a moved form in sync with its store and report widget load failures ([#484](https://github.com/golemui/golemui/pull/484))
- **core:** reject code execution paths in reactive expressions ([#466](https://github.com/golemui/golemui/pull/466))

### ❤️ Thank You

- Mud Scientist @mudscientist
- Raúl Jiménez @Elecash

## 2.1.0-rc.3 (2026-10-30)

This was a version bump only for lit to align it with other projects, there were no code changes.

## 2.1.0-rc.2 (2026-10-29)

### 🩹 Fixes

- **lit:** keep a moved form in sync with its store and report widget load failures ([#484](https://github.com/golemui/golemui/pull/484))

### ❤️ Thank You

- Mud Scientist @mudscientist

## 2.1.0-rc.1 (2026-10-23)

### 🚀 Features

- add the menu action widget ([#460](https://github.com/golemui/golemui/pull/460))

### 🩹 Fixes

- **core:** reject code execution paths in reactive expressions ([#466](https://github.com/golemui/golemui/pull/466))

### ❤️ Thank You

- Mud Scientist @mudscientist
- Raúl Jiménez @Elecash

## 2.1.0-rc.0 (2026-10-15)

This was a version bump only for lit to align it with other projects, there were no code changes.

# 2.0.0 (2026-10-13)

### 🚀 Features

- ⚠️  **gui-components:** Make @golemui/gui-components a standalone project ([#406](https://github.com/golemui/golemui/pull/406))

### 🩹 Fixes

- **gui-components:** darker colours, accessible lists and file uploads ([801c77d1](https://github.com/golemui/golemui/commit/801c77d1))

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

- Raúl Jiménez @Elecash
- Raúl Jiménez @Elecash

## 2.0.0-rc.5 (2026-10-13)

This was a version bump only for lit to align it with other projects, there were no code changes.

## 2.0.0-rc.4 (2026-10-11)

This was a version bump only for lit to align it with other projects, there were no code changes.

## 2.0.0-rc.3 (2026-10-11)

### 🩹 Fixes

- **gui-components:** darker colours, accessible lists and file uploads ([801c77d1](https://github.com/golemui/golemui/commit/801c77d1))

### ❤️ Thank You

- Raúl Jiménez @Elecash

## 2.0.0-rc.2 (2026-10-10)

This was a version bump only for lit to align it with other projects, there were no code changes.

## 2.0.0-rc.1 (2026-10-09)

This was a version bump only for lit to align it with other projects, there were no code changes.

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

This was a version bump only for lit to align it with other projects, there were no code changes.

## 1.6.0-rc.1 (2026-10-02)

This was a version bump only for lit to align it with other projects, there were no code changes.

## 1.6.0-rc.0 (2026-10-02)

This was a version bump only for lit to align it with other projects, there were no code changes.

## 1.5.1 (2026-09-23)

### 🩹 Fixes

- support strict CSP for client-side rendering ([#400](https://github.com/golemui/golemui/pull/400))

### ❤️ Thank You

- Raúl Jiménez @Elecash

## 1.5.1-rc.0 (2026-09-23)

### 🩹 Fixes

- support strict CSP for client-side rendering ([#400](https://github.com/golemui/golemui/pull/400))

### ❤️ Thank You

- Raúl Jiménez @Elecash

## 1.5.0 (2026-09-14)

### 🚀 Features

- **lit:** shim querySelector and export safeDefine for SSR ([#351](https://github.com/golemui/golemui/pull/351))
- **vue:** nuxt support ([#335](https://github.com/golemui/golemui/pull/335))
- **lit,gui-lit,gui-components:** support server-side rendering of forms ([#334](https://github.com/golemui/golemui/pull/334))
- **lit:** support the defer-hydration attribute in safeDefine ([55646c98](https://github.com/golemui/golemui/commit/55646c98))

### 🩹 Fixes

- **lit:** define the server query methods on the registered elements only ([#378](https://github.com/golemui/golemui/pull/378))
- **lit:** remove false-valued boolean attributes from the server markup ([#372](https://github.com/golemui/golemui/pull/372))
- **core:** deterministic function widget uids and default language ([#329](https://github.com/golemui/golemui/pull/329))

### ❤️ Thank You

- Mud Scientist @mudscientist
- Raúl Jiménez @Elecash

## 1.5.0-rc.2 (2026-09-14)

### 🩹 Fixes

- **lit:** define the server query methods on the registered elements only ([#378](https://github.com/golemui/golemui/pull/378))
- **lit:** remove false-valued boolean attributes from the server markup ([#372](https://github.com/golemui/golemui/pull/372))

### ❤️ Thank You

- Mud Scientist @mudscientist

## 1.5.0-rc.1 (2026-09-07)

This was a version bump only for lit to align it with other projects, there were no code changes.

## 1.5.0-rc.0 (2026-09-04)

### 🚀 Features

- **lit:** shim querySelector and export safeDefine for SSR ([#351](https://github.com/golemui/golemui/pull/351))
- **vue:** nuxt support ([#335](https://github.com/golemui/golemui/pull/335))
- **lit,gui-lit,gui-components:** support server-side rendering of forms ([#334](https://github.com/golemui/golemui/pull/334))
- **lit:** support the defer-hydration attribute in safeDefine ([55646c98](https://github.com/golemui/golemui/commit/55646c98))

### 🩹 Fixes

- **core:** deterministic function widget uids and default language ([#329](https://github.com/golemui/golemui/pull/329))

### ❤️ Thank You

- Mud Scientist @mudscientist
- Raúl Jiménez @Elecash

## 1.4.0 (2026-08-26)

### 🚀 Features

- **lit:** read the store through one widgetViewModel$ subscription per widget ([#302](https://github.com/golemui/golemui/pull/302))

### 🩹 Fixes

- recreate the widget tree when the form reinitializes ([#307](https://github.com/golemui/golemui/pull/307))

### ❤️ Thank You

- Mud Scientist @mudscientist

## 1.4.0-rc.0 (2026-08-26)

### 🚀 Features

- **lit:** read the store through one widgetViewModel$ subscription per widget ([#302](https://github.com/golemui/golemui/pull/302))

### 🩹 Fixes

- recreate the widget tree when the form reinitializes ([#307](https://github.com/golemui/golemui/pull/307))

### ❤️ Thank You

- Mud Scientist @mudscientist

## 1.3.0 (2026-08-16)

This was a version bump only for lit to align it with other projects, there were no code changes.

## 1.3.0-rc.0 (2026-08-14)

This was a version bump only for lit to align it with other projects, there were no code changes.

## 1.2.1 (2026-08-11)

### 🩹 Fixes

- avoid double registration warnings via shared safeDefine ([#278](https://github.com/golemui/golemui/pull/278))

### ❤️ Thank You

- Raúl Jiménez @Elecash

## 1.2.1-rc.0 (2026-08-11)

### 🩹 Fixes

- avoid double registration warnings via shared safeDefine ([#278](https://github.com/golemui/golemui/pull/278))

### ❤️ Thank You

- Raúl Jiménez @Elecash

## 1.2.0 (2026-08-04)

### 🚀 Features

- **lit:** add createFormComponent for building a form element class from a widget set ([b3f0a13c](https://github.com/golemui/golemui/commit/b3f0a13c))

### 🩹 Fixes

- **mcp:** correct lit and vanilla submit event names in DX grounding ([47cf777f](https://github.com/golemui/golemui/commit/47cf777f))
- **core:** make WithWidget and WidgetLoaders public-only ([#228](https://github.com/golemui/golemui/pull/228))

### ❤️ Thank You

- Mud Scientist @mudscientist
- Raúl Jiménez @Elecash

## 1.1.1-rc.3 (2026-08-04)

### 🚀 Features

- **lit:** add createFormComponent for building a form element class from a widget set ([b3f0a13c](https://github.com/golemui/golemui/commit/b3f0a13c))

### ❤️ Thank You

- Mud Scientist @mudscientist

## 1.1.1-rc.2 (2026-08-03)

This was a version bump only for lit to align it with other projects, there were no code changes.

## 1.1.1-rc.1 (2026-08-02)

This was a version bump only for lit to align it with other projects, there were no code changes.

## 1.1.1-rc.0 (2026-08-01)

### 🩹 Fixes

- **mcp:** correct lit and vanilla submit event names in DX grounding ([47cf777f](https://github.com/golemui/golemui/commit/47cf777f))
- **core:** make WithWidget and WidgetLoaders public-only ([#228](https://github.com/golemui/golemui/pull/228))

### ❤️ Thank You

- Mud Scientist @mudscientist
- Raúl Jiménez @Elecash

## 1.1.0 (2026-07-21)

### 🚀 Features

- `$fn` host functions for reactive expressions ([#227](https://github.com/golemui/golemui/pull/227))

### ❤️ Thank You

- Mud Scientist @mudscientist

## 1.0.3 (2026-07-02)

This was a version bump only for lit to align it with other projects, there were no code changes.

## 1.0.2 (2026-06-26)

This was a version bump only for lit to align it with other projects, there were no code changes.

## 1.0.1 (2026-06-15)

This was a version bump only for lit to align it with other projects, there were no code changes.

# 1.0.0 (2026-06-14)

### 🚀 Features

- surface form init errors instead of a silent blank form ([#184](https://github.com/golemui/golemui/pull/184))

### 🩹 Fixes

- added license field and copied license to all publishable packages ([#189](https://github.com/golemui/golemui/pull/189))

### ❤️ Thank You

- alberto-golem-ui
- Mud Scientist @mudscientist
- Raúl Jiménez @Elecash

## 1.0.0-rc.5 (2026-06-14)

This was a version bump only for lit to align it with other projects, there were no code changes.

## 1.0.0-rc.4 (2026-06-14)

### 🚀 Features

- surface form init errors instead of a silent blank form ([#184](https://github.com/golemui/golemui/pull/184))

### 🩹 Fixes

- added license field and copied license to all publishable packages ([#189](https://github.com/golemui/golemui/pull/189))

### ❤️ Thank You

- alberto-golem-ui
- Mud Scientist @mudscientist
- Raúl Jiménez @Elecash

## 1.0.0-rc.3 (2026-06-13)

This was a version bump only for lit to align it with other projects, there were no code changes.

## 1.0.0-rc.2 (2026-06-10)

This was a version bump only for lit to align it with other projects, there were no code changes.

## 1.0.0-rc.1 (2026-06-10)

This was a version bump only for lit to align it with other projects, there were no code changes.

## 1.0.0-rc.0 (2026-06-09)

This was a version bump only for lit to align it with other projects, there were no code changes.

## 0.17.0 (2026-06-08)

### 🚀 Features

- **core:** validation-aware submit buttons ([#167](https://github.com/golemui/golemui/pull/167))

### ❤️ Thank You

- Mud Scientist @mudscientist

## 0.16.2 (2026-05-30)

This was a version bump only for lit to align it with other projects, there were no code changes.

## 0.16.1 (2026-05-30)

This was a version bump only for lit to align it with other projects, there were no code changes.

## 0.16.0 (2026-05-30)

This was a version bump only for lit to align it with other projects, there were no code changes.

## 0.15.1 (2026-05-27)

This was a version bump only for lit to align it with other projects, there were no code changes.

## 0.15.0 (2026-05-26)

### 🚀 Features

- **core:** add actionType: 'submit' to action widgets ([#120](https://github.com/golemui/golemui/pull/120))

### 🩹 Fixes

- release from 0.0.0 ([#134](https://github.com/golemui/golemui/pull/134))

### ❤️ Thank You

- Mud Scientist
- mudscientist
- Raul Jimenez @Elecash
- Raúl Jiménez @Elecash

## 0.14.0 (2026-05-21)

This was a version bump only for lit to align it with other projects, there were no code changes.

## 0.13.3 (2026-05-19)

This was a version bump only for lit to align it with other projects, there were no code changes.

## 0.13.2 (2026-05-19)

This was a version bump only for lit to align it with other projects, there were no code changes.

## 0.13.1 (2026-05-18)

This was a version bump only for lit to align it with other projects, there were no code changes.

## 0.13.0 (2026-05-18)

### 🚀 Features

- **core,gui-shared:** introduce /internals subpath ([#90](https://github.com/golemui/golemui/pull/90))

### ❤️ Thank You

- mudscientist

## 0.12.2 (2026-05-16)

This was a version bump only for lit to align it with other projects, there were no code changes.

## 0.12.1 (2026-05-16)

This was a version bump only for lit to align it with other projects, there were no code changes.

## 0.12.0 (2026-05-16)

This was a version bump only for lit to align it with other projects, there were no code changes.