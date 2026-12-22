import { FORM_SCHEMA_URL } from './form-schema-url.js';

export type GetConceptInput = {
  concept: string;
};

export type ConceptPattern = {
  name: string;
  description: string;
  example: unknown;
};

export type GetConceptResult = {
  concept: string;
  summary: string;
  patterns: ConceptPattern[];
  rules: string[];
};

// ---------------------------------------------------------------------------
// States concept
// ---------------------------------------------------------------------------

const STATES_CONCEPT: GetConceptResult = {
  concept: 'states',
  summary:
    'States are named boolean conditions declared at the form root. ' +
    'Each state name maps to a reactive expression string (using `$form`, `$meta`, `$errors`, `$formIsInvalid`, or `$fn`) ' +
    'that the runtime evaluates continuously as the user interacts with the form. ' +
    'Once declared, state names can gate widget visibility (include / exclude) and ' +
    'swap individual widget properties per-state — a capability unique to named states ' +
    'that has no inline `when` equivalent.',

  patterns: [
    {
      name: 'Declare states at the form root',
      description:
        'Add a `"states"` object to the top-level form definition. ' +
        'Each key is a state name; each value is a reactive expression string. ' +
        'Expressions are evaluated at runtime — they have access to `$form` (all current form values), ' +
        '`$meta` (host-supplied metadata), `$errors` (validation messages), `$formIsInvalid`, and ' +
        '`$fn` (host-provided pure functions). ' +
        'State names can contain letters, numbers, hyphens, and underscores. ' +
        'Colons enable hierarchical composition — see the "Composed sub-states (colon notation)" pattern below.',
      example: {
        $schema: FORM_SCHEMA_URL,
        states: {
          termsAccepted: '$form.terms === true',
          hasDiscount: '$form.hasDiscountCode === true',
          limitReached: '$form.users?.length === 5',
        },
        form: [{ kind: 'input', type: 'checkbox', path: 'terms', label: 'I accept the terms' }],
      },
    },
    {
      name: 'Composed sub-states (colon notation)',
      description:
        'Colons in a state name denote hierarchy: `"register"`, `"register:adult"`, `"register:minor:tall"`. ' +
        'At runtime the form engine rewrites every child expression by ANDing the full ancestor chain in front of it. ' +
        'This means you write only the *incremental* condition in a child — the parent conditions are inherited automatically. ' +
        'A child state is active only when ALL of its ancestors are also active.',
      example: {
        // What you write in the form definition:
        statesAsAuthored: {
          register: '$form.agreeTerms === true',
          'register:adult': '$form.user?.age >= 18',
          'register:minor': '$form.user?.age < 18',
          'register:minor:tall': '$form.user?.height > 180',
        },
        // What the runtime actually evaluates (expandStateExpressions output):
        statesAtRuntime: {
          register: '($form.agreeTerms === true)',
          'register:adult': '($form.agreeTerms === true) && ($form.user?.age >= 18)',
          'register:minor': '($form.agreeTerms === true) && ($form.user?.age < 18)',
          'register:minor:tall':
            '($form.agreeTerms === true) && ($form.user?.age < 18) && ($form.user?.height > 180)',
        },
      },
    },
    {
      name: 'Conditional rendering with include / exclude (named-state form)',
      description:
        'Use `"include": { "in": ["stateName"] }` on any widget to render it only when the named state is active. ' +
        'Use `"exclude": { "from": ["stateName"] }` to render it only when the state is NOT active. ' +
        'Both `in` and `from` are arrays — a widget can be gated on multiple states simultaneously.',
      example: {
        $schema: FORM_SCHEMA_URL,
        states: {
          hasDiscount: '$form.hasDiscountCode === true',
        },
        form: [
          {
            kind: 'input',
            type: 'checkbox',
            path: 'hasDiscountCode',
            label: 'I have a discount code',
          },
          {
            kind: 'input',
            type: 'textinput',
            path: 'discountCode',
            label: 'Discount code',
            include: { in: ['hasDiscount'] },
          },
          {
            kind: 'display',
            type: 'alert',
            props: { text: 'No discount applied.' },
            exclude: { from: ['hasDiscount'] },
          },
        ],
      },
    },
    {
      name: 'Inline conditional rendering with `when`',
      description:
        'For a one-off condition that applies to a single widget only, use the inline `when` form: ' +
        '`"include": { "when": "expression" }` or `"exclude": { "when": "expression" }`. ' +
        'The expression is evaluated exactly like a state expression — it has access to `$form`, ' +
        '`$meta`, `$errors`, `$formIsInvalid`, and `$fn`, uses the same safe operator subset, and must use ' +
        'optional chaining for nested fields. ' +
        'No entry in the root `states` map is required. ' +
        'Use this form when the condition is not shared with any other widget; use the named-state ' +
        'form (`in`/`from`) when the same condition gates two or more widgets.',
      example: {
        $schema: FORM_SCHEMA_URL,
        form: [
          {
            kind: 'input',
            type: 'checkbox',
            path: 'agreeTerms',
            label: 'I agree to the terms',
          },
          {
            kind: 'action',
            type: 'button',
            actionType: 'submit',
            label: 'Continue',
            // Show only after terms are accepted — one-off condition, no state needed.
            include: { when: '$form.agreeTerms === true' },
          },
          {
            kind: 'input',
            type: 'textinput',
            path: 'companyName',
            label: 'Company name',
            // Hide when the user selects "individual" account type — one-off condition.
            exclude: { when: "$form.accountType === 'individual'" },
          },
        ],
      },
    },
    {
      name: 'State-suffixed props',
      description:
        'Override individual widget properties when a named state is active by appending ' +
        '`".<stateName>"` to the property key. The unsuffixed key holds the default value; ' +
        'each suffixed key supplies the override for that state. ' +
        'This works on root-level widget properties (`label`, `disabled`, `readonly`, `validator`, `size`) ' +
        'AND on any key inside the `props` object (`hint`, `placeholder`, `items`, `addLabel`, etc.). ' +
        'There is NO inline `when` equivalent for this — state-suffixed props REQUIRE a named state. ' +
        'Multiple suffixes can coexist on the same property. When more than one matching state is ' +
        'active, the longest state name wins. For names of equal length, the state declared first ' +
        'in the root `states` map wins.',
      example: {
        $schema: FORM_SCHEMA_URL,
        states: {
          termsAccepted: '$form.terms === true',
          busy: '$meta.submitting === true',
        },
        form: [
          {
            kind: 'input',
            type: 'checkbox',
            path: 'terms',
            label: 'I accept the terms',
          },
          {
            kind: 'action',
            type: 'button',
            label: 'Submit',
            'label.termsAccepted': 'Submit ✓',
            'label.busy': 'Submitting…',
            disabled: true,
            'disabled.termsAccepted': false,
            'disabled.busy': true,
          },
          {
            kind: 'display',
            type: 'alert',
            props: {
              level: 'warning',
              text: 'Please accept the terms to continue.',
              'text.termsAccepted': 'Ready to submit!',
            },
            exclude: { from: ['busy'] },
          },
          {
            kind: 'input',
            type: 'repeater',
            path: 'users',
            label: 'Users',
            props: {
              addLabel: 'Add user',
              'addLabel.limitReached': "Limit reached — can't add more",
              removeLabel: 'Remove',
              template: {
                kind: 'layout',
                type: 'grid',
                children: [
                  { kind: 'input', type: 'textinput', path: 'users.items.name', label: 'Name' },
                ],
              },
            },
          },
        ],
      },
    },
  ],

  rules: [
    'Every state name used in `include.in`, `exclude.from`, or as a property suffix MUST be declared in the root `"states"` map.',
    'Child state expressions must contain only the *additional* (incremental) condition — ancestor conditions are ANDed in automatically by the runtime. Duplicating a parent condition in a child expression is wrong and redundant.',
    'A sub-state is only ever active when all of its ancestor states are also active. When using `include.in: ["register:adult"]` you do NOT need to also add `"register"` to the array.',
    'State-suffixed root props — only these support suffixes at the widget root level: `label`, `disabled`, `readonly`, `validator`, `size`. All other overridable properties live inside `props`.',
    'State-suffixed props inside `props` — any key inside the `props` object can be suffixed: `"hint.<state>"`, `"placeholder.<state>"`, `"items.<state>"`, `"addLabel.<state>"`, etc.',
    'Suffix names must not contain dots (the dot is the separator between property and state name): `"label.myState"` ✅, `"label.register:adult"` ✅ — `"label.my.state"` ❌.',
    'Reactive expressions must reference `$form`, `$meta`, `$errors`, `$formIsInvalid`, or `$fn`. A bare identifier like `termsAccepted` without a root reference is invalid.',
    'Use `===` / `!==` for equality, `&&` / `||` for logic. Avoid `=` (assignment), `==`/`!=` (loose equality), or bitwise `&`/`|`.',
    'When multiple states are active at the same time and a property has more than one matching suffix, the longest state name wins (most specific takes priority). Example: if both `register` and `register:adult` are active, `"label.register:adult"` overrides `"label.register"`.',
    '`include.in` and `exclude.from` each accept an Array of state names. A widget included `in: ["a", "b"]` renders when state `a` OR state `b` is active.',
    'Use optional chaining (`?.`) when accessing nested fields that may not yet exist in the form data: `$form.user?.age >= 18` not `$form.user.age >= 18`.',
  ],
};

