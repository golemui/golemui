import { ask } from 'skillunit/vitest';
import { inspectMcp } from 'skillunit/inspect-mcp';
import { BUILT_GUI_MCP_CLI, REPO_ROOT } from './helpers';

const SKILL_FILE = 'skills/golemui/SKILL.md';
const FORMS_JSON_FILE = 'skills/golemui/references/forms-json.md';

// ---------------------------------------------------------------------------
// Skill comprehension questions (tested with `skillunit test --baseline`)
// ---------------------------------------------------------------------------

ask('ask-vue-submit-event', {
  file: SKILL_FILE,
  scenario: 'A developer is wiring <GuiForm> in Vue and needs to listen for form submission.',
  question: 'Which event attribute should be used on <GuiForm> in Vue?',
  options: {
    kebab: '@form-submit="onSubmit"',
    camel: '@formSubmit="onSubmit"',
    native: '@submit="onSubmit"',
  },
  expect: 'kebab',
});

ask('ask-markdown-display-vs-input', {
  file: SKILL_FILE,
  scenario: 'The user wants to display a static markdown heading and paragraph inside a GolemUI form.',
  question: 'Which widget type should be used for static read-only markdown content?',
  options: {
    markdownText: 'markdownText (kind: "display")',
    markdown: 'markdown (kind: "display")',
    richText: 'richText (kind: "display")',
  },
  expect: 'markdownText',
});

ask('ask-submit-button-type', {
  file: SKILL_FILE,
  scenario: 'The user asks to add a submit button at the end of a GolemUI JSON form definition.',
  question: 'Which widget shape creates a submit button?',
  options: {
    actionButton: '{ "kind": "action", "type": "button", "actionType": "submit", "label": "Submit" }',
    submitButton: '{ "kind": "action", "type": "submitButton", "label": "Submit" }',
    inputSubmit: '{ "kind": "input", "type": "submit", "label": "Submit" }',
  },
  expect: 'actionButton',
});

ask('ask-formdef-shape', {
  file: SKILL_FILE,
  scenario: 'A user passes the bare widget array `[{ kind: "input", type: "textinput", path: "email" }]` directly as `formDef`.',
  question: 'Is passing a bare widget array as `formDef` valid in GolemUI?',
  expect: 'no',
});

ask('ask-mandatory-checkbox', {
  file: FORMS_JSON_FILE,
  scenario: 'The user needs a mandatory "I accept the terms" checkbox that cannot be submitted unchecked.',
  question: 'Which validator forces a boolean checkbox to be checked (rejecting both undefined and false)?',
  options: {
    both: '{ "type": "boolean", "required": true, "const": true }',
    requiredOnly: '{ "type": "boolean", "required": true }',
    constOnly: '{ "type": "boolean", "const": true }',
  },
  expect: 'both',
});

ask('ask-pristine-form-gap', {
  file: FORMS_JSON_FILE,
  scenario: 'A form has required fields and a submit button with `"disabled": { "when": "$formIsInvalid" }`.',
  question: 'When the form first mounts (pristine, before any user interaction), will that submit button be disabled?',
  expect: 'no',
});

ask('ask-grid-gap-value', {
  file: FORMS_JSON_FILE,
  scenario: 'A developer adds spacing between children of a `grid` layout widget in a GolemUI JSON form.',
  question: 'What kind of value does `props.gap` accept on a `grid` layout widget?',
  options: {
    stepToken: 'A size step token such as "sm", "md", or "lg" (never a number)',
    pixelNumber: 'A pixel number such as 16',
    cssString: 'Any arbitrary CSS length such as "1.25rem"',
  },
  expect: 'stepToken',
});

// ---------------------------------------------------------------------------
// Live MCP tool routing questions (inspected via `inspectMcp` over stdio)
// ---------------------------------------------------------------------------

const mcpState = () =>
  inspectMcp({
    command: process.execPath,
    args: [BUILT_GUI_MCP_CLI],
    cwd: REPO_ROOT,
  });

ask('ask-mcp-routing-validate', {
  state: mcpState,
  label: '@golemui/gui-mcp',
  scenario: 'An agent just finished authoring a GolemUI JSON form definition and wants to check it before returning it to the user.',
  question: 'Which MCP tool should the agent call?',
  options: {
    validate: 'json_validate_form_definition',
    widgetSpec: 'json_get_widget_spec',
    concept: 'get_concept',
    schema: 'json_generate_from_schema',
  },
  expect: 'validate',
});

ask('ask-mcp-routing-widget-spec', {
  state: mcpState,
  label: '@golemui/gui-mcp',
  scenario: 'An agent needs to know the exact props and JSON shape of the `datePicker` widget before writing it.',
  question: 'Which MCP tool should the agent call?',
  options: {
    widgetSpec: 'json_get_widget_spec',
    validate: 'json_validate_form_definition',
    concept: 'get_concept',
    openapi: 'json_generate_from_openapi',
  },
  expect: 'widgetSpec',
});

ask('ask-mcp-routing-concept', {
  state: mcpState,
  label: '@golemui/gui-mcp',
  scenario: 'An agent wants the deep guide on how named `states`, reactive scope variables, or validation gotchas work in GolemUI.',
  question: 'Which MCP tool should the agent call?',
  options: {
    concept: 'get_concept',
    widgetSpec: 'json_get_widget_spec',
    validate: 'json_validate_form_definition',
    schema: 'json_generate_from_schema',
  },
  expect: 'concept',
});
