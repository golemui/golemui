import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { type StandardSchemaV1 } from '@standard-schema/spec';
import { format } from 'prettier';
import { expect, vi } from 'vitest';
import { code, key, unit } from 'skillunit/vitest';
import {
  FormContext,
  formEventNames,
  identityTranslator,
  isStandardValidateSuccess,
  standardValidate,
  type Form,
  type FormEvent,
  type FormInitConfig,
  type FormSubmitEvent,
  type ValidateOn,
} from '@golemui/core';
import {
  GET_CONCEPT_TOOL,
  JSON_GENERATE_FROM_OPENAPI_TOOL,
  JSON_GENERATE_FROM_SCHEMA_TOOL,
  JSON_VALIDATE_FORM_DEFINITION_TOOL,
  generateFromJsonSchema,
  generateFromOpenapi,
  getConcept,
  validateFormDefinition,
  type ValidateResult,
} from '@golemui/gui-mcp';
import { inputWidgets } from '@golemui/gui-shared/internals';
import { guiPreset } from '@golemui/gui-schemas/json-schema';
import { fromJsonSchema } from '@golemui/schemas/json-schema';
import { initValidators, type BooleanValidator, type Validator } from '@golemui/gui-validators';
import {
  instanceOf,
  inlineJson,
  readExportedNames,
  readJson,
  readSchemaWidgetKinds,
  runSource,
  startForm,
  readValidateOnLiterals,
  readValidatorTypesFromSchema,
  textinputWithEveryKey,
  verifyTopLevelKeys,
} from './helpers';

// The units of skills/golemui/references/forms-json.md that the other spec files do not hold.

/** Validates a form with one widget. */
function isValidWidget(widget: Record<string, unknown>): boolean {
  return validateFormDefinition({ formDefinition: { form: [widget] } }).valid;
}

// ---------------------------------------------------------------------------
// The top-level keys of a widget, and the options under props
// ---------------------------------------------------------------------------
unit('forms-json-top-level-keys', { target: './skills/golemui/references/forms-json.md' }, (u) => {
  const keys = verifyTopLevelKeys();
  // A widget-specific option of each kind, on a widget that takes it.
  const options: Array<{ option: string; widget: Record<string, unknown>; value: unknown }> = [
    {
      option: 'items',
      widget: { kind: 'input', type: 'dropdown', path: 'car' },
      value: [{ label: 'Compact', value: 'compact' }],
    },
    {
      option: 'options',
      widget: { kind: 'input', type: 'radiogroup', path: 'size' },
      value: [{ label: 'Small', value: 's' }],
    },
    {
      option: 'placeholder',
      widget: { kind: 'input', type: 'textinput', path: 'name' },
      value: textinputWithEveryKey.props.placeholder,
    },
    {
      option: 'minDate',
      widget: { kind: 'input', type: 'datePicker', path: 'pickup' },
      value: '2026-01-01',
    },
  ];
  for (const { option, widget, value } of options) {
    expect(isValidWidget({ ...widget, props: { [option]: value } })).toBe(true);
    expect(isValidWidget({ ...widget, props: { [option]: value }, [option]: value })).toBe(false);
  }

  const names = options.map(({ option }) => `\`${option}\``).join(', ');
  u.value(
    `- \`${keys.label}\`, \`${keys.validator}\`, \`${keys.include}\`/\`${keys.exclude}\`, and \`${keys.on}\` (event handler names) are top-level widget keys; widget-specific options (${names}, …) go under \`props\`.`,
  );
});

// ---------------------------------------------------------------------------
// A mandatory checkbox needs both `required` and `const`
// ---------------------------------------------------------------------------

/** Whether a value passes a validator. */
function passes(validator: Validator, value: unknown): boolean {
  const schema = initValidators({})(validator);
  return isStandardValidateSuccess(
    standardValidate<StandardSchemaV1>(schema, value) as StandardSchemaV1.Result<unknown>,
  );
}