// ---------------------------------------------------------------------------
// String interpolation concept
// ---------------------------------------------------------------------------

const STRING_INTERPOLATION_CONCEPT: GetConceptResult = {
  concept: 'string-interpolation',
  summary:
    'GolemUI supports live data binding in text props via `{{expression}}` template slots. ' +
    'Any string-valued property (e.g. `props.text`, `props.hint`, `label`) can embed one or more ' +
    '`{{...}}` slots. Each slot is a JavaScript-like expression evaluated against the live form ' +
    'state using a safe subset of JavaScript (no side effects; method calls on scope values and ' +
    'host-provided `$fn` functions are the only calls allowed). ' +
    'A prop value that is exactly one `{{...}}` slot, with no character before or after it, gives ' +
    'the result of the expression with its type (a number, a boolean, a list, an object), so a prop ' +
    'that is no text can follow the data too: `"maximum": "{{$form.limit}}"`. ' +
    'i18n translation `params` objects accept a matching bare-expression format — the same ' +
    'expressions but without the `{{}}` delimiters.',

  patterns: [
    {
      name: 'Template slots in display text',
      description:
        'Embed `{{expression}}` in any string prop to inject live values. ' +
        'Available scopes: `$form` (all current field values), `$meta` (host-supplied metadata), ' +
        '`$errors` (current validation error messages, an array per input at its `path`), ' +
        '`$formIsInvalid` (boolean — `true` when any field currently fails validation), ' +
        'and `$fn` (host-provided pure functions, called as `$fn.name(...)`). ' +
        'Use optional chaining (`?.`) when accessing nested fields that may not yet exist. ' +
        'Multiple slots can appear in a single string.',
      example: {
        $schema: FORM_SCHEMA_URL,
        form: [
          {
            uid: 'userName',
            kind: 'input',
            type: 'textinput',
            path: 'userName',
            validator: { type: 'string', required: true },
          },
          {
            uid: 'submitBtn',
            kind: 'action',
            type: 'button',
            label: 'Submit',
            actionType: 'submit',
          },
          {
            uid: 'greeting',
            kind: 'display',
            type: 'alert',
            props: { text: 'Hello {{$form.userName}}' },
          },
          {
            uid: 'status',
            kind: 'display',
            type: 'alert',
            props: {
              text: 'Error: {{$errors.userName}} | Form invalid: {{$formIsInvalid}}',
            },
          },
          {
            uid: 'meta-info',
            kind: 'display',
            type: 'alert',
            props: { text: 'Connected as {{$meta.role}} on {{$meta.server}}' },
          },
        ],
      },
    },
    {
      name: 'Expressions in slots',
      description:
        'Slots support full JavaScript-like expressions: arithmetic, string concatenation, ' +
        'ternary conditionals, and optional chaining. The expression is evaluated against the ' +
        'same scope object (`$form`, `$meta`, `$errors`, `$formIsInvalid`, `$fn`). ' +
        'If the expression evaluates to `null` or `undefined`, the slot renders as an empty string. ' +
        "With the form data `{ firstName: 'Jane', lastName: 'Doe', count: 4, role: 'admin' }` the " +
        'example renders "Full name: Jane Doe", "Next item: 5", "Role: Administrator" and "City: ".',
      example: {
        $schema: FORM_SCHEMA_URL,
        form: [
          {
            uid: 'full-name',
            kind: 'display',
            type: 'alert',
            props: { text: "Full name: {{$form.firstName + ' ' + $form.lastName}}" },
          },
          {
            uid: 'next-count',
            kind: 'display',
            type: 'alert',
            props: { text: 'Next item: {{$form.count + 1}}' },
          },
          {
            uid: 'role-label',
            kind: 'display',
            type: 'alert',
            props: { text: "Role: {{$form.role === 'admin' ? 'Administrator' : 'User'}}" },
          },
          {
            uid: 'nested',
            kind: 'display',
            type: 'alert',
            props: { text: 'City: {{$form.address?.city}}' },
          },
        ],
      },
    },
    {
      name: 'A value that is exactly one slot keeps the type of its result',
      description:
        'When the whole value of a prop is one `{{expression}}` slot, with no character before or ' +
        'after it, the widget gets the result of the expression as it is: a number, a boolean, a ' +
        'list, an object, `null` or `undefined`. So a prop that is no text can follow the data: the ' +
        'items of a dropdown, the rows of a table, the `value` of a progress, a boolean flag, and ' +
        'also a prop with a fixed list of texts such as the `level` of an alert. ' +
        'The one exception is the `template` of a repeater, which is always a widget. ' +
        'The same holds for a prop key with a state suffix (`"maximum.vip"`) and for `validator`, ' +
        'where the result is a validator object, or `null` for no validation. ' +
        'Any other text gives a text: one space or one line break outside the slot is enough, and ' +
        'so are two slots. The `label` of an input or an action is always a text. ' +
        'A slot inside the list or the object of a data prop (an item of `items`, a cell of `rows`) ' +
        'is not evaluated: write the whole prop as one slot. ' +
        'The form keeps the result, and evaluates the slot again only when a value that it reads ' +
        '(`$form`, `$meta`, `$errors`, `$item` and so on) changes. ' +
        "With the form data `{ country: 'ES', done: 3, total: 4, isCompany: true }` the example " +
        'gives the dropdown the list that `$fn.citiesOf` returns, the progress the number 75 and ' +
        'the input a validator that requires a value.',
      example: {
        $schema: FORM_SCHEMA_URL,
        form: [
          {
            uid: 'city',
            kind: 'input',
            type: 'dropdown',
            path: 'city',
            props: { items: '{{$fn.citiesOf($form.country)}}' },
          },
          {
            uid: 'steps',
            kind: 'display',
            type: 'progress',
            props: { label: 'Steps done', value: '{{$form.done / $form.total * 100}}' },
          },
          {
            uid: 'taxId',
            kind: 'input',
            type: 'textinput',
            path: 'taxId',
            label: 'Tax id',
            validator: "{{$form.isCompany ? { type: 'string', required: true } : null}}",
          },
        ],
      },
    },
    {
      name: 'A rule of a validator object that is exactly one slot',
      description:
        'In a validator object, the value of a rule can be one `{{expression}}` slot, with no ' +
        'character before or after it: the rule gets the result of the expression with its type. ' +
        'A result that is `null` or `undefined` leaves the rule out, so a limit that the data does ' +
        'not have is no rule. Every rule takes such a value, also `messages`, but not `type`, ' +
        'which chooses the rules. To choose the `type` from the data, write the whole `validator` ' +
        'as one slot. ' +
        'A text of a rule with other characters around the slot is not evaluated, and neither is ' +
        'a slot inside `messages`: for a message that follows the data, write the whole ' +
        '`messages` as one slot. ' +
        'A new result of a rule does not validate the input: the next validation of the input ' +
        'uses it. ' +
        'With the form data `{ isCompany: true, lowest: 5 }` the example gives the first input a ' +
        'validator that requires a value, and the second input the validator ' +
        "`{ type: 'number', minimum: 5, messages: { minimum: 'At least 5' } }`: the data has no " +
        '`highest`, so the input has no `maximum`.',
      example: {
        $schema: FORM_SCHEMA_URL,
        form: [
          {
            uid: 'taxId',
            kind: 'input',
            type: 'textinput',
            path: 'taxId',
            label: 'Tax id',
            validator: { type: 'string', required: '{{$form.isCompany}}' },
          },
          {
            uid: 'amount',
            kind: 'input',
            type: 'number',
            path: 'amount',
            label: 'Amount',
            validator: {
              type: 'number',
              minimum: '{{$form.lowest}}',
              maximum: '{{$form.highest}}',
              messages: "{{ { minimum: 'At least ' + $form.lowest } }}",
            },
          },
        ],
      },
    },
    {
      name: 'i18n param expressions',
      description:
        'When using i18n translations, `params` values support the same expression language ' +
        'as `{{}}` slots, but as **bare expressions** without the `{{}}` delimiters. ' +
        'Params that start with a `$` scope prefix are evaluated; others are passed as static strings. ' +
        'The expression has access to `$form`, `$meta`, `$errors`, `$formIsInvalid`, and `$fn`. ' +
        "With the form data `{ firstName: 'Jane', lastName: 'Doe', count: 4 }` and the metadata " +
        "`{ connectionStatus: 'online' }`, the params resolve to `fullName: 'Jane Doe'`, `n: 5` and " +
        "`status: 'online'`. `hello` stays the static string `'Hola'`.",
      example: {
        $schema: FORM_SCHEMA_URL,
        form: [
          {
            uid: 'greeting',
            kind: 'display',
            type: 'alert',
            props: {
              text: {
                key: 'user.greeting',
                params: {
                  hello: 'Hola',
                  fullName: "$form.firstName + ' ' + $form.lastName",
                  n: '$form.count + 1',
                  status: '$meta.connectionStatus',
                },
              },
            },
          },
        ],
      },
    },
  ],

  rules: [
    'Slots must reference at least one of `$form`, `$meta`, `$errors`, `$formIsInvalid`, or `$fn`. A bare identifier without a scope prefix is invalid inside `{{}}`: use `{{$form.name}}` not `{{name}}`. `$formIsInvalid` is a bare boolean — do not chain properties onto it.',
    'Inside a repeater `props.template`, slots can additionally reference `$item` (the current repeater item object) and `$index` (its zero-based position): `{{($item.quantity ?? 0) * ($item.unitPrice ?? 0)}}`. Outside a template, `$item`/`$index` are undefined and invalid.',
    'If an expression evaluates to `null` or `undefined`, the slot renders as an empty string in display text.',
    'A value that is exactly one slot gives the result of the expression with its type, also `null` and `undefined`, in every prop (but not in the `template` of a repeater) and in `validator`. A space or a line break outside the slot makes the value a text: write `"{{$form.count}}"`, not `" {{$form.count}}"`.',
    'A slot ends at the first `}}`. Inside a slot, put a space between two closing braces of an object, and before the closing `}}`: `{{ { a: { b: 1 } } }}`, not `{{ {a: {b: 1}} }}`.',
    'A rule of a validator object takes a value that is exactly one slot too: `"validator": { "type": "number", "minimum": "{{$form.lowest}}" }`. A result that is `null` or `undefined` leaves the rule out. The `type` takes no slot, and a slot inside `messages` is not evaluated.',
    'Use optional chaining (`?.`) when accessing nested fields that may not yet exist: `{{$form.address?.city}}` not `{{$form.address.city}}`.',
    'Do not use assignment `=` inside a slot — slots are read-only. Use `===` for equality checks.',
    'Slots cannot be nested: `{{$form.a {{$form.b}}}}` is invalid.',
    'Every `{{` must have a matching `}}`. Unbalanced delimiters cause a lint warning.',
    'i18n `params` values are bare expressions — do NOT wrap them in `{{}}`. Write `"$form.name"` not `"{{$form.name}}"`.',
    'Static string params (not starting with `$`) are passed through as-is — use them for constant values like `"Hola"` or `"px"`.',
    'The expression language is the same as reactive expressions — see `get_concept({ concept: "reactive-scope" })` for the operator reference and safe-expression constraints.',
  ],
};

