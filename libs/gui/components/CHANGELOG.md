## 3.0.0-alpha.8 (2026-12-31)

### 🩹 Fixes

- **apps,gui-validators,gui-shared:** correct a wrong pattern or format and the text of an integer ([#767](https://github.com/golemui/golemui/pull/767))

### ❤️ Thank You

- Joan Llenas @joanllenas
- Raúl Jiménez @Elecash

## 3.0.0-alpha.7 (2026-12-30)

### 🚀 Features

- ⚠️  **gui-validators:** use one rule for an input with no value ([#761](https://github.com/golemui/golemui/pull/761))
- **gui-lit:** show a complete app with <gui-app> ([#754](https://github.com/golemui/golemui/pull/754))

### 🩹 Fixes

- **core,vue,gui-components,gui-shared,gui-lit,gui-react,gui-vue,gui-angular:** show the label of a dropdown value and the part with a wrong input ([#763](https://github.com/golemui/golemui/pull/763))
- **gui-components,gui-lit,gui-react,gui-vue,gui-angular:** correct picked option values and the blur of range inputs ([#760](https://github.com/golemui/golemui/pull/760))
- **gui-components:** check the same text of a link address that the link gets ([#756](https://github.com/golemui/golemui/pull/756))

### ⚠️  Breaking Changes

- **gui-validators:** use one rule for an input with no value  ([#761](https://github.com/golemui/golemui/pull/761))
  an optional input accepts `null` and an empty text, and no other rule of its validator checks them. Add `required: true` where the form must refuse them, for example for a checkbox with `const: true`. A required input with no value shows `messages.required`, then `messages.invalid`, then "This field is required". An empty text in `messages` counts as no text. An input of one date or time with an incomplete entry stops the submit, also when it has no validator. The submitted data and the `custom` validators do not change.

### ❤️ Thank You

- Joan Llenas @joanllenas

## 3.0.0-alpha.6 (2026-12-24)

### 🚀 Features

- **apps:** keep secret and typed values inside a running app ([#740](https://github.com/golemui/golemui/pull/740))
- send click when the user picks a row of the table widget ([#728](https://github.com/golemui/golemui/pull/728))
- ⚠️  install one package for a framework and import one stylesheet ([#726](https://github.com/golemui/golemui/pull/726))
- send the picked row in the click event of the chart widget ([#725](https://github.com/golemui/golemui/pull/725))
- add the pie type to the chart widget ([#716](https://github.com/golemui/golemui/pull/716))
- add the chart widget ([#694](https://github.com/golemui/golemui/pull/694))
- add the card component and widget ([#693](https://github.com/golemui/golemui/pull/693))
- ⚠️  add gui-link and the link widget ([#692](https://github.com/golemui/golemui/pull/692))

### 🩹 Fixes

- keep the focus in the table when its rows change ([#729](https://github.com/golemui/golemui/pull/729))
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
- add gui-link and the link widget  ([#692](https://github.com/golemui/golemui/pull/692))

### ❤️ Thank You

- Joan Llenas @joanllenas
- Raúl Jiménez @Elecash

## 3.0.0-alpha.5 (2026-12-15)

This was a version bump only for gui-components to align it with other projects, there were no code changes.

## 3.0.0-alpha.4 (2026-12-14)

This was a version bump only for gui-components to align it with other projects, there were no code changes.

## 3.0.0-alpha.3 (2026-12-08)

This was a version bump only for gui-components to align it with other projects, there were no code changes.

## 3.0.0-alpha.2 (2026-11-30)

### 🚀 Features

- add tooltips ([#643](https://github.com/golemui/golemui/pull/643))
- add navigation widgets ([#642](https://github.com/golemui/golemui/pull/642))
- ⚠️  require Vue 3.5 and move the internal helpers out of the main entry of @golemui/core ([#639](https://github.com/golemui/golemui/pull/639))
- add new ui components and display widgets ([#637](https://github.com/golemui/golemui/pull/637))
- ⚠️  rename the menu action widget to menuButton ([#635](https://github.com/golemui/golemui/pull/635))
- **gui-components:** add range inputs ([#634](https://github.com/golemui/golemui/pull/634))

### ⚠️  Breaking Changes

- require Vue 3.5 and move the internal helpers out of the main entry of @golemui/core  ([#639](https://github.com/golemui/golemui/pull/639))
  two changes of the package surface.
  @golemui/core: filterTap, assertNoPropCollisions, cloneObject and shortUUID are internal helpers in @golemui/core/internals, which is not public API. makeRepeaterItemConfig is removed. Copy a helper into your code if you used it.
  @golemui/vue and @golemui/gui-vue need Vue 3.5 or later. The optional vue peer of @golemui/gui-components is ^3.5.0, which its generated Vue typings already needed.
- rename the menu action widget to menuButton  ([#635](https://github.com/golemui/golemui/pull/635))

### ❤️ Thank You

- Joan Llenas
- Raúl Jiménez @Elecash

## 3.0.0-alpha.1 (2026-11-23)

This was a version bump only for gui-components to align it with other projects, there were no code changes.

## 3.0.0-alpha.0 (2026-11-22)

This was a version bump only for gui-components to align it with other projects, there were no code changes.

## 2.3.0 (2026-11-17)

This was a version bump only for gui-components to align it with other projects, there were no code changes.

## 2.3.0-rc.0 (2026-11-17)

This was a version bump only for gui-components to align it with other projects, there were no code changes.

## 2.2.1 (2026-11-16)

### 🩹 Fixes

- **gui-lit:** keep the selected tab and open sections of a moved form ([#584](https://github.com/golemui/golemui/pull/584))

### ❤️ Thank You

- Joan Llenas

## 2.2.1-rc.0 (2026-11-16)

### 🩹 Fixes

- **gui-lit:** keep the selected tab and open sections of a moved form ([#584](https://github.com/golemui/golemui/pull/584))

### ❤️ Thank You

- Joan Llenas

## 2.2.0 (2026-11-13)

### 🚀 Features

- **gui-components:** add badge, progress, spinner, checkbox group and rating ([#577](https://github.com/golemui/golemui/pull/577))

### ❤️ Thank You

- Raúl Jiménez @Elecash

## 2.2.0-rc.2 (2026-11-13)

### 🚀 Features

- **gui-components:** add badge, progress, spinner, checkbox group and rating ([#577](https://github.com/golemui/golemui/pull/577))

### ❤️ Thank You

- Raúl Jiménez @Elecash

## 2.2.0-rc.1 (2026-11-12)

This was a version bump only for gui-components to align it with other projects, there were no code changes.

## 2.2.0-rc.0 (2026-11-12)

This was a version bump only for gui-components to align it with other projects, there were no code changes.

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

- **gui-components:** issues with oneOf components ([#554](https://github.com/golemui/golemui/pull/554))
- **gui-components:** range slider issues ([#553](https://github.com/golemui/golemui/pull/553))
- **gui-components:** ignore intraword underscores when detecting italic in markdown ([#550](https://github.com/golemui/golemui/pull/550))
- **gui-components:** announce the required state of the file upload ([#552](https://github.com/golemui/golemui/pull/552))
- **gui-components:** use the currency's own fraction digits by default ([#548](https://github.com/golemui/golemui/pull/548))
- **gui-components:** tags component issues ([#546](https://github.com/golemui/golemui/pull/546))
- **gui-components:** number component issues ([#545](https://github.com/golemui/golemui/pull/545))
- **gui-components:** check gui-menu's name when it opens, not when it connects ([e8a1cbb3](https://github.com/golemui/golemui/commit/e8a1cbb3))
- deprecate limits to input fields ([dfc7ad74](https://github.com/golemui/golemui/commit/dfc7ad74))

### ❤️ Thank You

- Mud Scientist @mudscientist
- Raúl Jiménez @Elecash
- Raúl Jiménez @Elecash

## 2.1.1-rc.0 (2026-11-03)

### 🩹 Fixes

- **gui-components:** issues with oneOf components ([#554](https://github.com/golemui/golemui/pull/554))
- **gui-components:** range slider issues ([#553](https://github.com/golemui/golemui/pull/553))
- **gui-components:** ignore intraword underscores when detecting italic in markdown ([#550](https://github.com/golemui/golemui/pull/550))
- **gui-components:** announce the required state of the file upload ([#552](https://github.com/golemui/golemui/pull/552))
- **gui-components:** use the currency's own fraction digits by default ([#548](https://github.com/golemui/golemui/pull/548))
- **gui-components:** tags component issues ([#546](https://github.com/golemui/golemui/pull/546))
- **gui-components:** number component issues ([#545](https://github.com/golemui/golemui/pull/545))
- **gui-components:** check gui-menu's name when it opens, not when it connects ([e8a1cbb3](https://github.com/golemui/golemui/commit/e8a1cbb3))
- deprecate limits to input fields ([dfc7ad74](https://github.com/golemui/golemui/commit/dfc7ad74))

### ❤️ Thank You

- Mud Scientist @mudscientist
- Raúl Jiménez @Elecash
- Raúl Jiménez @Elecash

## 2.1.0 (2026-10-30)

### 🚀 Features

- **gui-components:** add OTP input ([#465](https://github.com/golemui/golemui/pull/465))
- add slider and range slider widgets ([#464](https://github.com/golemui/golemui/pull/464))
- **gui-components:** add anchor arrows to tooltips ([f6877760](https://github.com/golemui/golemui/commit/f6877760))
- **gui-components:** add slider and range slider components ([345abeca](https://github.com/golemui/golemui/commit/345abeca))
- **gui-components:** add toast and radiogroup segmented appearence ([#462](https://github.com/golemui/golemui/pull/462))
- **gui-components:** add menu component ([ab8df0c7](https://github.com/golemui/golemui/commit/ab8df0c7))
- **gui-components:** add dialog component ([8f071477](https://github.com/golemui/golemui/commit/8f071477))
- **gui-components:** add tooltip components ([d33694fc](https://github.com/golemui/golemui/commit/d33694fc))
- **gui-angular,gui-components,gui-lit,gui-react,gui-vue:** use floating panels in framework dropdowns ([7b84f0b2](https://github.com/golemui/golemui/commit/7b84f0b2))
- **gui-components:** Use floating popups controller in all pickers ([260dc317](https://github.com/golemui/golemui/commit/260dc317))
- **gui-components:** Add popover component ([d0f1412e](https://github.com/golemui/golemui/commit/d0f1412e))

### 🩹 Fixes

- **gui-components:** misc issues v2.1.0 rc.2 ([#491](https://github.com/golemui/golemui/pull/491))
- **gui-components:** add missing aria label and remove dead css ([#490](https://github.com/golemui/golemui/pull/490))
- **gui-components:** give pill icons the pill's text color in dark mode ([2f428a96](https://github.com/golemui/golemui/commit/2f428a96))
- **gui-components:** size date and time digits like the rest of the field ([b2ebbb48](https://github.com/golemui/golemui/commit/b2ebbb48))
- **gui-components:** stop disabled="false" from leaving form controls disabled in Safari ([a77d166f](https://github.com/golemui/golemui/commit/a77d166f))
- **gui-components:** line sliders up with the fields beside them in a grid row ([fe7596d6](https://github.com/golemui/golemui/commit/fe7596d6))
- **gui-components:** give centered dialogs a set width so forms don't collapse them ([#461](https://github.com/golemui/golemui/pull/461))
- **gui-components:** fix dialog scroll lock ([84c214bc](https://github.com/golemui/golemui/commit/84c214bc))
- **gui-components:** avoid open pickers on focus ([f8095b45](https://github.com/golemui/golemui/commit/f8095b45))

### ❤️ Thank You

- Raúl Jiménez @Elecash
- Raúl Jiménez @Elecash

## 2.1.0-rc.3 (2026-10-30)

### 🩹 Fixes

- **gui-components:** misc issues v2.1.0 rc.2 ([#491](https://github.com/golemui/golemui/pull/491))

### ❤️ Thank You

- Raúl Jiménez @Elecash

## 2.1.0-rc.2 (2026-10-29)

### 🩹 Fixes

- **gui-components:** add missing aria label and remove dead css ([#490](https://github.com/golemui/golemui/pull/490))

### ❤️ Thank You

- Raúl Jiménez @Elecash

## 2.1.0-rc.1 (2026-10-23)

### 🚀 Features

- **gui-components:** add OTP input ([#465](https://github.com/golemui/golemui/pull/465))
- add slider and range slider widgets ([#464](https://github.com/golemui/golemui/pull/464))
- **gui-components:** add anchor arrows to tooltips ([f6877760](https://github.com/golemui/golemui/commit/f6877760))
- **gui-components:** add slider and range slider components ([345abeca](https://github.com/golemui/golemui/commit/345abeca))
- **gui-components:** add toast and radiogroup segmented appearence ([#462](https://github.com/golemui/golemui/pull/462))
- **gui-components:** add menu component ([ab8df0c7](https://github.com/golemui/golemui/commit/ab8df0c7))
- **gui-components:** add dialog component ([8f071477](https://github.com/golemui/golemui/commit/8f071477))
- **gui-components:** add tooltip components ([d33694fc](https://github.com/golemui/golemui/commit/d33694fc))
- **gui-angular,gui-components,gui-lit,gui-react,gui-vue:** use floating panels in framework dropdowns ([7b84f0b2](https://github.com/golemui/golemui/commit/7b84f0b2))
- **gui-components:** Use floating popups controller in all pickers ([260dc317](https://github.com/golemui/golemui/commit/260dc317))
- **gui-components:** Add popover component ([d0f1412e](https://github.com/golemui/golemui/commit/d0f1412e))

### 🩹 Fixes

- **gui-components:** give pill icons the pill's text color in dark mode ([2f428a96](https://github.com/golemui/golemui/commit/2f428a96))
- **gui-components:** size date and time digits like the rest of the field ([b2ebbb48](https://github.com/golemui/golemui/commit/b2ebbb48))
- **gui-components:** stop disabled="false" from leaving form controls disabled in Safari ([a77d166f](https://github.com/golemui/golemui/commit/a77d166f))
- **gui-components:** line sliders up with the fields beside them in a grid row ([fe7596d6](https://github.com/golemui/golemui/commit/fe7596d6))
- **gui-components:** give centered dialogs a set width so forms don't collapse them ([#461](https://github.com/golemui/golemui/pull/461))
- **gui-components:** fix dialog scroll lock ([84c214bc](https://github.com/golemui/golemui/commit/84c214bc))
- **gui-components:** avoid open pickers on focus ([f8095b45](https://github.com/golemui/golemui/commit/f8095b45))

### ❤️ Thank You

- Raúl Jiménez @Elecash
- Raúl Jiménez @Elecash

## 2.1.0-rc.0 (2026-10-15)

This was a version bump only for gui-components to align it with other projects, there were no code changes.

# 2.0.0 (2026-10-13)

### 🚀 Features

- ⚠️  **gui-components:** require SanitizedHtml from the markdown parser ([#422](https://github.com/golemui/golemui/pull/422))
- **gui-components:** simplify list api ([#421](https://github.com/golemui/golemui/pull/421))
- ⚠️  **gui-components:** Make @golemui/gui-components a standalone project ([#406](https://github.com/golemui/golemui/pull/406))

### 🩹 Fixes

- **gui-components:** darker colours, accessible lists and file uploads ([801c77d1](https://github.com/golemui/golemui/commit/801c77d1))
- **gui-components:** read "false" as false in every boolean attribute ([#423](https://github.com/golemui/golemui/pull/423))
- **gui-components:** add types for list fields ([d4750a7d](https://github.com/golemui/golemui/commit/d4750a7d))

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

This was a version bump only for gui-components to align it with other projects, there were no code changes.

## 2.0.0-rc.4 (2026-10-11)

This was a version bump only for gui-components to align it with other projects, there were no code changes.

## 2.0.0-rc.3 (2026-10-11)

### 🩹 Fixes

- **gui-components:** darker colours, accessible lists and file uploads ([801c77d1](https://github.com/golemui/golemui/commit/801c77d1))

### ❤️ Thank You

- Raúl Jiménez @Elecash

## 2.0.0-rc.2 (2026-10-10)

### 🚀 Features

- ⚠️  **gui-components:** require SanitizedHtml from the markdown parser ([#422](https://github.com/golemui/golemui/pull/422))

### 🩹 Fixes

- **gui-components:** read "false" as false in every boolean attribute ([#423](https://github.com/golemui/golemui/pull/423))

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

### 🚀 Features

- **gui-components:** simplify list api ([#421](https://github.com/golemui/golemui/pull/421))

### 🩹 Fixes

- **gui-components:** add types for list fields ([d4750a7d](https://github.com/golemui/golemui/commit/d4750a7d))

### ❤️ Thank You

- Raúl Jiménez @Elecash
- Raúl Jiménez @Elecash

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

This was a version bump only for gui-components to align it with other projects, there were no code changes.

## 1.6.0-rc.1 (2026-10-02)

This was a version bump only for gui-components to align it with other projects, there were no code changes.

## 1.6.0-rc.0 (2026-10-02)

This was a version bump only for gui-components to align it with other projects, there were no code changes.

## 1.5.1 (2026-09-23)

### 🩹 Fixes

- support strict CSP for client-side rendering ([#400](https://github.com/golemui/golemui/pull/400))
- **gui-components:** export themes/clay.css ([ed815cc1](https://github.com/golemui/golemui/commit/ed815cc1))
- **gui-components:** show a restored mid-upload file as failed without emitting a change at mount ([f3597275](https://github.com/golemui/golemui/commit/f3597275))
- **gui-components:** multi file upload with a failed removal was persisting errors ([03405039](https://github.com/golemui/golemui/commit/03405039))

### ❤️ Thank You

- Raúl Jiménez @Elecash
- Raúl Jiménez @Elecash

## 1.5.1-rc.0 (2026-09-23)

### 🩹 Fixes

- support strict CSP for client-side rendering ([#400](https://github.com/golemui/golemui/pull/400))
- **gui-components:** export themes/clay.css ([ed815cc1](https://github.com/golemui/golemui/commit/ed815cc1))
- **gui-components:** show a restored mid-upload file as failed without emitting a change at mount ([f3597275](https://github.com/golemui/golemui/commit/f3597275))
- **gui-components:** multi file upload with a failed removal was persisting errors ([03405039](https://github.com/golemui/golemui/commit/03405039))

### ❤️ Thank You

- Raúl Jiménez @Elecash
- Raúl Jiménez @Elecash

## 1.5.0 (2026-09-14)

### 🚀 Features

- **gui-components:** surface upload errors via validation injection and icon retry button ([#357](https://github.com/golemui/golemui/pull/357))
- **gui-components:** add file upload widgets ([#332](https://github.com/golemui/golemui/pull/332))
- **lit,gui-lit,gui-components:** support server-side rendering of forms ([#334](https://github.com/golemui/golemui/pull/334))
- **vue:** support server-side rendering of forms ([#331](https://github.com/golemui/golemui/pull/331))

### 🩹 Fixes

- **gui-components:** add interrupted message and reconcile file upload queue ([#359](https://github.com/golemui/golemui/pull/359))

### ❤️ Thank You

- Mud Scientist @mudscientist
- Raúl Jiménez @Elecash

## 1.5.0-rc.2 (2026-09-14)

This was a version bump only for gui-components to align it with other projects, there were no code changes.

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
- **lit,gui-lit,gui-components:** support server-side rendering of forms ([#334](https://github.com/golemui/golemui/pull/334))
- **vue:** support server-side rendering of forms ([#331](https://github.com/golemui/golemui/pull/331))

### ❤️ Thank You

- Mud Scientist @mudscientist
- Raúl Jiménez @Elecash

## 1.4.0 (2026-08-26)

### 🚀 Features

- **vue:** read the store through one widgetViewModel$ subscription per widget ([#299](https://github.com/golemui/golemui/pull/299))
- **gui-components:** in-place pill editing for range inputs ([#291](https://github.com/golemui/golemui/pull/291))
- **gui-components:** add MultiList and MultiDropdown ([#284](https://github.com/golemui/golemui/pull/284))

### 🩹 Fixes

- **gui-components:** always show the pill edit action in mobile ([#301](https://github.com/golemui/golemui/pull/301))
- **gui-components:** follow programmatic value changes on missing inputs ([#298](https://github.com/golemui/golemui/pull/298))
- **gui-components:** follow programmatic value changes on dirty inputs ([#295](https://github.com/golemui/golemui/pull/295))
- **gui-components:** use arrow-key and Enter commit in rangeTimePicker ([#293](https://github.com/golemui/golemui/pull/293))
- **gui-components:** sticking end scroll shadow; share scroll-shadow styles via one partial ([#287](https://github.com/golemui/golemui/pull/287))

### ❤️ Thank You

- Mud Scientist @mudscientist
- Raúl Jiménez @Elecash

## 1.4.0-rc.0 (2026-08-26)

### 🚀 Features

- **vue:** read the store through one widgetViewModel$ subscription per widget ([#299](https://github.com/golemui/golemui/pull/299))
- **gui-components:** in-place pill editing for range inputs ([#291](https://github.com/golemui/golemui/pull/291))
- **gui-components:** add MultiList and MultiDropdown ([#284](https://github.com/golemui/golemui/pull/284))

### 🩹 Fixes

- **gui-components:** always show the pill edit action in mobile ([#301](https://github.com/golemui/golemui/pull/301))
- **gui-components:** follow programmatic value changes on missing inputs ([#298](https://github.com/golemui/golemui/pull/298))
- **gui-components:** follow programmatic value changes on dirty inputs ([#295](https://github.com/golemui/golemui/pull/295))
- **gui-components:** use arrow-key and Enter commit in rangeTimePicker ([#293](https://github.com/golemui/golemui/pull/293))
- **gui-components:** sticking end scroll shadow; share scroll-shadow styles via one partial ([#287](https://github.com/golemui/golemui/pull/287))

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
- **gui-components:** avoid auto-advance input part when date/time is completed ([#279](https://github.com/golemui/golemui/pull/279))
- avoid double registration warnings via shared safeDefine ([#278](https://github.com/golemui/golemui/pull/278))
- **gui-components:** Set default min year to 1900 instead of 1000 ([#277](https://github.com/golemui/golemui/pull/277))
- date time intermediate states and commit on blur ([#265](https://github.com/golemui/golemui/pull/265))
- **gui-components:** fix dropdown caret arrow position ([#264](https://github.com/golemui/golemui/pull/264))
- **gui-components:** mark rollup chunks as side-effectful ([#261](https://github.com/golemui/golemui/pull/261))

### ❤️ Thank You

- Raúl Jiménez @Elecash

## 1.2.1-rc.0 (2026-08-11)

### 🩹 Fixes

- **gui-components:** consistent arrow key navigation in widgets with pills ([#280](https://github.com/golemui/golemui/pull/280))
- **gui-components:** avoid auto-advance input part when date/time is completed ([#279](https://github.com/golemui/golemui/pull/279))
- avoid double registration warnings via shared safeDefine ([#278](https://github.com/golemui/golemui/pull/278))
- **gui-components:** Set default min year to 1900 instead of 1000 ([#277](https://github.com/golemui/golemui/pull/277))
- date time intermediate states and commit on blur ([#265](https://github.com/golemui/golemui/pull/265))
- **gui-components:** fix dropdown caret arrow position ([#264](https://github.com/golemui/golemui/pull/264))
- **gui-components:** mark rollup chunks as side-effectful ([#261](https://github.com/golemui/golemui/pull/261))

### ❤️ Thank You

- Raúl Jiménez @Elecash

## 1.2.0 (2026-08-04)

### 🩹 Fixes

- **gui-components:** fix required star position ([#257](https://github.com/golemui/golemui/pull/257))
- make tabpanels focusable and drop redundant tabindex on native buttons ([fa08ed35](https://github.com/golemui/golemui/commit/fa08ed35))
- **components:** use role toolbar in markdown editor and pass missing titles ([88488312](https://github.com/golemui/golemui/commit/88488312))
- **components:** keep picker popovers open on interior non-focusable clicks ([8f136865](https://github.com/golemui/golemui/commit/8f136865))
- **components:** expose pills as a toolbar of real buttons ([52641f23](https://github.com/golemui/golemui/commit/52641f23))
- **components:** add aria attributes to number, currency, radiogroup and labels ([dd93f816](https://github.com/golemui/golemui/commit/dd93f816))
- **components:** focusable, named password visibility toggle ([f87de7e2](https://github.com/golemui/golemui/commit/f87de7e2))
- **components:** announce full day names and keep blocked days in the accessibility tree ([32c99d2f](https://github.com/golemui/golemui/commit/32c99d2f))
- **components:** avoid duplicate widget id while a picker popup is open ([a27e7ef7](https://github.com/golemui/golemui/commit/a27e7ef7))
- **components:** announce calendar month changes and label the year selector ([eca6ad26](https://github.com/golemui/golemui/commit/eca6ad26))
- **components:** improve list focus styling ([e459856c](https://github.com/golemui/golemui/commit/e459856c))
- **components:** move aria to host in list component ([b1a6b368](https://github.com/golemui/golemui/commit/b1a6b368))
- **components:** accessible date/time pickers ([7e13a999](https://github.com/golemui/golemui/commit/7e13a999))
- **components:** expose segment aria-label props for date/time parts ([3e80ef30](https://github.com/golemui/golemui/commit/3e80ef30))
- **components:** hide decorative icons from assistive technology ([84b3afb1](https://github.com/golemui/golemui/commit/84b3afb1))
- **components:** expose toggle ARIA on the real control ([5f840269](https://github.com/golemui/golemui/commit/5f840269))
- **components:** split aria-disabled from aria-readonly ([a562b218](https://github.com/golemui/golemui/commit/a562b218))
- **components:** announce validation errors via live region ([f4355a39](https://github.com/golemui/golemui/commit/f4355a39))
- **components:** expose aria-required and fix required attribute binding ([3c347517](https://github.com/golemui/golemui/commit/3c347517))

### ❤️ Thank You

- Raúl Jiménez @Elecash
- Raúl Jiménez @Elecash

## 1.1.1-rc.3 (2026-08-04)

### 🩹 Fixes

- **gui-components:** fix required star position ([#257](https://github.com/golemui/golemui/pull/257))

### ❤️ Thank You

- Raúl Jiménez @Elecash

## 1.1.1-rc.2 (2026-08-03)

This was a version bump only for gui-components to align it with other projects, there were no code changes.

## 1.1.1-rc.1 (2026-08-02)

This was a version bump only for gui-components to align it with other projects, there were no code changes.

## 1.1.1-rc.0 (2026-08-01)

### 🩹 Fixes

- make tabpanels focusable and drop redundant tabindex on native buttons ([fa08ed35](https://github.com/golemui/golemui/commit/fa08ed35))
- **components:** use role toolbar in markdown editor and pass missing titles ([88488312](https://github.com/golemui/golemui/commit/88488312))
- **components:** keep picker popovers open on interior non-focusable clicks ([8f136865](https://github.com/golemui/golemui/commit/8f136865))
- **components:** expose pills as a toolbar of real buttons ([52641f23](https://github.com/golemui/golemui/commit/52641f23))
- **components:** add aria attributes to number, currency, radiogroup and labels ([dd93f816](https://github.com/golemui/golemui/commit/dd93f816))
- **components:** focusable, named password visibility toggle ([f87de7e2](https://github.com/golemui/golemui/commit/f87de7e2))
- **components:** announce full day names and keep blocked days in the accessibility tree ([32c99d2f](https://github.com/golemui/golemui/commit/32c99d2f))
- **components:** avoid duplicate widget id while a picker popup is open ([a27e7ef7](https://github.com/golemui/golemui/commit/a27e7ef7))
- **components:** announce calendar month changes and label the year selector ([eca6ad26](https://github.com/golemui/golemui/commit/eca6ad26))
- **components:** improve list focus styling ([e459856c](https://github.com/golemui/golemui/commit/e459856c))
- **components:** move aria to host in list component ([b1a6b368](https://github.com/golemui/golemui/commit/b1a6b368))
- **components:** accessible date/time pickers ([7e13a999](https://github.com/golemui/golemui/commit/7e13a999))
- **components:** expose segment aria-label props for date/time parts ([3e80ef30](https://github.com/golemui/golemui/commit/3e80ef30))
- **components:** hide decorative icons from assistive technology ([84b3afb1](https://github.com/golemui/golemui/commit/84b3afb1))
- **components:** expose toggle ARIA on the real control ([5f840269](https://github.com/golemui/golemui/commit/5f840269))
- **components:** split aria-disabled from aria-readonly ([a562b218](https://github.com/golemui/golemui/commit/a562b218))
- **components:** announce validation errors via live region ([f4355a39](https://github.com/golemui/golemui/commit/f4355a39))
- **components:** expose aria-required and fix required attribute binding ([3c347517](https://github.com/golemui/golemui/commit/3c347517))

### ❤️ Thank You

- Raúl Jiménez @Elecash

## 1.1.0 (2026-07-21)

### 🚀 Features

- range time and range date time inputs ([#225](https://github.com/golemui/golemui/pull/225))
- add time and date-time inputs and input error localizable messages ([#220](https://github.com/golemui/golemui/pull/220))
- add date time input ([#218](https://github.com/golemui/golemui/pull/218))
- add time input ([#217](https://github.com/golemui/golemui/pull/217))

### 🩹 Fixes

- **gui-components:** Fix select widget height ([#223](https://github.com/golemui/golemui/pull/223))

### ❤️ Thank You

- Mud Scientist @mudscientist
- Raúl Jiménez @Elecash

## 1.0.3 (2026-07-02)

### 🩹 Fixes

- firefox issues with date inputs, numeric inputs and dropdown ([#215](https://github.com/golemui/golemui/pull/215))
- date picker responsive styles ([#214](https://github.com/golemui/golemui/pull/214))

### ❤️ Thank You

- Mud Scientist @mudscientist
- Raúl Jiménez @Elecash

## 1.0.2 (2026-06-26)

### 🩹 Fixes

- **gui-components:** styling issues ([#212](https://github.com/golemui/golemui/pull/212))
- Update textarea value on set programmatically ([#211](https://github.com/golemui/golemui/pull/211))

### ❤️ Thank You

- Mud Scientist @mudscientist
- Raúl Jiménez @Elecash

## 1.0.1 (2026-06-15)

This was a version bump only for gui-components to align it with other projects, there were no code changes.

# 1.0.0 (2026-06-14)

### 🩹 Fixes

- added license field and copied license to all publishable packages ([#189](https://github.com/golemui/golemui/pull/189))
- **gui-components:** fix next/prev month button color for default icon ([#179](https://github.com/golemui/golemui/pull/179))
- ⚠️  Clean Public API ([#173](https://github.com/golemui/golemui/pull/173))

### ⚠️  Breaking Changes

- Clean Public API  ([#173](https://github.com/golemui/golemui/pull/173))
  Promoted dx functions, widget props and golemForm to internals API, import now from
  @golemui/gui-shared/internals

### ❤️ Thank You

- Mud Scientist @mudscientist
- Raúl Jiménez @Elecash

## 1.0.0-rc.5 (2026-06-14)

This was a version bump only for gui-components to align it with other projects, there were no code changes.

## 1.0.0-rc.4 (2026-06-14)

### 🩹 Fixes

- added license field and copied license to all publishable packages ([#189](https://github.com/golemui/golemui/pull/189))

### ❤️ Thank You

- Mud Scientist @mudscientist

## 1.0.0-rc.3 (2026-06-13)

This was a version bump only for gui-components to align it with other projects, there were no code changes.

## 1.0.0-rc.2 (2026-06-10)

This was a version bump only for gui-components to align it with other projects, there were no code changes.

## 1.0.0-rc.1 (2026-06-10)

### 🩹 Fixes

- **gui-components:** fix next/prev month button color for default icon ([#179](https://github.com/golemui/golemui/pull/179))

### ❤️ Thank You

- Raúl Jiménez @Elecash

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
- **gui-components:** Fix right spacing to markdown textarea ([#158](https://github.com/golemui/golemui/pull/158))
- **gui-react:** make the React adapter work on React 18 ([#154](https://github.com/golemui/golemui/pull/154))
- refactor markdown input layout and fix visible scrollbars in windows ([#148](https://github.com/golemui/golemui/pull/148))

### ❤️ Thank You

- alberto-golem-ui
- Mud Scientist @mudscientist
- Raúl Jiménez @Elecash

## 0.16.2 (2026-05-30)

This was a version bump only for gui-components to align it with other projects, there were no code changes.

## 0.16.1 (2026-05-30)

This was a version bump only for gui-components to align it with other projects, there were no code changes.

## 0.16.0 (2026-05-30)

### 🩹 Fixes

- light mode ([#137](https://github.com/golemui/golemui/pull/137))

### ❤️ Thank You

- Raúl Jiménez @Elecash

## 0.15.1 (2026-05-27)

This was a version bump only for gui-components to align it with other projects, there were no code changes.

## 0.15.0 (2026-05-26)

### 🚀 Features

- **core:** add actionType: 'submit' to action widgets ([#120](https://github.com/golemui/golemui/pull/120))
- add tags widget ([#121](https://github.com/golemui/golemui/pull/121))

### 🩹 Fixes

- release from 0.0.0 ([#134](https://github.com/golemui/golemui/pull/134))
- **pills:** fix pills component issues in compact mode ([#126](https://github.com/golemui/golemui/pull/126))

### ❤️ Thank You

- Mud Scientist
- mudscientist
- Raul Jimenez @Elecash
- Raúl Jiménez @Elecash

## 0.14.0 (2026-05-21)

This was a version bump only for gui-components to align it with other projects, there were no code changes.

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

This was a version bump only for gui-components to align it with other projects, there were no code changes.

## 0.13.0 (2026-05-18)

### 🚀 Features

- make web components tree-shakable ([#94](https://github.com/golemui/golemui/pull/94))

### ❤️ Thank You

- Raúl Jiménez @Elecash

## 0.12.2 (2026-05-16)

This was a version bump only for gui-components to align it with other projects, there were no code changes.

## 0.12.1 (2026-05-16)

This was a version bump only for gui-components to align it with other projects, there were no code changes.

## 0.12.0 (2026-05-16)

This was a version bump only for gui-components to align it with other projects, there were no code changes.