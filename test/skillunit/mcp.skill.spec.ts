import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { StdioClientTransport } from '@modelcontextprotocol/sdk/client/stdio.js';
import { format } from 'prettier';
import { expect, vi } from 'vitest';
import { key, unit } from 'skillunit/vitest';
import {
  GET_CONCEPT_TOOL,
  JSON_GENERATE_FROM_OPENAPI_TOOL,
  JSON_GENERATE_FROM_SCHEMA_TOOL,
  JSON_GET_WIDGET_SPEC_TOOL,
  JSON_VALIDATE_FORM_DEFINITION_TOOL,
  generateFromJsonSchema,
  generateFromOpenapi,
  validateFormDefinition,
  type GenerateFromJsonSchemaResult,
  type ValidateResult,
} from '@golemui/gui-mcp';
import { REPO_ROOT, SOURCE_ENV, readJson, runSource, sourceNodeArgs } from './helpers';

// ---------------------------------------------------------------------------
// skills/golemui/references/mcp.md — the exit codes of `validate-json`
// ---------------------------------------------------------------------------
const EXIT = { pass: 0, problems: 1, usage: 2 };

// The unit starts the CLI six times, each a cold start of the validator: seconds on a busy CI
// runner, so the default 5 s is not a budget for it.
vi.setConfig({ testTimeout: 30_000 });

/** The node arguments that run the bin of @golemui/gui-mcp from its source. */
const GUI_MCP_FROM_SOURCE = sourceNodeArgs('libs/gui/mcp/src/cli.ts');

/**
 * Runs the CLI of @golemui/gui-mcp from its source, as `npx -y @golemui/gui-mcp` runs its build,
 * and returns its exit code and what it printed on stdout.
 */
function runGuiMcp(argv: string[], cwd = REPO_ROOT): { code: number | null; out: string } {
  return runSource('libs/gui/mcp/src/cli.ts', argv, cwd);
}

unit('mcp-cli-exit-codes', { target: './skills/golemui/references/mcp.md', values: EXIT }, (u) => {
  const folder = mkdtempSync(join(tmpdir(), 'golemui-skill-'));
  const write = (name: string, text: string) => {
    const file = join(folder, name);
    writeFileSync(file, text);
    return file;
  };
  try {
    const valid = runGuiMcp(['validate-json', write('valid.json', JSON.stringify({ form: [] }))]);
    expect(valid.code).toBe(EXIT.pass);
    expect(JSON.parse(valid.out)).toMatchObject({ valid: true });

    const invalid = runGuiMcp([
      'validate-json',
      write('invalid.json', JSON.stringify({ form: [{ kind: 'input', type: 'textinput' }] })),
    ]);
    expect(invalid.code).toBe(EXIT.problems);
    expect(JSON.parse(invalid.out)).toMatchObject({ valid: false });

    // A usage error: no file, a file that is not there, a file that is not JSON, a command
    // that does not exist.
    for (const argv of [
      ['validate-json'],
      ['validate-json', join(folder, 'missing.json')],
      ['validate-json', write('broken.json', '{ "form": [')],
      ['validate-form', write('other.json', JSON.stringify({ form: [] }))],
    ]) {
      expect(runGuiMcp(argv).code).toBe(EXIT.usage);
    }
  } finally {
    rmSync(folder, { recursive: true, force: true });
  }

  u.value(
    `Exit codes: ${EXIT.pass} = pass, ${EXIT.problems} = problems found (fix and re-run), ${EXIT.usage} = usage or file error.`,
  );
});

// ---------------------------------------------------------------------------
// skills/golemui/references/mcp.md — the form tools and their arguments
// ---------------------------------------------------------------------------
const OPENAPI_MAJOR = 3;

/** The arguments of a tool: the required ones, then the others, in the order of its schema. */
function toolArguments(tool: {
  inputSchema: { properties: Record<string, unknown>; required?: readonly string[] };
}): { required: string[]; optional: string[] } {
  const required = [...(tool.inputSchema.required ?? [])];
  const optional = Object.keys(tool.inputSchema.properties).filter(
    (name) => !required.includes(name),
  );
  return { required, optional };
}

/** The data path and the type of each input of a generated form, layouts left out. */
function inputsOf(result: GenerateFromJsonSchemaResult): Record<string, string> {
  const inputs: Record<string, string> = {};
  const visit = (widgets: unknown[]) => {
    for (const widget of widgets as Array<Record<string, unknown>>) {
      if (widget['kind'] === 'input') inputs[widget['path'] as string] = widget['type'] as string;
      if (Array.isArray(widget['children'])) visit(widget['children']);
    }
  };
  visit((result.formDefinition as { form: unknown[] }).form);
  return inputs;
}