// ---------------------------------------------------------------------------
// Reactive scope concept
// ---------------------------------------------------------------------------

const REACTIVE_SCOPE_CONCEPT: GetConceptResult = {
  concept: 'reactive-scope',
  summary:
    'GolemUI reactive expressions (used in `states`, `include.when`, `exclude.when`, and `{{}}` template slots) ' +
    'share a common read-only scope object. The scope exposes five global variables: ' +
    '`$form` (live form data), `$meta` (host-supplied metadata), `$errors` (validation error messages), ' +
    '`$formIsInvalid` (built-in boolean), and `$fn` (host-provided pure functions). ' +
    'Inside a repeater `props.template` two more variables are available: ' +
    '`$item` (the current repeater item object) and `$index` (its zero-based position). ' +
    'All variables are read-only — expressions can only read from them, never write to them.',

  patterns: [
    {
      name: '$form — live form data',
      description:
        '`$form` is a plain object whose keys are the field paths currently registered in the form. ' +
        'Each key equals the `path` property of an input widget. ' +
        'A simple field `path: "firstName"` is accessed as `$form.firstName`. ' +
        'A nested field `path: "address.city"` is accessed as `$form.address?.city` — ' +
        'the dot segments in the path become dot-property accesses, and optional chaining (`?.`) ' +
        'is required at each intermediate segment because the parent object may not yet exist ' +
        'while the user is filling in the form. ' +
        '`$form` itself is always a defined object; only leaf values may be `undefined` before the user fills them in.',
      example: {
        states: {
          // path: "firstName" -> $form.firstName
          hasName: '$form.firstName !== undefined && $form.firstName !== ""',
          // path: "address.city" -> $form.address?.city (optional chaining at "address" segment)
          hasCity: '$form.address?.city !== undefined && $form.address?.city !== ""',
          // path: "user.profile.age" -> $form.user?.profile?.age
          isAdult: '$form.user?.profile?.age >= 18',
        },
      },
    },
    {
      name: '$meta — host-supplied metadata',
      description:
        '`$meta` is a free-form key/value object supplied by the host application at mount time. ' +
        "It is useful for passing server-side flags, the current user's role, locale, or any " +
        'context that is not part of the form data itself. ' +
        'The host sets the `meta` prop on the GolemUI form component; the MCP tool has no knowledge ' +
        'of which keys the host will supply. ' +
        'Access values with `$meta.keyName`. Use optional chaining if a key may not always be present.',
      example: {
        states: {
          isAdmin: "$meta.role === 'admin'",
          isOnline: '$meta.connectionStatus === "online"',
        },
        form: [
          {
            kind: 'input',
            type: 'textinput',
            path: 'apiKey',
            label: 'API key',
            // Show only for admin users — the role comes from $meta, not from $form.
            include: { when: "$meta.role === 'admin'" },
          },
        ],
      },
    },
    {
      name: '$errors — validation error messages',
      description:
        '`$errors` has the same shape as `$form`: the messages of an input sit at its `path`, ' +
        'not at its `uid`. `$errors.email` is the array of current error messages for the input ' +
        'with `path: "email"`, or `undefined` when that input is valid. A nested path nests the ' +
        'same way: `path: "address.city"` -> `$errors.address?.city`. ' +
        "Use it to display a field's error message inside another widget (e.g. an `alert`). " +
        '`$errors.email?.[0]` reads the first message.',
      example: {
        $schema: FORM_SCHEMA_URL,
        form: [
          {
            uid: 'emailField',
            kind: 'input',
            type: 'textinput',
            path: 'email',
            label: 'Email',
            validator: { type: 'string', required: true, format: 'email' },
          },
          {
            kind: 'display',
            type: 'alert',
            props: {
              level: 'error',
              // $errors is keyed by the input's path ("email"), not by its uid ("emailField").
              text: '{{$errors.email?.[0]}}',
            },
            // Only show this alert when the field actually has an error.
            include: { when: '$errors.email !== undefined' },
          },
        ],
      },
    },
    {
      name: '$formIsInvalid — whole-form validity flag',
      description:
        '`$formIsInvalid` is a built-in boolean that the runtime maintains automatically. ' +
        'It is `true` when ANY field currently has a RECORDED validation failure; `false` otherwise. ' +
        'CAVEAT: validation never runs at mount, so on a pristine form the flag is `false` even when ' +
        'required fields are empty — it flips only after the first validated interaction. ' +
        'To disable a submit button from the start, combine it with a data check ' +
        '(see `get_concept({ concept: "validation" })` for the full explanation). ' +
        'It is NOT a property of `$form` — use it as a bare identifier. ' +
        'Do NOT chain properties onto it: `$formIsInvalid.something` is invalid.',
      example: {
        $schema: FORM_SCHEMA_URL,
        form: [
          {
            kind: 'input',
            type: 'textinput',
            path: 'email',
            label: 'Email',
            validator: { type: 'string', required: true, format: 'email' },
          },
          {
            kind: 'action',
            type: 'button',
            actionType: 'submit',
            label: 'Submit',
            // '$formIsInvalid' alone starts ENABLED on the pristine form (no validation has run
            // yet) — the extra data check covers the not-yet-validated empty state.
            disabled: { when: '$formIsInvalid || $form.email === undefined' },
          },
          {
            kind: 'display',
            type: 'alert',
            props: { level: 'warning', text: 'Please fix the errors above before submitting.' },
            include: { when: '$formIsInvalid' },
          },
        ],
      },
    },
    {
      name: '$fn — host-provided pure functions',
      description:
        '`$fn` is a namespace of pure functions that the host application passes to the form component ' +
        'via the `functions` entry of the init config (a sibling of `dependencies`). ' +
        'Call them as `$fn.functionName(arg1, arg2)`; arguments can be any scope value, including ' +
        '`$form` paths and `$item`/`$index` inside a repeater template, and the returned value is ' +
        'substituted like any other expression result. ' +
        'Use `$fn` to keep complex derivations (totals, currency conversion, formatting) out of the ' +
        'expression string and inside typed, testable host code. ' +
        'The MCP tool has no knowledge of which function names the host supplies. ' +
        'Calling a name the host did not provide throws at evaluation time: a template slot or a ' +
        '`when` condition gives its widget an error while the other widgets work, and `states` ' +
        'treat the expression as `false`. ' +
        'Host functions MUST be pure: derive the result only from the arguments, no side effects. ' +
        'The form keeps the result of a value that is exactly one `{{}}` slot, and evaluates the slot ' +
        'again only when a value that it reads changes. So a function that reads the clock or a ' +
        'random number keeps its first result there: give the value that changes as an argument, ' +
        'e.g. `{{$fn.minutesSince($form.startedAt, $meta.now)}}`.',
      example: {
        $schema: FORM_SCHEMA_URL,
        form: [
          {
            kind: 'display',
            type: 'markdownText',
            props: {
              // grandTotal comes from the host: config.functions = { grandTotal: (items) => ... }
              md: '**Grand Total:** {{$fn.grandTotal($form.lineItems)}}',
            },
            include: { when: '$fn.grandTotal($form.lineItems) > 0' },
          },
        ],
      },
    },
    {
      name: '$item / $index — current repeater item (template scope only)',
      description:
        '`$item` is the data object of the repeater item a widget belongs to, and `$index` is that ' +
        "item's zero-based position in the array. They are available ONLY to widgets inside a " +
        'repeater `props.template` — in `include`/`exclude`/`disabled`/`readonly` `when` conditions, ' +
        '`{{}}` template slots, and i18n params. Outside a template they are `undefined` and the ' +
        'linter flags them. For nested repeaters, `$item`/`$index` refer to the INNERMOST enclosing ' +
        'item; to address an outer level, use the `items` path token through `$form` instead ' +
        '(e.g. `$form.teams.items.name` resolves against each item of the `teams` repeater). ' +
        '`$item` leaf values may be `undefined` while the user fills in the row, so guard them; ' +
        '`$index` is always a defined number.',
      example: {
        $schema: FORM_SCHEMA_URL,
        form: [
          {
            kind: 'input',
            type: 'repeater',
            path: 'lineItems',
            label: 'Line Items',
            props: {
              template: {
                kind: 'layout',
                type: 'grid',
                children: [
                  {
                    kind: 'input',
                    type: 'number',
                    path: 'lineItems.items.quantity',
                    label: 'Quantity {{$index + 1}}',
                  },
                  {
                    kind: 'display',
                    type: 'markdownText',
                    props: {
                      md: '**Total:** {{(($item.quantity ?? 0) * ($item.unitPrice ?? 0)).toFixed(2)}}',
                    },
                    include: { when: '$item.quantity !== undefined' },
                  },
                ],
              },
            },
          },
        ],
      },
    },
  ],

  rules: [
    'All scope variables are read-only. Expressions may only read values, never assign them.',
    '`$item` and `$index` exist only for widgets inside a repeater `props.template`. In `states` and in widgets outside a template they are undefined and invalid.',
    'For nested repeaters `$item`/`$index` bind to the innermost enclosing item. Use the `items` path token through `$form` to address outer levels.',
    '`$item` leaf values (`$item.someField`) may be `undefined` until the user fills them in — guard with `??` or explicit comparisons. `$index` is always a defined number.',
    '`$form` is always a defined object. Its leaf values (`$form.someField`) may be `undefined` until the user fills them in.',
    'Use optional chaining (`?.`) at every intermediate segment of a nested path. `$form.address?.city` is safe; `$form.address.city` throws if `address` is undefined.',
    'A widget\'s `path` value maps directly to a `$form` key path using the same dot segments. `path: "shipping.address.zip"` -> `$form.shipping?.address?.zip`.',
    '`$formIsInvalid` is a built-in bare boolean — use it directly: `disabled: { when: "$formIsInvalid" }` or `states: { formValid: "!$formIsInvalid" }`. Never chain: `$formIsInvalid.value` is invalid.',
    '`$errors` has the same shape as `$form`: the messages of an input sit at its `path`, not at its `uid`. `path: "address.city"` -> `$errors.address?.city`. Each entry is an array of message strings, and a valid input has no entry.',
    '`$meta` keys are arbitrary — they depend entirely on what the host application passes to the form component. Use optional chaining if a key may be absent.',
    'Supported operators across all expressions: arithmetic (`+`, `-`, `*`, `/`, `%`), comparison (`===`, `!==`, `<`, `>`, `<=`, `>=`), logical (`&&`, `||`, `!`), ternary (`? :`), optional chaining (`?.`), nullish coalescing (`??`).',
    'Use `===` / `!==` for equality. Avoid `==` / `!=` (loose equality causes unexpected coercions with `undefined`).',
    'Expressions may call methods on scope values (e.g. `.includes()`, `.toFixed()`) and host functions via `$fn.name(...)`. Everything must stay a pure read: no `eval`, no assignments, no side effects.',
    '`$fn` names are defined by the host through the `functions` init config. Calling a name the host did not provide errors the expression at evaluation time — coordinate names with the host.',
  ],
};

