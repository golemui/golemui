import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { createElement } from 'react';
import { renderToString } from 'react-dom/server';
import ts from 'typescript';
import { expect, it } from 'vitest';
import { and, code, key, or, unit } from 'skillunit/vitest';
import { type StandardSchemaV1 } from '@standard-schema/spec';
import {
  FormContext,
  formEventNames,
  formHealth,
  identityTranslator,
  isStandardValidateSuccess,
  standardValidate,
  widgetErrors,
  type FormHealth,
  type FormInitConfig,
  type ValidateOn,
  type WidgetErrors,
} from '@golemui/core';
import { initValidators, type Validator } from '@golemui/gui-validators';
import { FormComponent, type FormComponentHandle } from '@golemui/react';
import {
  GET_CONCEPT_TOOL,
  JSON_GENERATE_FROM_OPENAPI_TOOL,
  JSON_GENERATE_FROM_SCHEMA_TOOL,
  JSON_GET_WIDGET_SPEC_TOOL,
  JSON_VALIDATE_FORM_DEFINITION_TOOL,
  getConcept,
  validateFormDefinition,
} from '@golemui/gui-mcp';
import { gridSchema, validatorsSchema } from '@golemui/gui-schemas';
import {
  actionWidgets,
  displayWidgets,
  inputWidgets,
  layoutWidgets,
  resolveGrid,
} from '@golemui/gui-shared/internals';

const REPO_ROOT = resolve(__dirname, '../..');

function readJson<T = Record<string, unknown>>(relativePath: string): T {
  return JSON.parse(readFileSync(join(REPO_ROOT, relativePath), 'utf8')) as T;
}

/**
 * Extracts declared method/property names from a TypeScript interface or class declaration
 * in `relativePath`, so all four framework form handles are checked against their real source.
 */
function readTypeMemberNames(relativePath: string, typeName: string): string[] {
  const fullPath = join(REPO_ROOT, relativePath);
  const source = ts.createSourceFile(
    fullPath,
    readFileSync(fullPath, 'utf8'),
    ts.ScriptTarget.Latest,
    true,
  );
  const members: string[] = [];
  const visit = (node: ts.Node) => {
    if (
      (ts.isInterfaceDeclaration(node) || ts.isClassDeclaration(node)) &&
      node.name?.text === typeName
    ) {
      for (const member of node.members) {
        if (ts.isPropertySignature(member) || ts.isMethodSignature(member)) {
          if (ts.isIdentifier(member.name)) members.push(member.name.text);
        } else if (ts.isMethodDeclaration(member)) {
          const isPublic = !member.modifiers?.some(
            (m) =>
              m.kind === ts.SyntaxKind.PrivateKeyword || m.kind === ts.SyntaxKind.ProtectedKeyword,
          );
          if (isPublic && ts.isIdentifier(member.name)) {
            members.push(member.name.text);
          }
        }
      }
    }
    ts.forEachChild(node, visit);
  };
  visit(source);
  return members;
}

/**
 * Reads the scalar and array-element string literals from a union type alias in `relativePath`.
 */
function readValidateOnLiterals(relativePath: string): {
  scalars: string[];
  arrayElements: string[];
} {
  const fullPath = join(REPO_ROOT, relativePath);
  const source = ts.createSourceFile(
    fullPath,
    readFileSync(fullPath, 'utf8'),
    ts.ScriptTarget.Latest,
    true,
  );
  const scalars: string[] = [];
  const arrayElements: string[] = [];

  const extractStringLiterals = (typeNode: ts.TypeNode, into: string[]) => {
    if (ts.isParenthesizedTypeNode(typeNode)) {
      extractStringLiterals(typeNode.type, into);
    } else if (ts.isUnionTypeNode(typeNode)) {
      for (const item of typeNode.types) extractStringLiterals(item, into);
    } else if (ts.isLiteralTypeNode(typeNode) && ts.isStringLiteral(typeNode.literal)) {
      into.push(typeNode.literal.text);
    }
  };

  const visit = (node: ts.Node) => {
    if (ts.isTypeAliasDeclaration(node) && node.name.text === 'ValidateOn') {
      if (ts.isUnionTypeNode(node.type)) {
        for (const member of node.type.types) {
          if (ts.isArrayTypeNode(member)) {
            extractStringLiterals(member.elementType, arrayElements);
          } else {
            extractStringLiterals(member, scalars);
          }
        }
      }
    }
    ts.forEachChild(node, visit);
  };
  visit(source);
  return { scalars, arrayElements };
}

