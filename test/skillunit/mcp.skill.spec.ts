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
  getConcept,
  getWidgetSpec,
  validateFormDefinition,
  type GenerateFromJsonSchemaResult,
  type ValidateResult,
} from '@golemui/gui-mcp';
import {
  BUILT_GUI_MCP_CLI,
  REPO_ROOT,
  readJson,
  readSubmitEvents,
  runBuiltGuiMcp,
} from './helpers';

vi.setConfig({ testTimeout: 30_000 });

const FILE = './skills/golemui/references/mcp.md';
const EXIT = { pass: 0, problems: 1, usage: 2 };
const SERVER = 'golemui';
const VALIDATE_COMMAND = 'validate-json';

interface GuiMcpPackage {
  name: string;
  bin: Record<string, string>;
  engines: { node: string };
  dependencies: Record<string, string>;
  peerDependencies?: Record<string, string>;
}
const guiMcpPackage = readJson<GuiMcpPackage>('libs/gui/mcp/package.json');
const NODE_MIN = Number(/^>=(\d+)\./.exec(guiMcpPackage.engines.node)?.[1]);

async function listServerTools(): Promise<string[]> {
  const client = new Client({ name: 'skill-test', version: '0.0.0' });
  await client.connect(
    new StdioClientTransport({
      command: process.execPath,
      args: [BUILT_GUI_MCP_CLI],
      cwd: REPO_ROOT,
      stderr: 'ignore',
    }),
  );
  try {
    return (await client.listTools()).tools.map((tool) => tool.name);
  } finally {
    await client.close();
  }
}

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

// ---------------------------------------------------------------------------
// CLI verification (syncs bash block + verifies exit codes, keys, bundled schemas)
// ---------------------------------------------------------------------------
unit('mcp-cli-verification', { target: `${FILE}#cli-verification-no-mcp-install` }, (u) => {
  expect(Object.keys(guiMcpPackage.bin)).toHaveLength(1);
  expect(guiMcpPackage.engines.node).toBe(`>=${NODE_MIN}.0.0`);
  expect(Object.keys(guiMcpPackage.dependencies)).toContain('@golemui/gui-schemas');
  expect(guiMcpPackage.peerDependencies ?? {}).toEqual({});

  const result = validateFormDefinition({ formDefinition: { form: [] } });
  const keys = Object.keys(result);
  expect(keys).toEqual([
    'valid',
    'errors',
    'warnings',
    'expressionWarnings',
    'interpolationWarnings',
  ]);

  const folder = mkdtempSync(join(tmpdir(), 'golemui-skill-'));
  const write = (name: string, text: string) => {
    const file = join(folder, name);
    writeFileSync(file, text);
    return file;
  };
  try {
    const valid = runBuiltGuiMcp([VALIDATE_COMMAND, write('valid.json', JSON.stringify({ form: [] }))], folder);
    expect(valid.code).toBe(EXIT.pass);
    expect(JSON.parse(valid.out)).toMatchObject({ valid: true });

    const invalid = runBuiltGuiMcp(
      [VALIDATE_COMMAND, write('invalid.json', JSON.stringify({ form: [{ kind: 'input', type: 'textinput' }] }))],
      folder,
    );
    expect(invalid.code).toBe(EXIT.problems);
    expect(JSON.parse(invalid.out)).toMatchObject({ valid: false });

    for (const argv of [
      [VALIDATE_COMMAND],
      [VALIDATE_COMMAND, join(folder, 'missing.json')],
      [VALIDATE_COMMAND, write('broken.json', '{ "form": [')],
      ['validate-form', write('other.json', JSON.stringify({ form: [] }))],
    ]) {
      expect(runBuiltGuiMcp(argv, folder).code).toBe(EXIT.usage);
    }
  } finally {
    rmSync(folder, { recursive: true, force: true });
  }

  expect(u.section.text).toContain(`Node ${NODE_MIN}+`);
  expect(u.section.text).toContain(`{ ${keys.join(', ')} }`);
  expect(u.section.text).toContain(
    `Exit codes: ${EXIT.pass} = pass, ${EXIT.problems} = problems found (fix and re-run), ${EXIT.usage} = usage or file error.`,
  );

  u.syncCodeBlock(
    'bash',
    `npx -y ${guiMcpPackage.name} ${VALIDATE_COMMAND} <file.json> # validates a JSON definition`,
  );
});