// ---------------------------------------------------------------------------
// Validation concept
// ---------------------------------------------------------------------------

const VALIDATION_CONCEPT: GetConceptResult = {
  concept: 'validation',
  summary:
    'Input widgets validate through their declarative `validator` object. Three behaviors are ' +
    'non-obvious and cause real bugs when missed: ' +
    '(1) validation NEVER runs at mount — a pristine form has zero recorded errors, so ' +
    '`$formIsInvalid` starts `false` in every `validateOn` mode; ' +
    '(2) on boolean fields `required: true` does NOT force a checkbox to be checked — `false` is a ' +
    'valid boolean; a mandatory checkbox needs `const: true` AND `required: true` together; ' +
    '(3) when a required field is `undefined` or `null` the failure comes from the base type check, ' +
    'not the `required` rule, so the user sees the `invalid` message (a raw "Invalid input: expected ' +
    'string, received undefined" unless you customize it). Always set custom `messages`.',

  patterns: [
    {
      name: 'Custom error messages per rule (`messages`)',
      description:
        'Every validator accepts a `messages` object mapping rule names to custom error text. ' +
        'The allowed keys depend on the validator type — string: `invalid`, `required`, `minLength`, ' +
        '`maxLength`, `exactLength`, `pattern`, `format`, `enum`, `const`; number/integer: `invalid`, `minimum`, ' +
        '`maximum`, `exclusiveMinimum`, `exclusiveMaximum`, `multipleOf`, `enum`, `const`; ' +
        'boolean: `invalid`, `const`; array: `invalid`, `required`, `minItems`, `maxItems`, `uniqueItems`; ' +
        'file (the `fileUpload` envelope): `invalid`, `required`, `pendingUploads`; files (the ' +
        '`multiFileUpload` array): `invalid`, `required`, `minItems`, `maxItems`, `pendingUploads`. ' +
        'The special key `invalid` customizes the base type check (wrong type, or `undefined`/`null` ' +
        'on a required field). Note that only string and array validators have a `required` message ' +
        'key — they are the only types with a present-but-empty state (`""` / `[]`); for ' +
        'number/integer/boolean a missing value can only ever show the `invalid` message. ' +
        'Values are plain strings or i18n descriptors `{ key, params?, default? }`. ' +
        'Without `messages`, failures surface library-default text (e.g. "Invalid input: expected ' +
        'string, received undefined") that is not written for end users — production forms should ' +
        'set custom messages for every rule they use, and ALWAYS set `invalid` whenever ' +
        '`required: true` is set (see the next patterns for why).',
      example: {
        $schema: FORM_SCHEMA_URL,
        form: [
          {
            kind: 'input',
            type: 'textinput',
            path: 'email',
            label: 'Email',
            validator: {
              type: 'string',
              required: true,
              format: 'email',
              messages: {
                // `invalid` fires when the value is undefined/null (pristine or cleared) —
                // for the user that IS the required case, so give it the same text.
                invalid: 'Email is required',
                required: 'Email is required',
                format: 'Enter a valid email address',
              },
            },
          },
        ],
      },
    },
    {
      name: 'Mandatory checkbox — `const: true` AND `required: true`, never `required` alone',
      description:
        'On a boolean validator `required: true` is a silent trap: it only rejects a MISSING value ' +
        '(`undefined`/`null`); an unchecked checkbox holding `false` is a perfectly valid boolean and ' +
        'PASSES. To force the box to be checked you need `const: true` — but `const: true` alone is ' +
        'also not enough: a validator without `required: true` is optional, so a pristine checkbox ' +
        'whose value is still `undefined` skips validation entirely and passes too. ' +
        'The full recipe is BOTH rules together, plus messages for BOTH failure modes: ' +
        'a pristine/never-touched checkbox fails the base type check (`invalid` message) while a ' +
        'checked-then-unchecked checkbox fails the `const` rule (`const` message) — set both keys ' +
        'to the same user-facing text.',
      example: {
        $schema: FORM_SCHEMA_URL,
        form: [
          {
            kind: 'input',
            type: 'checkbox',
            path: 'termsAccepted',
            label: 'I accept the terms',
            validator: {
              type: 'boolean',
              required: true, // rejects undefined/null (never touched)
              const: true, // rejects false (unchecked)
              messages: {
                invalid: 'You must accept the terms',
                const: 'You must accept the terms',
              },
            },
          },
        ],
      },
    },
    {
      name: 'The `invalid` message — what empty required fields actually show',
      description:
        'When a required field holds `undefined` or `null` (pristine, or the widget cleared it), the ' +
        'failure is raised by the BASE TYPE check ("expected string, received undefined"), NOT by ' +
        'the `required` rule — the `required` rule only fires on present-but-empty values such as ' +
        '`""` for strings or `[]` for arrays. Consequence: `messages.required` alone does not cover ' +
        'the most common empty state, and the user sees the raw library default instead. ' +
        'Whenever you set `required: true` on a string or array validator, set BOTH ' +
        "`messages.required` AND `messages.invalid`, normally to the same text — from the user's " +
        'perspective both mean "this field is required". On number/integer/boolean validators there ' +
        'is no `required` message key at all — `messages.invalid` is the ONLY way to word the ' +
        'missing-value error, so setting it is not optional there. ' +
        'Note `null` is never valid: even on a non-required field, `null` fails the type check and ' +
        'shows the `invalid` message (only `undefined` is treated as "not filled in yet").',
      example: {
        $schema: FORM_SCHEMA_URL,
        form: [
          {
            kind: 'input',
            type: 'number',
            path: 'age',
            label: 'Age',
            validator: {
              type: 'integer',
              required: true,
              minimum: 18,
              messages: {
                // Number validators have no `required` message key — `invalid` covers the
                // undefined/null case (pristine or cleared input), which IS the required case.
                invalid: 'Age is required',
                minimum: 'You must be at least 18',
              },
            },
          },
        ],
      },
    },
    {
      name: 'When validation runs — `validateOn` and the pristine-form gap',
      description:
        'Validation runs only in response to user interaction, filtered by the form-level ' +
        '`validateOn` config: `"eager"` (the default — the first change OR blur on any field ' +
        'validates the WHOLE form), `"change"`, `"blur"`, `"submit"`, or an array of those. ' +
        'NOTHING validates at mount in ANY mode, so on a pristine form the error map is empty and ' +
        '`$formIsInvalid` is `false` — a submit button with `disabled: { when: "$formIsInvalid" }` ' +
        'starts out ENABLED even when required fields are empty. ' +
        'Clicking a submit button always validates the whole form and the runtime refuses to emit ' +
        'the submit event while invalid — data integrity is safe — but the disabled-until-valid UX ' +
        'needs a compound expression that also checks the data directly, because `$formIsInvalid` ' +
        'only reflects validations that have already run.',
      example: {
        $schema: FORM_SCHEMA_URL,
        form: [
          {
            kind: 'input',
            type: 'textinput',
            path: 'email',
            label: 'Email',
            validator: {
              type: 'string',
              required: true,
              format: 'email',
              messages: { invalid: 'Email is required', required: 'Email is required' },
            },
          },
          {
            kind: 'action',
            type: 'button',
            actionType: 'submit',
            label: 'Submit',
            // '$formIsInvalid' alone leaves this ENABLED on the pristine form (no validation has
            // run yet). The compound expression also disables it while the field is still empty.
            disabled: { when: '$formIsInvalid || $form.email === undefined' },
          },
        ],
      },
    },
  ],

  rules: [
    'Validation NEVER runs at mount. A pristine form has an empty error map and `$formIsInvalid === false` in every `validateOn` mode, including the default `"eager"`.',
    '`disabled: { when: "$formIsInvalid" }` on a submit button leaves it ENABLED on the pristine form. For disabled-until-valid UX, use a compound expression that also checks the data: `"$formIsInvalid || $form.email === undefined"`.',
    'The runtime always re-validates everything on submit click and blocks the submit event while invalid — the pristine gap is a UX issue, not a data-integrity issue.',
    '`validateOn` values: `"eager"` (default; first change or blur anywhere validates the whole form), `"change"`, `"blur"`, `"submit"`, or an array of `"change"`/`"blur"`/`"submit"`.',
    'Boolean `required: true` does NOT force a checkbox to be checked — `false` is a valid boolean. Only `const: true` rejects `false`.',
    '`const: true` alone does NOT cover the pristine case — without `required: true` the validator is optional and `undefined` passes. A mandatory checkbox needs BOTH.',
    'A required field holding `undefined`/`null` fails the base TYPE check, not the `required` rule — the user sees the `invalid` message. The `required` rule only fires on present-but-empty values (`""`, `[]`).',
    'Only string and array validators accept a `required` message key. Number/integer and boolean validators do NOT — `messages.invalid` is the only way to word their missing-value error.',
    'ALWAYS pair `messages.required` with `messages.invalid` (same text) on string/array validators. For a mandatory checkbox, pair `messages.const` with `messages.invalid`.',
    '`null` is never a valid value, even for non-required fields — it fails the type check and shows the `invalid` message. Only `undefined` means "not filled in yet".',
    'Message values are strings or i18n descriptors `{ key, params?, default? }` — the same `Localizable` shape as labels.',
    'Production forms should define custom `messages` for every rule they use — the library defaults (e.g. "Invalid input: expected string, received undefined") are developer-facing, not user-facing.',
    'A rule can follow the form data: write its value as exactly one `{{}}` slot, e.g. `"minimum": "{{$form.lowest}}"` or `"required": "{{$form.isCompany}}"`. The whole `validator` can be one slot too. See the `string-interpolation` concept.',
    'A checkbox that must be checked only under a condition needs the condition in BOTH rules: `"required": "{{$form.isCompany}}"` and `"const": "{{$form.isCompany ? true : null}}"`. A `null` result leaves the `const` out. With a fixed `const: true`, a box that holds `false` fails also when the condition is false.',
  ],
};

