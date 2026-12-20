import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { type StandardSchemaV1 } from '@standard-schema/spec';
import { format } from 'prettier';
import { expect, vi } from 'vitest';
import { key, unit } from 'skillunit/vitest';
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
import { gridSchema } from '@golemui/gui-schemas';
import { guiPreset } from '@golemui/gui-schemas/json-schema';
import { inputWidgets, layoutWidgets, resolveGrid } from '@golemui/gui-shared/internals';
import { fromJsonSchema } from '@golemui/schemas/json-schema';
import { initValidators, type BooleanValidator, type Validator } from '@golemui/gui-validators';
import {
  instanceOf,
  readExportedNames,
  readJson,
  readSchemaWidgetKinds,
  readValidateOnLiterals,
  readValidatorTypesFromSchema,
  runBuiltGuiMcp,
  runSource,
  startForm,
  textinputWithEveryKey,
  validatorSchemaHasRequiredMessage,
  verifyTopLevelKeys,
} from './helpers';

vi.setConfig({ testTimeout: 30_000 });

const FILE = './skills/golemui/references/forms-json.md';
const schemaAlias = readJson<{ $id: string; $ref: string }>('libs/schemas/site/form.schema.json');
const FORM_SCHEMA_URL = schemaAlias.$id;

interface GridSchema {
  $defs: {
    directionProp: { anyOf: Array<{ enum: string[] }> };
    gapProp: { anyOf: Array<{ enum: string[] }> };
  };
  properties: { props: { properties: Record<string, unknown> } };
}
const gridJson = gridSchema as unknown as GridSchema;

function isValidWidget(widget: Record<string, unknown>): boolean {
  return validateFormDefinition({ formDefinition: { form: [widget] } }).valid;
}

function passes(validator: Validator, value: unknown): boolean {
  const schema = initValidators({})(validator);
  return isStandardValidateSuccess(
    standardValidate<StandardSchemaV1>(schema, value) as StandardSchemaV1.Result<unknown>,
  );
}

// ---------------------------------------------------------------------------
// Document shape — synced JSON example
// ---------------------------------------------------------------------------
unit('forms-json-document-shape', { target: `${FILE}#document-shape` }, async (u) => {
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

  const result = validateFormDefinition({ formDefinition: document });
  expect(result).toMatchObject({ valid: true, errors: [], warnings: [], expressionWarnings: [] });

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

  u.syncCodeBlock('json', (await format(JSON.stringify(document), { parser: 'json' })).trimEnd());
});