unit(
  'forms-json-mandatory-checkbox',
  { target: './skills/golemui/references/forms-json.md' },
  (u) => {
    const requiredKey = key<BooleanValidator>('required');
    const constKey = key<BooleanValidator>('const');

    // `required` alone accepts `false`; `const: true` alone rejects it.
    const requiredOnly: BooleanValidator = { type: 'boolean', [requiredKey]: true };
    expect(passes(requiredOnly, false)).toBe(true);
    const constOnly: BooleanValidator = { type: 'boolean', [constKey]: true };
    expect(passes(constOnly, false)).toBe(false);

    // A validator that is not required lets `undefined` pass, `const` included.
    expect(passes(constOnly, undefined)).toBe(true);
    for (const type of readValidatorTypesFromSchema().filter((t) => t !== 'custom')) {
      expect(passes({ type } as Validator, undefined)).toBe(true);
    }

    // Both together: only `true` passes.
    const both: BooleanValidator = { type: 'boolean', [requiredKey]: true, [constKey]: true };
    expect([undefined, false, true].map((value) => passes(both, value))).toEqual([
      false,
      false,
      true,
    ]);

    u.value(
      `- **Mandatory checkbox**: \`"${requiredKey}": true\` on a boolean does NOT force it checked — \`false\` is a valid boolean; only \`"${constKey}": true\` rejects \`false\`. And \`${constKey}\` alone lets the pristine \`undefined\` pass (non-required validators are optional). Use BOTH: \`"validator": ${inlineJson(both)}\`.`,
    );
  },
);

// ---------------------------------------------------------------------------
// The pristine-form gap: $formIsInvalid starts false, the submit is still blocked
// ---------------------------------------------------------------------------
unit('forms-json-pristine-gap', { target: './skills/golemui/references/forms-json.md' }, (u) => {
  const path = 'email';
  const plain = '$formIsInvalid';
  const compound = `${plain} || $form.${path} === undefined`;
  const { scalars } = readValidateOnLiterals('libs/core/src/lib/shared.ts');
  expect(scalars.length).toBeGreaterThan(0);

  for (const validateOn of scalars as ValidateOn[]) {
    const context = new FormContext<unknown>();
    context.initialize({}, [], initValidators(), validateOn, {}, identityTranslator('en-US'), {});
    context.store.dispatch({
      type: 'INITIALIZE',
      payload: {
        formName: 'pristine',
        formDef: {
          form: [
            {
              kind: 'input',
              type: 'textinput',
              path,
              validator: { type: 'string', required: true },
            },
            {
              uid: 'plain',
              kind: 'action',
              type: 'button',
              label: 'Send',
              actionType: 'submit',
              disabled: { when: plain },
            },
            {
              uid: 'compound',
              kind: 'action',
              type: 'button',
              label: 'Send',
              actionType: 'submit',
              disabled: { when: compound },
            },
          ],
        },
      },
    });
    context.store.dispatch({ type: 'SET_DATA', payload: { data: {} } });
    const disabled = (uid: string) =>
      context.store.getState().instances.root?.children.find((child) => child.uid === uid)?.flags
        ?.disabled;

    // At mount: no validation, so the plain button is enabled and the compound one is not.
    expect(context.store.getState().validations).toEqual({});
    expect(disabled('plain')).toBe(false);
    expect(disabled('compound')).toBe(true);

    // A submit validates the form and sends nothing while it is invalid.
    const submits: FormSubmitEvent[] = [];
    const subscription = context.submit$.subscribe((event) => submits.push(event));
    context.emitSubmitEvent();
    subscription.unsubscribe();
    expect(submits).toEqual([]);
    expect(disabled('plain')).toBe(true);
  }

  u.value(
    `- **Pristine-form gap**: validation never runs at mount, so \`${plain}\` starts \`false\` — \`"disabled": { "when": "${plain}" }\` on a submit button leaves it ENABLED while required fields are still empty. Use a compound expression that also checks the data, e.g. \`"${compound}"\`. (The runtime still blocks the actual submit while invalid — this is a UX concern, not data integrity.)`,
  );
});