/** The parts of `validators.schema.json` the validator units read. */
interface ValidatorDef {
  properties?: {
    type?: { const?: string; enum?: string[] };
    messages?: { anyOf?: Array<{ properties?: Record<string, unknown> }> };
  };
}
interface ValidatorsSchema {
  $defs: Record<string, ValidatorDef> & { validator: { oneOf: Array<{ $ref?: string }> } };
}
const validatorsJson = validatorsSchema as unknown as ValidatorsSchema;

/** The parts of `grid.schema.json` the layout unit reads. */
interface GridSchema {
  $defs: {
    directionProp: { anyOf: Array<{ enum: string[] }> };
    gapProp: { anyOf: Array<{ enum: string[] }> };
  };
  properties: { props: { properties: Record<string, unknown> } };
}
const gridJson = gridSchema as unknown as GridSchema;

/** Extracts validator `type` discriminants in declaration order from `validators.schema.json`. */
function readValidatorTypesFromSchema(): string[] {
  const types: string[] = [];
  for (const branch of validatorsJson.$defs.validator.oneOf) {
    if (!branch.$ref?.startsWith('#/$defs/')) continue;
    const def = validatorsJson.$defs[branch.$ref.slice('#/$defs/'.length)];
    const typeProp = def.properties?.type;
    if (typeProp?.const) types.push(typeProp.const);
    if (typeProp?.enum) types.push(...typeProp.enum);
  }
  return types;
}

/** Reads whether a validator def in `validators.schema.json` allows `messages.required`. */
function validatorSchemaHasRequiredMessage(type: string): boolean {
  for (const branch of validatorsJson.$defs.validator.oneOf) {
    if (!branch.$ref?.startsWith('#/$defs/')) continue;
    const def = validatorsJson.$defs[branch.$ref.slice('#/$defs/'.length)];
    const typeProp = def.properties?.type;
    const matches = typeProp?.const === type || typeProp?.enum?.includes(type);
    if (!matches) continue;
    const msgProps = def.properties?.messages?.anyOf?.[0]?.properties;
    return Boolean(msgProps && 'required' in msgProps);
  }
  return false;
}

// ---------------------------------------------------------------------------
// 1. skills/golemui/references/mcp.md — validate-json output & get_concept enum
// ---------------------------------------------------------------------------
unit('mcp-validate-result', { target: './skills/golemui/references/mcp.md' }, (u) => {
  const result = validateFormDefinition({ formDefinition: { form: [] } });
  expect(result.valid).toBe(true);
  const keys = Object.keys(result);
  expect(keys).toEqual([
    'valid',
    'errors',
    'warnings',
    'expressionWarnings',
    'interpolationWarnings',
  ]);
  u.value(`Output is a single JSON result on stdout (\`{ ${keys.join(', ')} }\`).`);
});

unit('mcp-get-concept', { target: './skills/golemui/references/mcp.md' }, (u) => {
  const concepts = [...GET_CONCEPT_TOOL.inputSchema.properties.concept.enum];
  expect(concepts.length).toBeGreaterThan(0);
  for (const concept of concepts) {
    const result = getConcept({ concept });
    expect(result.concept).toBe(concept);
  }
  u.value(
    `- \`${GET_CONCEPT_TOOL.name}({ concept })\` — deep guides for ${code(concepts).join(', ')}.`,
  );
});