// ---------------------------------------------------------------------------
// Document shape — prose facts verified against schemas and runtime
// ---------------------------------------------------------------------------
unit('forms-json-document-shape-facts', { target: `${FILE}#document-shape` }, (u) => {
  const codes = u.section.codes();

  // 1. Top-level document keys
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

  const doc = {
    [states]: { family: "$form.plan === 'family'" },
    [form]: [{ kind: 'input', type: 'textinput', path: 'plan' }],
  };
  for (const definition of [doc, JSON.stringify(doc)]) {
    const ctx = startForm(definition);
    ctx.store.dispatch({ type: 'SET_DATA', payload: { data: { plan: 'family' } } });
    expect(ctx.store.getState().formHealth).toEqual({ status: 'ok' });
    expect(ctx.store.getState().currentStates).toEqual(['family']);
  }
  expect(codes).toEqual(expect.arrayContaining([form, states, formDef]));

  // 2. Widget kinds, case-sensitive type names, and input path
  const kinds = ['input', 'action', 'display', 'layout'];
  expect([...readSchemaWidgetKinds()].sort()).toEqual([...kinds].sort());
  expect(isValidWidget({ kind: 'widget', type: 'textinput', path: 'x' })).toBe(false);
  for (const type of ['textinput', 'datePicker', 'radiogroup']) {
    expect(inputWidgets).toContain(type);
    expect(isValidWidget({ kind: 'input', type, path: 'x' })).toBe(true);
    for (const other of [type.toLowerCase(), type.toUpperCase()].filter((t) => t !== type)) {
      expect(isValidWidget({ kind: 'input', type: other, path: 'x' })).toBe(false);
    }
    expect(codes).toContain(type);
  }
  expect(isValidWidget({ kind: 'input', type: 'textinput' })).toBe(false);
  expect(isValidWidget({ kind: 'action', type: 'button', label: 'Send' })).toBe(true);
  expect(codes).toEqual(expect.arrayContaining([...kinds, 'kind', 'type', 'path']));

  // 3. Top-level widget keys vs props
  const topKeys = verifyTopLevelKeys();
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
    expect(codes).toContain(option);
  }
  expect(codes).toEqual(
    expect.arrayContaining([
      topKeys.label,
      topKeys.validator,
      topKeys.include,
      topKeys.exclude,
      topKeys.on,
      'props',
    ]),
  );

  // 4. Layout widgets & grid props
  for (const layoutType of layoutWidgets) {
    const layoutSchema = readJson<{ properties?: { kind?: { const?: string } }; required?: string[] }>(
      `libs/gui/schemas/src/lib/components/${layoutType.toLowerCase()}.schema.json`,
    );
    expect(layoutSchema.properties?.kind?.const).toBe('layout');
    expect(layoutSchema.required).toContain('children');
    expect(codes).toContain(layoutType);
  }
  expect(gridJson.$defs.directionProp.anyOf[0].enum).toContain('row');
  expect(resolveGrid().mode).toBe('stack');
  expect(resolveGrid({ direction: 'row' }).mode).toBe('row');
  expect(resolveGrid({ columns: 2 }).mode).toBe('columns');
  expect(gridJson.properties.props.properties).toHaveProperty('columns');
  expect(gridJson.$defs.gapProp.anyOf[0].enum).toEqual(expect.arrayContaining(['sm', 'md', 'lg']));
  expect(
    validateFormDefinition({
      formDefinition: { form: [{ kind: 'layout', type: 'grid', props: { gap: 16 }, children: [] }] },
    }).valid,
  ).toBe(false);
  expect(codes).toEqual(expect.arrayContaining(['children', '"direction": "row"', '"columns"', '"gap"']));

  // 5. Validator types
  const validatorTypes = readValidatorTypesFromSchema();
  const buildValidator = initValidators({});
  for (const type of validatorTypes) {
    expect(buildValidator({ type } as Validator)['~standard']).toBeDefined();
    expect(codes).toContain(type);
  }
  expect(isValidWidget({ kind: 'input', type: 'textinput', path: 'n', validator: { required: true } })).toBe(
    false,
  );

  // 6. Event handlers
  const eventNameKey = key<FormEvent>('name');
  const evtCtx = startForm({
    form: [{ uid: 'save', kind: 'action', type: 'button', label: 'Save', on: { click: 'save' } }],
  });
  evtCtx.store.dispatch({ type: 'SET_DATA', payload: { data: {} } });
  const events: FormEvent[] = [];
  evtCtx.events$.subscribe((e) => events.push(e));
  const button = instanceOf(evtCtx.store.getState(), 'save')?.source;
  evtCtx.emitEvent('click', button as Parameters<typeof evtCtx.emitEvent>[1]);
  expect(events.map((e) => e[eventNameKey])).toEqual(['save']);
  expect(codes).toEqual(expect.arrayContaining([formEventNames.event, `event.${eventNameKey}`]));
});

