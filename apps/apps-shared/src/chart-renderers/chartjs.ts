/**
 * A `gui-chart` renderer that draws with Chart.js.
 *
 * An example, not a supported integration: GolemUI ships no renderer. Copy this file into your
 * app, and change it to fit your charts. It needs `chart.js` 4.
 *
 * ```ts
 * import { chartJsRenderer } from './chartjs';
 *
 * const config = { formDef, dependencies: { charts: chartJsRenderer } };
 * ```
 */
import type { ChartContext, ChartHandle, ChartRenderer, ChartSpec } from '@golemui/gui-components';
import { Chart, registerables, type ChartConfiguration } from 'chart.js';
import { color } from 'chart.js/helpers';

Chart.register(...registerables);

/** How opaque the fill under an area chart's line is. */
const AREA_ALPHA = 0.25;

/** A number for Chart.js: a cell that is not a number draws nothing at that point. */
const toNumber = (cell: unknown): number | null => {
  const value = typeof cell === 'string' && cell.trim() !== '' ? Number(cell) : cell;
  return typeof value === 'number' && Number.isFinite(value) ? value : null;
};

/** The slices of a pie: the rows whose value in the first series is a positive number. */
function toSlices(spec: ChartSpec): { row: number; label: string; value: number }[] {
  const key = spec.series[0]?.key ?? '';
  return spec.rows.flatMap((row, index) => {
    const value = row[key];
    return typeof value === 'number' && Number.isFinite(value) && value > 0
      ? [{ row: index, label: String(row[spec.x] ?? ''), value }]
      : [];
  });
}

/** The Chart.js config of a chart. */
function toConfig(
  spec: ChartSpec,
  context: ChartContext,
): ChartConfiguration<'bar' | 'line'> | ChartConfiguration<'pie'> {
  return spec.chartType === 'pie' ? toPieConfig(spec, context) : toCartesianConfig(spec, context);
}

/** A pie: a slice for each row, with a color each, its legend, and no axes. */
function toPieConfig(spec: ChartSpec, context: ChartContext): ChartConfiguration<'pie'> {
  const { colors, text, grid, fontFamily, fontSize } = context.theme;
  const rtl = context.dir === 'rtl';
  const font = { family: fontFamily, size: fontSize };
  const numbers = new Intl.NumberFormat(context.locale);
  const slices = toSlices(spec);

  return {
    type: 'pie',
    data: {
      labels: slices.map((slice) => slice.label),
      datasets: [
        {
          label: spec.series[0]?.name,
          data: slices.map((slice) => slice.value),
          // The color of the row, so a slice keeps its color when one before it draws nothing.
          backgroundColor: slices.map((slice) => colors[slice.row % colors.length] ?? text),
          // A thin line of the grid's color between the slices, in a light or a dark page.
          borderColor: grid,
          borderWidth: 1,
        },
      ],
    },
    options: {
      responsive: false,
      maintainAspectRatio: false,
      locale: context.locale,
      color: text,
      font,
      plugins: {
        // A pie has no axis to name its slices: its legend always shows.
        legend: { display: true, rtl, labels: { color: text, font } },
        tooltip: {
          rtl,
          titleFont: font,
          bodyFont: font,
          callbacks: {
            label: (item) => `${item.dataset.label ?? ''}: ${numbers.format(item.parsed)}`,
          },
        },
      },
    },
  };
}