// ---------------------------------------------------------------------------
// 2. skills/golemui/SKILL.md — display widgets include markdownText & typography
// ---------------------------------------------------------------------------
unit('skill-display-widgets', { target: './skills/golemui/SKILL.md' }, (u) => {
  const markdownDisplay = displayWidgets.find((w) => w === 'markdownText');
  const typographyDisplay = displayWidgets.find((w) => w === 'typography');
  expect(markdownDisplay).toBe('markdownText');
  expect(typographyDisplay).toBe('typography');
  u.value(
    `GolemUI builds **forms** — data collection and validation. It is NOT a general-purpose UI toolkit for arbitrary pages (display widgets such as \`${markdownDisplay}\` and \`${typographyDisplay}\` exist for content inside a form).`,
  );
});

// ---------------------------------------------------------------------------
// 3. skills/golemui/references/forms-json.md — layout types
// ---------------------------------------------------------------------------
unit('forms-json-layout-types', { target: './skills/golemui/references/forms-json.md' }, (u) => {
  // Verify every layout widget in `layoutWidgets` has a schema requiring `children`.
  for (const layoutType of layoutWidgets) {
    const schema = readJson<{ properties?: { kind?: { const?: string } }; required?: string[] }>(
      `libs/gui/schemas/src/lib/components/${layoutType.toLowerCase()}.schema.json`,
    );
    expect(schema.properties?.kind?.const).toBe('layout');
    expect(schema.required).toContain('children');
  }
  // Verify grid props and runtime defaults referenced in the prose match grid.schema.json and resolveGrid.
  const directionEnum = gridJson.$defs.directionProp.anyOf[0].enum;
  const gapEnum = gridJson.$defs.gapProp.anyOf[0].enum;
  expect(directionEnum).toContain('row');
  expect(resolveGrid().mode).toBe('stack');
  expect(resolveGrid({ direction: 'row' }).mode).toBe('row');
  expect(resolveGrid({ columns: 2 }).mode).toBe('columns');
  expect(gridJson.properties.props.properties).toHaveProperty('columns');
  expect(gapEnum).toEqual(expect.arrayContaining(['sm', 'md', 'lg']));
  expect(
    validateFormDefinition({
      formDefinition: {
        form: [{ kind: 'layout', type: 'grid', props: { gap: 16 }, children: [] }],
      },
    }).valid,
  ).toBe(false);

  const types = code([...layoutWidgets]).join('/');
  u.value(
    `- Layouts (\`"kind": "layout"\`, types ${types}) hold a \`children\` array of widgets. A \`grid\` stacks them by default; \`"direction": "row"\` puts them on one line, \`"columns"\` wraps them, and \`"gap"\` is a step (\`"sm"\`, \`"md"\`, \`"lg"\`…), never a number.`,
  );
});

// ---------------------------------------------------------------------------
// 4. Validator types (skills/golemui/SKILL.md & references/forms-json.md)
// ---------------------------------------------------------------------------
function verifyValidatorTypes(): string[] {
  const types = readValidatorTypesFromSchema();
  const buildValidator = initValidators({});
  for (const type of types) {
    const schema = buildValidator({ type } as Validator);
    expect(schema['~standard']).toBeDefined();
  }
  expect(
    validateFormDefinition({
      formDefinition: {
        form: [{ kind: 'input', type: 'textinput', path: 'name', validator: { required: true } }],
      },
    }).valid,
  ).toBe(false);
  return types;
}

const SKILL_VALIDATOR_RULE_NUMBER = 3;

unit(
  'skill-validator-types',
  { target: './skills/golemui/SKILL.md', values: { rule: SKILL_VALIDATOR_RULE_NUMBER } },
  (u) => {
    const types = verifyValidatorTypes();
    u.value(
      `${SKILL_VALIDATOR_RULE_NUMBER}. **Every validator has an explicit \`type\`**: ${or(code(types))}. For example \`"validator": { "type": "string", "required": true }\`. The schema rejects a validator without \`type\`.`,
    );
  },
);

unit('forms-json-validator-types', { target: './skills/golemui/references/forms-json.md' }, (u) => {
  const types = verifyValidatorTypes();
  u.value(
    `- Validators in JSON always carry an explicit \`"type"\` (${or(code(types))}) plus rules and optional per-rule \`messages\`.`,
  );
});

