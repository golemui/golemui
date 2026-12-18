import { expect } from 'vitest';
import { key, unit } from 'skillunit/vitest';
import { errorCodes, type Form, type FormHealth, type ValidateOn } from '@golemui/core';
import { validateFormDefinition } from '@golemui/gui-mcp';
import { type Dependencies, type GuiFormInitConfig } from '@golemui/gui-shared';
import {
  actionWidgets,
  displayWidgets,
  inputWidgets,
  layoutWidgets,
} from '@golemui/gui-shared/internals';
import {
  inlineJson,
  readFormStylesheets,
  startForm,
  readSubmitEvents,
  readValidateOnLiterals,
  textinputWithEveryKey,
  verifyTopLevelKeys,
} from './helpers';

// The units of this file are the non-negotiable rules of skills/golemui/SKILL.md. Each rule is
// one line of the numbered list, so the number of the rule is one of the `values` of its unit.

// ---------------------------------------------------------------------------
// Rule 1: formDef is the whole document, as an object or as a string
// ---------------------------------------------------------------------------
const FORMDEF_RULE = 1;

unit(
  'skill-formdef-document',
  { target: './skills/golemui/SKILL.md', values: { rule: FORMDEF_RULE } },
  (u) => {
    const formDefKey = key<GuiFormInitConfig>('formDef');
    const validateOnKey = key<GuiFormInitConfig>('validateOn');
    const formKey = key<Form>('form');
    const statesKey = key<Form>('states');
    const { scalars } = readValidateOnLiterals('libs/core/src/lib/shared.ts');
    const blur: ValidateOn = 'blur';
    expect(scalars).toContain(blur);

    // The document, as an object and as a string, with its named states next to `form`.
    const document = {
      [statesKey]: { family: "$form.plan === 'family'" },
      [formKey]: [
        { kind: 'input', type: 'textinput', path: 'plan' },
        { kind: 'input', type: 'textinput', path: 'partner', include: { in: ['family'] } },
      ],
    };
    for (const formDef of [document, JSON.stringify(document)]) {
      const context = startForm(formDef);
      expect(context.store.getState().formHealth).toEqual({ status: 'ok' });
      context.store.dispatch({
        type: 'SET_DATA',
        payload: { data: { plan: 'family', partner: 'Ana' } },
      });
      expect(context.store.getState().currentStates).toContain('family');
      expect(context.getData()).toEqual({ plan: 'family', partner: 'Ana' });
    }

    // The bare widget array is not a document.
    const bareArray: FormHealth = startForm(document[formKey]).store.getState().formHealth;
    expect(bareArray.status).toBe('errored');
    expect(bareArray.status === 'errored' && bareArray.code).toBe(
      errorCodes.initializeMalformedFormShapeError,
    );

    u.value(
      `${FORMDEF_RULE}. **\`${formDefKey}\` is the whole JSON document**, \`{ "${formKey}": [...], "${statesKey}": { ... } }\`, as an object or as a string. It is never the bare widget array. Named \`${statesKey}\` go in the document, next to \`${formKey}\`. \`${validateOnKey}\` goes in the config, next to \`${formDefKey}\`: \`config={{ ${formDefKey}, ${validateOnKey}: '${blur}' }}\`.`,
    );
  },
);

// ---------------------------------------------------------------------------
// Rule 2: include/exclude are top-level widget keys, options go under props
// ---------------------------------------------------------------------------
const TOP_LEVEL_RULE = 2;

unit(
  'skill-top-level-keys',
  { target: './skills/golemui/SKILL.md', values: { rule: TOP_LEVEL_RULE } },
  (u) => {
    const keys = verifyTopLevelKeys();
    const { placeholder } = textinputWithEveryKey.props;
    const { props, ...withoutProps } = textinputWithEveryKey;
    expect(props).toBeDefined();
    expect(
      validateFormDefinition({ formDefinition: { form: [{ ...withoutProps, placeholder }] } })
        .valid,
    ).toBe(false);
    u.value(
      `${TOP_LEVEL_RULE}. **\`${keys.include}\`/\`${keys.exclude}\` (conditional visibility) are top-level widget keys**, next to \`${keys.label}\`, \`${keys.validator}\` and \`${keys.on}\`. Widget-specific options go under \`props\`.`,
    );
  },
);