unit(
  'mcp-form-tools',
  { target: './skills/golemui/references/mcp.md', values: { openapi: OPENAPI_MAJOR } },
  async (u) => {
    const fromSchema = toolArguments(JSON_GENERATE_FROM_SCHEMA_TOOL);
    const fromOpenapi = toolArguments(JSON_GENERATE_FROM_OPENAPI_TOOL);
    const widgetSpec = toolArguments(JSON_GET_WIDGET_SPEC_TOOL);
    const validate = toolArguments(JSON_VALIDATE_FORM_DEFINITION_TOOL);
    const [jsonSchemaArg] = fromSchema.required;
    const [operationArg] = fromOpenapi.required;
    const documentArgs = ['document', 'documentUrl'];
    const customization = ['rules', 'overrides'];
    expect(fromSchema.required).toEqual([jsonSchemaArg]);
    expect(fromOpenapi.required).toEqual([operationArg]);
    expect(fromOpenapi.optional).toEqual(expect.arrayContaining(documentArgs));
    for (const tool of [fromSchema, fromOpenapi]) {
      expect(tool.optional).toEqual(expect.arrayContaining(customization));
    }
    expect(widgetSpec.required).toEqual(['widgetType']);
    expect(validate.required).toEqual(['formDefinition']);

    // Both generators return a validated form, its diagnostics and the unmapped list: the
    // diagnostics that are errors or warnings. `overrides` chooses another widget for a path.
    const street = 'address.street';
    const override = { widget: 'textarea' };
    const jsonSchema = {
      type: 'object',
      properties: {
        address: { type: 'object', properties: { street: { type: 'string' } } },
        age: { type: 'integer', not: { const: 0 } },
      },
    };
    const results: GenerateFromJsonSchemaResult[] = [
      generateFromJsonSchema({ jsonSchema, overrides: { [street]: override } }),
    ];
    for (const version of [`${OPENAPI_MAJOR}.0.3`, `${OPENAPI_MAJOR}.1.0`]) {
      const document = {
        openapi: version,
        info: { title: 'Users', version: '1' },
        paths: {
          '/users': {
            post: { requestBody: { content: { 'application/json': { schema: jsonSchema } } } },
          },
        },
      };
      results.push(
        await generateFromOpenapi({
          document,
          operation: 'POST /users',
          overrides: { [street]: override },
        }),
      );
    }
    for (const result of results) {
      expect(validateFormDefinition({ formDefinition: result.formDefinition }).valid).toBe(true);
      expect(inputsOf(result)[street]).toBe(override.widget);
      const leftOver = result.diagnostics.filter((d) => d.severity !== 'info');
      expect(leftOver.length).toBeGreaterThan(0);
      expect(result.unmapped).toHaveLength(leftOver.length);
    }

    // Warnings alone leave a form valid.
    const advisory = validateFormDefinition({
      formDefinition: { form: [{ kind: 'display', type: 'acmeNote' }] },
    });
    expect(advisory.valid).toBe(true);
    expect(advisory.warnings.length).toBeGreaterThan(0);

    const call = (name: string, args: string) => `\`${name}({ ${args} })\``;
    u.markdown(
      [
        `- ${call(JSON_GENERATE_FROM_SCHEMA_TOOL.name, `${jsonSchemaArg}, ...`)} — JSON Schema → validated form definition.`,
        `- ${call(JSON_GENERATE_FROM_OPENAPI_TOOL.name, `${documentArgs.join(' | ')}, ${operationArg}, ...`)} — OpenAPI ${OPENAPI_MAJOR}.x operation → validated form definition. Both return \`diagnostics\` and an \`unmapped\` list (its errors and warnings) - surface them. Both take optional ${customization.map((name) => `\`${name}\``).join(' and ')} to choose other widgets, e.g. \`overrides: { "${street}": { "widget": "${override.widget}" } }\`.`,
        `- ${call(JSON_GET_WIDGET_SPEC_TOOL.name, widgetSpec.required.join(', '))} — one widget's JSON shape, example, and notes.`,
        `- ${call(JSON_VALIDATE_FORM_DEFINITION_TOOL.name, validate.required.join(', '))} — **the terminal check**: fix \`errors\` and re-validate until \`valid: true\`; \`warnings\`/\`expressionWarnings\` are advisory.`,
      ].join('\n'),
    );
  },
);

// ---------------------------------------------------------------------------
// skills/golemui/references/mcp.md and SKILL.md — the CLI command, the install, the tools
// ---------------------------------------------------------------------------
interface GuiMcpPackage {
  name: string;
  bin: Record<string, string>;
  engines: { node: string };
  dependencies: Record<string, string>;
  peerDependencies?: Record<string, string>;
}
const guiMcpPackage = readJson<GuiMcpPackage>('libs/gui/mcp/package.json');
const NODE_MIN = Number(/^>=(\d+)\./.exec(guiMcpPackage.engines.node)?.[1]);
/** The name the install gives the server. A client names its tools `mcp__<server>__<tool>`. */
const SERVER = 'golemui';
const VALIDATE_COMMAND = 'validate-json';

