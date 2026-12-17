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
} from 'ag-charts-community';

ModuleRegistry.registerModules([AllCommunityModule]);

/** How opaque the fill under an area chart's line is. */
const AREA_OPACITY = 0.25;

/** The AG Charts options of a chart, at the size of its box. */
function toOptions(
  element: HTMLElement,
  spec: ChartSpec,
  context: ChartContext,
  size: { width: number; height: number },
): AgCartesianChartOptions {
  const { colors, text, grid, fontFamily, fontSize } = context.theme;
  const rtl = context.dir === 'rtl';
  const numbers = new Intl.NumberFormat(context.locale);
  const rowIndex = new Map(spec.rows.map((row, index) => [row, index]));

  return {
    container: element,
    // The element watches the box and calls resize(): with a size, AG Charts doesn't watch it.
    width: size.width,
    height: size.height,
    // Each row is a plain object: AG Charts reads it, never changes it.
    data: spec.rows as AgCartesianChartOptions['data'],
    series: spec.series.map((series) => ({
      type: spec.chartType,
      xKey: spec.x,
      yKey: series.key,
      yName: series.name,
      // Translucent, so an area in front leaves the ones behind it in view.
      ...(spec.chartType === 'area' ? { fillOpacity: AREA_OPACITY } : {}),
    })),
    axes: {
      // In a right-to-left page the categories run from the right, and the values axis is there.
      x: { type: 'category', position: 'bottom', reverse: rtl },
      y: { type: 'number', position: rtl ? 'right' : 'left' },
    },
    // The axis labels and the tooltips.
    formatter: {
      y: (params) =>
        params.type === 'number' && typeof params.value === 'number'
          ? numbers.format(params.value)
          : undefined,
    },
    legend: { enabled: spec.series.length > 1 },
    background: { visible: false },
    // The page loads the stylesheet: see the comment at the top.
    injectStyles: false,
    theme: {
      baseTheme: 'ag-default',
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
      seriesNodeClick: (event) => {
        const key = typeof event.yKey === 'string' ? event.yKey : undefined;
        const row = rowIndex.get(event.datum as ChartSpec['rows'][number]);
        if (key === undefined || row === undefined) return;
        context.onSelect({ row, seriesKey: key, value: spec.rows[row]?.[key] });
      },
    },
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