// ---------------------------------------------------------------------------
// MCP install snippets (syncs bash + json config blocks and verifies stdio server tools)
// ---------------------------------------------------------------------------
unit('mcp-install', { target: `${FILE}#install` }, async (u) => {
    const npx = ['-y', guiMcpPackage.name];
    const config = { mcpServers: { [SERVER]: { command: 'npx', args: npx } } };

    expect(await listServerTools()).toEqual(
      [
        JSON_VALIDATE_FORM_DEFINITION_TOOL,
        JSON_GENERATE_FROM_SCHEMA_TOOL,
        JSON_GENERATE_FROM_OPENAPI_TOOL,
        JSON_GET_WIDGET_SPEC_TOOL,
        GET_CONCEPT_TOOL,
      ].map((tool) => tool.name),
    );

    u.syncCodeBlock('bash', `claude mcp add ${SERVER} -- npx ${npx.join(' ')}`);
    const json = (await format(JSON.stringify(config, null, 2), { parser: 'json' })).trimEnd();
    u.syncCodeBlock('json', json);
  },
);

// ---------------------------------------------------------------------------
// Tools list, generator behavior, get_concept enum, and button submit-event accuracy
// ---------------------------------------------------------------------------
unit('mcp-tools-and-concepts', { target: `${FILE}#tools-and-when-to-call-them` }, async (u) => {
  const text = u.section.text;
  const codes = u.section.codes();

  // Verify generators + overrides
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
  for (const version of ['3.0.3', '3.1.0']) {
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
  for (const r of results) {
    expect(validateFormDefinition({ formDefinition: r.formDefinition }).valid).toBe(true);
    expect(inputsOf(r)[street]).toBe(override.widget);
    expect(r.unmapped.length).toBeGreaterThan(0);
  }

  // Verify get_widget_spec button notes match real framework submit events (prevents drift!)
  const events = readSubmitEvents();
  const buttonSpec = getWidgetSpec({ widgetType: 'button' });
  const notesText = buttonSpec.notes.join(' ');
  expect(notesText).toContain(`@${events.vue}`);
  expect(notesText).toContain(`\`${events.react}\` (React)`);
  expect(notesText).toContain(`(${events.angular})`);
  expect(notesText).toContain(`@${events.lit}`);

  // Verify every tool is documented in mcp.md
  for (const tool of [
    JSON_GENERATE_FROM_SCHEMA_TOOL,
    JSON_GENERATE_FROM_OPENAPI_TOOL,
    JSON_GET_WIDGET_SPEC_TOOL,
    JSON_VALIDATE_FORM_DEFINITION_TOOL,
    GET_CONCEPT_TOOL,
  ]) {
    expect(text).toContain(`\`${tool.name}(`);
  }

  // Verify every concept in get_concept enum is documented and returns non-empty markdown
  const concepts = [...GET_CONCEPT_TOOL.inputSchema.properties.concept.enum];
  expect(concepts.length).toBeGreaterThan(0);
  for (const concept of concepts) {
    const guide = getConcept({ concept });
    expect(guide.concept).toBe(concept);
    expect(guide.markdown.trim().length).toBeGreaterThan(0);
    expect(codes).toContain(concept);
  }
});

// ---------------------------------------------------------------------------
// SKILL.md — Verify before presenting
// ---------------------------------------------------------------------------
unit(
  'skill-verify-before-presenting',
  { target: './skills/golemui/SKILL.md#verify-before-presenting' },
  async (u) => {
    const validate = JSON_VALIDATE_FORM_DEFINITION_TOOL.name;
    const widgetSpec = JSON_GET_WIDGET_SPEC_TOOL.name;
    const tools = await listServerTools();
    expect(tools).toContain(validate);
    expect(tools).toContain(widgetSpec);

    const valid = key<ValidateResult>('valid');
    expect(validateFormDefinition({ formDefinition: { form: [] } })[valid]).toBe(true);

    expect(u.section.codes()).toEqual(
      expect.arrayContaining([
        `mcp__${SERVER}__${validate}`,
        validate,
        valid,
        widgetSpec,
        `npx -y ${guiMcpPackage.name} ${VALIDATE_COMMAND} <file.json>`,
      ]),
    );
    expect(u.section.text).toContain(`Node ${NODE_MIN}+`);
  },
);