// ---------------------------------------------------------------------------
// Validator gotchas
// ---------------------------------------------------------------------------
unit(
  'forms-json-validator-gotchas',
  { target: `${FILE}#validator-gotchas` },
  (u) => {
    const text = u.section.text;
    const codes = u.section.codes();

    // 1. Mandatory checkbox requires both `required: true` and `const: true`
    const requiredKey = key<BooleanValidator>('required');
    const constKey = key<BooleanValidator>('const');
    expect(passes({ type: 'boolean', [requiredKey]: true }, false)).toBe(true);
    expect(passes({ type: 'boolean', [constKey]: true }, false)).toBe(false);
    expect(passes({ type: 'boolean', [constKey]: true }, undefined)).toBe(true);
    const both: BooleanValidator = { type: 'boolean', [requiredKey]: true, [constKey]: true };
    expect([undefined, false, true].map((v) => passes(both, v))).toEqual([false, false, true]);
    expect(text).toContain('"required": true');
    expect(text).toContain('"const": true');

    // 2. Custom messages: `invalid` vs `required` per validator type
    const buildValidator = initValidators({});
    const nonCustomTypes = readValidatorTypesFromSchema().filter((t) => t !== 'custom');
    const failsWithInvalid: string[] = [];
    const reportsRequiredDirectly: string[] = [];
    for (const type of nonCustomTypes) {
      const schema = buildValidator({
        type,
        required: true,
        messages: { invalid: 'INVALID_MSG', required: 'REQUIRED_MSG' },
      } as Validator);
      const undefRes = standardValidate<StandardSchemaV1>(
        schema,
        undefined,
      ) as StandardSchemaV1.Result<unknown>;
      const nullRes = standardValidate<StandardSchemaV1>(
        schema,
        null,
      ) as StandardSchemaV1.Result<unknown>;
      expect(isStandardValidateSuccess(undefRes)).toBe(false);
      expect(isStandardValidateSuccess(nullRes)).toBe(false);
      const undefMsg = !isStandardValidateSuccess(undefRes) ? undefRes.issues[0]?.message : undefined;
      const nullMsg = !isStandardValidateSuccess(nullRes) ? nullRes.issues[0]?.message : undefined;
      expect(undefMsg).toBe(nullMsg);
      const hasReqKey = validatorSchemaHasRequiredMessage(type);
      if (undefMsg === 'REQUIRED_MSG') {
        expect(hasReqKey).toBe(true);
        reportsRequiredDirectly.push(type);
      } else {
        expect(undefMsg).toBe('INVALID_MSG');
        failsWithInvalid.push(type);
      }
    }
    for (const t of [...failsWithInvalid, ...reportsRequiredDirectly]) {
      expect(codes).toContain(t);
    }

    // 3. Pristine-form gap across all validateOn scalars
    const { scalars } = readValidateOnLiterals('libs/core/src/lib/shared.ts');
    for (const validateOn of scalars as ValidateOn[]) {
      const ctx = new FormContext<unknown>();
      ctx.initialize({}, [], initValidators(), validateOn, {}, identityTranslator('en-US'), {});
      ctx.store.dispatch({
        type: 'INITIALIZE',
        payload: {
          formName: 'pristine',
          formDef: {
            form: [
              { kind: 'input', type: 'textinput', path: 'email', validator: { type: 'string', required: true } },
              {
                uid: 'plain',
                kind: 'action',
                type: 'button',
                label: 'Send',
                actionType: 'submit',
                disabled: { when: '$formIsInvalid' },
              },
              {
                uid: 'compound',
                kind: 'action',
                type: 'button',
                label: 'Send',
                actionType: 'submit',
                disabled: { when: '$formIsInvalid || $form.email === undefined' },
              },
            ],
          },
        },
      });
      ctx.store.dispatch({ type: 'SET_DATA', payload: { data: {} } });
      const disabled = (uid: string) =>
        ctx.store.getState().instances.root?.children.find((c) => c.uid === uid)?.flags?.disabled;
      expect(ctx.store.getState().validations).toEqual({});
      expect(disabled('plain')).toBe(false);
      expect(disabled('compound')).toBe(true);
      const submits: FormSubmitEvent[] = [];
      const sub = ctx.submit$.subscribe((e) => submits.push(e));
      ctx.emitSubmitEvent();
      sub.unsubscribe();
      expect(submits).toEqual([]);
      expect(disabled('plain')).toBe(true);
    }
    expect(codes).toContain('$formIsInvalid');

    // 4. Shared validation concept guide exists in MCP
    expect(GET_CONCEPT_TOOL.inputSchema.properties.concept.enum).toContain('validation');
    expect(getConcept({ concept: 'validation' }).markdown.length).toBeGreaterThan(100);
    expect(text).toContain(`${GET_CONCEPT_TOOL.name}({ "concept": "validation" })`);
  },
);

// ---------------------------------------------------------------------------
// Validation section
// ---------------------------------------------------------------------------
unit('forms-json-validation', { target: `${FILE}#validation` }, (u) => {
  const text = u.section.text;
  const codes = u.section.codes();

  const guiSchemas = readJson<{ name: string; exports: Record<string, unknown> }>(
    'libs/gui/schemas/package.json',
  );
  const shipped = readJson<{ $id: string }>('libs/gui/schemas/src/lib/form.schema.json');
  expect(new URL(schemaAlias.$ref, FORM_SCHEMA_URL).href).toBe(shipped.$id);
  expect(Object.keys(guiSchemas.exports)).toContain('./schemas/*.schema.json');
  expect(codes).toEqual(expect.arrayContaining([FORM_SCHEMA_URL, guiSchemas.name, '$schema']));

  const tool = JSON_VALIDATE_FORM_DEFINITION_TOOL.name;
  const [valid, errors, warnings, expressionWarnings] = [
    key<ValidateResult>('valid'),
    key<ValidateResult>('errors'),
    key<ValidateResult>('warnings'),
    key<ValidateResult>('expressionWarnings'),
  ];
  expect(
    validateFormDefinition({
      formDefinition: { form: [{ kind: 'input', type: 'colorWheel', path: 'color' }] },
    }).warnings.length,
  ).toBeGreaterThan(0);
  expect(
    validateFormDefinition({
      formDefinition: {
        states: { agreed: '$form.agree' },
        form: [{ kind: 'input', type: 'checkbox', path: 'agree' }],
      },
    }).expressionWarnings.length,
  ).toBeGreaterThan(0);

  const guiMcp = readJson<{ name: string }>('libs/gui/mcp/package.json');
  const folder = mkdtempSync(join(tmpdir(), 'golemui-skill-'));
  try {
    const write = (name: string, value: unknown) => {
      const p = join(folder, name);
      writeFileSync(p, JSON.stringify(value));
      return p;
    };
    expect(runBuiltGuiMcp(['validate-json', write('ok.json', { form: [] })]).code).toBe(0);
    const failed = runBuiltGuiMcp([
      'validate-json',
      write('broken.json', { form: [{ kind: 'input', type: 'textinput' }] }),
    ]);
    expect(failed.code).toBe(1);
    expect((JSON.parse(failed.out) as ValidateResult).errors.length).toBeGreaterThan(0);
  } finally {
    rmSync(folder, { recursive: true, force: true });
  }

  expect(codes).toEqual(
    expect.arrayContaining([
      tool,
      errors,
      `${valid}: true`,
      warnings,
      expressionWarnings,
      `npx -y ${guiMcp.name} validate-json <file.json>`,
    ]),
  );
  expect(text).toContain('exit 0 = valid, 1 = fix');
});