// ---------------------------------------------------------------------------
// Icons concept
// ---------------------------------------------------------------------------

const ICONS_CONCEPT: GetConceptResult = {
  concept: 'icons',
  summary:
    'GolemUI uses Google Material Icons for all icon props. ' +
    'An icon value is a Material Icons ligature name — a lowercase string with underscores, ' +
    'such as `"search"`, `"home"`, `"arrow_forward"`, or `"check_circle"`. ' +
    'The icon font must be loaded by the host page; without it, the icon value renders as raw text. ' +
    'Several widgets accept a `props.icon` property; `button` additionally has `props.iconPosition`. ' +
    'All icon props support state suffixes for reactive icon swapping.',

  patterns: [
    {
      name: 'Widget icon props',
      description:
        'The following widgets accept `props.icon` (a Material Icons ligature name string): ' +
        '`button`, `textinput`, `password`, `select`, `currency`, `tags`, `dateInput`, `datePicker`, `rangeDateInput`, `rangeDatePicker`, `multiRangeCalendar`, `multiRangeDateInput`, `multiRangeDatePicker`. ' +
        'The `button` widget additionally accepts `props.iconPosition` to control where the icon appears relative to the label. ' +
        'All other icon-capable widgets render the icon at a default position determined by the component.',
      example: {
        $schema: FORM_SCHEMA_URL,
        form: [
          {
            kind: 'action',
            type: 'button',
            actionType: 'submit',
            label: 'Send',
            props: {
              // "send" is the Google Material Icons ligature name for the send icon.
              icon: 'send',
              iconPosition: 'right',
            },
          },
          {
            kind: 'input',
            type: 'textinput',
            path: 'email',
            label: 'Email',
            props: {
              icon: 'email',
              placeholder: 'you@example.com',
            },
          },
          {
            kind: 'input',
            type: 'select',
            path: 'country',
            label: 'Country',
            props: {
              icon: 'public',
              options: [
                { label: 'United States', value: 'us' },
                { label: 'Canada', value: 'ca' },
              ],
            },
          },
        ],
      },
    },
    {
      name: 'Reactive icon swapping with state suffixes',
      description:
        'Like other widget props, `icon` supports state suffixes: `"icon.<stateName>": "checkName"` ' +
        'swaps the icon when the named state is active. ' +
        'This is useful for toggling between a default and a confirmation icon, or for indicating ' +
        'a loading state on a button.',
      example: {
        $schema: FORM_SCHEMA_URL,
        states: {
          submitted: '$meta.submitting === true',
        },
        form: [
          {
            kind: 'action',
            type: 'button',
            actionType: 'submit',
            label: 'Submit',
            'label.submitted': 'Submitting...',
            props: {
              icon: 'send',
              // Swap to a spinner/hourglass icon while the form is being submitted.
              'icon.submitted': 'hourglass_empty',
            },
          },
        ],
      },
    },
  ],

  rules: [
    'Icon values are Google Material Icons ligature names — lowercase strings, words separated by underscores: `"search"`, `"arrow_forward"`, `"check_circle"`. Wrong casing or spaces will not render correctly.',
    'The Material Icons font MUST be loaded in the host page\'s `<head>`. Without it, `props.icon` renders as the raw string (e.g. the word "search") rather than an icon glyph.',
    'Widgets that support `props.icon`: `button`, `textinput`, `password`, `select`, `currency`, `tags`, `dateInput`, `datePicker`, `rangeDateInput`, `rangeDatePicker`, `multiRangeCalendar`, `multiRangeDateInput`, `multiRangeDatePicker`.',
    '`button` is the only widget with `props.iconPosition`. Allowed values: `"left"` (default) and `"right"`.',
    'All icon props support state suffixes: `"icon.<stateName>": "check"` swaps the icon when that state is active. Call `get_concept({ concept: "states" })` for the full state-suffix pattern.',
    'Do not set `props.icon` on widgets that do not support it — the schema will reject it and `json_validate_form_definition` will report an error.',
  ],
};