// ---------------------------------------------------------------------------
// The converter at runtime, without the MCP
// ---------------------------------------------------------------------------
unit(
  'forms-json-from-json-schema',
  { target: './skills/golemui/references/forms-json.md' },
  (u) => {
    const convert = 'fromJsonSchema';
    const preset = 'guiPreset';
    expect(readExportedNames('libs/schemas/src/json-schema.ts')).toContain(convert);
    expect(readExportedNames('libs/gui/schemas/src/json-schema.ts')).toContain(preset);
    const result = fromJsonSchema(
      { type: 'object', properties: { name: { type: 'string' } }, required: ['name'] },
      { preset: guiPreset() },
    );
    const keys = Object.keys(result);
    expect(keys).toEqual(['formDefinition', 'diagnostics']);
    expect(validateFormDefinition({ formDefinition: result.formDefinition }).valid).toBe(true);
    u.value(
      `- At runtime: \`${convert}(schema, { preset: ${preset}() })\` from \`@golemui/schemas/json-schema\` and \`@golemui/gui-schemas/json-schema\` returns \`{ ${keys.join(', ')} }\`.`,
    );
  },
);

// ---------------------------------------------------------------------------
// The document: its example, its top-level keys, and the keys of every widget
// ---------------------------------------------------------------------------

// The units below start command line tools from their source: seconds each on a busy CI runner.
vi.setConfig({ testTimeout: 30_000 });

/** The URL of the form schema that a document names in `$schema`, from its alias file. */
const schemaAlias = readJson<{ $id: string; $ref: string }>('libs/schemas/site/form.schema.json');
const FORM_SCHEMA_URL = schemaAlias.$id;

unit(
  'forms-json-document-shape',
  { target: './skills/golemui/references/forms-json.md' },
  async (u) => {
    const document = {
      $schema: FORM_SCHEMA_URL,
      states: { hasDiscount: '$form.hasDiscountCode === true' },
      form: [
        {
          kind: 'input',
          type: 'textinput',
          path: 'fullName',
          label: 'Full name',
          validator: { type: 'string', required: true, minLength: 2 },
        },
        {
          kind: 'input',
          type: 'textinput',
          path: 'discountCode',
          label: 'Discount code',
          include: { in: ['hasDiscount'] },
        },
        { kind: 'action', type: 'button', label: 'Submit', actionType: 'submit' },
      ],
    };
    // The example is valid, with nothing to look at.
    const result = validateFormDefinition({ formDefinition: document });
    expect(result).toMatchObject({ valid: true, errors: [], warnings: [], expressionWarnings: [] });

    // The state shows the discount code only when the user has one.
    const context = startForm(document);
    context.store.dispatch({
      type: 'SET_DATA',
      payload: { data: { fullName: 'Ada', hasDiscountCode: true, discountCode: 'SPRING' } },
    });
    expect(context.store.getState().currentStates).toEqual(['hasDiscount']);
    expect(context.getData()).toMatchObject({ discountCode: 'SPRING' });
    context.store.dispatch({
      type: 'SET_DATA',
      payload: { data: { fullName: 'Ada', hasDiscountCode: false, discountCode: 'SPRING' } },
    });
    expect(context.getData()).not.toHaveProperty('discountCode');

    u.example('json', (await format(JSON.stringify(document), { parser: 'json' })).trimEnd());
  },
);

