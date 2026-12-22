/**
 * A `gui-chart` renderer that draws with AG Charts Community.
 *
 * An example, not a supported integration: GolemUI ships no renderer. Copy this file into your
 * app, and change it to fit your charts. It needs `ag-charts-community` 15.
 *
 * AG Charts adds a `<style>` element to the page, which a strict Content Security Policy blocks.
 * This renderer turns that off, so the page must load the AG Charts stylesheet itself, with its own
 * stylesheets: `import 'ag-charts-community/css/ag-charts-community.css'`. Without a strict policy,
 * remove `injectStyles: false` and the import.
 *
 * ```ts
 * import { agChartsRenderer } from './ag-charts';
 *
 * const config = { formDef, dependencies: { charts: agChartsRenderer } };
 * ```
 */
import type { ChartContext, ChartHandle, ChartRenderer, ChartSpec } from '@golemui/gui-components';
import {
  AgCharts,
  AllCommunityModule,
  ModuleRegistry,
  type AgCartesianChartOptions,
  type AgChartInstance,
  type AgStandaloneChartOptions,
} from 'ag-charts-community';

ModuleRegistry.registerModules([AllCommunityModule]);

/** How opaque the fill under an area chart's line is. */
const AREA_OPACITY = 0.25;

type Size = { width: number; height: number };
type Options = AgCartesianChartOptions | AgStandaloneChartOptions;

/**
 * The AG Charts options of a chart, at the size of its box. A pie is a standalone chart, the others
 * cartesian ones: given the other kind, `chart.update()` makes a new chart in the same container.
 */
function toOptions(
  element: HTMLElement,
  spec: ChartSpec,
  context: ChartContext,
  size: Size,
): Options {
  return spec.chartType === 'pie'
    ? toPieOptions(element, spec, context, size)
    : toCartesianOptions(element, spec, context, size);
}

/** What a chart of either kind shares: its box, its theme and its tooltips. */
function toBaseOptions(element: HTMLElement, spec: ChartSpec, context: ChartContext, size: Size) {
  const { colors, text, grid, fontFamily, fontSize } = context.theme;
  const numbers = new Intl.NumberFormat(context.locale);
  const rowIndex = new Map(spec.rows.map((row, index) => [row, index]));
  const format = (params: { type: string; value: unknown }) =>
    params.type === 'number' && typeof params.value === 'number'
      ? numbers.format(params.value)
      : undefined;

  return {
    container: element,
    // The element watches the box and calls resize(): with a size, AG Charts doesn't watch it.
    width: size.width,
    height: size.height,
    // The axis labels and the tooltips: `y` of a bar or a line, `angle` of a pie.
    formatter: { y: format, angle: format },
    background: { visible: false },
    // The page loads the stylesheet: see the comment at the top.
    injectStyles: false,
    theme: {
      baseTheme: 'ag-default' as const,
      palette: { fills: colors, strokes: colors },
      params: {
        fontFamily,
        fontSize,
        textColor: text,
        foregroundColor: text,
        gridLineColor: grid,
        chartBackgroundColor: 'transparent',
      },
    },
    listeners: {
      seriesNodeClick: (event: { yKey?: unknown; angleKey?: unknown; datum: unknown }) => {
        const picked = event.yKey ?? event.angleKey;
        const key = typeof picked === 'string' ? picked : undefined;
        const row = rowIndex.get(event.datum as ChartSpec['rows'][number]);
        if (key === undefined || row === undefined) return;
        context.onSelect({ row, seriesKey: key, value: spec.rows[row]?.[key] });
      },
    },
  };
}

/** A bar, line or area chart. */
function toCartesianOptions(
  element: HTMLElement,
  spec: ChartSpec,
  context: ChartContext,
  size: Size,
): AgCartesianChartOptions {
  const rtl = context.dir === 'rtl';
  // Never a pie here: `toOptions()` sends it to `toPieOptions()`.
  const type = spec.chartType === 'pie' ? 'bar' : spec.chartType;
  return {
    ...toBaseOptions(element, spec, context, size),
    // Each row is a plain object: AG Charts reads it, never changes it.
    data: spec.rows as AgCartesianChartOptions['data'],
    series: spec.series.map((series) => ({
      type,
      xKey: spec.x,
      yKey: series.key,
      yName: series.name,
      // Translucent, so an area in front leaves the ones behind it in view.
      ...(type === 'area' ? { fillOpacity: AREA_OPACITY } : {}),
    })),
    axes: {
      // In a right-to-left page the categories run from the right, and the values axis is there.
      x: { type: 'category', position: 'bottom', reverse: rtl },
      y: { type: 'number', position: rtl ? 'right' : 'left' },
    },
    legend: { enabled: spec.series.length > 1 },
  };
}

/** A pie: a slice for each row whose value is a positive number, its legend, and no axes. */
function toPieOptions(
  element: HTMLElement,
  spec: ChartSpec,
  context: ChartContext,
  size: Size,
): AgStandaloneChartOptions {
  const { colors, text, grid } = context.theme;
  const series = spec.series[0];
  const key = series?.key ?? '';
  // The color of each row, so a slice keeps its color when one before it draws nothing.
  const slices = spec.rows.flatMap((row, index) => {
    const value = row[key];
    return typeof value === 'number' && Number.isFinite(value) && value > 0
      ? [{ row, fill: colors[index % colors.length] ?? text }]
      : [];
  });
  return {
    ...toBaseOptions(element, spec, context, size),
    data: slices.map((slice) => slice.row) as AgStandaloneChartOptions['data'],
    series: [
      {
        type: 'pie',
        angleKey: key,
        angleName: series?.name,
        legendItemKey: spec.x,
        fills: slices.map((slice) => slice.fill),
        // A thin line of the grid's color between the slices, in a light or a dark page.
        strokes: [grid],
        strokeWidth: 1,
      },
    ],
    // A pie has no axis to name its slices: its legend always shows. AG Charts mirrors it in a
    // right-to-left page.
    legend: { enabled: true },
  };
}

export const agChartsRenderer: ChartRenderer = {
  mount(element, spec, context): ChartHandle {
    let size = { width: element.clientWidth, height: element.clientHeight };
    const chart: AgChartInstance = AgCharts.create(toOptions(element, spec, context, size));

    return {
      update(nextSpec, nextContext) {
        void chart.update(toOptions(element, nextSpec, nextContext, size));
      },
      resize(width, height) {
        size = { width, height };
        void chart.updateDelta({ width, height });
      },
      destroy: () => chart.destroy(),
    };
  },
};