// ---------------------------------------------------------------------------
// Host services concept
// ---------------------------------------------------------------------------

const HOST_SERVICES_CONCEPT: GetConceptResult = {
  concept: 'host-services',
  summary:
    'Some widgets need a service the library deliberately does not ship: a markdown parser, or an ' +
    'HTTP transport for file uploads, or a charts library. The host application injects them through the `dependencies` ' +
    'entry of the form init config (a sibling of `functions`). The object is passed by reference to ' +
    'the widgets that read it and never enters the form state — so it may hold async functions and ' +
    'closures over tokens. Known keys: `markdown` (`{ parse(markdown) => SanitizedHtml }`, read by the ' +
    '`markdown` and `markdownText` widgets), `uploadService` (read by `fileUpload` and ' +
    '`multiFileUpload`) and `charts` (a `ChartRenderer`, or a function that loads one, read by ' +
    '`chart`). This is unrelated to the "dependencies between fields" feature (a field ' +
    "reacting to another field's value), which is expressed with reactive expressions.",

  patterns: [
    {
      name: 'Inject an upload transport for the file upload widgets',
      description:
        '`uploadService.upload(file, ctx)` is called as soon as a file is picked; whatever it ' +
        'resolves with is stored verbatim in the field value as `item.data` (a URL, an id, an ' +
        'object). `ctx` carries the item `id`, the form `path`, an `onProgress(percentage)` ' +
        'callback for the progress bar, and an `AbortSignal` that fires when the user cancels. ' +
        'The optional `remove(item)` is awaited when the user removes an uploaded file, before the ' +
        'value is cleared; if it rejects the file stays with the error and a retry. ' +
        'Rejecting `upload` marks the file as failed (the message becomes `item.error`). ' +
        "Server file cleanup is the host's job, not the widget's: `remove` runs on exactly two " +
        'paths — the explicit user removal above, and the single-file widget replacing its file ' +
        'with a new pick (not awaited, a failure is only logged). Every other way a value ' +
        'disappears leaves the file on the server: a deleted repeater row, a field pruned because ' +
        'its state hid it, `setData` or a config replacement, and a form the user abandons without ' +
        'submitting. The widget cannot tell which of those makes the file unwanted, so treat every ' +
        '`upload` result as provisional and reconcile server files against the submitted value ' +
        '(promote what the payload references, sweep the rest, e.g. with a TTL on unreferenced ' +
        'uploads). `remove` is a courtesy on the two paths above, not the cleanup mechanism.',
      example: {
        // Host side (TypeScript), not part of the form definition:
        // const uploadService = {
        //   async upload(file, { id, path, onProgress, signal }) {
        //     const body = new FormData(); body.append('file', file);
        //     const res = await fetch(`/api/uploads?field=${path}`, { method: 'POST', body, signal });
        //     if (!res.ok) throw new Error('Upload rejected'); return res.json(); // → item.data
        //   },
        //   async remove(item) { await fetch(`/api/uploads/${item.data.key}`, { method: 'DELETE' }); },
        // };
        // <gui-form .config=${{ formDef, dependencies: { uploadService, markdown } }}>
        $schema: FORM_SCHEMA_URL,
        form: [
          {
            kind: 'input',
            type: 'fileUpload',
            path: 'cv',
            label: 'CV',
            validator: { type: 'file', required: true },
          },
        ],
      },
    },
  ],

  rules: [
    'Keep the `dependencies` object reference stable (module level or memoized): the form ' +
      're-initializes whenever its `config` identity changes, and an inline object literal in ' +
      'JSX or a template is a new identity on every render.',
    'The `markdown` and `markdownText` widgets insert the `parse` result as HTML without ' +
      'sanitizing it. When the markdown can come from users or stored data, `parse` must remove raw ' +
      'HTML and `javascript:` links. Snarkdown and Marked keep both, so sanitize their output. ' +
      'Micromark and markdown-it escape both with their default options. In TypeScript, cast the ' +
      'result to `SanitizedHtml` (exported by `@golemui/gui-shared`).',
    'A widget that needs a missing service does not break the form: `fileUpload` renders disabled ' +
      'with an inline "not configured" error and logs to the console; `markdown` renders blank; ' +
      '`chart` shows "Charts are not configured" in its box.',
    "`charts` is the host's own code: GolemUI publishes the `ChartRenderer` type (from " +
      '`@golemui/gui-shared`), not a renderer for any library. `mount(element, spec, context)` draws ' +
      "the chart in `element` with the host's library and returns `{ update, resize?, destroy }`. " +
      '`spec` holds `chartType`, `rows`, `x` and `series`; `context` holds the theme colours and ' +
      'font, the locale, the direction and `onSelect`, which the renderer calls when the user picks ' +
      'a point. `chartType` is `bar`, `line`, `area` or `pie`, so the renderer draws all four: a pie ' +
      'has a slice per row, labelled by `x` and sized by the first series, a colour per slice and ' +
      "its legend, and no axes. Pass a function, `charts: () => import('./charts').then((m) => m.renderer)`, to " +
      'load the library only when a chart renders.',
    'Never put a `File` object in the form value — the value is the plain envelope the widget ' +
      'builds from the `upload` result; form events and submit payloads deep-clone data, which ' +
      'turns non-plain objects into `{}`.',
    '`dependencies` is merged shallowly: the dependencies of the widget set, then the ' +
      '`dependencies` of the form init config. The last one wins per key.',
    'The host owns server file cleanup. `uploadService.remove` is called only on an explicit user ' +
      'removal and when the single-file widget replaces its file; a deleted repeater row, a ' +
      'hidden-field prune, `setData`, a config replacement or an abandoned form all leave the ' +
      'file on the server. Treat uploads as provisional and reconcile them against the submitted ' +
      'value.',
  ],
};