// ---------------------------------------------------------------------------
// 5. skills/golemui/references/forms-json.md — required vs invalid custom messages
// ---------------------------------------------------------------------------
unit(
  'forms-json-required-messages',
  { target: './skills/golemui/references/forms-json.md' },
  (u) => {
    const buildValidator = initValidators({});
    const nonCustomTypes = readValidatorTypesFromSchema().filter((t) => t !== 'custom');

    const failsWithInvalid: string[] = [];
    const reportsRequiredDirectly: string[] = [];
    const invalidWithRequiredKey: string[] = [];
    const invalidOnly: string[] = [];

    for (const type of nonCustomTypes) {
      const schema = buildValidator({
        type,
        required: true,
        messages: { invalid: 'INVALID_MSG', required: 'REQUIRED_MSG' },
      } as Validator);
      const undefResult = standardValidate<StandardSchemaV1>(
        schema,
        undefined,
      ) as StandardSchemaV1.Result<unknown>;
      const nullResult = standardValidate<StandardSchemaV1>(
        schema,
        null,
      ) as StandardSchemaV1.Result<unknown>;
      expect(isStandardValidateSuccess(undefResult)).toBe(false);
      expect(isStandardValidateSuccess(nullResult)).toBe(false);

      const undefMsg = !isStandardValidateSuccess(undefResult)
        ? undefResult.issues[0]?.message
        : undefined;
      const nullMsg = !isStandardValidateSuccess(nullResult)
        ? nullResult.issues[0]?.message
        : undefined;
      expect(undefMsg).toBe(nullMsg);

      const hasRequiredKey = validatorSchemaHasRequiredMessage(type);
      if (undefMsg === 'REQUIRED_MSG') {
        expect(hasRequiredKey).toBe(true);
        reportsRequiredDirectly.push(type);
      } else {
        expect(undefMsg).toBe('INVALID_MSG');
        failsWithInvalid.push(type);
        if (hasRequiredKey) invalidWithRequiredKey.push(type);
        else invalidOnly.push(type);
      }
    }

    // Verify mandatory checkbox pairing (`invalid` for missing value, `const` for `false`).
    const mandatoryCheckbox = buildValidator({
      type: 'boolean',
      required: true,
      const: true,
      messages: { invalid: 'INVALID_MSG', const: 'CONST_MSG' },
    });
    const checkboxUndef = standardValidate<StandardSchemaV1>(
      mandatoryCheckbox,
      undefined,
    ) as StandardSchemaV1.Result<unknown>;
    const checkboxFalse = standardValidate<StandardSchemaV1>(
      mandatoryCheckbox,
      false,
    ) as StandardSchemaV1.Result<unknown>;
    const checkboxTrue = standardValidate<StandardSchemaV1>(
      mandatoryCheckbox,
      true,
    ) as StandardSchemaV1.Result<unknown>;
    expect(!isStandardValidateSuccess(checkboxUndef) && checkboxUndef.issues[0]?.message).toBe(
      'INVALID_MSG',
    );
    expect(!isStandardValidateSuccess(checkboxFalse) && checkboxFalse.issues[0]?.message).toBe(
      'CONST_MSG',
    );
    expect(isStandardValidateSuccess(checkboxTrue)).toBe(true);

    u.value(
      `- **Custom messages**: add a \`"messages"\` map (rule name → text) on production forms — defaults are developer-facing. For ${and(code(failsWithInvalid))}, when \`"required": true\`, ALWAYS also set \`"messages": { "invalid": … }\`: an \`undefined\`/\`null\` value (pristine or cleared field) fails the base type check and shows the \`invalid\` message, not the \`required\` one. ${and(code(invalidWithRequiredKey))} also have a \`required\` message key (pair it with \`invalid\`, same text); for ${and(code(invalidOnly))}, \`invalid\` is the only missing-value message (for a mandatory checkbox, pair \`invalid\` with \`const\`). By contrast, ${and(code(reportsRequiredDirectly))} also have a \`required\` message key and report it directly for \`undefined\`/\`null\`.`,
    );
  },
);

