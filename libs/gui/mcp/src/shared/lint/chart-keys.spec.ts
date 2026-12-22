import { describe, expect, it } from 'vitest';
import { lintChartKeys, lintPieSeries } from './chart-keys';

// Run: npx vitest run --config libs/gui/mcp/vite.config.ts src/shared/lint/chart-keys.spec.ts

const rows = [
  { quarter: 'Q1', y2025: 12, y2026: 14 },
  { quarter: 'Q2', y2025: 18 },
];

const chartWith = (props: Record<string, unknown>) => ({
  form: [
    {
      uid: 'revenue',
      kind: 'display',
      type: 'chart',
      props: {
        chartType: 'bar',
        caption: 'Revenue',
        rows,
        x: 'quarter',
        series: [{ key: 'y2025', name: '2025' }],
        ...props,
      },
    },
  ],
});

describe('lintChartKeys', () => {
  it('gives no finding when x and every series key are keys of the rows', () => {
    expect(
      lintChartKeys(
        chartWith({
          series: [
            { key: 'y2025', name: '2025' },
            { key: 'y2026', name: '2026' },
          ],
        }),
      ),
    ).toEqual([]);
  });

  it('accepts a key that only some rows have', () => {
    expect(lintChartKeys(chartWith({ series: [{ key: 'y2026', name: '2026' }] }))).toEqual([]);
  });

  it('reports an x that no row has', () => {
    const findings = lintChartKeys(chartWith({ x: 'month' }));

    expect(findings).toHaveLength(1);
    expect(findings[0].path).toBe('/form/0/props/x');
    expect(findings[0].message).toBe(
      'The chart "revenue" reads its categories from "month" in `x`, but no row of `rows` has that key, so the chart has no categories.',
    );
    expect(findings[0].suggestion).toBe(
      'Set `x` to a key of the rows ("quarter", "y2025", "y2026"), or add "month" to the rows.',
    );
  });

  it('reports each series key that no row has, at its index', () => {
    const findings = lintChartKeys(
      chartWith({
        series: [
          { key: 'y2025', name: '2025' },
          { key: 'y2024', name: '2024' },
          { key: 'total', name: 'Total' },
        ],
      }),
    );

    expect(findings.map((finding) => finding.path)).toEqual([
      '/form/0/props/series/1/key',
      '/form/0/props/series/2/key',
    ]);
    expect(findings[0].message).toBe(
      'The chart "revenue" draws the series "y2024" in `series`, but no row of `rows` has that key, so the series draws nothing.',
    );
  });

  it('skips a chart with no rows, and one with rows from the data', () => {
    expect(lintChartKeys(chartWith({ rows: [], x: 'month' }))).toEqual([]);
    expect(lintChartKeys(chartWith({ rows: '{{ $form.sales }}', x: 'month' }))).toEqual([]);
  });

  it('checks each state with its own rows, x and series', () => {
    const findings = lintChartKeys(
      chartWith({
        'rows.monthly': [{ month: 'Jan', y2025: 4 }],
        'x.monthly': 'month',
        'series.compact': [{ key: 'y2027', name: '2027' }],
      }),
    );

    expect(findings).toHaveLength(1);
    expect(findings[0].path).toBe('/form/0/props/series.compact/0/key');
    expect(findings[0].message).toContain('in the state "compact"');
  });

  it('reports a state whose rows lack the x that the props as written give', () => {
    const findings = lintChartKeys(chartWith({ 'rows.monthly': [{ month: 'Jan', y2025: 4 }] }));

    expect(findings).toHaveLength(1);
    expect(findings[0].path).toBe('/form/0/props/x');
    expect(findings[0].message).toBe(
      'The chart "revenue" reads its categories from "quarter" in `x` in the state "monthly", but no row of `rows.monthly` has that key, so the chart has no categories.',
    );
  });

  it('finds a chart at any depth', () => {
    const findings = lintChartKeys({
      form: [
        {
          kind: 'layout',
          type: 'grid',
          children: [chartWith({ x: 'month' }).form[0]],
        },
      ],
    });

    expect(findings.map((finding) => finding.path)).toEqual(['/form/0/children/0/props/x']);
  });
});

describe('lintPieSeries', () => {
  const twoSeries = [
    { key: 'y2025', name: '2025' },
    { key: 'y2026', name: '2026' },
  ];

  it('gives no finding for a pie with one series, or a bar chart with two', () => {
    expect(lintPieSeries(chartWith({ chartType: 'pie' }))).toEqual([]);
    expect(lintPieSeries(chartWith({ series: twoSeries }))).toEqual([]);
  });

  it('reports a pie with more than one series, at its series', () => {
    const findings = lintPieSeries(chartWith({ chartType: 'pie', series: twoSeries }));

    expect(findings).toEqual([
      {
        path: '/form/0/props/series',
        message:
          'The chart "revenue" is a pie with 2 series in `series`, but a pie draws the first series only, "y2025": the others are not in the chart.',
        suggestion: 'Keep one series in `series`, or use a `bar` chart to compare the series.',
      },
    ]);
  });

  it('checks each state with its own chart type and series', () => {
    const findings = lintPieSeries(
      chartWith({ 'chartType.shares': 'pie', 'series.compact': twoSeries }),
    );
    expect(findings).toEqual([]);

    const inState = lintPieSeries(chartWith({ 'chartType.shares': 'pie', series: twoSeries }));
    expect(inState).toHaveLength(1);
    expect(inState[0].path).toBe('/form/0/props/series');
    expect(inState[0].message).toContain('in the state "shares"');
  });

  it('skips a chart type or series from the data', () => {
    expect(lintPieSeries(chartWith({ chartType: '{{ $form.kind }}', series: twoSeries }))).toEqual(
      [],
    );
    expect(lintPieSeries(chartWith({ chartType: 'pie', series: '{{ $form.series }}' }))).toEqual(
      [],
    );
  });
});
