## 3.0.0-alpha.8 (2026-12-31)

### 🩹 Fixes

- **apps,gui-validators,gui-shared:** correct a wrong pattern or format and the text of an integer ([#767](https://github.com/golemui/golemui/pull/767))

### ❤️ Thank You

- Joan Llenas @joanllenas
- Raúl Jiménez @Elecash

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

- ⚠️  install one package for a framework and import one stylesheet ([#726](https://github.com/golemui/golemui/pull/726))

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

### ❤️ Thank You

- Joan Llenas @joanllenas

## 3.0.0-alpha.5 (2026-12-15)

This was a version bump only for gui-validators to align it with other projects, there were no code changes.

## 3.0.0-alpha.4 (2026-12-14)

### 🚀 Features

- ⚠️  **core:** give an expression error to its widget and keep the form health ok ([#684](https://github.com/golemui/golemui/pull/684))
- ⚠️  **core:** evaluate a rule of a validator object that is exactly one {{ }} ([#682](https://github.com/golemui/golemui/pull/682))

### ⚠️  Breaking Changes

- **core:** give an expression error to its widget and keep the form health ok  ([#684](https://github.com/golemui/golemui/pull/684))
  an expression of one widget that fails no longer sets the form health. Before, a `{{ }}`, a condition or a translation that threw gave `formHealth` an error with the code 11, 12, 40 or 50, the form kept the widgets of before, and a new definition of `replaceDefinition` waited. Now the form health stays `ok`, the other widgets are computed, the new definition is shown, and the widget has an error in `state.instances.errors` (selector `widgetErrors`). An app that showed an error from `formHealth` for these failures reads that report. A validator that throws no longer gives `formHealth` the code 60 and no longer stops the form until `setHealth({ status: 'ok' })`: its input gets an error with code 60 and the validation message `This field cannot be validated`, and the next validation runs the validator again. A translator that throws a value with a `code` that is a number, for example `code: 77`, gives that code to the error of its widget, and no longer stops the form until the app clears the health. `isFormValid` is `false` while an input has an error and no computed values, so the form sends no submit event then. The form health still gets the error of a `states` expression that the form rejects (code 50) and of a repeater row input with a path outside its row (code 11). Types: `WidgetViewModel` has the required key `widgetError`, and `State` has `validatorErrors` and `instances.errors`. A definition whose generated uid can coincide with a repeater row uid now gives health code 21 at initialization or replacement, even with no rows. Give either widget a unique written uid to restore submission.
- **core:** evaluate a rule of a validator object that is exactly one {{ }}  ([#682](https://github.com/golemui/golemui/pull/682))
  in a validator object, a value at the first level that is a text which is exactly one `{{ }}` is an expression now. The validators get its result, and a result that is `null` or `undefined` leaves the key out. Before, the validators got the text as written, for example as the `pattern` of a string validator, as a `const` or as the value of a rule of a custom validator.

### ❤️ Thank You

- Joan Llenas @joanllenas

## 3.0.0-alpha.3 (2026-12-08)

This was a version bump only for gui-validators to align it with other projects, there were no code changes.

## 3.0.0-alpha.2 (2026-11-30)

### 🚀 Features

- ⚠️  require Vue 3.5 and move the internal helpers out of the main entry of @golemui/core ([#639](https://github.com/golemui/golemui/pull/639))

### ⚠️  Breaking Changes

- require Vue 3.5 and move the internal helpers out of the main entry of @golemui/core  ([#639](https://github.com/golemui/golemui/pull/639))
  two changes of the package surface.
  @golemui/core: filterTap, assertNoPropCollisions, cloneObject and shortUUID are internal helpers in @golemui/core/internals, which is not public API. makeRepeaterItemConfig is removed. Copy a helper into your code if you used it.
  @golemui/vue and @golemui/gui-vue need Vue 3.5 or later. The optional vue peer of @golemui/gui-components is ^3.5.0, which its generated Vue typings already needed.

### ❤️ Thank You

- Joan Llenas

## 3.0.0-alpha.1 (2026-11-23)

This was a version bump only for gui-validators to align it with other projects, there were no code changes.

## 3.0.0-alpha.0 (2026-11-22)

This was a version bump only for gui-validators to align it with other projects, there were no code changes.

## 2.3.0 (2026-11-17)

This was a version bump only for gui-validators to align it with other projects, there were no code changes.

## 2.3.0-rc.0 (2026-11-17)

This was a version bump only for gui-validators to align it with other projects, there were no code changes.

## 2.2.1 (2026-11-16)

This was a version bump only for gui-validators to align it with other projects, there were no code changes.

## 2.2.1-rc.0 (2026-11-16)

This was a version bump only for gui-validators to align it with other projects, there were no code changes.

## 2.2.0 (2026-11-13)

This was a version bump only for gui-validators to align it with other projects, there were no code changes.

## 2.2.0-rc.2 (2026-11-13)

This was a version bump only for gui-validators to align it with other projects, there were no code changes.

## 2.2.0-rc.1 (2026-11-12)

This was a version bump only for gui-validators to align it with other projects, there were no code changes.

## 2.2.0-rc.0 (2026-11-12)

This was a version bump only for gui-validators to align it with other projects, there were no code changes.

## 2.1.2 (2026-11-10)

This was a version bump only for gui-validators to align it with other projects, there were no code changes.

## 2.1.2-rc.0 (2026-11-09)

This was a version bump only for gui-validators to align it with other projects, there were no code changes.

## 2.1.1 (2026-11-04)

### 🩹 Fixes

- **gui-validators:** accept an empty string in an optional string field and check uniqueItems ([#557](https://github.com/golemui/golemui/pull/557))

### ❤️ Thank You

- Mud Scientist @mudscientist

## 2.1.1-rc.0 (2026-11-03)

### 🩹 Fixes

- **gui-validators:** accept an empty string in an optional string field and check uniqueItems ([#557](https://github.com/golemui/golemui/pull/557))

### ❤️ Thank You

- Mud Scientist @mudscientist

## 2.1.0 (2026-10-30)

### 🚀 Features

- add OTP widget and exactLength validator ([#467](https://github.com/golemui/golemui/pull/467))
- add slider and range slider widgets ([#464](https://github.com/golemui/golemui/pull/464))

### ❤️ Thank You

- Raúl Jiménez @Elecash

## 2.1.0-rc.3 (2026-10-30)

This was a version bump only for gui-validators to align it with other projects, there were no code changes.

## 2.1.0-rc.2 (2026-10-29)

This was a version bump only for gui-validators to align it with other projects, there were no code changes.

## 2.1.0-rc.1 (2026-10-23)

### 🚀 Features

- add OTP widget and exactLength validator ([#467](https://github.com/golemui/golemui/pull/467))
- add slider and range slider widgets ([#464](https://github.com/golemui/golemui/pull/464))

### ❤️ Thank You

- Raúl Jiménez @Elecash

## 2.1.0-rc.0 (2026-10-15)

This was a version bump only for gui-validators to align it with other projects, there were no code changes.

# 2.0.0 (2026-10-13)

This was a version bump only for gui-validators to align it with other projects, there were no code changes.

## 2.0.0-rc.5 (2026-10-13)

This was a version bump only for gui-validators to align it with other projects, there were no code changes.

## 2.0.0-rc.4 (2026-10-11)

This was a version bump only for gui-validators to align it with other projects, there were no code changes.

## 2.0.0-rc.3 (2026-10-11)

This was a version bump only for gui-validators to align it with other projects, there were no code changes.

## 2.0.0-rc.2 (2026-10-10)

This was a version bump only for gui-validators to align it with other projects, there were no code changes.

## 2.0.0-rc.1 (2026-10-09)

This was a version bump only for gui-validators to align it with other projects, there were no code changes.

## 2.0.0-rc.0 (2026-10-08)

This was a version bump only for gui-validators to align it with other projects, there were no code changes.

## 1.6.0 (2026-10-03)

This was a version bump only for gui-validators to align it with other projects, there were no code changes.

## 1.6.0-rc.1 (2026-10-02)

This was a version bump only for gui-validators to align it with other projects, there were no code changes.

## 1.6.0-rc.0 (2026-10-02)

This was a version bump only for gui-validators to align it with other projects, there were no code changes.

## 1.5.1 (2026-09-23)

This was a version bump only for gui-validators to align it with other projects, there were no code changes.

## 1.5.1-rc.0 (2026-09-23)

This was a version bump only for gui-validators to align it with other projects, there were no code changes.

## 1.5.0 (2026-09-14)

### 🚀 Features

- **gui-components:** add file upload widgets ([#332](https://github.com/golemui/golemui/pull/332))

### 🩹 Fixes

- **gui-validators:** report the required message when a required files value is absent ([#355](https://github.com/golemui/golemui/pull/355))

### ❤️ Thank You

- Mud Scientist @mudscientist
- Raúl Jiménez @Elecash

## 1.5.0-rc.2 (2026-09-14)

This was a version bump only for gui-validators to align it with other projects, there were no code changes.

## 1.5.0-rc.1 (2026-09-07)

### 🩹 Fixes

- **gui-validators:** report the required message when a required files value is absent ([#355](https://github.com/golemui/golemui/pull/355))

### ❤️ Thank You

- Mud Scientist @mudscientist

## 1.5.0-rc.0 (2026-09-04)

### 🚀 Features

- **gui-components:** add file upload widgets ([#332](https://github.com/golemui/golemui/pull/332))

### ❤️ Thank You

- Raúl Jiménez @Elecash

## 1.4.0 (2026-08-26)

This was a version bump only for gui-validators to align it with other projects, there were no code changes.

## 1.4.0-rc.0 (2026-08-26)

This was a version bump only for gui-validators to align it with other projects, there were no code changes.

## 1.3.0 (2026-08-16)

This was a version bump only for gui-validators to align it with other projects, there were no code changes.

## 1.3.0-rc.0 (2026-08-14)

This was a version bump only for gui-validators to align it with other projects, there were no code changes.

## 1.2.1 (2026-08-11)

This was a version bump only for gui-validators to align it with other projects, there were no code changes.

## 1.2.1-rc.0 (2026-08-11)

This was a version bump only for gui-validators to align it with other projects, there were no code changes.

## 1.2.0 (2026-08-04)

### 🩹 Fixes

- **gui-validators:** fail loudly on unknown custom rules and string formats ([024b41db](https://github.com/golemui/golemui/commit/024b41db))
- **gui-validators:** make initValidators fail loudly on unknown configs ([#237](https://github.com/golemui/golemui/pull/237))

### ❤️ Thank You

- Mud Scientist @mudscientist

## 1.1.1-rc.3 (2026-08-04)

This was a version bump only for gui-validators to align it with other projects, there were no code changes.

## 1.1.1-rc.2 (2026-08-03)

This was a version bump only for gui-validators to align it with other projects, there were no code changes.

## 1.1.1-rc.1 (2026-08-02)

This was a version bump only for gui-validators to align it with other projects, there were no code changes.

## 1.1.1-rc.0 (2026-08-01)

### 🩹 Fixes

- **gui-validators:** fail loudly on unknown custom rules and string formats ([024b41db](https://github.com/golemui/golemui/commit/024b41db))
- **gui-validators:** make initValidators fail loudly on unknown configs ([#237](https://github.com/golemui/golemui/pull/237))

### ❤️ Thank You

- Mud Scientist @mudscientist

## 1.1.0 (2026-07-21)

### 🚀 Features

- add time input ([#217](https://github.com/golemui/golemui/pull/217))

### ❤️ Thank You

- Raúl Jiménez @Elecash

## 1.0.3 (2026-07-02)

This was a version bump only for gui-validators to align it with other projects, there were no code changes.

## 1.0.2 (2026-06-26)

This was a version bump only for gui-validators to align it with other projects, there were no code changes.

## 1.0.1 (2026-06-15)

This was a version bump only for gui-validators to align it with other projects, there were no code changes.

# 1.0.0 (2026-06-14)

### 🩹 Fixes

- added license field and copied license to all publishable packages ([#189](https://github.com/golemui/golemui/pull/189))

### ❤️ Thank You

- Mud Scientist @mudscientist

## 1.0.0-rc.5 (2026-06-14)

This was a version bump only for gui-validators to align it with other projects, there were no code changes.

## 1.0.0-rc.4 (2026-06-14)

### 🩹 Fixes

- added license field and copied license to all publishable packages ([#189](https://github.com/golemui/golemui/pull/189))

### ❤️ Thank You

- Mud Scientist @mudscientist

## 1.0.0-rc.3 (2026-06-13)

This was a version bump only for gui-validators to align it with other projects, there were no code changes.

## 1.0.0-rc.2 (2026-06-10)

This was a version bump only for gui-validators to align it with other projects, there were no code changes.

## 1.0.0-rc.1 (2026-06-10)

This was a version bump only for gui-validators to align it with other projects, there were no code changes.

## 1.0.0-rc.0 (2026-06-09)

This was a version bump only for gui-validators to align it with other projects, there were no code changes.

## 0.17.0 (2026-06-08)

This was a version bump only for gui-validators to align it with other projects, there were no code changes.

## 0.16.2 (2026-05-30)

This was a version bump only for gui-validators to align it with other projects, there were no code changes.

## 0.16.1 (2026-05-30)

This was a version bump only for gui-validators to align it with other projects, there were no code changes.

## 0.16.0 (2026-05-30)

This was a version bump only for gui-validators to align it with other projects, there were no code changes.

## 0.15.1 (2026-05-27)

This was a version bump only for gui-validators to align it with other projects, there were no code changes.

## 0.15.0 (2026-05-26)

### 🩹 Fixes

- release from 0.0.0 ([#134](https://github.com/golemui/golemui/pull/134))

### ❤️ Thank You

- Mud Scientist
- Raúl Jiménez @Elecash

## 0.14.0 (2026-05-21)

This was a version bump only for gui-validators to align it with other projects, there were no code changes.

## 0.13.3 (2026-05-19)

This was a version bump only for gui-validators to align it with other projects, there were no code changes.

## 0.13.2 (2026-05-19)

This was a version bump only for gui-validators to align it with other projects, there were no code changes.

## 0.13.1 (2026-05-18)

This was a version bump only for gui-validators to align it with other projects, there were no code changes.

## 0.13.0 (2026-05-18)

This was a version bump only for gui-validators to align it with other projects, there were no code changes.

## 0.12.2 (2026-05-16)

This was a version bump only for gui-validators to align it with other projects, there were no code changes.

## 0.12.1 (2026-05-16)

This was a version bump only for gui-validators to align it with other projects, there were no code changes.

## 0.12.0 (2026-05-16)

This was a version bump only for gui-validators to align it with other projects, there were no code changes.