// ---------------------------------------------------------------------------
// 6. skills/golemui/references/features.md — Form events & formHealth semantics
// ---------------------------------------------------------------------------
unit('features-form-events', { target: './skills/golemui/references/features.md' }, (u) => {
  // Verify formHealth stays 'ok' on invalid field data and turns 'errored' on form-level error.
  const ctxValid = new FormContext();
  ctxValid.initialize({}, [], initValidators(), 'eager', {}, identityTranslator('en-US'), {});
  const seenValid: FormHealth[] = [];
  const sub1 = formHealth(ctxValid.store.state$).subscribe((h) => seenValid.push(h));
  ctxValid.store.dispatch({
    type: 'INITIALIZE',
    payload: {
      formName: 'test-valid',
      formDef: {
        form: [
          {
            kind: 'input',
            type: 'textinput',
            path: 'email',
            validator: { type: 'string', required: true, format: 'email' },
          },
        ],
      },
    },
  });
  ctxValid.store.dispatch({ type: 'SET_DATA', payload: { data: { email: 'not-an-email' } } });
  ctxValid.store.dispatch({ type: 'VALIDATE_ALL' });
  expect(ctxValid.store.getState().isFormValid).toBe(false);
  expect(seenValid.at(-1)).toEqual({ status: 'ok' });
  sub1.unsubscribe();

  const ctxErrored = new FormContext();
  ctxErrored.initialize({}, [], initValidators(), 'eager', {}, identityTranslator('en-US'), {});
  ctxErrored.store.dispatch({
    type: 'INITIALIZE',
    payload: { formName: 'test-err', formDef: 'not valid json {' },
  });
  expect(ctxErrored.store.getState().formHealth.status).toBe('errored');

  const ctxWidgetErr = new FormContext();
  ctxWidgetErr.initialize({}, [], initValidators(), 'eager', {}, identityTranslator('en-US'), {});
  const seenWidgetErrors: WidgetErrors[] = [];
  const sub2 = widgetErrors(ctxWidgetErr.store.state$).subscribe((errs) =>
    seenWidgetErrors.push(errs),
  );
  ctxWidgetErr.store.dispatch({
    type: 'INITIALIZE',
    payload: {
      formName: 'test-widget-err',
      formDef: {
        form: [
          {
            uid: 'brokenLabel',
            kind: 'input',
            type: 'textinput',
            path: 'name',
            label: '{{ $form.name = 1 }}',
          },
        ],
      },
    },
  });
  ctxWidgetErr.store.dispatch({ type: 'SET_DATA', payload: { data: {} } });
  expect(ctxWidgetErr.store.getState().formHealth).toEqual({ status: 'ok' });
  expect(seenWidgetErrors.at(-1)?.brokenLabel).toBeDefined();
  sub2.unsubscribe();

  expect(Object.keys(formEventNames)).toEqual(['submit', 'health', 'event', 'widgetErrors']);

  u.value(
    `- **Form events** - \`${formEventNames.submit}\`, \`${formEventNames.health}\` (operational health, not data validity), \`${formEventNames.event}\` (widget -> host events), \`${formEventNames.widgetErrors}\` (per-widget runtime errors).`,
  );
});

// ---------------------------------------------------------------------------
// 7 & 10. Runtime methods across all four framework adapters
// ---------------------------------------------------------------------------
function readSharedRuntimeMethods(): string[] {
  const reactMethods = readTypeMemberNames(
    'libs/react/src/lib/FormComponent.tsx',
    'FormComponentHandle',
  );
  const vueMethods = readTypeMemberNames(
    'libs/gui/vue/src/lib/components/Form.types.ts',
    'GuiFormHandle',
  );
  const litMethods = readTypeMemberNames(
    'libs/lit/src/lib/components/form/createFormComponent.ts',
    'WidgetSetFormElement',
  ).filter(
    (m) => !['config', 'autocomplete', 'formHealthBoundary', 'widgetErrorFallback'].includes(m),
  );
  const angularMethods = readTypeMemberNames(
    'libs/gui/angular/src/lib/components/form/form.component.ts',
    'FormComponent',
  ).filter((m) => m !== 'ngAfterViewInit');

  expect(vueMethods).toEqual(reactMethods);
  expect(litMethods).toEqual(reactMethods);
  expect(angularMethods).toEqual(reactMethods);
  return reactMethods;
}

