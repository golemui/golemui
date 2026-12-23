// ─── Charts ───
//
// `gui-chart` draws no chart itself. The host gives it a `ChartRenderer`, a small object in the
// host's own code that drives the charts library the host chose. These types are the whole
// contract between the element and that object.

import type { RowPickDetail } from '../utils/events.js';

/** The kinds of chart `gui-chart` can show. */
export type ChartType = 'bar' | 'line' | 'area' | 'pie';

/** A value of a row: what a cell of a table would show. */
export type ChartCell = string | number | boolean | null;

/** A row of the data: one category, and a value for each series. */
export type ChartRow = Readonly<Record<string, ChartCell>>;

/** A series of the chart: the key of its values in each row, and its name in the legend. */
export type ChartSeries = {
  /** The key of each row that holds this series' value. */
  readonly key: string;
  /** The name of the series, shown in the legend and the tooltip. Already translated. */
  readonly name: string;
};

/**
 * What the element gives a renderer: the chart's data, already resolved. It is the same for every
 * charts library: a renderer turns it into its library's options.
 *
 * The element owns the objects: read them, never change them.
 */
export type ChartSpec = {
  /**
   * `bar` draws a bar per series and category, `line` a line per series, `area` a filled line.
   * `pie` draws a slice per row, sized by its value in the first series: a value that is not a
   * positive number, such as `null`, text, `0` or a negative number, draws no slice.
   */
  chartType: ChartType;
  /** The data, one row per category, in the order they show. Never empty: the element mounts no renderer without rows. */
  rows: readonly ChartRow[];
  /**
   * The key of each row that holds its category: the labels of the category axis, or of the
   * slices of a pie.
   */
  x: string;
  /**
   * The series, at least one, in the order they show. Show a legend when there are two or more.
   * A pie draws the first series only, and always shows its legend, with an item for each slice:
   * it has no axis to name them.
   */
  series: readonly ChartSeries[];
};

/** What a renderer needs besides the data: the page's look and language, and a way to report a pick. */
export type ChartContext = {
  /**
   * Colors and font read from the GolemUI tokens, so the chart matches the theme. The element reads
   * them again before every `update()`.
   */
  theme: {
    /**
     * The colors of the series, or of the slices of a pie, in order, as CSS colors: up to twelve.
     * Use the first for the first series or slice, and so on, and start again after the last.
     */
    colors: string[];
    /** The color of the text: axis labels, the legend. */
    text: string;
    /** The color of the grid lines and the axes. */
    grid: string;
    /** The CSS font family of the text. */
    fontFamily: string;
    /** The font size of the text, in pixels. */
    fontSize: number;
  };
  /** BCP 47 tag, such as `en-US`, to format numbers with `Intl.NumberFormat`. */
  locale: string;
  /**
   * The direction of the page around the chart. In `rtl`, the category axis runs right to left,
   * and the legend of a pie is mirrored.
   */
  dir: 'ltr' | 'rtl';
  /**
   * Call it when the user picks a point, a bar, a segment or a slice, with the position of its row
   * and the key of its series. The element adds the row and fires `gui-select`, see
   * `ChartSelectDetail`. A position with no row fires nothing.
   */
  onSelect(pick: ChartPick): void;
};

/** The point the user picked, as a renderer reports it to `ChartContext.onSelect()`. */
export type ChartPick = {
  /** The position of the picked row in `spec.rows`, from 0. */
  index: number;
  /** The `key` of the picked series. A slice of a pie gives the key of the first series. */
  key: string;
};

/**
 * The detail of `gui-select`: the row of the point the user picked, its position in `rows` and the
 * `key` of its series. The picked value is `row[key]`.
 */
export type ChartSelectDetail = RowPickDetail & { key: string };

/** A mounted chart, which `ChartRenderer.mount()` returns. The element calls it, never the host. */
export type ChartHandle = {
  /**
   * Draws the chart again with new data or a new context. The element calls it when the chart type,
   * the rows, `x`, the series or the locale change. Keep the chart, and change its options.
   */
  update(spec: ChartSpec, context: ChartContext): void;
  /**
   * Gives the chart the size of its box, in CSS pixels. The element watches the box and calls it
   * whenever the box changes size, so turn off the library's own resize handling where it can.
   *
   * Optional: a library that follows its container alone leaves it out.
   */
  resize?(width: number, height: number): void;
  /**
   * Removes the chart: stop the library and remove every node `mount()` added to the element. The
   * element calls it when it leaves the page, when its data empties, and before it mounts another
   * renderer. It may call `mount()` again on the same element later.
   */
  destroy(): void;
};

/**
 * Draws a `gui-chart` with a charts library: the host writes it, and gives it to the element
 * through `dependencies.charts`.
 *
 * `mount()` gets an empty element, sized by CSS to the chart's box: draw the chart inside it, at
 * its size (`element.clientWidth` and `element.clientHeight`). A renderer that throws is caught:
 * the element shows that the chart failed and logs the error.
 *
 * Keep the object stable (module level): a new renderer destroys the chart and mounts it again.
 *
 * @example
 * const charts: ChartRenderer = {
 *   mount(element, spec, context) {
 *     const chart = createMyChart(element, toOptions(spec, context));
 *     return {
 *       update: (next, nextContext) => chart.setOptions(toOptions(next, nextContext)),
 *       resize: (width, height) => chart.setSize(width, height),
 *       destroy: () => chart.remove(),
 *     };
 *   },
 * };
 */
export type ChartRenderer = {
  mount(element: HTMLElement, spec: ChartSpec, context: ChartContext): ChartHandle;
};

/**
 * What `dependencies.charts` takes: a renderer, or a function that loads one, so the host loads its
 * charts library only when a chart shows. The element calls the loader once, on the client.
 */
export type ChartRendererSource = ChartRenderer | (() => Promise<ChartRenderer>);
