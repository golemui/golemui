import { describe, expect, it } from 'vitest';
import { type FormWidget } from '../form-widget';
import { decodeDefinition } from '../store/reducers/initialize';
import { hasSubmitAction } from './submit-action';

/** The root layout of a decoded definition, as the form state holds it. */
const rootOf = (definition: string | Record<string, unknown>): FormWidget<string> => {
  const decoded = decodeDefinition(definition);
  if (!('formDef' in decoded)) {
    throw new Error(`The definition does not decode: ${JSON.stringify(decoded.formHealth)}`);
  }
  return decoded.formDef.form;
};

const nameInput = { kind: 'input', type: 'textinput', path: 'name' };
const submitButton = { kind: 'action', type: 'button', label: 'Save', actionType: 'submit' };
const plainButton = { kind: 'action', type: 'button', label: 'Reload' };

describe('hasSubmitAction', () => {
  it('is false for a definition without widgets', () => {
    expect(hasSubmitAction(rootOf({ form: [] }))).toBe(false);
  });

  it('is true for a submit button at the top of the form', () => {
    expect(hasSubmitAction(rootOf({ form: [nameInput, submitButton] }))).toBe(true);
  });

  it('is false for actions without actionType or with actionType "button"', () => {
    const definition = { form: [nameInput, plainButton, { ...plainButton, actionType: 'button' }] };

    expect(hasSubmitAction(rootOf(definition))).toBe(false);
  });

  it('is true for a submit button in a layout inside a layout', () => {
    const definition = {
      form: [
        {
          kind: 'layout',
          type: 'grid',
          children: [nameInput, { kind: 'layout', type: 'grid', children: [submitButton] }],
        },
      ],
    };

    expect(hasSubmitAction(rootOf(definition))).toBe(true);
  });

  it('is true for a submit button in the row layout of a repeater', () => {
    const definition = {
      form: [
        {
          kind: 'input',
          type: 'repeater',
          path: 'rows',
          props: { template: { kind: 'layout', type: 'grid', children: [submitButton] } },
        },
      ],
    };

    expect(hasSubmitAction(rootOf(definition))).toBe(true);
  });

  it('is true for a submit button that a state excludes or that is included only in a state', () => {
    const excluded = {
      states: { readonly: 'true' },
      form: [nameInput, { ...submitButton, exclude: { from: ['readonly'] } }],
    };
    const includedInAState = {
      states: { editing: 'false' },
      form: [nameInput, { ...submitButton, include: { in: ['editing'] } }],
    };

    expect(hasSubmitAction(rootOf(excluded))).toBe(true);
    expect(hasSubmitAction(rootOf(includedInAState))).toBe(true);
  });

  it('reads a definition that the form got as a JSON text', () => {
    expect(hasSubmitAction(rootOf(JSON.stringify({ form: [submitButton] })))).toBe(true);
  });

  it('is false for a display or an input that has an actionType prop', () => {
    const definition = {
      form: [
        { kind: 'display', type: 'typography', props: { actionType: 'submit' } },
        { ...nameInput, props: { actionType: 'submit' } },
      ],
    };

    expect(hasSubmitAction(rootOf(definition))).toBe(false);
  });
});