const handleKey = key<FormComponentHandle>;

unit('features-runtime-methods', { target: './skills/golemui/references/features.md' }, (u) => {
  const methods = readSharedRuntimeMethods();
  expect(methods).toContain(handleKey('getData'));
  expect(methods).toContain(handleKey('setData'));
  expect(methods).toContain(handleKey('setMeta'));
  expect(methods).toContain(handleKey('setHealth'));
  expect(methods).toContain(handleKey('replaceDefinition'));
  expect(methods).not.toContain('validate');
  expect(methods).not.toContain('patchData');

  u.value(
    `- **Runtime methods** — imperative API on the form component instance (${and(code(methods))}, to read data, replace data/meta, set form health, or swap the form definition while keeping data);`,
  );
});

const RUNTIME_METHOD_COUNT = readSharedRuntimeMethods().length;

unit(
  'framework-setup-runtime-methods',
  {
    target: './skills/golemui/references/framework-setup.md',
    values: { count: RUNTIME_METHOD_COUNT },
  },
  (u) => {
    const methods = readSharedRuntimeMethods();
    expect(methods.length).toBe(RUNTIME_METHOD_COUNT);
    u.markdown(
      `## Runtime methods — ${methods.join(', ')}\n\nThe form component has ${methods.length} methods. A call made before the form has started is kept.`,
    );
  },
);

// ---------------------------------------------------------------------------
// 8. skills/golemui/references/framework-setup.md — React SSR formName via useId()
// ---------------------------------------------------------------------------
unit(
  'framework-setup-react-ssr-formname',
  { target: './skills/golemui/references/framework-setup.md' },
  (u) => {
    const formNameKey = key<FormInitConfig>('formName');
    const config: FormInitConfig<never> = {
      widgetLoaders: {},
      formDef: { form: [] },
    };
    const html1 = renderToString(
      createElement(FormComponent, { config, validators: initValidators() }),
    );
    const html2 = renderToString(
      createElement(FormComponent, { config, validators: initValidators() }),
    );
    const id1 = /<form id="([^"]+)"/.exec(html1)?.[1];
    const id2 = /<form id="([^"]+)"/.exec(html2)?.[1];
    expect(id1).toBeTruthy();
    expect(id1).toBe(id2);

    u.value(
      `- \`${formNameKey}\` is optional (the adapter derives a stable id on both sides via \`useId()\`); set it when the id in the markup must be predictable.`,
    );
  },
);

// ---------------------------------------------------------------------------
// 9. skills/golemui/references/framework-setup.md — ValidateOn type
// ---------------------------------------------------------------------------
unit(
  'framework-setup-validate-on',
  { target: './skills/golemui/references/framework-setup.md' },
  (u) => {
    const validateOnKey = key<FormInitConfig>('validateOn');
    const { scalars, arrayElements } = readValidateOnLiterals('libs/core/src/lib/shared.ts');
    // Compile-time check that both scalar and array forms satisfy ValidateOn.
    const validScalar: ValidateOn = 'blur';
    const validArray: ValidateOn = ['change', 'blur'];
    expect(scalars).toContain(validScalar);
    expect(arrayElements).toEqual(expect.arrayContaining(validArray));

    u.value(
      `\`${validateOnKey}\` goes in the config, next to \`formDef\` (\`config={{ formDef, ${validateOnKey}: '${validScalar}' }}\`). \`${validateOnKey}\` is one of ${code(scalars).join(' | ')}, or an array of ${code(arrayElements).join(' | ')}.`,
    );
  },
);

// ---------------------------------------------------------------------------
// 11. skills/golemui/references/framework-setup.md — CI Node version from .nvmrc
// ---------------------------------------------------------------------------
const NVMRC_VERSION = readFileSync(join(REPO_ROOT, '.nvmrc'), 'utf8').trim();
const CI_NODE_MAJOR = Number(NVMRC_VERSION.split('.')[0]);