// ---------------------------------------------------------------------------
// Custom widgets concept
// ---------------------------------------------------------------------------

const CUSTOM_WIDGETS_CONCEPT: GetConceptResult = {
  concept: 'custom-widgets',
  summary:
    'A custom widget is a widget the app builds and registers itself, under a `type` of its own, ' +
    'with the `customWidgetLoaders` of the form config. The form definition uses it like a built-in ' +
    'widget: the same `kind` values and the fields that the kind requires, with open `props`. ' +
    'A custom `type` has a hyphen, as a custom element has (`acme-mapPicker`): the types without a ' +
    'hyphen are reserved for GolemUI, and no built-in type has one.',

  patterns: [
    {
      name: 'A custom input with a hyphenated type',
      description:
        'The `type` is the key of the loader in `customWidgetLoaders`. An input still needs ' +
        '`path`, and it takes `label`, `validator`, `disabled`, `readonly` and `on` as a built-in ' +
        "input does. `props` are not validated by `json_validate_form_definition`: the widget's " +
        'own component reads them.',
      example: {
        // Host side (TypeScript), not part of the form definition:
        // const customWidgetLoaders = { 'acme-mapPicker': () => import('./map-picker') };
        // <GuiForm config={{ formDef, customWidgetLoaders }} />
        $schema: FORM_SCHEMA_URL,
        form: [
          {
            kind: 'input',
            type: 'acme-mapPicker',
            path: 'location',
            label: 'Location',
            validator: { type: 'string', required: true },
            props: { zoom: 12 },
          },
        ],
      },
    },
  ],

  rules: [
    'A custom widget `type` has a hyphen, such as `acme-mapPicker` or `app-heading`. Every type ' +
      'without a hyphen is reserved for GolemUI: a later version can add a widget with that name, ' +
      'and the custom widget then collides with it. `json_validate_form_definition` warns about a ' +
      'custom type without a hyphen, and the form warns in dev mode about such a key in ' +
      '`customWidgetLoaders`.',
    'A type with a hyphen is never taken for a typo of a built-in. A type without one that is ' +
      'close to a built-in type (`datepicker`, `textimput`) is validated as that built-in and is ' +
      'an error, with the built-in type in the suggestion.',
    'Use the same key in the form definition and in `customWidgetLoaders`. A loader whose key is a ' +
      'built-in type replaces the built-in widget; it is not a custom type.',
    'A custom widget still has the fields its `kind` requires: an `input` needs `path`, and a ' +
      '`layout` needs `children`. A custom layout can hold built-in widgets in its `children`, ' +
      'and they are validated as usual.',
    'A custom `display` can have `on` with one event name, `click`, also with a state suffix ' +
      '(`on: { click: "openCustomer", "click.vip": "openVipCustomer" }`). The widget sends it when ' +
      'its component calls the click function of its hook, for example for a click on a row. The ' +
      'form event names the widget in `event.widget`. The built-in display widgets have no `on`.',
    'A repeater `template` must be a built-in layout (`accordion`, `grid`, `sidebar`, `tabs`), never ' +
      'a custom widget.',
  ],
};

