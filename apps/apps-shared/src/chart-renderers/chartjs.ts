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

/** The Chart.js config of a chart: `area` is a line filled down to zero. */
function toConfig(spec: ChartSpec, context: ChartContext): ChartConfiguration<'bar' | 'line'> {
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

export const chartJsRenderer: ChartRenderer = {
  mount(element, spec, context): ChartHandle {
    const canvas = document.createElement('canvas');
    // Through the CSSOM, which a strict CSP allows: no gap under an inline canvas.
    canvas.style.display = 'block';
    element.append(canvas);

    let current = { spec, context };
    const config = toConfig(spec, context);
    const chart = new Chart(canvas, {
      ...config,
      options: {
        ...config.options,
        onClick: (event, _elements, chart) => {
          // One point, the nearest, even on a line where the pointer is not on it.
          const [picked] = chart.getElementsAtEventForMode(
            event as unknown as Event,
            'nearest',
            { intersect: current.spec.chartType === 'bar' },
            true,
          );
          const series = picked && current.spec.series[picked.datasetIndex];
          if (!picked || !series) return;
          current.context.onSelect({
            row: picked.index,
            seriesKey: series.key,
            value: current.spec.rows[picked.index]?.[series.key],
          });
        },
      },
    });
    chart.resize(element.clientWidth, element.clientHeight);

    return {
      update(nextSpec, nextContext) {
        current = { spec: nextSpec, context: nextContext };
        const next = toConfig(nextSpec, nextContext);
        // Chart.js changes the type of a chart in place, but its types only read it.
        (chart.config as { type: string }).type = next.type;
        chart.data = next.data;
        chart.options = { ...next.options, onClick: chart.options.onClick };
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
