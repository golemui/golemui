## 3.0.0-alpha.8 (2026-12-31)

### 🚀 Features

- **gui-react:** show a complete app with GuiApp ([#769](https://github.com/golemui/golemui/pull/769))

### ❤️ Thank You

- Raúl Jiménez @Elecash

## 3.0.0-alpha.7 (2026-12-30)

### 🩹 Fixes

- **core,vue,gui-components,gui-shared,gui-lit,gui-react,gui-vue,gui-angular:** show the label of a dropdown value and the part with a wrong input ([#763](https://github.com/golemui/golemui/pull/763))
- **gui-components,gui-lit,gui-react,gui-vue,gui-angular:** correct picked option values and the blur of range inputs ([#760](https://github.com/golemui/golemui/pull/760))

### ❤️ Thank You

- Joan Llenas @joanllenas

## 3.0.0-alpha.6 (2026-12-24)

### 🚀 Features

- show a started form store in the form components ([#731](https://github.com/golemui/golemui/pull/731))
- send click when the user picks a row of the table widget ([#728](https://github.com/golemui/golemui/pull/728))
- ⚠️  install one package for a framework and import one stylesheet ([#726](https://github.com/golemui/golemui/pull/726))
- ⚠️  **core:** key $errors by the whole path of an input and add the injected issues ([#721](https://github.com/golemui/golemui/pull/721))
- ⚠️  type the validator and the filter text of a custom input widget ([#719](https://github.com/golemui/golemui/pull/719))
- ⚠️  one API for a custom widget in React, Vue, Lit and Angular ([#717](https://github.com/golemui/golemui/pull/717))
- render as a div the root of a form without a submit button ([#696](https://github.com/golemui/golemui/pull/696))
- add the chart widget ([#694](https://github.com/golemui/golemui/pull/694))
- add the card component and widget ([#693](https://github.com/golemui/golemui/pull/693))
- ⚠️  add gui-link and the link widget ([#692](https://github.com/golemui/golemui/pull/692))

### 🩹 Fixes

- resolve the types of the packages with the nodenext module resolution ([#703](https://github.com/golemui/golemui/pull/703))
- **gui-components:** pending issues ([#698](https://github.com/golemui/golemui/pull/698))

### ⚠️  Breaking Changes

- install one package for a framework and import one stylesheet  ([#726](https://github.com/golemui/golemui/pull/726))
  some packages are peers now, so an app that installs with Yarn or without automatic peers must name them.
  - `@golemui/gui-shared` has the peers `@golemui/core`, `@golemui/gui-components` and `@golemui/gui-validators`, and `@golemui/apps` has the peer `@golemui/core`. npm and pnpm install them. With Yarn, use the install line in the README of the framework package.
  - All `@golemui` packages of an app must have the same version. npm stops the install when `@golemui/core` has another version, and pnpm and Yarn print a warning.
  - `@lit/react` is a peer of `@golemui/gui-react` and an optional peer of `@golemui/gui-components`. An app that imports `@golemui/gui-components/react` without `@golemui/gui-react` adds it: `npm install @lit/react`.
  - `@golemui/apps` is an optional peer of `@golemui/gui-shared`. A TypeScript app that imports `guiCatalog` from `@golemui/gui-shared/catalog` and does not install `@golemui/apps` loses the type of this constant, so it adds the package: `npm install @golemui/apps`.
  - An app that imports `@lit/react`, `lit-html` or `@standard-schema/spec` in its own code adds that package to its own dependencies.
- **core:** key $errors by the whole path of an input and add the injected issues  ([#721](https://github.com/golemui/golemui/pull/721))
  `$errors` has one key for each visible input with a message, its whole path. A read from part to part, such as `$errors.address?.street` or `$errors.users?.[0]?.name`, finds no message: write `$errors['address.street']`, `$errors['users.0.name']`, or `$errors['users.' + $index + '.name']` in a row. The `strict` policy rejects such a read, and `warn` prints a warning in dev mode. A host function that gets `$errors` gets the flat object. `$errors` and `$formIsInvalid` also have the issues that the app or a widget injects, so a submit button with `disabled: { when: '$formIsInvalid' }` stays disabled until the app removes its issue with `issues: null`: remove it when the user changes the input, because a disabled button sends no click event.
- type the validator and the filter text of a custom input widget  ([#719](https://github.com/golemui/golemui/pull/719))
- one API for a custom widget in React, Vue, Lit and Angular  ([#717](https://github.com/golemui/golemui/pull/717))
- add gui-link and the link widget  ([#692](https://github.com/golemui/golemui/pull/692))

### ❤️ Thank You

- Joan Llenas @joanllenas
- Raúl Jiménez @Elecash

## 3.0.0-alpha.5 (2026-12-15)

This was a version bump only for gui-react to align it with other projects, there were no code changes.

## 3.0.0-alpha.4 (2026-12-14)

### 🚀 Features

- ⚠️  show a fallback for a widget with an error, and send the widgetErrors event ([#685](https://github.com/golemui/golemui/pull/685))

### ⚠️  Breaking Changes

- show a fallback for a widget with an error, and send the widgetErrors event  ([#685](https://github.com/golemui/golemui/pull/685))
  a widget with an error and no computed values now shows a fallback in its place, in React, Vue, Lit and Angular: `<div class="gui-widget-error" role="alert">` with the text `Component <type>[<uid>] failed with: <message>`. Before, React and Vue rendered the widget without values, and Lit and Angular rendered it with the values of its definition, for example a `{{ }}` text as it is written. A layout or a repeater in that state shows one fallback and none of its children or rows. The React prop `widgetErrorFallback` is now also called for such a widget, with an `Error` whose `cause` is the `WidgetError`. A fallback that expected only a component that threw while it rendered can read `error.cause` to see which of the two cases it is. A widget type whose load failed (code 30) now loads again one time when the form health goes back to `ok`. Before, React, Vue and Angular showed nothing for that widget after the health went back to `ok`, until a new config or a change of the type, uid or path of the widget. In Lit, `<gui-widget>` now stays in the DOM as the parent of the element of a widget also when its component was not preloaded, as it was already with a preloaded component. A CSS selector that expects that element as a direct child of a layout element no longer matches it.

### ❤️ Thank You

- Joan Llenas @joanllenas

## 3.0.0-alpha.3 (2026-12-08)

### 🚀 Features

- **gui-mcp:** warn about a custom widget type without a hyphen, and name the closest built-in type ([#669](https://github.com/golemui/golemui/pull/669))
- ⚠️  **react:** replace the definition of a form with the method replaceDefinition ([#663](https://github.com/golemui/golemui/pull/663))

### ⚠️  Breaking Changes

- **react:** replace the definition of a form with the method replaceDefinition  ([#663](https://github.com/golemui/golemui/pull/663))
  `WidgetRenderer` of `@golemui/react` is a memo component, so its type is a `MemoExoticComponent`. When a layout or a repeater renders, a child renders again only for a new `widget` object. A custom widget that reads a value that changes from the render of its parent, and not from its widget hook, does not render again when its parent renders.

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

This was a version bump only for gui-react to align it with other projects, there were no code changes.

## 2.3.0-rc.0 (2026-11-17)

This was a version bump only for gui-react to align it with other projects, there were no code changes.

## 2.2.1 (2026-11-16)

### 🩹 Fixes

- **react:** give a call from a host effect after a new config to the new form ([#594](https://github.com/golemui/golemui/pull/594))
- keep the keyboard focus in a repeater when the host removes its row ([#589](https://github.com/golemui/golemui/pull/589))

### ❤️ Thank You

- Joan Llenas

## 2.2.1-rc.0 (2026-11-16)

### 🩹 Fixes

- **react:** give a call from a host effect after a new config to the new form ([#594](https://github.com/golemui/golemui/pull/594))
- keep the keyboard focus in a repeater when the host removes its row ([#589](https://github.com/golemui/golemui/pull/589))

### ❤️ Thank You

- Joan Llenas

## 2.2.0 (2026-11-13)

### 🚀 Features

- **gui-components:** add badge, progress, spinner, checkbox group and rating ([#577](https://github.com/golemui/golemui/pull/577))
- the repeater respects readonly and disabled ([#576](https://github.com/golemui/golemui/pull/576))
- **gui-components:** add setHealth method ([#573](https://github.com/golemui/golemui/pull/573))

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

### 🚀 Features

- **gui-components:** add setHealth method ([#573](https://github.com/golemui/golemui/pull/573))

### ❤️ Thank You

- Raúl Jiménez @Elecash

## 2.1.2 (2026-11-10)

### 🩹 Fixes

- duplicated ids ([#563](https://github.com/golemui/golemui/pull/563))

### 🔥 Performance

- **gui-mcp:** split the form validator into lazy-loaded modules ([#572](https://github.com/golemui/golemui/pull/572))

### ❤️ Thank You

- Raúl Jiménez @Elecash

## 2.1.2-rc.0 (2026-11-09)

### 🩹 Fixes

- duplicated ids ([#563](https://github.com/golemui/golemui/pull/563))

### 🔥 Performance

- **gui-mcp:** split the form validator into lazy-loaded modules ([#572](https://github.com/golemui/golemui/pull/572))

### ❤️ Thank You

- Raúl Jiménez @Elecash

## 2.1.1 (2026-11-04)

### 🩹 Fixes

- keep the state of a repeater row when another row is removed ([#562](https://github.com/golemui/golemui/pull/562))
- **gui-angular,gui-react,gui-lit:** dropdown issues ([#549](https://github.com/golemui/golemui/pull/549))
- add resolveItemRenderer to fall back to the default renderer for an unknown name ([b74e0e6a](https://github.com/golemui/golemui/commit/b74e0e6a))
- deprecate limits to input fields ([dfc7ad74](https://github.com/golemui/golemui/commit/dfc7ad74))

### ❤️ Thank You

- Mud Scientist @mudscientist
- Raúl Jiménez @Elecash
- Raúl Jiménez @Elecash

## 2.1.1-rc.0 (2026-11-03)

### 🩹 Fixes

- keep the state of a repeater row when another row is removed ([#562](https://github.com/golemui/golemui/pull/562))
- **gui-angular,gui-react,gui-lit:** dropdown issues ([#549](https://github.com/golemui/golemui/pull/549))
- add resolveItemRenderer to fall back to the default renderer for an unknown name ([b74e0e6a](https://github.com/golemui/golemui/commit/b74e0e6a))
- deprecate limits to input fields ([dfc7ad74](https://github.com/golemui/golemui/commit/dfc7ad74))

### ❤️ Thank You

- Mud Scientist @mudscientist
- Raúl Jiménez @Elecash
- Raúl Jiménez @Elecash

## 2.1.0 (2026-10-30)

### 🚀 Features

- add OTP widget and exactLength validator ([#467](https://github.com/golemui/golemui/pull/467))
- add slider and range slider widgets ([#464](https://github.com/golemui/golemui/pull/464))
- **gui-components:** add toast and radiogroup segmented appearence ([#462](https://github.com/golemui/golemui/pull/462))
- add the menu action widget ([#460](https://github.com/golemui/golemui/pull/460))
- **gui-angular,gui-components,gui-lit,gui-react,gui-vue:** use floating panels in framework dropdowns ([7b84f0b2](https://github.com/golemui/golemui/commit/7b84f0b2))

### 🩹 Fixes

- **gui-components:** add missing aria label and remove dead css ([#490](https://github.com/golemui/golemui/pull/490))
- **react:** keep the form mounted on a health error, and type widgetErrorFallback on GuiForm ([#485](https://github.com/golemui/golemui/pull/485))
- **core:** translate nested string properties in objects and arrays ([#458](https://github.com/golemui/golemui/pull/458))
- **gui-components:** avoid open pickers on focus ([f8095b45](https://github.com/golemui/golemui/commit/f8095b45))
- **gui-react:** fix tabs and alert hydration issues ([#441](https://github.com/golemui/golemui/pull/441))

### ❤️ Thank You

- Mud Scientist @mudscientist
- Raúl Jiménez @Elecash
- Raúl Jiménez @Elecash

## 2.1.0-rc.3 (2026-10-30)

This was a version bump only for gui-react to align it with other projects, there were no code changes.

## 2.1.0-rc.2 (2026-10-29)

### 🩹 Fixes

- **gui-components:** add missing aria label and remove dead css ([#490](https://github.com/golemui/golemui/pull/490))
- **react:** keep the form mounted on a health error, and type widgetErrorFallback on GuiForm ([#485](https://github.com/golemui/golemui/pull/485))

### ❤️ Thank You

- Mud Scientist @mudscientist
- Raúl Jiménez @Elecash

## 2.1.0-rc.1 (2026-10-23)

### 🚀 Features

- add OTP widget and exactLength validator ([#467](https://github.com/golemui/golemui/pull/467))
- add slider and range slider widgets ([#464](https://github.com/golemui/golemui/pull/464))
- **gui-components:** add toast and radiogroup segmented appearence ([#462](https://github.com/golemui/golemui/pull/462))
- add the menu action widget ([#460](https://github.com/golemui/golemui/pull/460))
- **gui-angular,gui-components,gui-lit,gui-react,gui-vue:** use floating panels in framework dropdowns ([7b84f0b2](https://github.com/golemui/golemui/commit/7b84f0b2))

### 🩹 Fixes

- **core:** translate nested string properties in objects and arrays ([#458](https://github.com/golemui/golemui/pull/458))
- **gui-components:** avoid open pickers on focus ([f8095b45](https://github.com/golemui/golemui/commit/f8095b45))

### ❤️ Thank You

- Mud Scientist @mudscientist
- Raúl Jiménez @Elecash
- Raúl Jiménez @Elecash

## 2.1.0-rc.0 (2026-10-15)

### 🩹 Fixes

- **gui-react:** fix tabs and alert hydration issues ([#441](https://github.com/golemui/golemui/pull/441))

### ❤️ Thank You

- Raúl Jiménez @Elecash

# 2.0.0 (2026-10-13)

### 🚀 Features

- **gui-components:** simplify list api ([#421](https://github.com/golemui/golemui/pull/421))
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

This was a version bump only for gui-react to align it with other projects, there were no code changes.

## 2.0.0-rc.4 (2026-10-11)

This was a version bump only for gui-react to align it with other projects, there were no code changes.

## 2.0.0-rc.3 (2026-10-11)

This was a version bump only for gui-react to align it with other projects, there were no code changes.

## 2.0.0-rc.2 (2026-10-10)

This was a version bump only for gui-react to align it with other projects, there were no code changes.

## 2.0.0-rc.1 (2026-10-09)

### 🚀 Features

- **gui-components:** simplify list api ([#421](https://github.com/golemui/golemui/pull/421))

### ❤️ Thank You

- Raúl Jiménez @Elecash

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

This was a version bump only for gui-react to align it with other projects, there were no code changes.

## 1.6.0-rc.1 (2026-10-02)

This was a version bump only for gui-react to align it with other projects, there were no code changes.

## 1.6.0-rc.0 (2026-10-02)

This was a version bump only for gui-react to align it with other projects, there were no code changes.

## 1.5.1 (2026-09-23)

### 🩹 Fixes

- **gui-react,react:** run @nx/dependency-checks on the React packages ([40e23566](https://github.com/golemui/golemui/commit/40e23566))

### ❤️ Thank You

- Raúl Jiménez @Elecash

## 1.5.1-rc.0 (2026-09-23)

### 🩹 Fixes

- **gui-react,react:** run @nx/dependency-checks on the React packages ([40e23566](https://github.com/golemui/golemui/commit/40e23566))

### ❤️ Thank You

- Raúl Jiménez @Elecash

## 1.5.0 (2026-09-14)

### 🚀 Features

- **gui-components:** surface upload errors via validation injection and icon retry button ([#357](https://github.com/golemui/golemui/pull/357))
- **vue:** nuxt support ([#335](https://github.com/golemui/golemui/pull/335))
- **gui-components:** add file upload widgets ([#332](https://github.com/golemui/golemui/pull/332))
- **lit,gui-lit,gui-components:** support server-side rendering of forms ([#334](https://github.com/golemui/golemui/pull/334))
- **gui-react:** support server-side rendering and hydration ([0ea08cde](https://github.com/golemui/golemui/commit/0ea08cde))

### 🩹 Fixes

- **gui-react, gui-lit:** stop bundling the validators package into the builds ([#373](https://github.com/golemui/golemui/pull/373))
- **gui-components:** add interrupted message and reconcile file upload queue ([#359](https://github.com/golemui/golemui/pull/359))

### ❤️ Thank You

- Mud Scientist @mudscientist
- Raúl Jiménez @Elecash

## 1.5.0-rc.2 (2026-09-14)

### 🩹 Fixes

- **gui-react, gui-lit:** stop bundling the validators package into the builds ([#373](https://github.com/golemui/golemui/pull/373))

### ❤️ Thank You

- Mud Scientist @mudscientist

## 1.5.0-rc.1 (2026-09-07)

### 🚀 Features

- **gui-components:** surface upload errors via validation injection and icon retry button ([#357](https://github.com/golemui/golemui/pull/357))

### 🩹 Fixes

- **gui-components:** add interrupted message and reconcile file upload queue ([#359](https://github.com/golemui/golemui/pull/359))

### ❤️ Thank You

- Raúl Jiménez @Elecash

## 1.5.0-rc.0 (2026-09-04)

### 🚀 Features

- **vue:** nuxt support ([#335](https://github.com/golemui/golemui/pull/335))
- **gui-components:** add file upload widgets ([#332](https://github.com/golemui/golemui/pull/332))
- **lit,gui-lit,gui-components:** support server-side rendering of forms ([#334](https://github.com/golemui/golemui/pull/334))
- **gui-react:** support server-side rendering and hydration ([0ea08cde](https://github.com/golemui/golemui/commit/0ea08cde))

### ❤️ Thank You

- Mud Scientist @mudscientist
- Raúl Jiménez @Elecash

## 1.4.0 (2026-08-26)

### 🚀 Features

- **react:** read the store through one widgetViewModel$ subscription per widget ([#300](https://github.com/golemui/golemui/pull/300))
- **gui-components:** in-place pill editing for range inputs ([#291](https://github.com/golemui/golemui/pull/291))
- **gui-components:** add MultiList and MultiDropdown ([#284](https://github.com/golemui/golemui/pull/284))

### 🩹 Fixes

- **gui-lit,gui-react,gui-vue:** Clear select errors on pick a valid option ([#326](https://github.com/golemui/golemui/pull/326))
- make tabs and accordion DOM ids unique and keep their aria pairs correct ([#310](https://github.com/golemui/golemui/pull/310))
- recreate the widget tree when the form reinitializes ([#307](https://github.com/golemui/golemui/pull/307))

### ❤️ Thank You

- Mud Scientist @mudscientist
- Raúl Jiménez @Elecash

## 1.4.0-rc.0 (2026-08-26)

### 🚀 Features

- **react:** read the store through one widgetViewModel$ subscription per widget ([#300](https://github.com/golemui/golemui/pull/300))
- **gui-components:** in-place pill editing for range inputs ([#291](https://github.com/golemui/golemui/pull/291))
- **gui-components:** add MultiList and MultiDropdown ([#284](https://github.com/golemui/golemui/pull/284))

### 🩹 Fixes

- **gui-lit,gui-react,gui-vue:** Clear select errors on pick a valid option ([#326](https://github.com/golemui/golemui/pull/326))
- make tabs and accordion DOM ids unique and keep their aria pairs correct ([#310](https://github.com/golemui/golemui/pull/310))
- recreate the widget tree when the form reinitializes ([#307](https://github.com/golemui/golemui/pull/307))

### ❤️ Thank You

- Mud Scientist @mudscientist
- Raúl Jiménez @Elecash

## 1.3.0 (2026-08-16)

### 🩹 Fixes

- **gui-components:** show errors inside pickers ([#282](https://github.com/golemui/golemui/pull/282))

### ❤️ Thank You

- Raúl Jiménez @Elecash

## 1.3.0-rc.0 (2026-08-14)

### 🩹 Fixes

- **gui-components:** show errors inside pickers ([#282](https://github.com/golemui/golemui/pull/282))

### ❤️ Thank You

- Raúl Jiménez @Elecash

## 1.2.1 (2026-08-11)

### 🩹 Fixes

- **gui-components:** consistent arrow key navigation in widgets with pills ([#280](https://github.com/golemui/golemui/pull/280))
- avoid double registration warnings via shared safeDefine ([#278](https://github.com/golemui/golemui/pull/278))
- date time intermediate states and commit on blur ([#265](https://github.com/golemui/golemui/pull/265))

### ❤️ Thank You

- Raúl Jiménez @Elecash

## 1.2.1-rc.0 (2026-08-11)

### 🩹 Fixes

- **gui-components:** consistent arrow key navigation in widgets with pills ([#280](https://github.com/golemui/golemui/pull/280))
- avoid double registration warnings via shared safeDefine ([#278](https://github.com/golemui/golemui/pull/278))
- date time intermediate states and commit on blur ([#265](https://github.com/golemui/golemui/pull/265))

### ❤️ Thank You

- Raúl Jiménez @Elecash

## 1.2.0 (2026-08-04)

### 🩹 Fixes

- make tabpanels focusable and drop redundant tabindex on native buttons ([fa08ed35](https://github.com/golemui/golemui/commit/fa08ed35))
- **components:** use role toolbar in markdown editor and pass missing titles ([88488312](https://github.com/golemui/golemui/commit/88488312))
- **components:** focusable, named password visibility toggle ([f87de7e2](https://github.com/golemui/golemui/commit/f87de7e2))
- **components:** announce calendar month changes and label the year selector ([eca6ad26](https://github.com/golemui/golemui/commit/eca6ad26))
- **components:** move aria to host in list component ([b1a6b368](https://github.com/golemui/golemui/commit/b1a6b368))
- **components:** accessible date/time pickers ([7e13a999](https://github.com/golemui/golemui/commit/7e13a999))
- **components:** expose segment aria-label props for date/time parts ([3e80ef30](https://github.com/golemui/golemui/commit/3e80ef30))
- **components:** expose aria-required and fix required attribute binding ([3c347517](https://github.com/golemui/golemui/commit/3c347517))

### ❤️ Thank You

- Raúl Jiménez @Elecash

## 1.1.1-rc.3 (2026-08-04)

This was a version bump only for gui-react to align it with other projects, there were no code changes.

## 1.1.1-rc.2 (2026-08-03)

This was a version bump only for gui-react to align it with other projects, there were no code changes.

## 1.1.1-rc.1 (2026-08-02)

This was a version bump only for gui-react to align it with other projects, there were no code changes.

## 1.1.1-rc.0 (2026-08-01)

### 🩹 Fixes

- make tabpanels focusable and drop redundant tabindex on native buttons ([fa08ed35](https://github.com/golemui/golemui/commit/fa08ed35))
- **components:** use role toolbar in markdown editor and pass missing titles ([88488312](https://github.com/golemui/golemui/commit/88488312))
- **components:** focusable, named password visibility toggle ([f87de7e2](https://github.com/golemui/golemui/commit/f87de7e2))
- **components:** announce calendar month changes and label the year selector ([eca6ad26](https://github.com/golemui/golemui/commit/eca6ad26))
- **components:** move aria to host in list component ([b1a6b368](https://github.com/golemui/golemui/commit/b1a6b368))
- **components:** accessible date/time pickers ([7e13a999](https://github.com/golemui/golemui/commit/7e13a999))
- **components:** expose segment aria-label props for date/time parts ([3e80ef30](https://github.com/golemui/golemui/commit/3e80ef30))
- **components:** expose aria-required and fix required attribute binding ([3c347517](https://github.com/golemui/golemui/commit/3c347517))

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

- firefox issues with date inputs, numeric inputs and dropdown ([#215](https://github.com/golemui/golemui/pull/215))

### ❤️ Thank You

- Mud Scientist @mudscientist
- Raúl Jiménez @Elecash

## 1.0.2 (2026-06-26)

This was a version bump only for gui-react to align it with other projects, there were no code changes.

## 1.0.1 (2026-06-15)

This was a version bump only for gui-react to align it with other projects, there were no code changes.

# 1.0.0 (2026-06-14)

### 🚀 Features

- surface form init errors instead of a silent blank form ([#184](https://github.com/golemui/golemui/pull/184))

### 🩹 Fixes

- **gui-react:** fix gui-react:build TS4033 errors during TypeScript declaration emit ([#191](https://github.com/golemui/golemui/pull/191))
- added license field and copied license to all publishable packages ([#189](https://github.com/golemui/golemui/pull/189))
- **react:** rename useDisplayWdiget to useDisplayWidget ([#182](https://github.com/golemui/golemui/pull/182))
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

### 🩹 Fixes

- **gui-react:** fix gui-react:build TS4033 errors during TypeScript declaration emit ([#191](https://github.com/golemui/golemui/pull/191))

### ❤️ Thank You

- Mud Scientist @mudscientist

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

### 🩹 Fixes

- **react:** rename useDisplayWdiget to useDisplayWidget ([#182](https://github.com/golemui/golemui/pull/182))

### ❤️ Thank You

- Raúl Jiménez @Elecash

## 1.0.0-rc.2 (2026-06-10)

This was a version bump only for gui-react to align it with other projects, there were no code changes.

## 1.0.0-rc.1 (2026-06-10)

This was a version bump only for gui-react to align it with other projects, there were no code changes.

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

### 🚀 Features

- **core:** validation-aware submit buttons ([#167](https://github.com/golemui/golemui/pull/167))

### 🩹 Fixes

- minor UI fixes and design updates ([#168](https://github.com/golemui/golemui/pull/168))
- **core:** clear `data` after an input widget is removed ([#157](https://github.com/golemui/golemui/pull/157))
- **gui-react:** make the React adapter work on React 18 ([#154](https://github.com/golemui/golemui/pull/154))

### ❤️ Thank You

- alberto-golem-ui
- Mud Scientist @mudscientist
- Raúl Jiménez @Elecash

## 0.16.2 (2026-05-30)

This was a version bump only for gui-react to align it with other projects, there were no code changes.

## 0.16.1 (2026-05-30)

This was a version bump only for gui-react to align it with other projects, there were no code changes.

## 0.16.0 (2026-05-30)

This was a version bump only for gui-react to align it with other projects, there were no code changes.

## 0.15.1 (2026-05-27)

This was a version bump only for gui-react to align it with other projects, there were no code changes.

## 0.15.0 (2026-05-26)

### 🚀 Features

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

This was a version bump only for gui-react to align it with other projects, there were no code changes.

## 0.13.3 (2026-05-19)

This was a version bump only for gui-react to align it with other projects, there were no code changes.

## 0.13.2 (2026-05-19)

This was a version bump only for gui-react to align it with other projects, there were no code changes.

## 0.13.1 (2026-05-18)

### 🩹 Fixes

- dx layer custom validators ([#95](https://github.com/golemui/golemui/pull/95))

### ❤️ Thank You

- Raúl Jiménez @Elecash

## 0.13.0 (2026-05-18)

### 🚀 Features

- make web components tree-shakable ([#94](https://github.com/golemui/golemui/pull/94))
- **core,gui-shared:** introduce /internals subpath ([#90](https://github.com/golemui/golemui/pull/90))

### ❤️ Thank You

- mudscientist
- Raúl Jiménez @Elecash

## 0.12.2 (2026-05-16)

This was a version bump only for gui-react to align it with other projects, there were no code changes.

## 0.12.1 (2026-05-16)

This was a version bump only for gui-react to align it with other projects, there were no code changes.

## 0.12.0 (2026-05-16)

This was a version bump only for gui-react to align it with other projects, there were no code changes.