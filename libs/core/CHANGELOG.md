## 3.0.0-alpha.8 (2026-12-31)

This was a version bump only for core to align it with other projects, there were no code changes.

## 3.0.0-alpha.7 (2026-12-30)

### 🚀 Features

- **apps:** describe the issues of an app document to a language model ([#757](https://github.com/golemui/golemui/pull/757))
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
- show a started form store in the form components ([#731](https://github.com/golemui/golemui/pull/731))
- ⚠️  **core:** send no submit event of a stopped form and limit a computation ([#730](https://github.com/golemui/golemui/pull/730))
- ⚠️  install one package for a framework and import one stylesheet ([#726](https://github.com/golemui/golemui/pull/726))
- ⚠️  **core:** check a value with the validators of all active states ([#724](https://github.com/golemui/golemui/pull/724))
- ⚠️  **core:** key $errors by the whole path of an input and add the injected issues ([#721](https://github.com/golemui/golemui/pull/721))
- ⚠️  type the validator and the filter text of a custom input widget ([#719](https://github.com/golemui/golemui/pull/719))
- **apps:** check the expressions of a page body and of an app document ([#718](https://github.com/golemui/golemui/pull/718))
- add the pie type to the chart widget ([#716](https://github.com/golemui/golemui/pull/716))
- ⚠️  one API for a custom widget in React, Vue, Lit and Angular ([#717](https://github.com/golemui/golemui/pull/717))
- render as a div the root of a form without a submit button ([#696](https://github.com/golemui/golemui/pull/696))
- add the chart widget ([#694](https://github.com/golemui/golemui/pull/694))
- add the card component and widget ([#693](https://github.com/golemui/golemui/pull/693))
- ⚠️  add gui-link and the link widget ([#692](https://github.com/golemui/golemui/pull/692))

### 🩹 Fixes

- resolve the types of the packages with the nodenext module resolution ([#703](https://github.com/golemui/golemui/pull/703))
- **core:** support input paths such as toString and hasOwnProperty ([#702](https://github.com/golemui/golemui/pull/702))

### ⚠️  Breaking Changes

- **core:** send no submit event of a stopped form and limit a computation  ([#730](https://github.com/golemui/golemui/pull/730))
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
- type the validator and the filter text of a custom input widget  ([#719](https://github.com/golemui/golemui/pull/719))
- one API for a custom widget in React, Vue, Lit and Angular  ([#717](https://github.com/golemui/golemui/pull/717))
- add gui-link and the link widget  ([#692](https://github.com/golemui/golemui/pull/692))

### ❤️ Thank You

- Joan Llenas @joanllenas
- Raúl Jiménez @Elecash

## 3.0.0-alpha.5 (2026-12-15)

This was a version bump only for core to align it with other projects, there were no code changes.

## 3.0.0-alpha.4 (2026-12-14)

### 🚀 Features

- ⚠️  show a fallback for a widget with an error, and send the widgetErrors event ([#685](https://github.com/golemui/golemui/pull/685))
- ⚠️  **core:** give an expression error to its widget and keep the form health ok ([#684](https://github.com/golemui/golemui/pull/684))
- ⚠️  **core:** send a click event from a display widget ([#683](https://github.com/golemui/golemui/pull/683))
- ⚠️  **core:** evaluate a rule of a validator object that is exactly one {{ }} ([#682](https://github.com/golemui/golemui/pull/682))

### ⚠️  Breaking Changes

- show a fallback for a widget with an error, and send the widgetErrors event  ([#685](https://github.com/golemui/golemui/pull/685))
  a widget with an error and no computed values now shows a fallback in its place, in React, Vue, Lit and Angular: `<div class="gui-widget-error" role="alert">` with the text `Component <type>[<uid>] failed with: <message>`. Before, React and Vue rendered the widget without values, and Lit and Angular rendered it with the values of its definition, for example a `{{ }}` text as it is written. A layout or a repeater in that state shows one fallback and none of its children or rows. The React prop `widgetErrorFallback` is now also called for such a widget, with an `Error` whose `cause` is the `WidgetError`. A fallback that expected only a component that threw while it rendered can read `error.cause` to see which of the two cases it is. A widget type whose load failed (code 30) now loads again one time when the form health goes back to `ok`. Before, React, Vue and Angular showed nothing for that widget after the health went back to `ok`, until a new config or a change of the type, uid or path of the widget. In Lit, `<gui-widget>` now stays in the DOM as the parent of the element of a widget also when its component was not preloaded, as it was already with a preloaded component. A CSS selector that expects that element as a direct child of a layout element no longer matches it.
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
- ⚠️  **core:** keep the result of a value that is exactly one {{ }} ([#680](https://github.com/golemui/golemui/pull/680))
- **gui-mcp:** warn about a custom widget type without a hyphen, and name the closest built-in type ([#669](https://github.com/golemui/golemui/pull/669))
- ⚠️  **core:** keep the type of a value that is exactly one {{ }} ([#667](https://github.com/golemui/golemui/pull/667))
- **core:** read keys of meta as scope values with the config key metaScopeRoots ([#666](https://github.com/golemui/golemui/pull/666))
- **core:** export the checked tree and the evaluator of an expression ([#665](https://github.com/golemui/golemui/pull/665))
- ⚠️  **core:** stop an expression evaluation that needs too much work ([#664](https://github.com/golemui/golemui/pull/664))
- ⚠️  **react:** replace the definition of a form with the method replaceDefinition ([#663](https://github.com/golemui/golemui/pull/663))
- ⚠️  **core:** replace the definition of a form with the action REPLACE_DEFINITION ([#662](https://github.com/golemui/golemui/pull/662))

### ⚠️  Breaking Changes

- **core:** accept a value that is exactly one {{ }} in the types, the JSON Schemas and the MCP validator  ([#681](https://github.com/golemui/golemui/pull/681))
  the type of the `validator` field of an input is `` `{{${string}}}` | V ``, where it was `string | V`. A text that is not exactly one `{{ }}` never gave a validator, and it does not compile now: `validator: 'required'`. Code that passes a variable of type `string` as the validator casts it: ``validator: rules as `{{${string}}}` ``. A widget set whose validator type includes `string` is not affected, and neither is a `formDef` that is a plain object.
- **core:** keep the result of a value that is exactly one {{ }}  ([#680](https://github.com/golemui/golemui/pull/680))
  the form keeps the result of a prop or a `validator` whose whole value is one `{{ }}`. It evaluates the expression again only when a value that the expression reads (`$form`, `$meta`, `$errors`, `$item` and so on) is another one, after each `setData` when the expression reads `$item`, after each language notification of the translator, when the widget is shown again, or when a new definition changes the widget. Before, it evaluated the expression at each computation of the widgets. So a host function that does not give the same result for the same arguments keeps its result: `"{{ $fn.now() }}"` gave a new time after each change of the form, and it now keeps the first time. Pass the value that changes as an argument, such as `"{{ $fn.minutesSince($form.startedAt, $meta.now) }}"` with a `setMeta` call that gives a new `now`, or write a text with other characters around the `{{ }}`, which is evaluated at each computation. An app that changes its data or its meta in place must call `setData` or `setMeta` after the change: before, the next computation of the form showed the change. The type `State` has the new fields `expressionScopeErrors`, `setDataCount` and `setLanguageCount`, so code that builds a `State` object by hand must add them.
- **core:** keep the type of a value that is exactly one {{ }}  ([#667](https://github.com/golemui/golemui/pull/667))
  a prop or a `validator` whose whole value is one `{{ }}` gets the result of the expression with its type, where it got a text. `"{{ $form.count }}"` gave the text `"3"` and gives the number `3`. A result of `null` or `undefined` gave `""` and gives `null` or `undefined`. A list gave its items joined with commas and gives the list. To keep a text, write `"{{ '' + ($form.count ?? '') }}"`. The `label` of an input and of an action does not change: it is always a text. A `{{ }}` ends at the first `}}`, where it ended at the first `}`. So a text whose expression has a `}`, such as `"{{ ({ n: 1 }).n }}"`, was shown as written, and its expression is now evaluated. `"{{}}"` was shown as written and gives `undefined`, and `"a{{}}b"` gives `ab`. With `expressionPolicy: 'strict'`, a text with other characters around a `{{ }}` fails with an errored `formHealth` of code 50 when the result of the expression is a list or an object whose conversion to a text passes a run limit.
- **core:** stop an expression evaluation that needs too much work  ([#664](https://github.com/golemui/golemui/pull/664))
  a form with `expressionPolicy: 'strict'` fails in four new cases, each with an errored `formHealth` of code 50. (1) One evaluation of an expression uses more than 1000000 steps, or builds more than 10000000 characters, list items and object keys. (2) An arrow function has a destructured parameter, a parameter with a default value, or a rest parameter that is not the last parameter. (3) A call has a spread argument. (4) An arrow function has a body in braces. Before, the first case ran to the end, and the other three gave a wrong value. Also with `strict`, a text over 400 characters that does not parse reports `EXPRESSION_TOO_LARGE`, not a parse error. A form with the default policy `'warn'` gives the same results as before, and prints a warning for these cases in dev mode.
- **react:** replace the definition of a form with the method replaceDefinition  ([#663](https://github.com/golemui/golemui/pull/663))
  `WidgetRenderer` of `@golemui/react` is a memo component, so its type is a `MemoExoticComponent`. When a layout or a repeater renders, a child renders again only for a new `widget` object. A custom widget that reads a value that changes from the render of its parent, and not from its widget hook, does not render again when its parent renders.
- **core:** replace the definition of a form with the action REPLACE_DEFINITION  ([#662](https://github.com/golemui/golemui/pull/662))
  the type `Action` of `@golemui/core` has the new member `REPLACE_DEFINITION`. A middleware with a `switch` over every action type, and a check that no type is left, does not compile until it has a case for it.

### ❤️ Thank You

- Joan Llenas @joanllenas
- Raúl Jiménez @Elecash

## 3.0.0-alpha.2 (2026-11-30)

### 🚀 Features

- ⚠️  remove the widget records from the form state and reject two kinds of written uid ([#649](https://github.com/golemui/golemui/pull/649))
- ⚠️  require a unique uid in the whole form definition ([#644](https://github.com/golemui/golemui/pull/644))
- add tooltips ([#643](https://github.com/golemui/golemui/pull/643))
- add navigation widgets ([#642](https://github.com/golemui/golemui/pull/642))
- ⚠️  require Vue 3.5 and move the internal helpers out of the main entry of @golemui/core ([#639](https://github.com/golemui/golemui/pull/639))
- add new ui components and display widgets ([#637](https://github.com/golemui/golemui/pull/637))
- ⚠️  rename the menu action widget to menuButton ([#635](https://github.com/golemui/golemui/pull/635))
- **gui-components:** add range inputs ([#634](https://github.com/golemui/golemui/pull/634))

### 🩹 Fixes

- **core:** read the widget instances in the view model, the actions and the form events ([#647](https://github.com/golemui/golemui/pull/647))
- **core:** reject the type repeater on a display, layout or action widget ([#630](https://github.com/golemui/golemui/pull/630))

### 🔥 Performance

- **core:** faster derives for widgets without children and for translator results ([#645](https://github.com/golemui/golemui/pull/645))
- **core:** resolve the fields and props of a widget from its compiled form ([#638](https://github.com/golemui/golemui/pull/638))
- **core:** evaluate the conditions of repeater rows without a new text for each row ([#636](https://github.com/golemui/golemui/pull/636))
- **core:** build the row widgets of a repeater only when its rows change ([#633](https://github.com/golemui/golemui/pull/633))

### ⚠️  Breaking Changes

- remove the widget records from the form state and reject two kinds of written uid  ([#649](https://github.com/golemui/golemui/pull/649))
  the form state has no maps of the widgets by uid any more, and a form definition cannot use two kinds of written uid.
  - `State` no longer has `flatForm`, `resolvedSources`, `calculatedWidgets`, `widgetFlags`, `repeaterItemScopes` and `repeaterRows`. A middleware that read them reads `state.instances`: each widget instance has its `uid`, `source`, `flags`, `calculated` and `rowIndexes`, with its `children` and the `rows` of a repeater below it.
  - A written `uid` cannot be a name that every JavaScript object has: `toString`, `constructor`, `__proto__` and the other members of `Object.prototype`. Such a form now starts with error code 22. Inside a repeater row such a uid started with no error before.
  - A written `uid` cannot end with an index in brackets, such as `phone[0]`. Such a form now starts with error code 22. Give the widget a uid without the index.
- require a unique uid in the whole form definition  ([#644](https://github.com/golemui/golemui/pull/644))
- require Vue 3.5 and move the internal helpers out of the main entry of @golemui/core  ([#639](https://github.com/golemui/golemui/pull/639))
  two changes of the package surface.
  @golemui/core: filterTap, assertNoPropCollisions, cloneObject and shortUUID are internal helpers in @golemui/core/internals, which is not public API. makeRepeaterItemConfig is removed. Copy a helper into your code if you used it.
  @golemui/vue and @golemui/gui-vue need Vue 3.5 or later. The optional vue peer of @golemui/gui-components is ^3.5.0, which its generated Vue typings already needed.
- rename the menu action widget to menuButton  ([#635](https://github.com/golemui/golemui/pull/635))

### ❤️ Thank You

- Joan Llenas
- Raúl Jiménez @Elecash

## 3.0.0-alpha.1 (2026-11-23)

### 🚀 Features

- add getData to the form components ([#627](https://github.com/golemui/golemui/pull/627))
- **core:** name the widget that sent a form event ([#626](https://github.com/golemui/golemui/pull/626))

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

This was a version bump only for core to align it with other projects, there were no code changes.

## 2.3.0-rc.0 (2026-11-17)

This was a version bump only for core to align it with other projects, there were no code changes.

## 2.2.1 (2026-11-16)

### 🩹 Fixes

- **gui-mcp:** report a repeated widget uid in the form validator ([#581](https://github.com/golemui/golemui/pull/581))
- **core:** give $log to templates and i18n params ([#579](https://github.com/golemui/golemui/pull/579))

### ❤️ Thank You

- Joan Llenas

## 2.2.1-rc.0 (2026-11-16)

### 🩹 Fixes

- **gui-mcp:** report a repeated widget uid in the form validator ([#581](https://github.com/golemui/golemui/pull/581))
- **core:** give $log to templates and i18n params ([#579](https://github.com/golemui/golemui/pull/579))

### ❤️ Thank You

- Joan Llenas

## 2.2.0 (2026-11-13)

This was a version bump only for core to align it with other projects, there were no code changes.

## 2.2.0-rc.2 (2026-11-13)

This was a version bump only for core to align it with other projects, there were no code changes.

## 2.2.0-rc.1 (2026-11-12)

This was a version bump only for core to align it with other projects, there were no code changes.

## 2.2.0-rc.0 (2026-11-12)

This was a version bump only for core to align it with other projects, there were no code changes.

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
- **core:** move touched state, errors and overrides with a removed repeater row ([#558](https://github.com/golemui/golemui/pull/558))
- **core:** translate shown errors on a language change and validate once on submit ([#556](https://github.com/golemui/golemui/pull/556))
- **core:** ignore hidden inputs and update isFormValid on injected issues ([#555](https://github.com/golemui/golemui/pull/555))
- **core:** report invalid definitions and failing validators in form health ([#551](https://github.com/golemui/golemui/pull/551))
- **core:** read data paths through null parents and own keys only ([#547](https://github.com/golemui/golemui/pull/547))
- **core:** keep value types and visible values in form data ([#536](https://github.com/golemui/golemui/pull/536))
- **core:** avoid finding prototype keys ([299e26cc](https://github.com/golemui/golemui/commit/299e26cc))
- add resolveItemRenderer to fall back to the default renderer for an unknown name ([b74e0e6a](https://github.com/golemui/golemui/commit/b74e0e6a))

### ❤️ Thank You

- Mud Scientist @mudscientist
- Raúl Jiménez @Elecash

## 2.1.1-rc.0 (2026-11-03)

### 🩹 Fixes

- keep the state of a repeater row when another row is removed ([#562](https://github.com/golemui/golemui/pull/562))
- **core:** move touched state, errors and overrides with a removed repeater row ([#558](https://github.com/golemui/golemui/pull/558))
- **core:** translate shown errors on a language change and validate once on submit ([#556](https://github.com/golemui/golemui/pull/556))
- **core:** ignore hidden inputs and update isFormValid on injected issues ([#555](https://github.com/golemui/golemui/pull/555))
- **core:** report invalid definitions and failing validators in form health ([#551](https://github.com/golemui/golemui/pull/551))
- **core:** read data paths through null parents and own keys only ([#547](https://github.com/golemui/golemui/pull/547))
- **core:** keep value types and visible values in form data ([#536](https://github.com/golemui/golemui/pull/536))
- **core:** avoid finding prototype keys ([299e26cc](https://github.com/golemui/golemui/commit/299e26cc))
- add resolveItemRenderer to fall back to the default renderer for an unknown name ([b74e0e6a](https://github.com/golemui/golemui/commit/b74e0e6a))

### ❤️ Thank You

- Mud Scientist @mudscientist
- Raúl Jiménez @Elecash

## 2.1.0 (2026-10-30)

### 🚀 Features

- **core:** add the repeater row to form events ([#481](https://github.com/golemui/golemui/pull/481))

### 🩹 Fixes

- **core:** keep a param named __proto__ in i18n params ([#483](https://github.com/golemui/golemui/pull/483))
- **core:** keep the index of hidden rows in a repeater of plain values ([#482](https://github.com/golemui/golemui/pull/482))
- **core:** reject prototype segments in data paths ([#469](https://github.com/golemui/golemui/pull/469))
- **core:** reject code execution paths in reactive expressions ([#466](https://github.com/golemui/golemui/pull/466))
- **core:** translate nested string properties in objects and arrays ([#458](https://github.com/golemui/golemui/pull/458))

### ❤️ Thank You

- Mud Scientist @mudscientist
- Raúl Jiménez @Elecash

## 2.1.0-rc.3 (2026-10-30)

This was a version bump only for core to align it with other projects, there were no code changes.

## 2.1.0-rc.2 (2026-10-29)

### 🚀 Features

- **core:** add the repeater row to form events ([#481](https://github.com/golemui/golemui/pull/481))

### 🩹 Fixes

- **core:** keep a param named __proto__ in i18n params ([#483](https://github.com/golemui/golemui/pull/483))
- **core:** keep the index of hidden rows in a repeater of plain values ([#482](https://github.com/golemui/golemui/pull/482))

### ❤️ Thank You

- Mud Scientist @mudscientist

## 2.1.0-rc.1 (2026-10-23)

### 🩹 Fixes

- **core:** reject prototype segments in data paths ([#469](https://github.com/golemui/golemui/pull/469))
- **core:** reject code execution paths in reactive expressions ([#466](https://github.com/golemui/golemui/pull/466))
- **core:** translate nested string properties in objects and arrays ([#458](https://github.com/golemui/golemui/pull/458))

### ❤️ Thank You

- Mud Scientist @mudscientist
- Raúl Jiménez @Elecash

## 2.1.0-rc.0 (2026-10-15)

This was a version bump only for core to align it with other projects, there were no code changes.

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

This was a version bump only for core to align it with other projects, there were no code changes.

## 2.0.0-rc.4 (2026-10-11)

This was a version bump only for core to align it with other projects, there were no code changes.

## 2.0.0-rc.3 (2026-10-11)

This was a version bump only for core to align it with other projects, there were no code changes.

## 2.0.0-rc.2 (2026-10-10)

This was a version bump only for core to align it with other projects, there were no code changes.

## 2.0.0-rc.1 (2026-10-09)

This was a version bump only for core to align it with other projects, there were no code changes.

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

This was a version bump only for core to align it with other projects, there were no code changes.

## 1.6.0-rc.0 (2026-10-02)

### 🚀 Features

- **schemas:** convert a JSON Schema into a form definition ([#402](https://github.com/golemui/golemui/pull/402))

### ❤️ Thank You

- Mud Scientist @mudscientist

## 1.5.1 (2026-09-23)

### 🩹 Fixes

- **core:** only declare the packages the bundle loads ([#393](https://github.com/golemui/golemui/pull/393))

### ❤️ Thank You

- Mud Scientist @mudscientist

## 1.5.1-rc.0 (2026-09-23)

### 🩹 Fixes

- **core:** only declare the packages the bundle loads ([#393](https://github.com/golemui/golemui/pull/393))

### ❤️ Thank You

- Mud Scientist @mudscientist

## 1.5.0 (2026-09-14)

### 🚀 Features

- **core:** add widget preloading for synchronous component access ([#330](https://github.com/golemui/golemui/pull/330))

### 🩹 Fixes

- **core:** deterministic function widget uids and default language ([#329](https://github.com/golemui/golemui/pull/329))

### ❤️ Thank You

- Mud Scientist @mudscientist

## 1.5.0-rc.2 (2026-09-14)

This was a version bump only for core to align it with other projects, there were no code changes.

## 1.5.0-rc.1 (2026-09-07)

This was a version bump only for core to align it with other projects, there were no code changes.

## 1.5.0-rc.0 (2026-09-04)

### 🚀 Features

- **core:** add widget preloading for synchronous component access ([#330](https://github.com/golemui/golemui/pull/330))

### 🩹 Fixes

- **core:** deterministic function widget uids and default language ([#329](https://github.com/golemui/golemui/pull/329))

### ❤️ Thank You

- Mud Scientist @mudscientist

## 1.4.0 (2026-08-26)

### 🚀 Features

- **core:** remove the no-op mount actions and the blur-time function widget re-resolve ([#303](https://github.com/golemui/golemui/pull/303))
- **core:** add WidgetViewModel and the rows templateData field ([#294](https://github.com/golemui/golemui/pull/294))
- **core:** compute the widget set from data on every action ([#290](https://github.com/golemui/golemui/pull/290))

### 🩹 Fixes

- **core:** copy a function widget result before writing uid and path ([#311](https://github.com/golemui/golemui/pull/311))
- **core:** find override targets in resolvedSources so hidden widgets are reachable ([#313](https://github.com/golemui/golemui/pull/313))
- **core:** omit repeater rows an errored derive never resolved ([#312](https://github.com/golemui/golemui/pull/312))
- **core:** discard the whole derive when one of its passes fails ([#309](https://github.com/golemui/golemui/pull/309))
- **core:** find function widget controls by the path they own ([#308](https://github.com/golemui/golemui/pull/308))
- **core:** copy data containers on write instead of mutating the previous state ([#305](https://github.com/golemui/golemui/pull/305))
- **core:** exclude the widgets inside a hidden layout from validation, touch and submit data ([#304](https://github.com/golemui/golemui/pull/304))

### 🔥 Performance

- **core:** cache compiled expressions by their source string ([437ee072](https://github.com/golemui/golemui/commit/437ee072))
- **core:** compute isFormValid once per validation action ([d831e98c](https://github.com/golemui/golemui/commit/d831e98c))
- **core:** check flag fields before resolving widgets in the flags pass ([95e8c029](https://github.com/golemui/golemui/commit/95e8c029))
- **core:** skip the row widget copy when it has no when expression ([af259461](https://github.com/golemui/golemui/commit/af259461))
- **core:** reuse widget references when a recompute produces equal content ([#289](https://github.com/golemui/golemui/pull/289))

### ❤️ Thank You

- Mud Scientist @mudscientist
- Raúl Jiménez @Elecash

## 1.4.0-rc.0 (2026-08-26)

### 🚀 Features

- **core:** remove the no-op mount actions and the blur-time function widget re-resolve ([#303](https://github.com/golemui/golemui/pull/303))
- **core:** add WidgetViewModel and the rows templateData field ([#294](https://github.com/golemui/golemui/pull/294))
- **core:** compute the widget set from data on every action ([#290](https://github.com/golemui/golemui/pull/290))

### 🩹 Fixes

- **core:** copy a function widget result before writing uid and path ([#311](https://github.com/golemui/golemui/pull/311))
- **core:** find override targets in resolvedSources so hidden widgets are reachable ([#313](https://github.com/golemui/golemui/pull/313))
- **core:** omit repeater rows an errored derive never resolved ([#312](https://github.com/golemui/golemui/pull/312))
- **core:** discard the whole derive when one of its passes fails ([#309](https://github.com/golemui/golemui/pull/309))
- **core:** find function widget controls by the path they own ([#308](https://github.com/golemui/golemui/pull/308))
- **core:** copy data containers on write instead of mutating the previous state ([#305](https://github.com/golemui/golemui/pull/305))
- **core:** exclude the widgets inside a hidden layout from validation, touch and submit data ([#304](https://github.com/golemui/golemui/pull/304))

### 🔥 Performance

- **core:** cache compiled expressions by their source string ([437ee072](https://github.com/golemui/golemui/commit/437ee072))
- **core:** compute isFormValid once per validation action ([d831e98c](https://github.com/golemui/golemui/commit/d831e98c))
- **core:** check flag fields before resolving widgets in the flags pass ([95e8c029](https://github.com/golemui/golemui/commit/95e8c029))
- **core:** skip the row widget copy when it has no when expression ([af259461](https://github.com/golemui/golemui/commit/af259461))
- **core:** reuse widget references when a recompute produces equal content ([#289](https://github.com/golemui/golemui/pull/289))

### ❤️ Thank You

- Mud Scientist @mudscientist
- Raúl Jiménez @Elecash

## 1.3.0 (2026-08-16)

This was a version bump only for core to align it with other projects, there were no code changes.

## 1.3.0-rc.0 (2026-08-14)

This was a version bump only for core to align it with other projects, there were no code changes.

## 1.2.1 (2026-08-11)

### 🩹 Fixes

- date time intermediate states and commit on blur ([#265](https://github.com/golemui/golemui/pull/265))
- **core:** inputs added after form interaction no longer show errors before being touched ([#263](https://github.com/golemui/golemui/pull/263))

### ❤️ Thank You

- Mud Scientist @mudscientist
- Raúl Jiménez @Elecash

## 1.2.1-rc.0 (2026-08-11)

### 🩹 Fixes

- date time intermediate states and commit on blur ([#265](https://github.com/golemui/golemui/pull/265))
- **core:** inputs added after form interaction no longer show errors before being touched ([#263](https://github.com/golemui/golemui/pull/263))

### ❤️ Thank You

- Mud Scientist @mudscientist
- Raúl Jiménez @Elecash

## 1.2.0 (2026-08-04)

### 🩹 Fixes

- **mcp:** correct lit and vanilla submit event names in DX grounding ([47cf777f](https://github.com/golemui/golemui/commit/47cf777f))
- **core:** deterministic uids for widgets ([#229](https://github.com/golemui/golemui/pull/229))
- **core:** make WithWidget and WidgetLoaders public-only ([#228](https://github.com/golemui/golemui/pull/228))
- allow inject validations from event handlers ([#231](https://github.com/golemui/golemui/pull/231))

### ❤️ Thank You

- Mud Scientist @mudscientist
- Raúl Jiménez @Elecash
- Raúl Jiménez @Elecash

## 1.1.1-rc.3 (2026-08-04)

This was a version bump only for core to align it with other projects, there were no code changes.

## 1.1.1-rc.2 (2026-08-03)

This was a version bump only for core to align it with other projects, there were no code changes.

## 1.1.1-rc.1 (2026-08-02)

This was a version bump only for core to align it with other projects, there were no code changes.

## 1.1.1-rc.0 (2026-08-01)

### 🩹 Fixes

- **mcp:** correct lit and vanilla submit event names in DX grounding ([47cf777f](https://github.com/golemui/golemui/commit/47cf777f))
- **core:** deterministic uids for widgets ([#229](https://github.com/golemui/golemui/pull/229))
- **core:** make WithWidget and WidgetLoaders public-only ([#228](https://github.com/golemui/golemui/pull/228))
- allow inject validations from event handlers ([#231](https://github.com/golemui/golemui/pull/231))

### ❤️ Thank You

- Mud Scientist @mudscientist
- Raúl Jiménez @Elecash
- Raúl Jiménez @Elecash

## 1.1.0 (2026-07-21)

### 🚀 Features

- `$fn` host functions for reactive expressions ([#227](https://github.com/golemui/golemui/pull/227))
- add $item / $index scope to repeater templates ([#222](https://github.com/golemui/golemui/pull/222))

### ❤️ Thank You

- Mud Scientist @mudscientist

## 1.0.3 (2026-07-02)

### 🩹 Fixes

- runtime functions were failing on init ([#216](https://github.com/golemui/golemui/pull/216))

### ❤️ Thank You

- Raúl Jiménez @Elecash

## 1.0.2 (2026-06-26)

This was a version bump only for core to align it with other projects, there were no code changes.

## 1.0.1 (2026-06-15)

This was a version bump only for core to align it with other projects, there were no code changes.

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

This was a version bump only for core to align it with other projects, there were no code changes.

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

This was a version bump only for core to align it with other projects, there were no code changes.

## 1.0.0-rc.2 (2026-06-10)

This was a version bump only for core to align it with other projects, there were no code changes.

## 1.0.0-rc.1 (2026-06-10)

This was a version bump only for core to align it with other projects, there were no code changes.

## 1.0.0-rc.0 (2026-06-09)

This was a version bump only for core to align it with other projects, there were no code changes.

## 0.17.0 (2026-06-08)

### 🚀 Features

- **core:** validation-aware submit buttons ([#167](https://github.com/golemui/golemui/pull/167))

### 🩹 Fixes

- **core:** form-widget fixes ([#165](https://github.com/golemui/golemui/pull/165))
- **core:** action label should be optional ([#164](https://github.com/golemui/golemui/pull/164))
- **core:** sync touched on widgets added after VALIDATE_ALL ([#163](https://github.com/golemui/golemui/pull/163))
- **core:** clear `data` after an input widget is removed ([#157](https://github.com/golemui/golemui/pull/157))

### ❤️ Thank You

- Mud Scientist @mudscientist

## 0.16.2 (2026-05-30)

This was a version bump only for core to align it with other projects, there were no code changes.

## 0.16.1 (2026-05-30)

This was a version bump only for core to align it with other projects, there were no code changes.

## 0.16.0 (2026-05-30)

### 🚀 Features

- **core:** improved string interpolation with full expression support ([#143](https://github.com/golemui/golemui/pull/143))

### ❤️ Thank You

- mudscientist

## 0.15.1 (2026-05-27)

This was a version bump only for core to align it with other projects, there were no code changes.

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

This was a version bump only for core to align it with other projects, there were no code changes.

## 0.13.3 (2026-05-19)

This was a version bump only for core to align it with other projects, there were no code changes.

## 0.13.2 (2026-05-19)

This was a version bump only for core to align it with other projects, there were no code changes.

## 0.13.1 (2026-05-18)

This was a version bump only for core to align it with other projects, there were no code changes.

## 0.13.0 (2026-05-18)

### 🚀 Features

- **core,gui-shared:** introduce /internals subpath ([#90](https://github.com/golemui/golemui/pull/90))

### ❤️ Thank You

- mudscientist

## 0.12.2 (2026-05-16)

This was a version bump only for core to align it with other projects, there were no code changes.

## 0.12.1 (2026-05-16)

### 🩹 Fixes

- **schemas:** fix json schema deployment when releasing - pt.2 ([#88](https://github.com/golemui/golemui/pull/88))

### ❤️ Thank You

- mudscientist

## 0.12.0 (2026-05-16)

This was a version bump only for core to align it with other projects, there were no code changes.