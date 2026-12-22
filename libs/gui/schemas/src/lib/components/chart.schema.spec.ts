import { describe, it, expect, beforeEach } from 'vitest';
import Ajv2020 from 'ajv/dist/2020';
import {
  type GetSchema,
  registerGolemSchemas,
  specValidationErrorsLogger,
} from '../schema.spec.utils';
import { golemForm } from '@golemui/gui-shared/internals';

const SCHEMA_ID_UNDER_TEST = 'https://golemui.com/schemas/gui/components/chart.schema.json';

const rows = [
  { quarter: 'Q1', y2025: 12, y2026: 14 },
  { quarter: 'Q2', y2025: 18, y2026: null },
];

describe('Chart schema validation', () => {
  let validate: GetSchema;

  beforeEach(() => {
    const ajv = new Ajv2020({ allErrors: true, strict: false, verbose: true });
    registerGolemSchemas(ajv);
    validate = ajv.getSchema(SCHEMA_ID_UNDER_TEST) as GetSchema;
    if (!validate) throw new Error(`Schema ${SCHEMA_ID_UNDER_TEST} was not found in the registry.`);
  });

  const expectValid = (widget: unknown) => {
    const isValid = validate(widget);
    if (!isValid) specValidationErrorsLogger(validate, widget);
    expect(isValid).toBe(true);
  };

  const expectError = (widget: unknown, error: Record<string, unknown>) => {
    expect(validate(widget)).toBe(false);
    expect(validate.errors).toEqual(expect.arrayContaining([expect.objectContaining(error)]));
  };

  describe('Valid configurations', () => {
    it('validates a minimal chart of each type, and one with no rows', () => {
      for (const chartType of ['bar', 'line', 'area', 'pie'] as const) {
        for (const each of [rows, []]) {
          const formDef = golemForm().create({
            form: [
              {
                kind: 'display',
                type: 'chart',
                props: {
                  chartType,
                  caption: 'Revenue',
                  rows: each,
                  x: 'quarter',
                  series: [{ key: 'y2025', name: '2025' }],
                },
              },
            ],
          });
          expectValid(formDef.form.children[0]);
        }
      }
    });

    it('validates every prop, translation keys, rows from the data, a click handler and state overrides', () => {
      const formDef = golemForm().create({
        states: { compact: '$form.compact === true' },
        form: [
          {
            uid: 'revenue',
            kind: 'display',
            type: 'chart',
            on: { click: 'pickQuarter', 'click.compact': 'pickCompact' },
            props: {
              chartType: 'line',
              caption: { key: 'revenue.caption', default: 'Revenue by quarter' },
              rows: '{{ $form.sales }}',
              x: 'quarter',
              series: [
                { key: 'y2025', name: { key: 'revenue.y2025', default: '2025' } },
                { key: 'y2026', name: '2026' },
              ],
              ratio: '21/9',
              'chartType.compact': 'bar',
              'ratio.compact': '1/1',
              'series.compact': [{ key: 'y2026', name: '2026' }],
            },
          },
        ],
      });
      expectValid(formDef.form.children[0]);
    });
  });

  describe('Invalid configurations', () => {
    it('rejects a chart without a caption, and one without series', () => {
      const formDef = golemForm().create({
        form: [
          // @ts-expect-error Expected, "props.caption" is missing.
          {
            kind: 'display',
            type: 'chart',
            props: { chartType: 'bar', rows, x: 'quarter', series: [] },
          },
        ],
      });
      expectError(formDef.form.children[0], {
        keyword: 'required',
        params: { missingProperty: 'caption' },
      });
      expectError(formDef.form.children[0], {
        keyword: 'minItems',
        instancePath: '/props/series',
      });
    });

    it('rejects an unknown chart type and ratio, and a series without a name', () => {
      const formDef = golemForm().create({
        form: [
          {
            kind: 'display',
            type: 'chart',
            props: {
              // @ts-expect-error Expected, there is no donut chart.
              chartType: 'donut',
              caption: 'Revenue',
              rows,
              x: 'quarter',
              // @ts-expect-error Expected, a series needs a name.
              series: [{ key: 'y2025' }],
              // @ts-expect-error Expected, the ratios are Image's.
              ratio: '2/1',
            },
          },
        ],
      });
      expectError(formDef.form.children[0], {
        keyword: 'enum',
        instancePath: '/props/chartType',
      });
      expectError(formDef.form.children[0], {
        keyword: 'enum',
        instancePath: '/props/ratio',
      });
      expectError(formDef.form.children[0], {
        keyword: 'required',
        params: { missingProperty: 'name' },
      });
    });

    it('rejects library options and a value that is an object', () => {
      const formDef = golemForm().create({
        form: [
          {
            kind: 'display',
            type: 'chart',
            props: {
              chartType: 'bar',
              caption: 'Revenue',
              // @ts-expect-error Expected, a value is a string, a number, a boolean or null.
              rows: [{ quarter: 'Q1', y2025: { amount: 12 } }],
              x: 'quarter',
              series: [{ key: 'y2025', name: '2025' }],
              // The definition holds no library options. The types report the error above only.
              options: { plugins: { legend: false } },
            },
          },
        ],
      });
      expectError(formDef.form.children[0], {
        keyword: 'type',
        instancePath: '/props/rows/0/y2025',
      });
      expectError(formDef.form.children[0], {
        keyword: 'additionalProperties',
        params: { additionalProperty: 'options' },
      });
    });
  });
});