unit(
  'framework-setup-ci-node-version',
  {
    target: './skills/golemui/references/framework-setup.md',
    values: { 'ci-node': CI_NODE_MAJOR },
  },
  (u) => {
    expect(Number.isInteger(CI_NODE_MAJOR) && CI_NODE_MAJOR > 0).toBe(true);
    for (const workflow of ['.github/workflows/ci.yml', '.github/workflows/ssr.yml']) {
      const content = readFileSync(join(REPO_ROOT, workflow), 'utf8');
      expect(content).toContain('node-version-file: .nvmrc');
    }
    u.value(`- CI tests on Node ${CI_NODE_MAJOR} (pinned in \`.nvmrc\`).`);
  },
);

// ---------------------------------------------------------------------------
// 12. skills/golemui/references/framework-setup.md — SSR starters in templates/
// ---------------------------------------------------------------------------
unit(
  'framework-setup-ssr-starters',
  { target: './skills/golemui/references/framework-setup.md' },
  (u) => {
    const ssrFrameworkByDep: Record<string, string> = {
      next: 'React',
      '@analogjs/platform': 'Angular',
      nuxt: 'Vue',
      astro: 'Lit',
    };
    const order = ['React', 'Angular', 'Vue', 'Lit'];
    const templatesDir = join(REPO_ROOT, 'templates');
    const starters: Array<{ dir: string; framework: string }> = [];

    for (const entry of readdirSync(templatesDir, { withFileTypes: true })) {
      if (!entry.isDirectory()) continue;
      const pkgPath = join(templatesDir, entry.name, 'package.json');
      if (!existsSync(pkgPath)) continue;
      const pkg = JSON.parse(readFileSync(pkgPath, 'utf8')) as {
        dependencies?: Record<string, string>;
        devDependencies?: Record<string, string>;
      };
      const allDeps = { ...pkg.dependencies, ...pkg.devDependencies };
      const matchedDep = Object.keys(ssrFrameworkByDep).find((dep) => dep in allDeps);
      if (matchedDep) {
        starters.push({ dir: `templates/${entry.name}`, framework: ssrFrameworkByDep[matchedDep] });
      }
    }

    starters.sort((a, b) => order.indexOf(a.framework) - order.indexOf(b.framework));
    expect(starters.length).toBeGreaterThan(0);

    const list = starters.map((s) => `\`${s.dir}\` (${s.framework})`).join(', ');
    u.value(`SSR starters in the GolemUI repo: ${list}.`);
  },
);

// ---------------------------------------------------------------------------
// 13. Completeness guards — widgets-index.md & mcp.md form tools
// ---------------------------------------------------------------------------
it('lists every built-in widget in references/widgets-index.md and every form tool in references/mcp.md', () => {
  const widgetsIndex = readFileSync(
    join(REPO_ROOT, 'skills/golemui/references/widgets-index.md'),
    'utf8',
  );
  const extractSectionWidgets = (heading: string): string[] => {
    const start = widgetsIndex.indexOf(`## ${heading}`);
    expect(start).toBeGreaterThanOrEqual(0);
    const after = widgetsIndex.slice(start + heading.length + 3);
    const nextHeading = after.indexOf('\n## ');
    const section = nextHeading === -1 ? after : after.slice(0, nextHeading);
    return [...section.matchAll(/^- `([^`]+)` - /gm)].map((m) => m[1]).sort();
  };

  expect(extractSectionWidgets('Input widgets')).toEqual([...inputWidgets].sort());
  expect(extractSectionWidgets('Action widgets')).toEqual([...actionWidgets].sort());
  expect(extractSectionWidgets('Display widgets')).toEqual([...displayWidgets].sort());
  expect(extractSectionWidgets('Layout widgets')).toEqual([...layoutWidgets].sort());

  const mcpDoc = readFileSync(join(REPO_ROOT, 'skills/golemui/references/mcp.md'), 'utf8');
  for (const tool of [
    JSON_GENERATE_FROM_SCHEMA_TOOL,
    JSON_GENERATE_FROM_OPENAPI_TOOL,
    JSON_GET_WIDGET_SPEC_TOOL,
    JSON_VALIDATE_FORM_DEFINITION_TOOL,
  ]) {
    expect(mcpDoc).toContain(`\`${tool.name}(`);
  }
});