// ---------------------------------------------------------------------------
// Rule 4: markdown is an input, markdownText is a display
// ---------------------------------------------------------------------------
const MARKDOWN_RULE = 4;

unit(
  'skill-markdown-is-an-input',
  { target: './skills/golemui/SKILL.md', values: { rule: MARKDOWN_RULE } },
  (u) => {
    const editor = inputWidgets.find((type) => type === 'markdown');
    const display = displayWidgets.find((type) => type === 'markdownText');
    const dependency = key<Dependencies>('markdown');
    expect(editor).toBe('markdown');
    expect(display).toBe('markdownText');
    expect([...displayWidgets]).not.toContain(editor);
    expect(
      validateFormDefinition({
        formDefinition: { form: [{ kind: 'display', type: editor, props: { md: '# Title' } }] },
      }).valid,
    ).toBe(false);
    expect(
      validateFormDefinition({
        formDefinition: { form: [{ kind: 'display', type: display, props: { md: '# Title' } }] },
      }).valid,
    ).toBe(true);
    u.value(
      `${MARKDOWN_RULE}. **The type \`${editor}\` is an input, not a display.** It is a markdown _editor_. For a heading or a static block, use the display type \`${display}\` (it needs the \`${dependency}\` dependency of the host), or a custom display widget ([references/extending.md](references/extending.md)).`,
    );
  },
);

// ---------------------------------------------------------------------------
// Rule 5: the two stylesheets
// ---------------------------------------------------------------------------
const STYLES_RULE = 5;

unit(
  'skill-stylesheets',
  { target: './skills/golemui/SKILL.md', values: { rule: STYLES_RULE } },
  (u) => {
    const { components, shared } = readFormStylesheets();
    u.value(
      `${STYLES_RULE}. **Import \`${components}\` and then \`${shared}\` once** or the form renders unstyled.`,
    );
  },
);

// ---------------------------------------------------------------------------
// Rule 6: the submit event of each framework
// ---------------------------------------------------------------------------
const SUBMIT_EVENT_RULE = 6;

unit(
  'skill-submit-event-names',
  { target: './skills/golemui/SKILL.md', values: { rule: SUBMIT_EVENT_RULE } },
  (u) => {
    const events = readSubmitEvents();
    const kebabCase = Object.entries(events)
      .filter(([, name]) => name.includes('-'))
      .map(([framework]) => framework);
    expect(kebabCase).toEqual(['vue']);
    u.value(
      `${SUBMIT_EVENT_RULE}. **Submit event name differs per framework** — Vue is the ONLY kebab-case one: React \`${events.react}={...}\` · Angular \`(${events.angular})="..."\` · Vue \`@${events.vue}="..."\` · Lit \`@${events.lit}=\${...}\` · vanilla \`addEventListener('${events.lit}', ...)\`. Full wiring per framework: [references/framework-setup.md](references/framework-setup.md).`,
    );
  },
);

// ---------------------------------------------------------------------------
// Rule 7: a submit is a button with actionType submit
// ---------------------------------------------------------------------------
const SUBMIT_BUTTON_RULE = 7;

unit(
  'skill-submit-button',
  { target: './skills/golemui/SKILL.md', values: { rule: SUBMIT_BUTTON_RULE } },
  (u) => {
    const submitButton = {
      kind: 'action',
      type: 'button',
      label: 'Sign up',
      actionType: 'submit',
    };
    expect(validateFormDefinition({ formDefinition: { form: [submitButton] } })).toMatchObject({
      valid: true,
      warnings: [],
    });

    // `submitButton` is no built-in type: the validator takes it as a custom widget.
    const missing = 'submitButton';
    const builtIns: string[] = [
      ...inputWidgets,
      ...actionWidgets,
      ...displayWidgets,
      ...layoutWidgets,
    ];
    expect(builtIns).not.toContain(missing);
    const asCustom = validateFormDefinition({
      formDefinition: { form: [{ kind: 'action', type: missing, label: 'Sign up' }] },
    });
    expect(asCustom.warnings.map((warning) => warning.keyword)).toEqual(['customWidget']);

    u.value(
      `${SUBMIT_BUTTON_RULE}. **A submit is a \`${submitButton.type}\` with \`"actionType": "${submitButton.actionType}"\`**: \`${inlineJson(submitButton)}\`. There is no \`${missing}\` type.`,
    );
  },
);