unit('forms-json-document-keys', { target: './skills/golemui/references/forms-json.md' }, (u) => {
  const form = key<Form>('form');
  const states = key<Form>('states');
  const formDef = key<FormInitConfig>('formDef');
  const schema = readJson<{
    required: string[];
    properties: Record<string, { type?: string; additionalProperties?: { $ref: string } }>;
  }>('libs/gui/schemas/src/lib/form.schema.json');
  expect(schema.required).toEqual([form]);
  expect(schema.properties[form].type).toBe('array');
  expect(schema.properties[states].additionalProperties?.$ref).toMatch(/reactiveExpression$/);

  // The whole document, with its states next to `form`, as an object and as a string.
  const document = {
    [states]: { family: "$form.plan === 'family'" },
    [form]: [{ kind: 'input', type: 'textinput', path: 'plan' }],
  };
  for (const definition of [document, JSON.stringify(document)]) {
    const context = startForm(definition);
    context.store.dispatch({ type: 'SET_DATA', payload: { data: { plan: 'family' } } });
    expect(context.store.getState().formHealth).toEqual({ status: 'ok' });
    expect(context.store.getState().currentStates).toEqual(['family']);
  }

  u.value(
    `- Top level: \`${form}\` (required widget array) and optional \`${states}\` (name -> reactive expression string). \`${states}\` is a sibling of \`${form}\` inside the document. Pass the whole document as \`${formDef}\` in the config of the form component, as an object or as a string.`,
  );
});

unit('forms-json-widget-kinds', { target: './skills/golemui/references/forms-json.md' }, (u) => {
  const kinds = ['input', 'action', 'display', 'layout'];
  expect([...readSchemaWidgetKinds()].sort()).toEqual([...kinds].sort());
  expect(
    validateFormDefinition({
      formDefinition: { form: [{ kind: 'widget', type: 'textinput', path: 'x' }] },
    }).valid,
  ).toBe(false);

  // The type is the exact name: another case is another type.
  const examples = ['textinput', 'datePicker', 'radiogroup'];
  for (const type of examples) {
    expect(inputWidgets).toContain(type);
    expect(isValidWidget({ kind: 'input', type, path: 'x' })).toBe(true);
    for (const other of [type.toLowerCase(), type.toUpperCase()].filter((t) => t !== type)) {
      expect(isValidWidget({ kind: 'input', type: other, path: 'x' })).toBe(false);
    }
  }

  // An input needs a path, the key of its value in the data; an action has none.
  expect(isValidWidget({ kind: 'input', type: 'textinput' })).toBe(false);
  expect(isValidWidget({ kind: 'action', type: 'button', label: 'Send' })).toBe(true);
  const context = startForm({ form: [{ kind: 'input', type: 'textinput', path: 'fullName' }] });
  context.store.dispatch({ type: 'SET_DATA', payload: { data: { fullName: 'Ada' } } });
  expect(context.getData()).toEqual({ fullName: 'Ada' });

  u.value(
    `- Every widget: \`kind\` (${code(kinds).join(' | ')}) + \`type\` (the exact widget name, case-sensitive, e.g. ${code(examples).join(', ')}) + for inputs a \`path\` (the data key).`,
  );
});

unit('forms-json-event-handlers', { target: './skills/golemui/references/forms-json.md' }, (u) => {
  const name = key<FormEvent>('name');
  const context = startForm({
    form: [{ uid: 'save', kind: 'action', type: 'button', label: 'Save', on: { click: 'save' } }],
  });
  context.store.dispatch({ type: 'SET_DATA', payload: { data: {} } });
  const events: FormEvent[] = [];
  context.events$.subscribe((event) => events.push(event));
  const button = instanceOf(context.store.getState(), 'save')?.source;
  context.emitEvent('click', button as Parameters<typeof context.emitEvent>[1]);
  expect(events.map((event) => event[name])).toEqual(['save']);

  u.value(
    `- Event handlers are **names** (\`"on": { "click": "save" }\`). The form sends each event to the \`${formEventNames.event}\` handler of the form component, with the name in \`event.${name}\`. See https://golemui.com/json/features/events.md`,
  );
});

