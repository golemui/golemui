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
import { initValidators, type Validator } from '@golemui/gui-validators';
import {
  readFormStylesheets,
  readSubmitEvents,
  readValidateOnLiterals,
  readValidatorTypesFromSchema,
  startForm,
  textinputWithEveryKey,
  verifyTopLevelKeys,
} from './helpers';

unit('skill-non-negotiable-rules', { target: './skills/golemui/SKILL.md#non-negotiable-rules' }, (u) => {
  const formDefKey = key<GuiFormInitConfig>('formDef');
  const validateOnKey = key<GuiFormInitConfig>('validateOn');
  const formKey = key<Form>('form');
  const statesKey = key<Form>('states');
  const { scalars } = readValidateOnLiterals('libs/core/src/lib/shared.ts');
  const blur: ValidateOn = 'blur';
  expect(scalars).toContain(blur);

  // Rule 1: formDef is the whole document, never a bare array.
  const doc = {
    [statesKey]: { family: "$form.plan === 'family'" },
    [formKey]: [
      { kind: 'input', type: 'textinput', path: 'plan' },
      { kind: 'input', type: 'textinput', path: 'partner', include: { in: ['family'] } },
    ],
  };
  for (const formDef of [doc, JSON.stringify(doc)]) {
    const context = startForm(formDef);
    expect(context.store.getState().formHealth).toEqual({ status: 'ok' });
    context.store.dispatch({
      type: 'SET_DATA',
      payload: { data: { plan: 'family', partner: 'Ana' } },
    });
    expect(context.store.getState().currentStates).toContain('family');
    expect(context.getData()).toEqual({ plan: 'family', partner: 'Ana' });
  }
  const bareArray: FormHealth = startForm(doc[formKey]).store.getState().formHealth;
  expect(bareArray.status).toBe('errored');
  expect(bareArray.status === 'errored' && bareArray.code).toBe(
    errorCodes.initializeMalformedFormShapeError,
  );

  // Rule 2: include/exclude are top-level keys, options go under props.
  const topKeys = verifyTopLevelKeys();
  const { placeholder } = textinputWithEveryKey.props;
  const { props, ...withoutProps } = textinputWithEveryKey;
  expect(props).toBeDefined();
  expect(
    validateFormDefinition({ formDefinition: { form: [{ ...withoutProps, placeholder }] } }).valid,
  ).toBe(false);

  // Rule 3: explicit validator type for every built-in validator.
  const validatorTypes = readValidatorTypesFromSchema();
  const buildValidator = initValidators({});
  for (const type of validatorTypes) {
    expect(buildValidator({ type } as Validator)['~standard']).toBeDefined();
  }
  expect(
    validateFormDefinition({
      formDefinition: {
        form: [{ kind: 'input', type: 'textinput', path: 'name', validator: { required: true } }],
      },
    }).valid,
  ).toBe(false);

  // Rule 4: markdown is an input, markdownText is a display.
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

  // Rule 5: stylesheets order.
  const { components, shared } = readFormStylesheets();

  // Rule 6: submit events per framework (Vue is the only kebab-case).
  const events = readSubmitEvents();
  const kebabCase = Object.entries(events)
    .filter(([, name]) => name.includes('-'))
    .map(([framework]) => framework);
  expect(kebabCase).toEqual(['vue']);

  // Rule 7: submit is a button with actionType: "submit"; no submitButton type.
  const submitButton = { kind: 'action', type: 'button', label: 'Sign up', actionType: 'submit' };
  expect(validateFormDefinition({ formDefinition: { form: [submitButton] } })).toMatchObject({
    valid: true,
    warnings: [],
  });
  const builtIns: string[] = [
    ...inputWidgets,
    ...actionWidgets,
    ...displayWidgets,
    ...layoutWidgets,
  ];
  expect(builtIns).not.toContain('submitButton');

  // Assert the section text stays aligned with all 7 proved rules.
  const codes = u.section.codes();
  expect(codes).toEqual(
    expect.arrayContaining([
      formDefKey,
      validateOnKey,
      topKeys.include,
      topKeys.exclude,
      topKeys.label,
      topKeys.validator,
      topKeys.on,
      'props',
      ...validatorTypes,
      editor,
      display,
      dependency,
      components,
      shared,
      `${events.react}={...}`,
      `(${events.angular})="..."`,
      `@${events.vue}="..."`,
      `@${events.lit}=\${...}`,
      `addEventListener('${events.lit}', ...)`,
      'button',
      '"actionType": "submit"',
      'submitButton',
    ]),
  );
  expect(u.section.text.indexOf(components)).toBeLessThan(u.section.text.indexOf(shared));
});
