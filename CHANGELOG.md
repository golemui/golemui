## 3.0.0-alpha.8 (2026-12-31)

### 🚀 Features

- **gui-react:** show a complete app with GuiApp ([#769](https://github.com/golemui/golemui/pull/769))

### 🩹 Fixes

- **apps:** keep the typed text after a write of another record ([#768](https://github.com/golemui/golemui/pull/768))
- **apps,gui-validators,gui-shared:** correct a wrong pattern or format and the text of an integer ([#767](https://github.com/golemui/golemui/pull/767))
- **lit-utils:** write a style value on the server only when it is one value ([#765](https://github.com/golemui/golemui/pull/765))

### ❤️ Thank You

- Joan Llenas @joanllenas
- Raúl Jiménez @Elecash

## 3.0.0-alpha.7 (2026-12-30)

### 🚀 Features

- **apps:** let an agent change a running app ([#753](https://github.com/golemui/golemui/pull/753))
- **apps:** give a page its first values ([#755](https://github.com/golemui/golemui/pull/755))
- **apps:** describe the issues of an app document to a language model ([#757](https://github.com/golemui/golemui/pull/757))
- **apps:** check the reads of an answer against the declaration of its request ([#758](https://github.com/golemui/golemui/pull/758))
- **apps:** describe the format of an app document to a language model ([#759](https://github.com/golemui/golemui/pull/759))
- **gui-lit:** show a complete app with <gui-app> ([#754](https://github.com/golemui/golemui/pull/754))
- **gui-shared:** add the texts of the widgets for a language model ([#762](https://github.com/golemui/golemui/pull/762))
- ⚠️  **gui-validators:** use one rule for an input with no value ([#761](https://github.com/golemui/golemui/pull/761))

### 🩹 Fixes

- **core,vue,gui-components,gui-shared,gui-lit,gui-react,gui-vue,gui-angular:** show the label of a dropdown value and the part with a wrong input ([#763](https://github.com/golemui/golemui/pull/763))
- **gui-components:** check the same text of a link address that the link gets ([#756](https://github.com/golemui/golemui/pull/756))
- **gui-components,gui-lit,gui-react,gui-vue,gui-angular:** correct picked option values and the blur of range inputs ([#760](https://github.com/golemui/golemui/pull/760))

### ⚠️  Breaking Changes

- **gui-validators:** use one rule for an input with no value  ([#761](https://github.com/golemui/golemui/pull/761))
  an optional input accepts `null` and an empty text, and no other rule of its validator checks them. Add `required: true` where the form must refuse them, for example for a checkbox with `const: true`. A required input with no value shows `messages.required`, then `messages.invalid`, then "This field is required". An empty text in `messages` counts as no text. An input of one date or time with an incomplete entry stops the submit, also when it has no validator. The submitted data and the `custom` validators do not change.

### ❤️ Thank You

- Joan Llenas @joanllenas

## 3.0.0-alpha.6 (2026-12-24)

### 🚀 Features

- ⚠️  add gui-link and the link widget ([#692](https://github.com/golemui/golemui/pull/692))
- add the card component and widget ([#693](https://github.com/golemui/golemui/pull/693))
- add the chart widget ([#694](https://github.com/golemui/golemui/pull/694))
- render as a div the root of a form without a submit button ([#696](https://github.com/golemui/golemui/pull/696))
- ⚠️  one API for a custom widget in React, Vue, Lit and Angular ([#717](https://github.com/golemui/golemui/pull/717))
- add the pie type to the chart widget ([#716](https://github.com/golemui/golemui/pull/716))
- ⚠️  type the validator and the filter text of a custom input widget ([#719](https://github.com/golemui/golemui/pull/719))
- ⚠️  fail the convert command on a lost field and on a wrong flag ([#720](https://github.com/golemui/golemui/pull/720))
- send the picked row in the click event of the chart widget ([#725](https://github.com/golemui/golemui/pull/725))
- ⚠️  install one package for a framework and import one stylesheet ([#726](https://github.com/golemui/golemui/pull/726))
- send click when the user picks a row of the table widget ([#728](https://github.com/golemui/golemui/pull/728))
- show a started form store in the form components ([#731](https://github.com/golemui/golemui/pull/731))
- **apps:** add the catalog of the widgets ([#695](https://github.com/golemui/golemui/pull/695))
- **apps:** add the validator of a page body ([#699](https://github.com/golemui/golemui/pull/699))
- **apps:** add the validator of an app document ([#701](https://github.com/golemui/golemui/pull/701))
- **apps:** check the expressions of a page body and of an app document ([#718](https://github.com/golemui/golemui/pull/718))
- **apps:** check the first values, the children and the images of a page ([#722](https://github.com/golemui/golemui/pull/722))
- **apps:** change an app document with a batch of JSON Patch operations ([#727](https://github.com/golemui/golemui/pull/727))
- **apps:** change the widgets of an app document by their names ([#733](https://github.com/golemui/golemui/pull/733))
- **apps:** run one page body ([#734](https://github.com/golemui/golemui/pull/734))
- **apps:** load the sources of an app ([#736](https://github.com/golemui/golemui/pull/736))
- **apps:** run the handlers of an app document ([#737](https://github.com/golemui/golemui/pull/737))
- **apps:** open and close the dialogs of an app document ([#738](https://github.com/golemui/golemui/pull/738))
- **apps:** follow the address and ask about unsaved changes ([#739](https://github.com/golemui/golemui/pull/739))
- **apps:** keep secret and typed values inside a running app ([#740](https://github.com/golemui/golemui/pull/740))
- ⚠️  **core:** key $errors by the whole path of an input and add the injected issues ([#721](https://github.com/golemui/golemui/pull/721))
- ⚠️  **core:** check a value with the validators of all active states ([#724](https://github.com/golemui/golemui/pull/724))
- ⚠️  **core:** send no submit event of a stopped form and limit a computation ([#730](https://github.com/golemui/golemui/pull/730))
- **gui-lit:** show a page of an app with <gui-app> ([#735](https://github.com/golemui/golemui/pull/735))

### 🩹 Fixes

- resolve the types of the packages with the nodenext module resolution ([#703](https://github.com/golemui/golemui/pull/703))
- keep the focus in the table when its rows change ([#729](https://github.com/golemui/golemui/pull/729))
- **core:** support input paths such as toString and hasOwnProperty ([#702](https://github.com/golemui/golemui/pull/702))
- **gui-components:** pending issues ([#698](https://github.com/golemui/golemui/pull/698))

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
- fail the convert command on a lost field and on a wrong flag  ([#720](https://github.com/golemui/golemui/pull/720))
  the `convert` command of `@golemui/schemas` fails on a lost field and on a wrong flag, and two types of a preset change.
  - `golemui-schemas convert` ends with exit code 1 and writes no form when a diagnostic is an `error`, for example for a field that no widget can edit. Set `skip: true` for such a field, correct a wrong schema, or pass `--fail-on none`.
  - `golemui-schemas` refuses an unknown flag, a flag with no value, a value for `--force` and an argument that the command does not read. Before, it ignored them.
  - `fromJsonSchema` with the gui preset gives the diagnostic `empty-object` the severity `error` for an object that declares no property. It was `warning`. A `$ref` that only points back to itself gives the error `unresolved-ref`, and not the warning `recursive-ref`.
  - The type `Preset` of `@golemui/schemas/json-schema` has no `group`, and the type `GroupOptions` is removed. Delete `group` from a preset. A rule that called it calls a function of the preset module.
  - The type `WidgetBuilder` returns `BuildResult`. Code that calls a builder checks for `null`, `undefined` and a list before it reads the widget.
- type the validator and the filter text of a custom input widget  ([#719](https://github.com/golemui/golemui/pull/719))
- one API for a custom widget in React, Vue, Lit and Angular  ([#717](https://github.com/golemui/golemui/pull/717))
- add gui-link and the link widget  ([#692](https://github.com/golemui/golemui/pull/692))

### ❤️ Thank You

- Joan Llenas @joanllenas
- Raúl Jiménez @Elecash

## 3.0.0-alpha.5 (2026-12-15)

### 🚀 Features

- **apps:** add the package and the types of an app document ([#690](https://github.com/golemui/golemui/pull/690))
- **apps:** add the decoder and the JSON Schema of an app document ([#691](https://github.com/golemui/golemui/pull/691))

### ❤️ Thank You

- Joan Llenas @joanllenas

## 3.0.0-alpha.4 (2026-12-14)

### 🚀 Features

- ⚠️  show a fallback for a widget with an error, and send the widgetErrors event ([#685](https://github.com/golemui/golemui/pull/685))
- ⚠️  **core:** evaluate a rule of a validator object that is exactly one {{ }} ([#682](https://github.com/golemui/golemui/pull/682))
- ⚠️  **core:** send a click event from a display widget ([#683](https://github.com/golemui/golemui/pull/683))
- ⚠️  **core:** give an expression error to its widget and keep the form health ok ([#684](https://github.com/golemui/golemui/pull/684))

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

- **angular:** replace the definition of a form with the method replaceDefinition ([c6e91a9a](https://github.com/golemui/golemui/commit/c6e91a9a))
- ⚠️  **core:** replace the definition of a form with the action REPLACE_DEFINITION ([#662](https://github.com/golemui/golemui/pull/662))
- ⚠️  **core:** stop an expression evaluation that needs too much work ([#664](https://github.com/golemui/golemui/pull/664))
- **core:** export the checked tree and the evaluator of an expression ([#665](https://github.com/golemui/golemui/pull/665))
- **core:** read keys of meta as scope values with the config key metaScopeRoots ([#666](https://github.com/golemui/golemui/pull/666))
- ⚠️  **core:** keep the type of a value that is exactly one {{ }} ([#667](https://github.com/golemui/golemui/pull/667))
- ⚠️  **core:** keep the result of a value that is exactly one {{ }} ([#680](https://github.com/golemui/golemui/pull/680))
- ⚠️  **core:** accept a value that is exactly one {{ }} in the types, the JSON Schemas and the MCP validator ([#681](https://github.com/golemui/golemui/pull/681))
- **gui-mcp:** warn about a custom widget type without a hyphen, and name the closest built-in type ([#669](https://github.com/golemui/golemui/pull/669))
- **lit:** replace the definition of a form with the method replaceDefinition ([081737cf](https://github.com/golemui/golemui/commit/081737cf))
- ⚠️  **react:** replace the definition of a form with the method replaceDefinition ([#663](https://github.com/golemui/golemui/pull/663))
- **vue:** replace the definition of a form with the method replaceDefinition ([d66fc309](https://github.com/golemui/golemui/commit/d66fc309))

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
- Raúl Jiménez @Elecash

## 3.0.0-alpha.2 (2026-11-30)

### 🚀 Features

- ⚠️  rename the menu action widget to menuButton ([#635](https://github.com/golemui/golemui/pull/635))
- add new ui components and display widgets ([#637](https://github.com/golemui/golemui/pull/637))
- ⚠️  require Vue 3.5 and move the internal helpers out of the main entry of @golemui/core ([#639](https://github.com/golemui/golemui/pull/639))
- add navigation widgets ([#642](https://github.com/golemui/golemui/pull/642))
- add tooltips ([#643](https://github.com/golemui/golemui/pull/643))
- ⚠️  require a unique uid in the whole form definition ([#644](https://github.com/golemui/golemui/pull/644))
- ⚠️  remove the widget records from the form state and reject two kinds of written uid ([#649](https://github.com/golemui/golemui/pull/649))
- **gui-components:** add range inputs ([#634](https://github.com/golemui/golemui/pull/634))

### 🩹 Fixes

- **core:** reject the type repeater on a display, layout or action widget ([#630](https://github.com/golemui/golemui/pull/630))
- **core:** read the widget instances in the view model, the actions and the form events ([#647](https://github.com/golemui/golemui/pull/647))

### 🔥 Performance

- **core:** build the row widgets of a repeater only when its rows change ([#633](https://github.com/golemui/golemui/pull/633))
- **core:** evaluate the conditions of repeater rows without a new text for each row ([#636](https://github.com/golemui/golemui/pull/636))
- **core:** resolve the fields and props of a widget from its compiled form ([#638](https://github.com/golemui/golemui/pull/638))
- **core:** faster derives for widgets without children and for translator results ([#645](https://github.com/golemui/golemui/pull/645))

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

- ⚠️  remove the gui.* builder and the @golemui/dx package ([#610](https://github.com/golemui/golemui/pull/610))
- ⚠️  remove functions from form definitions ([#612](https://github.com/golemui/golemui/pull/612))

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
- **angular:** start the form one time for one new config ([#583](https://github.com/golemui/golemui/pull/583))
- **angular:** apply an early setHealth call after the form has started ([#587](https://github.com/golemui/golemui/pull/587))
- **core:** give $log to templates and i18n params ([#579](https://github.com/golemui/golemui/pull/579))
- **dx:** run a button onClick handler only on click ([#585](https://github.com/golemui/golemui/pull/585))
- **gui-lit:** keep the selected tab and open sections of a moved form ([#584](https://github.com/golemui/golemui/pull/584))
- **gui-mcp:** report a repeated widget uid in the form validator ([#581](https://github.com/golemui/golemui/pull/581))
- **lit:** do not report ok before an error of the form start ([#580](https://github.com/golemui/golemui/pull/580))
- **lit:** give a call right after a new config to the new form ([#593](https://github.com/golemui/golemui/pull/593))
- **lit,angular:** ignore a late call of a widget after a new config ([#591](https://github.com/golemui/golemui/pull/591))
- **react:** give a call from a host effect after a new config to the new form ([#594](https://github.com/golemui/golemui/pull/594))
- **react,vue:** use the formName of a new config ([#586](https://github.com/golemui/golemui/pull/586))
- **vue:** follow the translator of a new config ([#582](https://github.com/golemui/golemui/pull/582))

### ❤️ Thank You

- Joan Llenas

## 2.2.1-rc.0 (2026-11-16)

### 🩹 Fixes

- keep the keyboard focus in a repeater when the host removes its row ([#589](https://github.com/golemui/golemui/pull/589))
- **angular:** start the form one time for one new config ([#583](https://github.com/golemui/golemui/pull/583))
- **angular:** apply an early setHealth call after the form has started ([#587](https://github.com/golemui/golemui/pull/587))
- **core:** give $log to templates and i18n params ([#579](https://github.com/golemui/golemui/pull/579))
- **dx:** run a button onClick handler only on click ([#585](https://github.com/golemui/golemui/pull/585))
- **gui-lit:** keep the selected tab and open sections of a moved form ([#584](https://github.com/golemui/golemui/pull/584))
- **gui-mcp:** report a repeated widget uid in the form validator ([#581](https://github.com/golemui/golemui/pull/581))
- **lit:** do not report ok before an error of the form start ([#580](https://github.com/golemui/golemui/pull/580))
- **lit:** give a call right after a new config to the new form ([#593](https://github.com/golemui/golemui/pull/593))
- **lit,angular:** ignore a late call of a widget after a new config ([#591](https://github.com/golemui/golemui/pull/591))
- **react:** give a call from a host effect after a new config to the new form ([#594](https://github.com/golemui/golemui/pull/594))
- **react,vue:** use the formName of a new config ([#586](https://github.com/golemui/golemui/pull/586))
- **vue:** follow the translator of a new config ([#582](https://github.com/golemui/golemui/pull/582))

### ❤️ Thank You

- Joan Llenas

## 2.2.0 (2026-11-13)

### 🚀 Features

- the repeater respects readonly and disabled ([#576](https://github.com/golemui/golemui/pull/576))
- **gui-components:** add setHealth method ([#573](https://github.com/golemui/golemui/pull/573))
- **gui-components:** add badge, progress, spinner, checkbox group and rating ([#577](https://github.com/golemui/golemui/pull/577))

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

- deprecate limits to input fields ([dfc7ad74](https://github.com/golemui/golemui/commit/dfc7ad74))
- add resolveItemRenderer to fall back to the default renderer for an unknown name ([b74e0e6a](https://github.com/golemui/golemui/commit/b74e0e6a))
- keep the state of a repeater row when another row is removed ([#562](https://github.com/golemui/golemui/pull/562))
- **angular:** bind on-demand widgets before their elements first render ([9a2cd86e](https://github.com/golemui/golemui/commit/9a2cd86e))
- **angular,lit:** keep setData calls made before the form starts ([#559](https://github.com/golemui/golemui/pull/559))
- **core:** avoid finding prototype keys ([299e26cc](https://github.com/golemui/golemui/commit/299e26cc))
- **core:** keep value types and visible values in form data ([#536](https://github.com/golemui/golemui/pull/536))
- **core:** read data paths through null parents and own keys only ([#547](https://github.com/golemui/golemui/pull/547))
- **core:** report invalid definitions and failing validators in form health ([#551](https://github.com/golemui/golemui/pull/551))
- **core:** ignore hidden inputs and update isFormValid on injected issues ([#555](https://github.com/golemui/golemui/pull/555))
- **core:** translate shown errors on a language change and validate once on submit ([#556](https://github.com/golemui/golemui/pull/556))
- **core:** move touched state, errors and overrides with a removed repeater row ([#558](https://github.com/golemui/golemui/pull/558))
- **gui-angular,gui-react,gui-lit:** dropdown issues ([#549](https://github.com/golemui/golemui/pull/549))
- **gui-components:** check gui-menu's name when it opens, not when it connects ([e8a1cbb3](https://github.com/golemui/golemui/commit/e8a1cbb3))
- **gui-components:** number component issues ([#545](https://github.com/golemui/golemui/pull/545))
- **gui-components:** tags component issues ([#546](https://github.com/golemui/golemui/pull/546))
- **gui-components:** use the currency's own fraction digits by default ([#548](https://github.com/golemui/golemui/pull/548))
- **gui-components:** announce the required state of the file upload ([#552](https://github.com/golemui/golemui/pull/552))
- **gui-components:** ignore intraword underscores when detecting italic in markdown ([#550](https://github.com/golemui/golemui/pull/550))
- **gui-components:** range slider issues ([#553](https://github.com/golemui/golemui/pull/553))
- **gui-components:** issues with oneOf components ([#554](https://github.com/golemui/golemui/pull/554))
- **gui-validators:** accept an empty string in an optional string field and check uniqueItems ([#557](https://github.com/golemui/golemui/pull/557))
- **gui-vue:** keep the values of the other rows when a repeater row is removed ([#561](https://github.com/golemui/golemui/pull/561))
- **react:** cancel a pending debounced call on unmount ([#560](https://github.com/golemui/golemui/pull/560))

### ❤️ Thank You

- Mud Scientist @mudscientist
- Raúl Jiménez @Elecash
- Raúl Jiménez @Elecash

## 2.1.1-rc.0 (2026-11-03)

### 🩹 Fixes

- deprecate limits to input fields ([dfc7ad74](https://github.com/golemui/golemui/commit/dfc7ad74))
- add resolveItemRenderer to fall back to the default renderer for an unknown name ([b74e0e6a](https://github.com/golemui/golemui/commit/b74e0e6a))
- keep the state of a repeater row when another row is removed ([#562](https://github.com/golemui/golemui/pull/562))
- **angular:** bind on-demand widgets before their elements first render ([9a2cd86e](https://github.com/golemui/golemui/commit/9a2cd86e))
- **angular,lit:** keep setData calls made before the form starts ([#559](https://github.com/golemui/golemui/pull/559))
- **core:** avoid finding prototype keys ([299e26cc](https://github.com/golemui/golemui/commit/299e26cc))
- **core:** keep value types and visible values in form data ([#536](https://github.com/golemui/golemui/pull/536))
- **core:** read data paths through null parents and own keys only ([#547](https://github.com/golemui/golemui/pull/547))
- **core:** report invalid definitions and failing validators in form health ([#551](https://github.com/golemui/golemui/pull/551))
- **core:** ignore hidden inputs and update isFormValid on injected issues ([#555](https://github.com/golemui/golemui/pull/555))
- **core:** translate shown errors on a language change and validate once on submit ([#556](https://github.com/golemui/golemui/pull/556))
- **core:** move touched state, errors and overrides with a removed repeater row ([#558](https://github.com/golemui/golemui/pull/558))
- **gui-angular,gui-react,gui-lit:** dropdown issues ([#549](https://github.com/golemui/golemui/pull/549))
- **gui-components:** check gui-menu's name when it opens, not when it connects ([e8a1cbb3](https://github.com/golemui/golemui/commit/e8a1cbb3))
- **gui-components:** number component issues ([#545](https://github.com/golemui/golemui/pull/545))
- **gui-components:** tags component issues ([#546](https://github.com/golemui/golemui/pull/546))
- **gui-components:** use the currency's own fraction digits by default ([#548](https://github.com/golemui/golemui/pull/548))
- **gui-components:** announce the required state of the file upload ([#552](https://github.com/golemui/golemui/pull/552))
- **gui-components:** ignore intraword underscores when detecting italic in markdown ([#550](https://github.com/golemui/golemui/pull/550))
- **gui-components:** range slider issues ([#553](https://github.com/golemui/golemui/pull/553))
- **gui-components:** issues with oneOf components ([#554](https://github.com/golemui/golemui/pull/554))
- **gui-validators:** accept an empty string in an optional string field and check uniqueItems ([#557](https://github.com/golemui/golemui/pull/557))
- **gui-vue:** keep the values of the other rows when a repeater row is removed ([#561](https://github.com/golemui/golemui/pull/561))
- **react:** cancel a pending debounced call on unmount ([#560](https://github.com/golemui/golemui/pull/560))

### ❤️ Thank You

- Mud Scientist @mudscientist
- Raúl Jiménez @Elecash
- Raúl Jiménez @Elecash

## 2.1.0 (2026-10-30)

### 🚀 Features

- add the menu action widget ([#460](https://github.com/golemui/golemui/pull/460))
- add slider and range slider widgets ([#464](https://github.com/golemui/golemui/pull/464))
- add OTP widget and exactLength validator ([#467](https://github.com/golemui/golemui/pull/467))
- **core:** add the repeater row to form events ([#481](https://github.com/golemui/golemui/pull/481))
- **gui-angular,gui-components,gui-lit,gui-react,gui-vue:** use floating panels in framework dropdowns ([7b84f0b2](https://github.com/golemui/golemui/commit/7b84f0b2))
- **gui-components:** Add popover component ([d0f1412e](https://github.com/golemui/golemui/commit/d0f1412e))
- **gui-components:** Use floating popups controller in all pickers ([260dc317](https://github.com/golemui/golemui/commit/260dc317))
- **gui-components:** add tooltip components ([d33694fc](https://github.com/golemui/golemui/commit/d33694fc))
- **gui-components:** add dialog component ([8f071477](https://github.com/golemui/golemui/commit/8f071477))
- **gui-components:** add menu component ([ab8df0c7](https://github.com/golemui/golemui/commit/ab8df0c7))
- **gui-components:** add toast and radiogroup segmented appearence ([#462](https://github.com/golemui/golemui/pull/462))
- **gui-components:** add slider and range slider components ([345abeca](https://github.com/golemui/golemui/commit/345abeca))
- **gui-components:** add anchor arrows to tooltips ([f6877760](https://github.com/golemui/golemui/commit/f6877760))
- **gui-components:** add OTP input ([#465](https://github.com/golemui/golemui/pull/465))
- **react:** render forms in renderers without a DOM ([#440](https://github.com/golemui/golemui/pull/440))

### 🩹 Fixes

- **core:** translate nested string properties in objects and arrays ([#458](https://github.com/golemui/golemui/pull/458))
- **core:** reject code execution paths in reactive expressions ([#466](https://github.com/golemui/golemui/pull/466))
- **core:** reject prototype segments in data paths ([#469](https://github.com/golemui/golemui/pull/469))
- **core:** keep the index of hidden rows in a repeater of plain values ([#482](https://github.com/golemui/golemui/pull/482))
- **core:** keep a param named __proto__ in i18n params ([#483](https://github.com/golemui/golemui/pull/483))
- **gui-components:** avoid open pickers on focus ([f8095b45](https://github.com/golemui/golemui/commit/f8095b45))
- **gui-components:** fix dialog scroll lock ([84c214bc](https://github.com/golemui/golemui/commit/84c214bc))
- **gui-components:** give centered dialogs a set width so forms don't collapse them ([#461](https://github.com/golemui/golemui/pull/461))
- **gui-components:** line sliders up with the fields beside them in a grid row ([fe7596d6](https://github.com/golemui/golemui/commit/fe7596d6))
- **gui-components:** stop disabled="false" from leaving form controls disabled in Safari ([a77d166f](https://github.com/golemui/golemui/commit/a77d166f))
- **gui-components:** size date and time digits like the rest of the field ([b2ebbb48](https://github.com/golemui/golemui/commit/b2ebbb48))
- **gui-components:** give pill icons the pill's text color in dark mode ([2f428a96](https://github.com/golemui/golemui/commit/2f428a96))
- **gui-components:** add missing aria label and remove dead css ([#490](https://github.com/golemui/golemui/pull/490))
- **gui-components:** misc issues v2.1.0 rc.2 ([#491](https://github.com/golemui/golemui/pull/491))
- **gui-react:** fix tabs and alert hydration issues ([#441](https://github.com/golemui/golemui/pull/441))
- **lit:** keep a moved form in sync with its store and report widget load failures ([#484](https://github.com/golemui/golemui/pull/484))
- **react:** keep the form mounted on a health error, and type widgetErrorFallback on GuiForm ([#485](https://github.com/golemui/golemui/pull/485))
- **vue,angular:** keep a late widget load failure out of the newer form ([#486](https://github.com/golemui/golemui/pull/486))

### ❤️ Thank You

- Mud Scientist @mudscientist
- Raúl Jiménez @Elecash
- Raúl Jiménez @Elecash

## 2.1.0-rc.3 (2026-10-30)

### 🩹 Fixes

- **gui-components:** misc issues v2.1.0 rc.2 ([#491](https://github.com/golemui/golemui/pull/491))

### ❤️ Thank You

- Raúl Jiménez @Elecash

## 2.1.0-rc.2 (2026-10-29)

### 🚀 Features

- **core:** add the repeater row to form events ([#481](https://github.com/golemui/golemui/pull/481))

### 🩹 Fixes

- **core:** keep the index of hidden rows in a repeater of plain values ([#482](https://github.com/golemui/golemui/pull/482))
- **core:** keep a param named __proto__ in i18n params ([#483](https://github.com/golemui/golemui/pull/483))
- **gui-components:** add missing aria label and remove dead css ([#490](https://github.com/golemui/golemui/pull/490))
- **lit:** keep a moved form in sync with its store and report widget load failures ([#484](https://github.com/golemui/golemui/pull/484))
- **react:** keep the form mounted on a health error, and type widgetErrorFallback on GuiForm ([#485](https://github.com/golemui/golemui/pull/485))
- **vue,angular:** keep a late widget load failure out of the newer form ([#486](https://github.com/golemui/golemui/pull/486))

### ❤️ Thank You

- Mud Scientist @mudscientist
- Raúl Jiménez @Elecash

## 2.1.0-rc.1 (2026-10-23)

### 🚀 Features

- add the menu action widget ([#460](https://github.com/golemui/golemui/pull/460))
- add slider and range slider widgets ([#464](https://github.com/golemui/golemui/pull/464))
- add OTP widget and exactLength validator ([#467](https://github.com/golemui/golemui/pull/467))
- **gui-angular,gui-components,gui-lit,gui-react,gui-vue:** use floating panels in framework dropdowns ([7b84f0b2](https://github.com/golemui/golemui/commit/7b84f0b2))
- **gui-components:** Add popover component ([d0f1412e](https://github.com/golemui/golemui/commit/d0f1412e))
- **gui-components:** Use floating popups controller in all pickers ([260dc317](https://github.com/golemui/golemui/commit/260dc317))
- **gui-components:** add tooltip components ([d33694fc](https://github.com/golemui/golemui/commit/d33694fc))
- **gui-components:** add dialog component ([8f071477](https://github.com/golemui/golemui/commit/8f071477))
- **gui-components:** add menu component ([ab8df0c7](https://github.com/golemui/golemui/commit/ab8df0c7))
- **gui-components:** add toast and radiogroup segmented appearence ([#462](https://github.com/golemui/golemui/pull/462))
- **gui-components:** add slider and range slider components ([345abeca](https://github.com/golemui/golemui/commit/345abeca))
- **gui-components:** add anchor arrows to tooltips ([f6877760](https://github.com/golemui/golemui/commit/f6877760))
- **gui-components:** add OTP input ([#465](https://github.com/golemui/golemui/pull/465))

### 🩹 Fixes

- **core:** translate nested string properties in objects and arrays ([#458](https://github.com/golemui/golemui/pull/458))
- **core:** reject code execution paths in reactive expressions ([#466](https://github.com/golemui/golemui/pull/466))
- **core:** reject prototype segments in data paths ([#469](https://github.com/golemui/golemui/pull/469))
- **gui-components:** avoid open pickers on focus ([f8095b45](https://github.com/golemui/golemui/commit/f8095b45))
- **gui-components:** fix dialog scroll lock ([84c214bc](https://github.com/golemui/golemui/commit/84c214bc))
- **gui-components:** give centered dialogs a set width so forms don't collapse them ([#461](https://github.com/golemui/golemui/pull/461))
- **gui-components:** line sliders up with the fields beside them in a grid row ([fe7596d6](https://github.com/golemui/golemui/commit/fe7596d6))
- **gui-components:** stop disabled="false" from leaving form controls disabled in Safari ([a77d166f](https://github.com/golemui/golemui/commit/a77d166f))
- **gui-components:** size date and time digits like the rest of the field ([b2ebbb48](https://github.com/golemui/golemui/commit/b2ebbb48))
- **gui-components:** give pill icons the pill's text color in dark mode ([2f428a96](https://github.com/golemui/golemui/commit/2f428a96))

### ❤️ Thank You

- Mud Scientist @mudscientist
- Raúl Jiménez @Elecash
- Raúl Jiménez @Elecash

## 2.1.0-rc.0 (2026-10-15)

### 🚀 Features

- **react:** render forms in renderers without a DOM ([#440](https://github.com/golemui/golemui/pull/440))

### 🩹 Fixes

- **gui-react:** fix tabs and alert hydration issues ([#441](https://github.com/golemui/golemui/pull/441))

### ❤️ Thank You

- Mud Scientist @mudscientist
- Raúl Jiménez @Elecash

# 2.0.0 (2026-10-13)

### 🚀 Features

- ⚠️  **gui-components:** Make @golemui/gui-components a standalone project ([#406](https://github.com/golemui/golemui/pull/406))
- **gui-components:** simplify list api ([#421](https://github.com/golemui/golemui/pull/421))
- ⚠️  **gui-components:** require SanitizedHtml from the markdown parser ([#422](https://github.com/golemui/golemui/pull/422))

### 🩹 Fixes

- **gui-components:** add types for list fields ([d4750a7d](https://github.com/golemui/golemui/commit/d4750a7d))
- **gui-components:** read "false" as false in every boolean attribute ([#423](https://github.com/golemui/golemui/pull/423))
- **gui-components:** darker colours, accessible lists and file uploads ([801c77d1](https://github.com/golemui/golemui/commit/801c77d1))
- **gui-mcp:** correct the $errors, state-suffix and SSR guidance ([#426](https://github.com/golemui/golemui/pull/426))
- **gui-mcp:** bundle subscript and declare the core deps the bundle imports ([#427](https://github.com/golemui/golemui/pull/427))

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

- support strict CSP for client-side rendering ([#400](https://github.com/golemui/golemui/pull/400))
- **analog-playground:** bundle tslib into the nitro server output and keep pages for routes only ([#391](https://github.com/golemui/golemui/pull/391))
- **core:** only declare the packages the bundle loads ([#393](https://github.com/golemui/golemui/pull/393))
- **gui-components:** multi file upload with a failed removal was persisting errors ([03405039](https://github.com/golemui/golemui/commit/03405039))
- **gui-components:** show a restored mid-upload file as failed without emitting a change at mount ([f3597275](https://github.com/golemui/golemui/commit/f3597275))
- **gui-components:** export themes/clay.css ([ed815cc1](https://github.com/golemui/golemui/commit/ed815cc1))
- **gui-mcp:** declare @golemui/dx as a dependency ([5d43a4f0](https://github.com/golemui/golemui/commit/5d43a4f0))
- **gui-mcp:** Fix choosing API decission tree in skills ([#401](https://github.com/golemui/golemui/pull/401))
- **gui-react,react:** run @nx/dependency-checks on the React packages ([40e23566](https://github.com/golemui/golemui/commit/40e23566))
- **templates:** fix some defects in the starter templates ([#392](https://github.com/golemui/golemui/pull/392))

### ❤️ Thank You

- Mud Scientist @mudscientist
- Raúl Jiménez @Elecash
- Raúl Jiménez @Elecash

## 1.5.1-rc.0 (2026-09-23)

### 🩹 Fixes

- support strict CSP for client-side rendering ([#400](https://github.com/golemui/golemui/pull/400))
- **analog-playground:** bundle tslib into the nitro server output and keep pages for routes only ([#391](https://github.com/golemui/golemui/pull/391))
- **core:** only declare the packages the bundle loads ([#393](https://github.com/golemui/golemui/pull/393))
- **gui-components:** multi file upload with a failed removal was persisting errors ([03405039](https://github.com/golemui/golemui/commit/03405039))
- **gui-components:** show a restored mid-upload file as failed without emitting a change at mount ([f3597275](https://github.com/golemui/golemui/commit/f3597275))
- **gui-components:** export themes/clay.css ([ed815cc1](https://github.com/golemui/golemui/commit/ed815cc1))
- **gui-mcp:** declare @golemui/dx as a dependency ([5d43a4f0](https://github.com/golemui/golemui/commit/5d43a4f0))
- **gui-mcp:** Fix choosing API decission tree in skills ([#401](https://github.com/golemui/golemui/pull/401))
- **gui-react,react:** run @nx/dependency-checks on the React packages ([40e23566](https://github.com/golemui/golemui/commit/40e23566))
- **templates:** fix some defects in the starter templates ([#392](https://github.com/golemui/golemui/pull/392))

### ❤️ Thank You

- Mud Scientist @mudscientist
- Raúl Jiménez @Elecash
- Raúl Jiménez @Elecash

## 1.5.0 (2026-09-14)

### 🚀 Features

- **angular:** support server-side rendering and hydration of forms ([#348](https://github.com/golemui/golemui/pull/348))
- **core:** add widget preloading for synchronous component access ([#330](https://github.com/golemui/golemui/pull/330))
- **gui-components:** add file upload widgets ([#332](https://github.com/golemui/golemui/pull/332))
- **gui-components:** surface upload errors via validation injection and icon retry button ([#357](https://github.com/golemui/golemui/pull/357))
- **gui-react:** support server-side rendering and hydration ([0ea08cde](https://github.com/golemui/golemui/commit/0ea08cde))
- **lit:** support the defer-hydration attribute in safeDefine ([55646c98](https://github.com/golemui/golemui/commit/55646c98))
- **lit:** shim querySelector and export safeDefine for SSR ([#351](https://github.com/golemui/golemui/pull/351))
- **lit,gui-lit,gui-components:** support server-side rendering of forms ([#334](https://github.com/golemui/golemui/pull/334))
- **react:** support server-side rendering of forms ([b4dae8fb](https://github.com/golemui/golemui/commit/b4dae8fb))
- **vue:** support server-side rendering of forms ([#331](https://github.com/golemui/golemui/pull/331))
- **vue:** nuxt support ([#335](https://github.com/golemui/golemui/pull/335))

### 🩹 Fixes

- server-side rendering defects in the Analog and Next.js playgrounds ([#375](https://github.com/golemui/golemui/pull/375))
- **core:** deterministic function widget uids and default language ([#329](https://github.com/golemui/golemui/pull/329))
- **gui-angular:** defer hydration of the file upload widgets ([#352](https://github.com/golemui/golemui/pull/352))
- **gui-components:** add interrupted message and reconcile file upload queue ([#359](https://github.com/golemui/golemui/pull/359))
- **gui-react, gui-lit:** stop bundling the validators package into the builds ([#373](https://github.com/golemui/golemui/pull/373))
- **gui-validators:** report the required message when a required files value is absent ([#355](https://github.com/golemui/golemui/pull/355))
- **lit:** remove false-valued boolean attributes from the server markup ([#372](https://github.com/golemui/golemui/pull/372))
- **lit:** define the server query methods on the registered elements only ([#378](https://github.com/golemui/golemui/pull/378))

### ❤️ Thank You

- Mud Scientist @mudscientist
- Raúl Jiménez @Elecash

## 1.5.0-rc.2 (2026-09-14)

### 🩹 Fixes

- server-side rendering defects in the Analog and Next.js playgrounds ([#375](https://github.com/golemui/golemui/pull/375))
- **gui-react, gui-lit:** stop bundling the validators package into the builds ([#373](https://github.com/golemui/golemui/pull/373))
- **lit:** remove false-valued boolean attributes from the server markup ([#372](https://github.com/golemui/golemui/pull/372))
- **lit:** define the server query methods on the registered elements only ([#378](https://github.com/golemui/golemui/pull/378))

### ❤️ Thank You

- Mud Scientist @mudscientist

## 1.5.0-rc.1 (2026-09-07)

### 🚀 Features

- **gui-components:** surface upload errors via validation injection and icon retry button ([#357](https://github.com/golemui/golemui/pull/357))

### 🩹 Fixes

- **gui-components:** add interrupted message and reconcile file upload queue ([#359](https://github.com/golemui/golemui/pull/359))
- **gui-validators:** report the required message when a required files value is absent ([#355](https://github.com/golemui/golemui/pull/355))

### ❤️ Thank You

- Mud Scientist @mudscientist
- Raúl Jiménez @Elecash

## 1.5.0-rc.0 (2026-09-04)

### 🚀 Features

- **angular:** support server-side rendering and hydration of forms ([#348](https://github.com/golemui/golemui/pull/348))
- **core:** add widget preloading for synchronous component access ([#330](https://github.com/golemui/golemui/pull/330))
- **gui-components:** add file upload widgets ([#332](https://github.com/golemui/golemui/pull/332))
- **gui-react:** support server-side rendering and hydration ([0ea08cde](https://github.com/golemui/golemui/commit/0ea08cde))
- **lit:** support the defer-hydration attribute in safeDefine ([55646c98](https://github.com/golemui/golemui/commit/55646c98))
- **lit:** shim querySelector and export safeDefine for SSR ([#351](https://github.com/golemui/golemui/pull/351))
- **lit,gui-lit,gui-components:** support server-side rendering of forms ([#334](https://github.com/golemui/golemui/pull/334))
- **react:** support server-side rendering of forms ([b4dae8fb](https://github.com/golemui/golemui/commit/b4dae8fb))
- **vue:** support server-side rendering of forms ([#331](https://github.com/golemui/golemui/pull/331))
- **vue:** nuxt support ([#335](https://github.com/golemui/golemui/pull/335))

### 🩹 Fixes

- **core:** deterministic function widget uids and default language ([#329](https://github.com/golemui/golemui/pull/329))
- **gui-angular:** defer hydration of the file upload widgets ([#352](https://github.com/golemui/golemui/pull/352))

### ❤️ Thank You

- Mud Scientist @mudscientist
- Raúl Jiménez @Elecash

## 1.4.0 (2026-08-26)

### 🚀 Features

- **angular:** read the store through one widgetViewModel$ subscription per widget ([#296](https://github.com/golemui/golemui/pull/296))
- **core:** compute the widget set from data on every action ([#290](https://github.com/golemui/golemui/pull/290))
- **core:** add WidgetViewModel and the rows templateData field ([#294](https://github.com/golemui/golemui/pull/294))
- **core:** remove the no-op mount actions and the blur-time function widget re-resolve ([#303](https://github.com/golemui/golemui/pull/303))
- **gui-components:** add MultiList and MultiDropdown ([#284](https://github.com/golemui/golemui/pull/284))
- **gui-components:** in-place pill editing for range inputs ([#291](https://github.com/golemui/golemui/pull/291))
- **lit:** read the store through one widgetViewModel$ subscription per widget ([#302](https://github.com/golemui/golemui/pull/302))
- **react:** read the store through one widgetViewModel$ subscription per widget ([#300](https://github.com/golemui/golemui/pull/300))
- **vue:** read the store through one widgetViewModel$ subscription per widget ([#299](https://github.com/golemui/golemui/pull/299))

### 🩹 Fixes

- recreate the widget tree when the form reinitializes ([#307](https://github.com/golemui/golemui/pull/307))
- make tabs and accordion DOM ids unique and keep their aria pairs correct ([#310](https://github.com/golemui/golemui/pull/310))
- read calculated props in the Angular and Lit tabs and accordion ([#325](https://github.com/golemui/golemui/pull/325))
- **core:** exclude the widgets inside a hidden layout from validation, touch and submit data ([#304](https://github.com/golemui/golemui/pull/304))
- **core:** copy data containers on write instead of mutating the previous state ([#305](https://github.com/golemui/golemui/pull/305))
- **core:** find function widget controls by the path they own ([#308](https://github.com/golemui/golemui/pull/308))
- **core:** discard the whole derive when one of its passes fails ([#309](https://github.com/golemui/golemui/pull/309))
- **core:** omit repeater rows an errored derive never resolved ([#312](https://github.com/golemui/golemui/pull/312))
- **core:** find override targets in resolvedSources so hidden widgets are reachable ([#313](https://github.com/golemui/golemui/pull/313))
- **core:** copy a function widget result before writing uid and path ([#311](https://github.com/golemui/golemui/pull/311))
- **gui-components:** sticking end scroll shadow; share scroll-shadow styles via one partial ([#287](https://github.com/golemui/golemui/pull/287))
- **gui-components:** use arrow-key and Enter commit in rangeTimePicker ([#293](https://github.com/golemui/golemui/pull/293))
- **gui-components:** follow programmatic value changes on dirty inputs ([#295](https://github.com/golemui/golemui/pull/295))
- **gui-components:** follow programmatic value changes on missing inputs ([#298](https://github.com/golemui/golemui/pull/298))
- **gui-components:** always show the pill edit action in mobile ([#301](https://github.com/golemui/golemui/pull/301))
- **gui-lit,gui-react,gui-vue:** Clear select errors on pick a valid option ([#326](https://github.com/golemui/golemui/pull/326))
- **react:** emit the load event once per widget across row changes ([#306](https://github.com/golemui/golemui/pull/306))

### 🔥 Performance

- **core:** reuse widget references when a recompute produces equal content ([#289](https://github.com/golemui/golemui/pull/289))
- **core:** skip the row widget copy when it has no when expression ([af259461](https://github.com/golemui/golemui/commit/af259461))
- **core:** check flag fields before resolving widgets in the flags pass ([95e8c029](https://github.com/golemui/golemui/commit/95e8c029))
- **core:** compute isFormValid once per validation action ([d831e98c](https://github.com/golemui/golemui/commit/d831e98c))
- **core:** cache compiled expressions by their source string ([437ee072](https://github.com/golemui/golemui/commit/437ee072))

### ❤️ Thank You

- Mud Scientist @mudscientist
- Raúl Jiménez @Elecash

## 1.4.0-rc.0 (2026-08-26)

### 🚀 Features

- **angular:** read the store through one widgetViewModel$ subscription per widget ([#296](https://github.com/golemui/golemui/pull/296))
- **core:** compute the widget set from data on every action ([#290](https://github.com/golemui/golemui/pull/290))
- **core:** add WidgetViewModel and the rows templateData field ([#294](https://github.com/golemui/golemui/pull/294))
- **core:** remove the no-op mount actions and the blur-time function widget re-resolve ([#303](https://github.com/golemui/golemui/pull/303))
- **gui-components:** add MultiList and MultiDropdown ([#284](https://github.com/golemui/golemui/pull/284))
- **gui-components:** in-place pill editing for range inputs ([#291](https://github.com/golemui/golemui/pull/291))
- **lit:** read the store through one widgetViewModel$ subscription per widget ([#302](https://github.com/golemui/golemui/pull/302))
- **react:** read the store through one widgetViewModel$ subscription per widget ([#300](https://github.com/golemui/golemui/pull/300))
- **vue:** read the store through one widgetViewModel$ subscription per widget ([#299](https://github.com/golemui/golemui/pull/299))

### 🩹 Fixes

- recreate the widget tree when the form reinitializes ([#307](https://github.com/golemui/golemui/pull/307))
- make tabs and accordion DOM ids unique and keep their aria pairs correct ([#310](https://github.com/golemui/golemui/pull/310))
- read calculated props in the Angular and Lit tabs and accordion ([#325](https://github.com/golemui/golemui/pull/325))
- **core:** exclude the widgets inside a hidden layout from validation, touch and submit data ([#304](https://github.com/golemui/golemui/pull/304))
- **core:** copy data containers on write instead of mutating the previous state ([#305](https://github.com/golemui/golemui/pull/305))
- **core:** find function widget controls by the path they own ([#308](https://github.com/golemui/golemui/pull/308))
- **core:** discard the whole derive when one of its passes fails ([#309](https://github.com/golemui/golemui/pull/309))
- **core:** omit repeater rows an errored derive never resolved ([#312](https://github.com/golemui/golemui/pull/312))
- **core:** find override targets in resolvedSources so hidden widgets are reachable ([#313](https://github.com/golemui/golemui/pull/313))
- **core:** copy a function widget result before writing uid and path ([#311](https://github.com/golemui/golemui/pull/311))
- **gui-components:** sticking end scroll shadow; share scroll-shadow styles via one partial ([#287](https://github.com/golemui/golemui/pull/287))
- **gui-components:** use arrow-key and Enter commit in rangeTimePicker ([#293](https://github.com/golemui/golemui/pull/293))
- **gui-components:** follow programmatic value changes on dirty inputs ([#295](https://github.com/golemui/golemui/pull/295))
- **gui-components:** follow programmatic value changes on missing inputs ([#298](https://github.com/golemui/golemui/pull/298))
- **gui-components:** always show the pill edit action in mobile ([#301](https://github.com/golemui/golemui/pull/301))
- **gui-lit,gui-react,gui-vue:** Clear select errors on pick a valid option ([#326](https://github.com/golemui/golemui/pull/326))
- **react:** emit the load event once per widget across row changes ([#306](https://github.com/golemui/golemui/pull/306))

### 🔥 Performance

- **core:** reuse widget references when a recompute produces equal content ([#289](https://github.com/golemui/golemui/pull/289))
- **core:** skip the row widget copy when it has no when expression ([af259461](https://github.com/golemui/golemui/commit/af259461))
- **core:** check flag fields before resolving widgets in the flags pass ([95e8c029](https://github.com/golemui/golemui/commit/95e8c029))
- **core:** compute isFormValid once per validation action ([d831e98c](https://github.com/golemui/golemui/commit/d831e98c))
- **core:** cache compiled expressions by their source string ([437ee072](https://github.com/golemui/golemui/commit/437ee072))

### ❤️ Thank You

- Mud Scientist @mudscientist
- Raúl Jiménez @Elecash

## 1.3.0 (2026-08-16)

### 🚀 Features

- **schemas:** layer the published JSON schemas into a core and a gui tree ([#281](https://github.com/golemui/golemui/pull/281))

### 🩹 Fixes

- **gui-components:** show errors inside pickers ([#282](https://github.com/golemui/golemui/pull/282))
- **schemas:** implementation-neutral size wording and init starter-example note ([#283](https://github.com/golemui/golemui/pull/283))

### ❤️ Thank You

- Mud Scientist @mudscientist
- Raúl Jiménez @Elecash

## 1.3.0-rc.0 (2026-08-14)

### 🚀 Features

- **schemas:** layer the published JSON schemas into a core and a gui tree ([#281](https://github.com/golemui/golemui/pull/281))

### 🩹 Fixes

- **gui-components:** show errors inside pickers ([#282](https://github.com/golemui/golemui/pull/282))

### ❤️ Thank You

- Mud Scientist @mudscientist
- Raúl Jiménez @Elecash

## 1.2.1 (2026-08-11)

### 🩹 Fixes

- date time intermediate states and commit on blur ([#265](https://github.com/golemui/golemui/pull/265))
- avoid double registration warnings via shared safeDefine ([#278](https://github.com/golemui/golemui/pull/278))
- **core:** inputs added after form interaction no longer show errors before being touched ([#263](https://github.com/golemui/golemui/pull/263))
- **gui-components:** mark rollup chunks as side-effectful ([#261](https://github.com/golemui/golemui/pull/261))
- **gui-components:** fix dropdown caret arrow position ([#264](https://github.com/golemui/golemui/pull/264))
- **gui-components:** Set default min year to 1900 instead of 1000 ([#277](https://github.com/golemui/golemui/pull/277))
- **gui-components:** avoid auto-advance input part when date/time is completed ([#279](https://github.com/golemui/golemui/pull/279))
- **gui-components:** consistent arrow key navigation in widgets with pills ([#280](https://github.com/golemui/golemui/pull/280))
- **gui-mcp:** warn on half-configured boolean validators; document validation traps ([#262](https://github.com/golemui/golemui/pull/262))

### ❤️ Thank You

- Mud Scientist @mudscientist
- Raúl Jiménez @Elecash

## 1.2.1-rc.0 (2026-08-11)

### 🩹 Fixes

- date time intermediate states and commit on blur ([#265](https://github.com/golemui/golemui/pull/265))
- avoid double registration warnings via shared safeDefine ([#278](https://github.com/golemui/golemui/pull/278))
- **core:** inputs added after form interaction no longer show errors before being touched ([#263](https://github.com/golemui/golemui/pull/263))
- **gui-components:** mark rollup chunks as side-effectful ([#261](https://github.com/golemui/golemui/pull/261))
- **gui-components:** fix dropdown caret arrow position ([#264](https://github.com/golemui/golemui/pull/264))
- **gui-components:** Set default min year to 1900 instead of 1000 ([#277](https://github.com/golemui/golemui/pull/277))
- **gui-components:** avoid auto-advance input part when date/time is completed ([#279](https://github.com/golemui/golemui/pull/279))
- **gui-components:** consistent arrow key navigation in widgets with pills ([#280](https://github.com/golemui/golemui/pull/280))
- **gui-mcp:** warn on half-configured boolean validators; document validation traps ([#262](https://github.com/golemui/golemui/pull/262))

### ❤️ Thank You

- Mud Scientist @mudscientist
- Raúl Jiménez @Elecash

## 1.2.0 (2026-08-04)

### 🚀 Features

- **angular:** add provideWidgetSet and a generic widget set form component ([bd40f494](https://github.com/golemui/golemui/commit/bd40f494))
- **dx:** add @golemui/dx, the form authoring pipeline independent of widget-set ([0ee37028](https://github.com/golemui/golemui/commit/0ee37028))
- **dx:** add createSelectors and createImplementation factories ([994c68eb](https://github.com/golemui/golemui/commit/994c68eb))
- **dx:** add the widget set form config merge helper ([7b0c0d48](https://github.com/golemui/golemui/commit/7b0c0d48))
- **lit:** add createFormComponent for building a form element class from a widget set ([b3f0a13c](https://github.com/golemui/golemui/commit/b3f0a13c))
- **mcp:** add golemui-mcp CLI subcommands for skills ([58b9c21f](https://github.com/golemui/golemui/commit/58b9c21f))
- **react:** add createFormComponent for building a form component from a widget set ([0be35258](https://github.com/golemui/golemui/commit/0be35258))
- **vue:** add createFormComponent for building a form component from a widget set ([76f56a3d](https://github.com/golemui/golemui/commit/76f56a3d))

### 🩹 Fixes

- allow inject validations from event handlers ([#231](https://github.com/golemui/golemui/pull/231))
- make tabpanels focusable and drop redundant tabindex on native buttons ([fa08ed35](https://github.com/golemui/golemui/commit/fa08ed35))
- dependencies and type graph ([#241](https://github.com/golemui/golemui/pull/241))
- **angular:** remove unused aria directive ([68c07899](https://github.com/golemui/golemui/commit/68c07899))
- **components:** expose aria-required and fix required attribute binding ([3c347517](https://github.com/golemui/golemui/commit/3c347517))
- **components:** announce validation errors via live region ([f4355a39](https://github.com/golemui/golemui/commit/f4355a39))
- **components:** split aria-disabled from aria-readonly ([a562b218](https://github.com/golemui/golemui/commit/a562b218))
- **components:** expose toggle ARIA on the real control ([5f840269](https://github.com/golemui/golemui/commit/5f840269))
- **components:** hide decorative icons from assistive technology ([84b3afb1](https://github.com/golemui/golemui/commit/84b3afb1))
- **components:** expose segment aria-label props for date/time parts ([3e80ef30](https://github.com/golemui/golemui/commit/3e80ef30))
- **components:** accessible date/time pickers ([7e13a999](https://github.com/golemui/golemui/commit/7e13a999))
- **components:** move aria to host in list component ([b1a6b368](https://github.com/golemui/golemui/commit/b1a6b368))
- **components:** improve list focus styling ([e459856c](https://github.com/golemui/golemui/commit/e459856c))
- **components:** announce calendar month changes and label the year selector ([eca6ad26](https://github.com/golemui/golemui/commit/eca6ad26))
- **components:** update json schemas to accept the aria-label props ([f34ee9b8](https://github.com/golemui/golemui/commit/f34ee9b8))
- **components:** avoid duplicate widget id while a picker popup is open ([a27e7ef7](https://github.com/golemui/golemui/commit/a27e7ef7))
- **components:** announce full day names and keep blocked days in the accessibility tree ([32c99d2f](https://github.com/golemui/golemui/commit/32c99d2f))
- **components:** focusable, named password visibility toggle ([f87de7e2](https://github.com/golemui/golemui/commit/f87de7e2))
- **components:** add aria attributes to number, currency, radiogroup and labels ([dd93f816](https://github.com/golemui/golemui/commit/dd93f816))
- **components:** expose pills as a toolbar of real buttons ([52641f23](https://github.com/golemui/golemui/commit/52641f23))
- **components:** keep picker popovers open on interior non-focusable clicks ([8f136865](https://github.com/golemui/golemui/commit/8f136865))
- **components:** use role toolbar in markdown editor and pass missing titles ([88488312](https://github.com/golemui/golemui/commit/88488312))
- **core:** make WithWidget and WidgetLoaders public-only ([#228](https://github.com/golemui/golemui/pull/228))
- **core:** deterministic uids for widgets ([#229](https://github.com/golemui/golemui/pull/229))
- **dx:** update registration error messages for the pure-definition model ([493f51fd](https://github.com/golemui/golemui/commit/493f51fd))
- **dx:** pass the dependency shape as a type parameter ([384464ed](https://github.com/golemui/golemui/commit/384464ed))
- **gui-components:** fix required star position ([#257](https://github.com/golemui/golemui/pull/257))
- **gui-mcp:** resolve @golemui/dx in the dx_check_code type graph ([8afa41db](https://github.com/golemui/golemui/commit/8afa41db))
- **gui-shared:** restore the gui dependency typing on the DX types ([6068097d](https://github.com/golemui/golemui/commit/6068097d))
- **gui-validators:** make initValidators fail loudly on unknown configs ([#237](https://github.com/golemui/golemui/pull/237))
- **gui-validators:** fail loudly on unknown custom rules and string formats ([024b41db](https://github.com/golemui/golemui/commit/024b41db))
- **mcp:** correct lit and vanilla submit event names in DX grounding ([47cf777f](https://github.com/golemui/golemui/commit/47cf777f))

### ❤️ Thank You

- Mud Scientist @mudscientist
- Raúl Jiménez @Elecash
- Raúl Jiménez @Elecash

## 1.1.1-rc.3 (2026-08-04)

### 🚀 Features

- **angular:** add provideWidgetSet and a generic widget set form component ([bd40f494](https://github.com/golemui/golemui/commit/bd40f494))
- **dx:** add the widget set form config merge helper ([7b0c0d48](https://github.com/golemui/golemui/commit/7b0c0d48))
- **lit:** add createFormComponent for building a form element class from a widget set ([b3f0a13c](https://github.com/golemui/golemui/commit/b3f0a13c))
- **react:** add createFormComponent for building a form component from a widget set ([0be35258](https://github.com/golemui/golemui/commit/0be35258))
- **vue:** add createFormComponent for building a form component from a widget set ([76f56a3d](https://github.com/golemui/golemui/commit/76f56a3d))

### 🩹 Fixes

- **gui-components:** fix required star position ([#257](https://github.com/golemui/golemui/pull/257))

### ❤️ Thank You

- Mud Scientist @mudscientist
- Raúl Jiménez @Elecash

## 1.1.1-rc.2 (2026-08-03)

### 🚀 Features

- **dx:** add createSelectors and createImplementation factories ([994c68eb](https://github.com/golemui/golemui/commit/994c68eb))

### 🩹 Fixes

- dependencies and type graph ([#241](https://github.com/golemui/golemui/pull/241))
- **dx:** update registration error messages for the pure-definition model ([493f51fd](https://github.com/golemui/golemui/commit/493f51fd))
- **dx:** pass the dependency shape as a type parameter ([384464ed](https://github.com/golemui/golemui/commit/384464ed))
- **gui-shared:** restore the gui dependency typing on the DX types ([6068097d](https://github.com/golemui/golemui/commit/6068097d))

### ❤️ Thank You

- Mud Scientist @mudscientist
- Raúl Jiménez @Elecash

## 1.1.1-rc.1 (2026-08-02)

### 🚀 Features

- **dx:** add @golemui/dx, the form authoring pipeline independent of widget-set ([0ee37028](https://github.com/golemui/golemui/commit/0ee37028))

### 🩹 Fixes

- **gui-mcp:** resolve @golemui/dx in the dx_check_code type graph ([8afa41db](https://github.com/golemui/golemui/commit/8afa41db))

### ❤️ Thank You

- Mud Scientist @mudscientist

## 1.1.1-rc.0 (2026-08-01)

### 🚀 Features

- **mcp:** add golemui-mcp CLI subcommands for skills ([58b9c21f](https://github.com/golemui/golemui/commit/58b9c21f))

### 🩹 Fixes

- allow inject validations from event handlers ([#231](https://github.com/golemui/golemui/pull/231))
- make tabpanels focusable and drop redundant tabindex on native buttons ([fa08ed35](https://github.com/golemui/golemui/commit/fa08ed35))
- **angular:** remove unused aria directive ([68c07899](https://github.com/golemui/golemui/commit/68c07899))
- **components:** expose aria-required and fix required attribute binding ([3c347517](https://github.com/golemui/golemui/commit/3c347517))
- **components:** announce validation errors via live region ([f4355a39](https://github.com/golemui/golemui/commit/f4355a39))
- **components:** split aria-disabled from aria-readonly ([a562b218](https://github.com/golemui/golemui/commit/a562b218))
- **components:** expose toggle ARIA on the real control ([5f840269](https://github.com/golemui/golemui/commit/5f840269))
- **components:** hide decorative icons from assistive technology ([84b3afb1](https://github.com/golemui/golemui/commit/84b3afb1))
- **components:** expose segment aria-label props for date/time parts ([3e80ef30](https://github.com/golemui/golemui/commit/3e80ef30))
- **components:** accessible date/time pickers ([7e13a999](https://github.com/golemui/golemui/commit/7e13a999))
- **components:** move aria to host in list component ([b1a6b368](https://github.com/golemui/golemui/commit/b1a6b368))
- **components:** improve list focus styling ([e459856c](https://github.com/golemui/golemui/commit/e459856c))
- **components:** announce calendar month changes and label the year selector ([eca6ad26](https://github.com/golemui/golemui/commit/eca6ad26))
- **components:** update json schemas to accept the aria-label props ([f34ee9b8](https://github.com/golemui/golemui/commit/f34ee9b8))
- **components:** avoid duplicate widget id while a picker popup is open ([a27e7ef7](https://github.com/golemui/golemui/commit/a27e7ef7))
- **components:** announce full day names and keep blocked days in the accessibility tree ([32c99d2f](https://github.com/golemui/golemui/commit/32c99d2f))
- **components:** focusable, named password visibility toggle ([f87de7e2](https://github.com/golemui/golemui/commit/f87de7e2))
- **components:** add aria attributes to number, currency, radiogroup and labels ([dd93f816](https://github.com/golemui/golemui/commit/dd93f816))
- **components:** expose pills as a toolbar of real buttons ([52641f23](https://github.com/golemui/golemui/commit/52641f23))
- **components:** keep picker popovers open on interior non-focusable clicks ([8f136865](https://github.com/golemui/golemui/commit/8f136865))
- **components:** use role toolbar in markdown editor and pass missing titles ([88488312](https://github.com/golemui/golemui/commit/88488312))
- **core:** make WithWidget and WidgetLoaders public-only ([#228](https://github.com/golemui/golemui/pull/228))
- **core:** deterministic uids for widgets ([#229](https://github.com/golemui/golemui/pull/229))
- **gui-validators:** make initValidators fail loudly on unknown configs ([#237](https://github.com/golemui/golemui/pull/237))
- **gui-validators:** fail loudly on unknown custom rules and string formats ([024b41db](https://github.com/golemui/golemui/commit/024b41db))
- **mcp:** correct lit and vanilla submit event names in DX grounding ([47cf777f](https://github.com/golemui/golemui/commit/47cf777f))

### ❤️ Thank You

- Mud Scientist @mudscientist
- Raúl Jiménez @Elecash
- Raúl Jiménez @Elecash

## 1.1.0 (2026-07-21)

### 🚀 Features

- add time input ([#217](https://github.com/golemui/golemui/pull/217))
- add date time input ([#218](https://github.com/golemui/golemui/pull/218))
- add time and date-time inputs and input error localizable messages ([#220](https://github.com/golemui/golemui/pull/220))
- add $item / $index scope to repeater templates ([#222](https://github.com/golemui/golemui/pull/222))
- range time and range date time inputs ([#225](https://github.com/golemui/golemui/pull/225))
- `$fn` host functions for reactive expressions ([#227](https://github.com/golemui/golemui/pull/227))

### 🩹 Fixes

- **gui-components:** Fix select widget height ([#223](https://github.com/golemui/golemui/pull/223))

### ❤️ Thank You

- Mud Scientist @mudscientist
- Raúl Jiménez @Elecash

## 1.0.3 (2026-07-02)

### 🩹 Fixes

- date picker responsive styles ([#214](https://github.com/golemui/golemui/pull/214))
- runtime functions were failing on init ([#216](https://github.com/golemui/golemui/pull/216))
- firefox issues with date inputs, numeric inputs and dropdown ([#215](https://github.com/golemui/golemui/pull/215))

### ❤️ Thank You

- Mud Scientist @mudscientist
- Raúl Jiménez @Elecash

## 1.0.2 (2026-06-26)

### 🩹 Fixes

- Update textarea value on set programmatically ([#211](https://github.com/golemui/golemui/pull/211))
- **gui-components:** styling issues ([#212](https://github.com/golemui/golemui/pull/212))
- **schemas:** add custom widget fallback to the JSON form schema ([#208](https://github.com/golemui/golemui/pull/208))

### ❤️ Thank You

- Mud Scientist @mudscientist
- Raúl Jiménez @Elecash

## 1.0.1 (2026-06-15)

### 🩹 Fixes

- **mcp:** resolve the @golemui type graph in a published install ([#206](https://github.com/golemui/golemui/pull/206))

### ❤️ Thank You

- alberto-golem-ui

# 1.0.0 (2026-06-14)

### 🚀 Features

- surface form init errors instead of a silent blank form ([#184](https://github.com/golemui/golemui/pull/184))
- **mcp:** add type-checked gui.* DX authoring surface ([#185](https://github.com/golemui/golemui/pull/185))

### 🩹 Fixes

- ⚠️  Clean Public API ([#173](https://github.com/golemui/golemui/pull/173))
- reduce deps ([#180](https://github.com/golemui/golemui/pull/180))
- added license field and copied license to all publishable packages ([#189](https://github.com/golemui/golemui/pull/189))
- **gui:** repeater + display render correctness ([#183](https://github.com/golemui/golemui/pull/183))
- **gui-components:** fix next/prev month button color for default icon ([#179](https://github.com/golemui/golemui/pull/179))
- **gui-mcp:** defer DX createRequire and add portable /json export ([#193](https://github.com/golemui/golemui/pull/193))
- **gui-react:** fix gui-react:build TS4033 errors during TypeScript declaration emit ([#191](https://github.com/golemui/golemui/pull/191))
- **gui-shared:** add missing registered components ([#186](https://github.com/golemui/golemui/pull/186))
- **gui-shared:** make dx event handlers function-only ([#190](https://github.com/golemui/golemui/pull/190))
- **react:** rename useDisplayWdiget to useDisplayWidget ([#182](https://github.com/golemui/golemui/pull/182))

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

- **gui-mcp:** defer DX createRequire and add portable /json export ([#193](https://github.com/golemui/golemui/pull/193))
- **gui-react:** fix gui-react:build TS4033 errors during TypeScript declaration emit ([#191](https://github.com/golemui/golemui/pull/191))

### ❤️ Thank You

- Mud Scientist @mudscientist

## 1.0.0-rc.4 (2026-06-14)

### 🚀 Features

- surface form init errors instead of a silent blank form ([#184](https://github.com/golemui/golemui/pull/184))
- **mcp:** add type-checked gui.* DX authoring surface ([#185](https://github.com/golemui/golemui/pull/185))

### 🩹 Fixes

- added license field and copied license to all publishable packages ([#189](https://github.com/golemui/golemui/pull/189))
- **gui-shared:** make dx event handlers function-only ([#190](https://github.com/golemui/golemui/pull/190))

### ❤️ Thank You

- alberto-golem-ui
- Mud Scientist @mudscientist
- Raúl Jiménez @Elecash

## 1.0.0-rc.3 (2026-06-13)

### 🩹 Fixes

- **gui:** repeater + display render correctness ([#183](https://github.com/golemui/golemui/pull/183))
- **gui-shared:** add missing registered components ([#186](https://github.com/golemui/golemui/pull/186))
- **react:** rename useDisplayWdiget to useDisplayWidget ([#182](https://github.com/golemui/golemui/pull/182))

### ❤️ Thank You

- alberto-golem-ui
- Mud Scientist @mudscientist
- Raúl Jiménez @Elecash

## 1.0.0-rc.2 (2026-06-10)

### 🩹 Fixes

- reduce deps ([#180](https://github.com/golemui/golemui/pull/180))

### ❤️ Thank You

- Raúl Jiménez @Elecash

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
- **demos:** /demos five-pillar showcase + forms-as-data & forms-compose demos ([#149](https://github.com/golemui/golemui/pull/149))

### 🩹 Fixes

- refactor markdown input layout and fix visible scrollbars in windows ([#148](https://github.com/golemui/golemui/pull/148))
- minor UI fixes and design updates ([#168](https://github.com/golemui/golemui/pull/168))
- **core:** clear `data` after an input widget is removed ([#157](https://github.com/golemui/golemui/pull/157))
- **core:** sync touched on widgets added after VALIDATE_ALL ([#163](https://github.com/golemui/golemui/pull/163))
- **core:** action label should be optional ([#164](https://github.com/golemui/golemui/pull/164))
- **core:** form-widget fixes ([#165](https://github.com/golemui/golemui/pull/165))
- **gui-components:** Fix right spacing to markdown textarea ([#158](https://github.com/golemui/golemui/pull/158))
- **gui-react:** make the React adapter work on React 18 ([#154](https://github.com/golemui/golemui/pull/154))
- **mcp:** fill documentation gaps and deduplicate get_concept/get_widget_spec tools ([#153](https://github.com/golemui/golemui/pull/153))

### ❤️ Thank You

- alberto-golem-ui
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

- light mode ([#137](https://github.com/golemui/golemui/pull/137))
- **schemas:** clean up and enrich JSON schema definitions ([#145](https://github.com/golemui/golemui/pull/145))
- **shared:** add markdown text shortcut ([#142](https://github.com/golemui/golemui/pull/142))

### ❤️ Thank You

- mudscientist
- Raúl Jiménez @Elecash

## 0.15.1 (2026-05-27)

### 🩹 Fixes

- **angular:** add signals interface for angular item renderers ([#135](https://github.com/golemui/golemui/pull/135))

### ❤️ Thank You

- Raúl Jiménez @Elecash

## 0.15.0 (2026-05-26)

### 🚀 Features

- add tags widget ([#121](https://github.com/golemui/golemui/pull/121))
- add mcp server ([#127](https://github.com/golemui/golemui/pull/127))
- create the new gui-schemas project ([#131](https://github.com/golemui/golemui/pull/131))
- add schemas lib ([#133](https://github.com/golemui/golemui/pull/133))
- **core:** add actionType: 'submit' to action widgets ([#120](https://github.com/golemui/golemui/pull/120))

### 🩹 Fixes

- release from 0.0.0 ([#134](https://github.com/golemui/golemui/pull/134))
- **angular:** add support for input signals to angular item renderers ([#130](https://github.com/golemui/golemui/pull/130))
- **pills:** fix pills component issues in compact mode ([#126](https://github.com/golemui/golemui/pull/126))

### ❤️ Thank You

- Mud Scientist
- mudscientist
- Raul Jimenez @Elecash
- Raúl Jiménez @Elecash

## 0.14.0 (2026-05-21)

### 🚀 Features

- add Vue support ([#97](https://github.com/golemui/golemui/pull/97))

### ❤️ Thank You

- Raúl Jiménez @Elecash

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

- make web components tree-shakable ([#94](https://github.com/golemui/golemui/pull/94))
- **core,gui-shared:** introduce /internals subpath ([#90](https://github.com/golemui/golemui/pull/90))

### ❤️ Thank You

- mudscientist
- Raúl Jiménez @Elecash

## 0.12.2 (2026-05-16)

### 🩹 Fixes

- **schemas:** move archiveSchemas above releaseChangelog ([#89](https://github.com/golemui/golemui/pull/89))

### ❤️ Thank You

- mudscientist

## 0.12.1 (2026-05-16)

### 🩹 Fixes

- **schemas:** fix json schema deployment when releasing ([#87](https://github.com/golemui/golemui/pull/87))
- **schemas:** fix json schema deployment when releasing - pt.2 ([#88](https://github.com/golemui/golemui/pull/88))

### ❤️ Thank You

- mudscientist

## 0.12.0 (2026-05-16)

### 🚀 Features

- align package versions after npm publis ([#85](https://github.com/golemui/golemui/pull/85))
- reset release history for new versioning sequence ([#86](https://github.com/golemui/golemui/pull/86))

### ❤️ Thank You

- Raúl Jiménez @Elecash