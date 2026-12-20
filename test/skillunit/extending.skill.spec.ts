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

const builtInTypes: string[] = [
  ...inputWidgets,
  ...actionWidgets,
  ...displayWidgets,
  ...layoutWidgets,
];

function validateWidget(widget: Record<string, unknown>): ValidateResult {
  return validateFormDefinition({ formDefinition: { form: [widget] } });
}

unit(
  'extending-custom-widgets',
  { target: './skills/golemui/references/extending.md#custom-widgets' },
  (u) => {
    const warningsKey = key<ValidateResult>('warnings');
    const loadersKey = key<GuiFormInitConfig>('customWidgetLoaders');
    expect(builtInTypes.filter((type) => type.includes('-'))).toEqual([]);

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

    const kebabCase = 'date-picker';
    for (const type of ['acme-mapPicker', 'acme-datePicker', kebabCase]) {
      const result = validateWidget({ kind: 'input', type, path: 'day', props: { any: true } });
      expect(result.valid).toBe(true);
      expect(result.warnings.map((warning) => warning.params)).toEqual(
        type === kebabCase ? [{ type, closestType: closeTo }] : [],
      );
    }

    const child = { kind: 'display', type: 'acme-note' };
    const required = { input: { path: 'color' }, layout: { children: [child] } };
    for (const [kind, fields] of Object.entries(required)) {
      const type = `acme-${kind}`;
      expect(validateWidget({ kind, type, ...fields }).valid).toBe(true);
      const missing = validateWidget({ kind, type });
      expect(missing.valid).toBe(false);
      expect(missing.errors.map((error) => error.keyword)).toEqual(['required']);
    }
    for (const kind of ['action', 'display']) {
      expect(validateWidget({ kind, type: `acme-${kind}` }).valid).toBe(true);
    }
    for (const kind of ['input', 'action', 'display', 'layout']) {
      const fields = required[kind as keyof typeof required] ?? {};
      const widget = { kind, type: `acme-${kind}`, ...fields, props: { anything: [1, 'a'] } };
      expect(validateWidget(widget)).toMatchObject({ valid: true, warnings: [] });
    }

    const codes = u.section.codes();
    expect(codes).toEqual(
      expect.arrayContaining([
        warningsKey,
        loadersKey,
        'acme-mapPicker',
        'datepicker',
        'mapPicker',
        'date-picker',
        'path',
        'children',
        'props',
      ]),
    );
  },
);