// ---------------------------------------------------------------------------
// Validation: the concept, the schema URL, the terminal check
// ---------------------------------------------------------------------------
unit(
  'forms-json-validation-concept',
  { target: './skills/golemui/references/forms-json.md' },
  (u) => {
    const concept = 'validation';
    expect(GET_CONCEPT_TOOL.inputSchema.properties.concept.enum).toContain(concept);
    const guide = getConcept({ concept });
    expect(guide.rules.length).toBeGreaterThan(0);
    expect(guide.patterns.length).toBeGreaterThan(0);
    u.value(
      `With the MCP available, \`${GET_CONCEPT_TOOL.name}({ "concept": "${concept}" })\` returns the full guide.`,
    );
  },
);

unit('forms-json-schema-url', { target: './skills/golemui/references/forms-json.md' }, (u) => {
  // The URL forwards to the form schema that @golemui/gui-schemas ships.
  const guiSchemas = readJson<{ name: string; exports: Record<string, unknown> }>(
    'libs/gui/schemas/package.json',
  );
  const shipped = readJson<{ $id: string }>('libs/gui/schemas/src/lib/form.schema.json');
  expect(new URL(schemaAlias.$ref, FORM_SCHEMA_URL).href).toBe(shipped.$id);
  expect(Object.keys(guiSchemas.exports)).toContain('./schemas/*.schema.json');

  // A document may keep the key, and the generators write it.
  const named = { $schema: FORM_SCHEMA_URL, form: [] };
  expect(validateFormDefinition({ formDefinition: named }).valid).toBe(true);
  const generated = fromJsonSchema({ type: 'object', properties: {} }, { preset: guiPreset() });
  expect((generated.formDefinition as { $schema?: string }).$schema).toBe(FORM_SCHEMA_URL);

  u.value(
    `Definitions validate against published JSON Schemas: entry point \`${FORM_SCHEMA_URL}\` (packaged as \`${guiSchemas.name}\`). Keep the \`$schema\` key in authored files so editors validate live.`,
  );
});

const EXIT = { pass: 0, problems: 1 };

unit(
  'forms-json-validate-step',
  { target: './skills/golemui/references/forms-json.md', values: EXIT },
  (u) => {
    const tool = JSON_VALIDATE_FORM_DEFINITION_TOOL.name;
    const [valid, errors, warnings, expressionWarnings] = [
      key<ValidateResult>('valid'),
      key<ValidateResult>('errors'),
      key<ValidateResult>('warnings'),
      key<ValidateResult>('expressionWarnings'),
    ];
    // A custom type without a hyphen and a linted expression are warnings: the form stays valid.
    const custom = validateFormDefinition({
      formDefinition: { form: [{ kind: 'input', type: 'colorWheel', path: 'color' }] },
    });
    expect(custom.valid).toBe(true);
    expect(custom.warnings.length).toBeGreaterThan(0);
    const linted = validateFormDefinition({
      formDefinition: {
        states: { agreed: '$form.agree' },
        form: [{ kind: 'input', type: 'checkbox', path: 'agree' }],
      },
    });
    expect(linted.valid).toBe(true);
    expect(linted.expressionWarnings.length).toBeGreaterThan(0);

    // The same check from the shell.
    const guiMcp = readJson<{ name: string }>('libs/gui/mcp/package.json');
    const folder = mkdtempSync(join(tmpdir(), 'golemui-skill-'));
    try {
      const write = (name: string, value: unknown) => {
        writeFileSync(join(folder, name), JSON.stringify(value));
        return join(folder, name);
      };
      const cli = 'libs/gui/mcp/src/cli.ts';
      expect(runSource(cli, ['validate-json', write('ok.json', { form: [] })]).code).toBe(
        EXIT.pass,
      );
      const broken = write('broken.json', { form: [{ kind: 'input', type: 'textinput' }] });
      const failed = runSource(cli, ['validate-json', broken]);
      expect(failed.code).toBe(EXIT.problems);
      expect((JSON.parse(failed.out) as ValidateResult).errors.length).toBeGreaterThan(0);
    } finally {
      rmSync(folder, { recursive: true, force: true });
    }

    u.value(
      `With the GolemUI MCP available, ALWAYS finish by calling \`${tool}\` — fix \`${errors}\` and re-validate until \`${valid}: true\`. \`${warnings}\` (custom widget types without a hyphen, see [extending.md](extending.md)) and \`${expressionWarnings}\` (linted reactive expressions) are advisory. Without the MCP, run the same check from the shell: \`npx -y ${guiMcp.name} validate-json <file.json>\` (exit ${EXIT.pass} = valid, ${EXIT.problems} = fix the reported errors; see [mcp.md](mcp.md)).`,
    );
  },
);