/** A bar, line or area chart: `area` is a line filled down to zero. */
function toCartesianConfig(
  spec: ChartSpec,
  context: ChartContext,
): ChartConfiguration<'bar' | 'line'> {
  const { colors, text, grid, fontFamily, fontSize } = context.theme;
  const rtl = context.dir === 'rtl';
  const font = { family: fontFamily, size: fontSize };
  const numbers = new Intl.NumberFormat(context.locale);
  const ticks = { color: text, font };

  return {
    type: spec.chartType === 'bar' ? 'bar' : 'line',
    data: {
      labels: spec.rows.map((row) => String(row[spec.x] ?? '')),
      datasets: spec.series.map((series, index) => {
        const seriesColor = colors[index % colors.length] ?? text;
        return {
          label: series.name,
          data: spec.rows.map((row) => toNumber(row[series.key])),
          borderColor: seriesColor,
          backgroundColor:
            spec.chartType === 'area'
              ? color(seriesColor).alpha(AREA_ALPHA).rgbString()
              : seriesColor,
          fill: spec.chartType === 'area' ? 'origin' : false,
        };
      }),
    },
    options: {
      // The element watches the box and calls resize(): Chart.js must not watch it too.
      responsive: false,
      maintainAspectRatio: false,
      locale: context.locale,
      color: text,
      font,
      interaction: { mode: 'nearest', intersect: spec.chartType === 'bar' },
      scales: {
        // In a right-to-left page the categories run from the right, and the values axis is there.
        x: { reverse: rtl, ticks, grid: { color: grid }, border: { color: grid } },
        y: {
          position: rtl ? 'right' : 'left',
          beginAtZero: true,
          ticks: { ...ticks, callback: (value) => numbers.format(Number(value)) },
          grid: { color: grid },
          border: { color: grid },
        },
      },
      plugins: {
        legend: {
          display: spec.series.length > 1,
          rtl,
          labels: { color: text, font },
        },
        tooltip: {
          rtl,
          titleFont: font,
          bodyFont: font,
          callbacks: {
            label: (item) => `${item.dataset.label}: ${numbers.format(item.parsed.y ?? 0)}`,
          },
        },
      },
    },
  };
}

/** The row and the series of the point, bar or slice under the pointer. */
function pick(event: unknown, chart: Chart, spec: ChartSpec) {
  // One point, the nearest, even on a line where the pointer is not on it. A pie and a bar need
  // the pointer on them.
  const [picked] = chart.getElementsAtEventForMode(
    event as Event,
    'nearest',
    { intersect: spec.chartType === 'bar' || spec.chartType === 'pie' },
    true,
  );
  if (!picked) return undefined;
  if (spec.chartType === 'pie') {
    const slice = toSlices(spec)[picked.index];
    const series = spec.series[0];
    return slice && series ? { row: slice.row, series } : undefined;
  }
  const series = spec.series[picked.datasetIndex];
  return series ? { row: picked.index, series } : undefined;
}

export const chartJsRenderer: ChartRenderer = {
  mount(element, spec, context): ChartHandle {
    const canvas = document.createElement('canvas');
    // Through the CSSOM, which a strict CSP allows: no gap under an inline canvas.
    canvas.style.display = 'block';
    element.append(canvas);

    let current = { spec, context };
    const create = () => {
      const config = toConfig(current.spec, current.context);
      const created = new Chart(canvas, {
        ...config,
        options: {
          ...config.options,
          onClick: (event, _elements, chart) => {
            const picked = pick(event, chart, current.spec);
            if (!picked) return;
            current.context.onSelect({
              row: picked.row,
              seriesKey: picked.series.key,
              value: current.spec.rows[picked.row]?.[picked.series.key],
            });
          },
        },
      } as ChartConfiguration);
      created.resize(element.clientWidth, element.clientHeight);
      return created;
    };
    let chart = create();

    return {
      update(nextSpec, nextContext) {
        const wasPie = current.spec.chartType === 'pie';
        current = { spec: nextSpec, context: nextContext };
        // The scales of a bar or a line chart do not apply to a pie: a new chart, at the same size.
        if (wasPie !== (nextSpec.chartType === 'pie')) {
          const { width, height } = chart;
          chart.destroy();
          chart = create();
          chart.resize(width, height);
          return;
        }
        const next = toConfig(nextSpec, nextContext);
        // Chart.js changes the type of a chart in place, but its types only read it.
        (chart.config as { type: string }).type = next.type;
        chart.data = next.data as Chart['data'];
        chart.options = { ...next.options, onClick: chart.options.onClick } as Chart['options'];
        chart.update();
      },
      resize(width, height) {
        // Chart.js holds a resize while an animation runs, until its next draw. A chart that
        // mounted in a hidden box, at 0×0, never draws again, so stop the animation first.
        chart.stop();
        chart.resize(width, height);
      },
      destroy() {
        chart.destroy();
        canvas.remove();
      },
    };
  },
};