// ---------------------------------------------------------------------------
// Concept registry
// ---------------------------------------------------------------------------

const CONCEPTS: Record<string, GetConceptResult> = {
  states: STATES_CONCEPT,
  'string-interpolation': STRING_INTERPOLATION_CONCEPT,
  'reactive-scope': REACTIVE_SCOPE_CONCEPT,
  validation: VALIDATION_CONCEPT,
  icons: ICONS_CONCEPT,
  'host-services': HOST_SERVICES_CONCEPT,
  'custom-widgets': CUSTOM_WIDGETS_CONCEPT,
};

export function getConcept(input: GetConceptInput): GetConceptResult {
  const result = CONCEPTS[input.concept];
  if (!result) {
    const known = Object.keys(CONCEPTS)
      .sort()
      .map((c) => `\`${c}\``)
      .join(', ');
    throw new Error(`Unknown concept \`${input.concept}\`. Known concepts: ${known}.`);
  }
  return result;
}

export const GET_CONCEPT_TOOL = {
  name: 'get_concept',
  description:
    'Return a detailed guide for a cross-cutting GolemUI form concept — things that span multiple ' +
    'widgets and affect the whole form, rather than the API of a single widget. ' +
    'Call this when you need to: ' +
    '(1) conditionally show or hide widgets (`include`/`exclude`) — both the named-state form (`in`/`from`) and the inline `when` expression form are covered under the `states` concept; ' +
    '(2) change a widget\'s props based on form state (state-suffixed props like `"label.stateName": "…"`); ' +
    '(3) understand what `$form`, `$meta`, `$errors`, `$formIsInvalid`, and `$fn` are and how to reference form data in reactive expressions — use the `reactive-scope` concept; ' +
    '(4) write validators with custom error messages, make a checkbox mandatory, or gate a submit button on validity — use the `validation` concept (it covers three non-obvious traps: no validation at mount, boolean `required` vs `const`, and the `invalid` message); ' +
    '(5) add icons to widgets — use the `icons` concept; ' +
    '(6) use a custom widget, or name its `type` — use the `custom-widgets` concept. ' +
    'Currently supported concepts: `states`, `string-interpolation`, `reactive-scope`, `validation`, `icons`, `host-services`, `custom-widgets`.',
  inputSchema: {
    type: 'object' as const,
    properties: {
      concept: {
        type: 'string' as const,
        description:
          'The concept to explain. Currently supported: `"states"`, `"string-interpolation"`, ' +
          '`"reactive-scope"`, `"validation"`, `"icons"`, `"host-services"`, `"custom-widgets"`.',
        enum: Object.keys(CONCEPTS),
      },
    },
    required: ['concept'],
  },
} as const;