/** The tools of the server that `npx -y @golemui/gui-mcp`, with no argument, starts on stdio. */
async function listServerTools(): Promise<string[]> {
  const client = new Client({ name: 'skill-test', version: '0.0.0' });
  await client.connect(
    new StdioClientTransport({
      command: process.execPath,
      args: GUI_MCP_FROM_SOURCE,
      cwd: REPO_ROOT,
      env: SOURCE_ENV,
      stderr: 'ignore',
    }),
  );
  try {
    return (await client.listTools()).tools.map((tool) => tool.name);
  } finally {
    await client.close();
  }
}

unit(
  'mcp-cli-command',
  { target: './skills/golemui/references/mcp.md', values: { node: NODE_MIN } },
  (u) => {
    // `npx` runs the one bin of the package; the package says which Node it needs.
    expect(Object.keys(guiMcpPackage.bin)).toHaveLength(1);
    expect(guiMcpPackage.engines.node).toBe(`>=${NODE_MIN}.0.0`);

    // No configuration: the command runs in a folder with nothing in it.
    const folder = mkdtempSync(join(tmpdir(), 'golemui-skill-'));
    try {
      const file = join(folder, 'form.json');
      writeFileSync(file, JSON.stringify({ form: [] }));
      expect(runGuiMcp([VALIDATE_COMMAND, file], folder).code).toBe(EXIT.pass);
    } finally {
      rmSync(folder, { recursive: true, force: true });
    }

    u.value(
      `The same terminal check runs as a plain shell command, with no MCP connector and no configuration (Node ${NODE_MIN}+):`,
    );
    u.example(
      'bash',
      `npx -y ${guiMcpPackage.name} ${VALIDATE_COMMAND} <file.json> # validates a JSON definition`,
    );
  },
);

unit('mcp-bundled-schemas', { target: './skills/golemui/references/mcp.md' }, (u) => {
  // The schemas come with the package: it depends on them and asks the project for nothing.
  expect(Object.keys(guiMcpPackage.dependencies)).toContain('@golemui/gui-schemas');
  expect(guiMcpPackage.peerDependencies ?? {}).toEqual({});
  u.value(
    'The package bundles the schemas, so the command works even before GolemUI is installed in the project.',
  );
});

unit('mcp-install', { target: './skills/golemui/references/mcp.md' }, async (u) => {
  const npx = ['-y', guiMcpPackage.name];
  const config = { mcpServers: { [SERVER]: { command: 'npx', args: npx } } };
  // With no argument the bin starts the server, which lists every tool of the package.
  expect(await listServerTools()).toEqual(
    [
      JSON_VALIDATE_FORM_DEFINITION_TOOL,
      JSON_GENERATE_FROM_SCHEMA_TOOL,
      JSON_GENERATE_FROM_OPENAPI_TOOL,
      JSON_GET_WIDGET_SPEC_TOOL,
      GET_CONCEPT_TOOL,
    ].map((tool) => tool.name),
  );
  const json = await format(JSON.stringify(config, null, 2), { parser: 'json' });
  u.markdown(
    [
      '```bash',
      `claude mcp add ${SERVER} -- npx ${npx.join(' ')}`,
      '```',
      '',
      'or in `.mcp.json` / IDE MCP config (Cursor, Windsurf, …):',
      '',
      '```json',
      json.trimEnd(),
      '```',
    ].join('\n'),
  );
});

const FIRST_STEP = 1;

unit(
  'skill-verify-with-mcp',
  { target: './skills/golemui/SKILL.md', values: { step: FIRST_STEP } },
  async (u) => {
    const validate = JSON_VALIDATE_FORM_DEFINITION_TOOL.name;
    const widgetSpec = JSON_GET_WIDGET_SPEC_TOOL.name;
    const tools = await listServerTools();
    expect(tools).toContain(validate);
    expect(tools).toContain(widgetSpec);
    const valid = key<ValidateResult>('valid');
    expect(validateFormDefinition({ formDefinition: { form: [] } })[valid]).toBe(true);
    u.markdown(
      [
        `${FIRST_STEP}. **MCP tools, if available** (names like \`mcp__${SERVER}__${validate}\`): after`,
        `   writing a JSON definition, ALWAYS run \`${validate}\` until \`${valid}\`. Prefer`,
        `   \`${widgetSpec}\` over guessing an option name.`,
      ].join('\n'),
    );
  },
);