// ---------------------------------------------------------------------------
// Generating from an existing schema
// ---------------------------------------------------------------------------
function includeWhenOf(definition: unknown): Record<string, string | undefined> {
  const found: Record<string, string | undefined> = {};
  for (const widget of (definition as { form: Array<Record<string, unknown>> }).form) {
    if (widget['kind'] === 'input') {
      found[widget['path'] as string] = (widget['include'] as { when?: string } | undefined)?.when;
    }
  }
  return found;
}

unit('forms-json-generate', { target: `${FILE}#generating-from-an-existing-schema` }, async (u) => {
  const codes = u.section.codes();
  const fromSchema = JSON_GENERATE_FROM_SCHEMA_TOOL.name;
  const fromOpenapi = JSON_GENERATE_FROM_OPENAPI_TOOL.name;
  for (const tool of [JSON_GENERATE_FROM_SCHEMA_TOOL, JSON_GENERATE_FROM_OPENAPI_TOOL]) {
    expect(Object.keys(tool.inputSchema.properties)).toEqual(
      expect.arrayContaining(['rules', 'overrides']),
    );
  }

  const document = {
    openapi: '3.1.0',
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
  const byPath = await generateFromOpenapi({ document, operation: 'POST /users' });
  const byId = await generateFromOpenapi({ document, operation: 'createUser' });
  expect(byId.formDefinition).toEqual(byPath.formDefinition);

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
  expect(
    Object.values((dependent.formDefinition as { states?: Record<string, string> }).states ?? {}),
  ).toEqual(['$form.card !== undefined']);

  for (const r of [byPath, conditional, dependent]) {
    expect(validateFormDefinition({ formDefinition: r.formDefinition }).valid).toBe(true);
  }

  // Runtime converter
  expect(readExportedNames('libs/schemas/src/json-schema.ts')).toContain('fromJsonSchema');
  expect(readExportedNames('libs/gui/schemas/src/json-schema.ts')).toContain('guiPreset');
  const runtimeRes = fromJsonSchema(
    { type: 'object', properties: { name: { type: 'string' } }, required: ['name'] },
    { preset: guiPreset() },
  );
  expect(Object.keys(runtimeRes)).toEqual(['formDefinition', 'diagnostics']);
  expect(validateFormDefinition({ formDefinition: runtimeRes.formDefinition }).valid).toBe(true);

  // CLI converter
  const schemasPkg = readJson<{ name: string; bin: Record<string, string> }>('libs/schemas/package.json');
  const guiSchemasPkg = readJson<{ name: string; exports: Record<string, unknown> }>(
    'libs/gui/schemas/package.json',
  );
  const preset = `${guiSchemasPkg.name}/json-schema`;
  const folder = mkdtempSync(join(tmpdir(), 'golemui-skill-'));
  try {
    const schemaFile = join(folder, 'schema.json');
    const outFile = join(folder, 'form.json');
    writeFileSync(
      schemaFile,
      JSON.stringify({ type: 'object', properties: { name: { type: 'string' } } }),
    );
    expect(
      runSource('libs/schemas/src/cli/index.ts', ['convert', schemaFile, '--preset', preset, '--out', outFile])
        .code,
    ).toBe(0);
    expect(existsSync(outFile)).toBe(true);
    writeFileSync(outFile, '{ "edited": true }');
    expect(
      runSource('libs/schemas/src/cli/index.ts', ['convert', schemaFile, '--preset', preset, '--out', outFile])
        .code,
    ).not.toBe(0);
    expect(
      runSource('libs/schemas/src/cli/index.ts', [
        'convert',
        schemaFile,
        '--preset',
        preset,
        '--out',
        outFile,
        '--force',
      ]).code,
    ).toBe(0);
  } finally {
    rmSync(folder, { recursive: true, force: true });
  }

  expect(codes).toEqual(
    expect.arrayContaining([
      fromSchema,
      fromOpenapi,
      'diagnostics',
      'unmapped',
      'rules',
      'overrides',
      'fromJsonSchema(schema, { preset: guiPreset() })',
      `npx ${schemasPkg.name} convert schema.json --preset ${preset} --out form.json`,
      '--force',
    ]),
  );
});