// ---------------------------------------------------------------------------
// Generating a form from a JSON Schema or an OpenAPI operation
// ---------------------------------------------------------------------------
const OPENAPI_MAJOR = 3;

/** The `include.when` of each input of a generated form, by its path. */
function includeWhenOf(definition: unknown): Record<string, string | undefined> {
  const found: Record<string, string | undefined> = {};
  for (const widget of (definition as { form: Array<Record<string, unknown>> }).form) {
    if (widget['kind'] === 'input') {
      found[widget['path'] as string] = (widget['include'] as { when?: string } | undefined)?.when;
    }
  }
  return found;
}

unit(
  'forms-json-generate',
  { target: './skills/golemui/references/forms-json.md', values: { openapi: OPENAPI_MAJOR } },
  async (u) => {
    const fromSchema = JSON_GENERATE_FROM_SCHEMA_TOOL.name;
    const fromOpenapi = JSON_GENERATE_FROM_OPENAPI_TOOL.name;
    const customization = ['rules', 'overrides'];
    for (const tool of [JSON_GENERATE_FROM_SCHEMA_TOOL, JSON_GENERATE_FROM_OPENAPI_TOOL]) {
      expect(Object.keys(tool.inputSchema.properties)).toEqual(
        expect.arrayContaining(customization),
      );
    }

    // An operation by its method and path, or by its operationId, gives the same form.
    const operation = 'POST /users';
    const document = {
      openapi: `${OPENAPI_MAJOR}.1.0`,
      info: { title: 'Users', version: '1' },
      paths: {
        '/users': {
          post: {
            operationId: 'createUser',
            requestBody: {
              content: {
                'application/json': {
                  schema: { type: 'object', properties: { name: { type: 'string' } } },
                },
              },
            },
          },
        },
      },
    };
    const byPath = await generateFromOpenapi({ document, operation });
    const byId = await generateFromOpenapi({ document, operation: 'createUser' });
    expect(byId.formDefinition).toEqual(byPath.formDefinition);
    const resultKeys = ['diagnostics', 'unmapped'];
    expect(Object.keys(byPath)).toEqual(expect.arrayContaining(resultKeys));

    // The conditions of the schema become conditions of the form.
    const conditional = generateFromJsonSchema({
      jsonSchema: {
        type: 'object',
        properties: { country: { type: 'string', enum: ['US', 'ES'] } },
        required: ['country'],
        if: { properties: { country: { const: 'US' } } },
        then: { properties: { zip: { type: 'string' } } },
        else: { properties: { nif: { type: 'string' } } },
      },
    });
    expect(Object.keys(conditional)).toEqual(expect.arrayContaining(resultKeys));
    const when = includeWhenOf(conditional.formDefinition);
    expect(when['zip']).toBeDefined();
    expect(when['nif']).toBe(`!(${when['zip']})`);

    const dependent = generateFromJsonSchema({
      jsonSchema: {
        type: 'object',
        properties: { card: { type: 'string' }, cvv: { type: 'string' } },
        dependentRequired: { card: ['cvv'] },
      },
    });
    const dependentStates = (dependent.formDefinition as { states?: Record<string, string> })
      .states;
    expect(Object.values(dependentStates ?? {})).toEqual(['$form.card !== undefined']);

    const variants = generateFromJsonSchema({
      jsonSchema: {
        type: 'object',
        properties: {
          pay: {
            oneOf: [
              {
                type: 'object',
                properties: { kind: { const: 'card' }, number: { type: 'string' } },
                required: ['kind'],
              },
              {
                type: 'object',
                properties: { kind: { const: 'iban' }, iban: { type: 'string' } },
                required: ['kind'],
              },
            ],
          },
        },
      },
    });
    expect(JSON.stringify(variants.formDefinition)).toContain(
      '"when":"$form.pay?.kind === \\"card\\""',
    );
    for (const result of [byPath, conditional, dependent, variants]) {
      expect(validateFormDefinition({ formDefinition: result.formDefinition }).valid).toBe(true);
    }

    u.value(
      `With the MCP: \`${fromSchema}\` maps a JSON Schema (e.g. Zod-derived) to a validated form; \`${fromOpenapi}\` resolves an OpenAPI ${OPENAPI_MAJOR}.x operation (\`"${operation}"\` or an operationId) and builds the form from its request body. Both return \`diagnostics\` and an \`unmapped\` list - surface anything left over. \`if/then/else\`, \`dependentRequired\` and discriminated \`oneOf\` become \`include.when\` conditions and form \`states\`. Optional ${code(customization).join(' and ')} choose other widgets. Walkthrough: https://golemui.com/json/mcp/generating-from-a-schema.md`,
    );
  },
);

