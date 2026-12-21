// Only the entry point this page uses, as an app imports it, and the two demo renderers.
import '@golemui/gui-components/chart';
import type { ChartRenderer, ChartRow, ChartType, GuiChart } from '@golemui/gui-components';
import { agChartsRenderer } from '@golemui/chart-renderers/ag-charts';
// The AG Charts renderer adds no <style> element, which the page's strict policy would block.
import 'ag-charts-community/css/ag-charts-community.css';
import { chartJsRenderer } from '@golemui/chart-renderers/chartjs';
import '../shell';

type Definition = {
  chartType: ChartType;
  caption: string;
  ratio: GuiChart['ratio'];
  x: string;
  series: { key: string; name: string }[];
  rows: () => ChartRow[];
};

const random = (min: number, max: number) => Math.round(min + Math.random() * (max - min));
const months = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

const definitions: Record<string, Definition> = {
  revenue: {
    chartType: 'bar',
    caption: 'Revenue by quarter, in thousands',
    ratio: '16/9',
    x: 'quarter',
    series: [
      { key: 'y2025', name: '2025' },
      { key: 'y2026', name: '2026' },
    ],
    rows: () =>
      ['Q1', 'Q2', 'Q3', 'Q4'].map((quarter) => ({
        quarter,
        y2025: random(10, 30),
        y2026: random(12, 34),
      })),
  },
  signups: {
    chartType: 'line',
    caption: 'Sign-ups by month',
    ratio: '1/1',
    x: 'month',
    series: [{ key: 'signups', name: 'Sign-ups' }],
    rows: () => months.map((month) => ({ month, signups: random(80, 240) })),
  },
  visits: {
    chartType: 'area',
    caption: 'Visits by channel',
    ratio: '21/9',
    x: 'week',
    series: [
      { key: 'search', name: 'Search' },
      { key: 'social', name: 'Social' },
      { key: 'direct', name: 'Direct' },
    ],
    rows: () =>
      Array.from({ length: 10 }, (_, week) => ({
        week: `W${week + 1}`,
        search: random(40_000, 90_000),
        social: random(10_000, 50_000),
        direct: random(5_000, 30_000),
      })),
  },
  channels: {
    chartType: 'pie',
    caption: 'Sales by channel',
    ratio: '4/3',
    x: 'channel',
    series: [{ key: 'sales', name: 'Sales' }],
    // Fax sells nothing: a zero draws no slice.
    rows: () => [
      { channel: 'Web', sales: random(40, 60) },
      { channel: 'Shops', sales: random(20, 40) },
      { channel: 'Phone', sales: random(10, 20) },
      { channel: 'Fax', sales: 0 },
    ],
  },
  regions: {
    chartType: 'pie',
    caption: 'Customers by region',
    ratio: '1/1',
    x: 'region',
    series: [{ key: 'customers', name: 'Customers' }],
    rows: () =>
      [
        'North',
        'South',
        'East',
        'West',
        'Centre',
        'Islands',
        'Coast',
        'Valley',
        'Hills',
        'Lakes',
        'Plains',
        'Forest',
      ].map((region) => ({ region, customers: random(100, 900) })),
  },
};

const renderers: [string, ChartRenderer][] = [
  ['Chart.js', chartJsRenderer],
  ['AG Charts', agChartsRenderer],
];

const typeSelect = document.getElementById('chart-type') as HTMLSelectElement;
const localeSelect = document.getElementById('locale') as HTMLSelectElement;

/** A chart in a resizable box, with the name of the renderer that draws it above. */
function chartBox(title: string, props: Partial<GuiChart>): HTMLElement {
  const box = document.createElement('div');
  box.className = 'pg-resizable';
  const heading = document.createElement('h3');
  heading.textContent = title;
  const chart = document.createElement('gui-chart');
  Object.assign(chart, { localeId: localeSelect.value }, props);
  box.append(heading, chart);
  return box;
}

const charts: { chart: GuiChart; definition: Definition }[] = [];

for (const container of document.querySelectorAll<HTMLElement>('[data-definition]')) {
  const definition = definitions[container.dataset.definition ?? ''];
  if (!definition) continue;
  const rows = definition.rows();
  for (const [name, renderer] of renderers) {
    const { rows: _rows, ...props } = definition;
    const box = chartBox(name, { ...props, rows, dependencies: { charts: renderer } });
    charts.push({ chart: box.querySelector('gui-chart') as GuiChart, definition });
    container.append(box);
  }
}

typeSelect.addEventListener('change', () => {
  for (const { chart, definition } of charts) {
    chart.chartType = (typeSelect.value as ChartType) || definition.chartType;
  }
});

localeSelect.addEventListener('change', () => {
  for (const { chart } of charts) chart.localeId = localeSelect.value;
});

// The same rows to both renderers of a definition, so the two charts can be compared.
document.getElementById('shuffle')?.addEventListener('click', () => {
  const rows = new Map<Definition, ChartRow[]>();
  for (const { chart, definition } of charts) {
    if (!rows.has(definition)) rows.set(definition, definition.rows());
    chart.rows = rows.get(definition);
  }
});

// A DOM move: each chart is destroyed when it leaves, and mounted again when it comes back.
document.getElementById('remount')?.addEventListener('click', () => {
  for (const container of document.querySelectorAll<HTMLElement>('[data-definition]')) {
    container.append(...[...container.children].reverse());
  }
});

// ─── States ───

const throwing: ChartRenderer = {
  mount() {
    throw new Error('This renderer always throws.');
  },
};

// A loader, as a host writes one to import its charts library only when a chart shows. Here it
// only waits: the page already has the renderer.
const late = () =>
  new Promise<ChartRenderer>((resolve) => setTimeout(() => resolve(chartJsRenderer), 2000));

const { rows: revenueRows, ...revenue } = definitions['revenue'] as Definition;
document.getElementById('states')?.append(
  chartBox('No renderer', { ...revenue, rows: revenueRows(), dependencies: {} }),
  chartBox('No rows', { ...revenue, rows: [], dependencies: { charts: chartJsRenderer } }),
  chartBox('A renderer that throws', {
    ...revenue,
    rows: revenueRows(),
    dependencies: { charts: throwing },
  }),
  chartBox('A renderer loaded later', {
    ...revenue,
    rows: revenueRows(),
    dependencies: { charts: late },
  }),
);
