import { expect, vi } from 'vitest';
import { key, unit } from 'skillunit/vitest';
import { enableDevMode } from '@golemui/core';
import { buildWidgetSetForm } from '@golemui/core/internals';
import { validateFormDefinition, type ValidateResult } from '@golemui/gui-mcp';
import { type GuiFormInitConfig } from '@golemui/gui-shared';
import {
  actionWidgets,
  displayWidgets,
  inputWidgets,
  layoutWidgets,
} from '@golemui/gui-shared/internals';
import { initValidators } from '@golemui/gui-validators';

// The units of skills/golemui/references/extending.md. This file turns on the dev mode of the
// core, so it keeps the units that need it apart from the others.

const builtInTypes: string[] = [
  ...inputWidgets,
  ...actionWidgets,
  ...displayWidgets,
  ...layoutWidgets,
];

/** Validates a form with one widget. */
function validateWidget(widget: Record<string, unknown>): ValidateResult {
  return validateFormDefinition({ formDefinition: { form: [widget] } });
}

// ---------------------------------------------------------------------------
// The checks of a custom type: the validator and the dev mode of the form
// ---------------------------------------------------------------------------
unit(
  'extending-custom-type-checks',
  { target: './skills/golemui/references/extending.md' },
  (u) => {
    const warningsKey = key<ValidateResult>('warnings');
    const loadersKey = key<GuiFormInitConfig>('customWidgetLoaders');
    expect(builtInTypes.filter((type) => type.includes('-'))).toEqual([]);

    // A custom type without a hyphen: a warning of the validator, and of the form in dev mode.
    const noHyphen = 'colorWheel';
    const unhyphenated = validateWidget({ kind: 'input', type: noHyphen, path: 'color' });
    expect(unhyphenated.valid).toBe(true);
    expect(unhyphenated.warnings.map((warning) => warning.keyword)).toEqual(['customWidget']);

    enableDevMode();
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    try {
      const loader = () => Promise.resolve({});
      buildWidgetSetForm(
        { widgetLoaders: {}, validators: () => initValidators() },
        { formDef: { form: [] }, [loadersKey]: { [noHyphen]: loader, 'acme-mapPicker': loader } },
      );
      expect(warn).toHaveBeenCalledTimes(1);
      expect(String(warn.mock.calls[0][0])).toContain(`"${noHyphen}"`);
    } finally {
      warn.mockRestore();
    }

    // A type without a hyphen that is close to a built-in is validated as that built-in.
    const closeTypes = ['datepicker', 'mapPicker'];
    const closeTo = 'datePicker';
    for (const type of closeTypes) {
      const result = validateWidget({ kind: 'input', type, path: 'day' });
      expect(result.valid).toBe(false);
      expect(result.errors).toEqual([
        expect.objectContaining({
          path: '/form/0/type',
          message: expect.stringContaining(closeTo),
        }),
      ]);
    }

    // A type with a hyphen stays a custom widget: its props are not validated. The kebab case of
    // a built-in gets a warning.
    const kebabCase = 'date-picker';
    for (const type of ['acme-mapPicker', 'acme-datePicker', kebabCase]) {
      const result = validateWidget({ kind: 'input', type, path: 'day', props: { any: true } });
      expect(result.valid).toBe(true);
      expect(result.warnings.map((warning) => warning.params)).toEqual(
        type === kebabCase ? [{ type, closestType: closeTo }] : [],
      );
    }

    u.value(
      `- The validator gives a \`${warningsKey}\` entry for a custom type without a hyphen, and the form warns in dev mode about such a key in \`${loadersKey}\`. A type without a hyphen that is close to a built-in (${closeTypes.map((type) => `\`${type}\``).join(', ')} of kind \`input\`) is validated as that built-in and is an error. A type with a hyphen is never taken for a built-in; one that reads as a built-in in kebab case (\`${kebabCase}\`) gets a warning.`,
    );
  },
);

// ---------------------------------------------------------------------------
// A custom widget keeps the fields of its kind, and its props are open
// ---------------------------------------------------------------------------
unit(
  'extending-custom-kind-fields',
  { target: './skills/golemui/references/extending.md' },
  (u) => {
    const child = { kind: 'display', type: 'acme-note' };
    const required = { input: { path: 'color' }, layout: { children: [child] } };
    for (const [kind, fields] of Object.entries(required)) {
      const type = `acme-${kind}`;
      expect(validateWidget({ kind, type, ...fields }).valid).toBe(true);
      const missing = validateWidget({ kind, type });
      expect(missing.valid).toBe(false);
      expect(missing.errors.map((error) => error.keyword)).toEqual(['required']);
    }
    // The other kinds require no field, and the props of every kind are open.
    for (const kind of ['action', 'display']) {
      expect(validateWidget({ kind, type: `acme-${kind}` }).valid).toBe(true);
    }
    for (const kind of ['input', 'action', 'display', 'layout']) {
      const fields = required[kind as keyof typeof required] ?? {};
      const widget = { kind, type: `acme-${kind}`, ...fields, props: { anything: [1, 'a'] } };
      expect(validateWidget(widget)).toMatchObject({ valid: true, warnings: [] });
    }

    const [inputField] = Object.keys(required.input);
    const [layoutField] = Object.keys(required.layout);
    u.value(
      `- A custom widget keeps the fields its \`kind\` requires (\`input\` needs \`${inputField}\`, \`layout\` needs \`${layoutField}\`). Its \`props\` are open.`,
    );
  },
);