// ---------------------------------------------------------------------------
// The converter as a file, without the MCP
// ---------------------------------------------------------------------------
unit('forms-json-convert-file', { target: './skills/golemui/references/forms-json.md' }, (u) => {
  const schemas = readJson<{ name: string; bin: Record<string, string> }>(
    'libs/schemas/package.json',
  );
  const guiSchemas = readJson<{ name: string; exports: Record<string, unknown> }>(
    'libs/gui/schemas/package.json',
  );
  expect(Object.keys(schemas.bin)).toHaveLength(1);
  const presetEntry = './json-schema';
  expect(Object.keys(guiSchemas.exports)).toContain(presetEntry);
  const preset = `${guiSchemas.name}${presetEntry.slice(1)}`;

  const folder = mkdtempSync(join(tmpdir(), 'golemui-skill-'));
  try {
    const schema = join(folder, 'schema.json');
    const out = join(folder, 'form.json');
    writeFileSync(
      schema,
      JSON.stringify({ type: 'object', properties: { name: { type: 'string' } } }),
    );
    const convert = () =>
      runSource('libs/schemas/src/cli/index.ts', [
        'convert',
        schema,
        '--preset',
        preset,
        '--out',
        out,
      ]);

    // It writes the form; a second run keeps the file; `--force` replaces it.
    expect(convert().code).toBe(0);
    expect(existsSync(out)).toBe(true);
    expect(
      validateFormDefinition({ formDefinition: JSON.parse(readFileSync(out, 'utf8')) }).valid,
    ).toBe(true);
    writeFileSync(out, '{ "edited": true }');
    expect(convert().code).not.toBe(0);
    expect(JSON.parse(readFileSync(out, 'utf8'))).toEqual({ edited: true });
    const forced = runSource('libs/schemas/src/cli/index.ts', [
      'convert',
      schema,
      '--preset',
      preset,
      '--out',
      out,
      '--force',
    ]);
    expect(forced.code).toBe(0);
    expect(JSON.parse(readFileSync(out, 'utf8'))).toHaveProperty('form');
  } finally {
    rmSync(folder, { recursive: true, force: true });
  }

  u.value(
    `- As a file: \`npx ${schemas.name} convert schema.json --preset ${preset} --out form.json\` writes the form definition, and does not replace an existing file without \`--force\`.`,
  );
});
