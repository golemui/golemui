import { formatUidErrors } from './format-uid-errors.js';
import { collectUidIssues } from './repeated-uids.js';
import { SYNC_VALIDATORS } from './schemas/sync-validators.js';
import { runValidation, type ValidateInput, type ValidateResult } from './validate-core.js';

export type { ValidateInput, ValidateResult } from './validate-core.js';

/**
 * Validates a GolemUI form definition with every generated validator loaded up front. For
 * browsers, `validateFormDefinitionAsync` from `@golemui/gui-mcp/json/lazy` loads only the
 * validators the form needs and returns the same result.
 */
export function validateFormDefinition(input: ValidateInput): ValidateResult {
  return runValidation(
    input,
    SYNC_VALIDATORS,
    formatUidErrors(collectUidIssues(input.formDefinition)),
  );
}

export const JSON_VALIDATE_FORM_DEFINITION_TOOL = {
  name: 'json_validate_form_definition',
  description:
    'Validate a GolemUI form definition against the bundled JSON Schemas. Use this AFTER ' +
    'generating or modifying a form definition to guarantee it is correct before the user ' +
    'pastes it into their codebase. Returns `{ valid, errors, warnings, expressionWarnings, interpolationWarnings }`. ' +
    'Hard mistakes (typos in widget `type`, missing required props, invalid validator shapes) ' +
    'show up in `errors` and flip `valid` to false. A chunk reference (`{"$ref": "./x.form-chunk.json"}`) ' +
    'is a legal widget entry and is accepted anywhere a widget can appear, except as a repeater `template`, which ' +
    'must be a built-in layout (`accordion`, `grid`, `tabs`); a widget where it is not allowed is an error ' +
    'with keyword `position`. A `card` whose `media`, `body` or `footer` names no direct child, whose regions name the same child, ' +
    'or with a child that no region names is an error with keyword `cardRegion`. ' +
    'A `chart` with rows written in the definition whose `x` or a `series[].key` names a key that no row has is an error with keyword `chartKey`. ' +
    'A `pie` chart with more than one series is a warning with keyword `pieSeries`: a pie draws the first series only. ' +
    'A repeated widget uid is an error with keyword `duplicateUid`. The uids of all ' +
    'widgets must differ in the whole definition, at any depth of layouts and inside repeater templates. ' +
    'A written `uid` cannot be a name that every JavaScript object has (`toString`, `constructor`, `__proto__` and ' +
    'the other members of `Object.prototype`), and it cannot end with an index in brackets such as `[0]`, because ' +
    'the form adds the row indexes to the uids of a repeater row: such a uid is an error with keyword `invalidUid`. ' +
    'A widget without `uid` gets `<path>-<type>` ' +
    'when it is an input, and `#0.<index>` from its position otherwise. A custom widget `type` needs a hyphen ' +
    '(`acme-mapPicker`): the types without one are reserved for GolemUI, and a type with one is never taken for a ' +
    'typo of a built-in. Likely-custom widgets without a hyphen (a `type` value that ' +
    "isn't a built-in and isn't close to one) and semantic validator traps (a boolean validator " +
    'with only half of the `required: true` + `const: true` pair — it will not force a mandatory ' +
    "checkbox to be checked) show up in `warnings` instead — they don't " +
    'affect `valid`, but surface them and apply their `suggestion`. A custom widget still has to ' +
    'carry the fields its `kind` requires (`input` needs `path`, `layout` needs `children`), so a ' +
    'malformed one produces errors alongside its warning. Reactive expressions (`include.when`, `disabled.when`, etc.) are linted ' +
    'separately into `expressionWarnings`. String interpolation templates (`{{$form.x}}`, ' +
    '`{{$meta.y}}`, expressions like `{{$form.count + 1}}`, etc.) in widget props, and bare ' +
    'expressions inside i18n `params` objects, are linted into `interpolationWarnings`. ' +
    'A string that is exactly one `{{ }}`, with no character before or after it, is valid in every prop ' +
    '(except a repeater `template`), as `validator` and as a rule of a validator object (except its `type`), ' +
    'also where the schema asks for a number, a boolean, ' +
    'a list, an object or one of a fixed list of strings: the widget gets the result of the expression with ' +
    'its type. Any other string with `{{ }}` in such a prop or rule is an error, and its `suggestion` names the cause. ' +
    'An expression the form always rejects at runtime (one that writes into the data, calls a ' +
    'function other than `$fn.<name>`, `$log` and the allowed methods, or does not parse) is an ' +
    'error in `errors` instead, with keyword `reactiveExpression` or `stringInterpolation`, and flips `valid` to false.',
  inputSchema: {
    type: 'object' as const,
    properties: {
      formDefinition: {
        type: 'object' as const,
        additionalProperties: true,
        description:
          'The full GolemUI form definition object, shaped as `{ form: [...widgets], states?: {...} }`. ' +
          'Pass the JSON object, not a stringified version.',
      },
    },
    required: ['formDefinition'],
  },
} as const;
