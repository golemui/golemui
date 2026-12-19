import { html, isServer, nothing, type PropertyValues } from 'lit';
import { property, state } from 'lit/decorators.js';
import { classMap } from 'lit/directives/class-map.js';
import { safeDefine } from '@golemui/lit-utils';
import type {
  ChartContext,
  ChartHandle,
  ChartRenderer,
  ChartRendererSource,
  ChartRow,
  ChartSelectDetail,
  ChartSeries,
  ChartSpec,
  ChartType,
} from '../chart/types.js';
import { GuiElement } from '../gui-element.js';
import { warnInDevelopment } from '../utils/dev.js';
import { dispatch, fires } from '../utils/events.js';
import { message } from '../utils/messages.js';

/** The proportions of a chart's box, width to height. */
export type GuiChartRatio = '1/1' | '4/3' | '3/2' | '16/9' | '21/9';

const CHART_TYPES: readonly ChartType[] = ['bar', 'line', 'area'];
const RATIOS: readonly GuiChartRatio[] = ['1/1', '4/3', '3/2', '16/9', '21/9'];
const DEFAULT_RATIO: GuiChartRatio = '16/9';
/** The series colors the theme gives: `--gui-chart-color-1` to `-6`. */
const PALETTE_SIZE = 6;

/** The props whose change draws the chart again. */
const DATA_PROPS = ['chartType', 'rows', 'x', 'series', 'localeId'] as const;

/** What the box shows instead of a chart, if anything. */
type ChartStatus = 'loading' | 'ready' | 'missing' | 'empty' | 'failed';

export const GuiChartEvents = {
  'gui-select': fires<CustomEvent<ChartSelectDetail>>(),
};

/**
 * A bar, line or area chart, drawn by the charts library the host chooses. The element owns the
 * box, the caption and the data; a `ChartRenderer` the host writes draws the chart inside the box.
 *
 * ```html
 * <gui-chart
 *   chart-type="bar"
 *   caption="Revenue by quarter"
 *   x="quarter"
 *   rows='[{"quarter":"Q1","y2025":12,"y2026":14},{"quarter":"Q2","y2025":18,"y2026":21}]'
 *   series='[{"key":"y2025","name":"2025"},{"key":"y2026","name":"2026"}]'
 * ></gui-chart>
 * ```
 *
 * Give it the renderer as `dependencies.charts`, or a function that loads one. The box takes the
 * width of its container and the height its `ratio` gives it; the chart fills the box. The
 * element watches the box and passes its size to the renderer.
 *
 * It renders, on the server too, a `<figure>` with an empty box and the caption, which names the
 * chart. The renderer runs on the client only, after the first render. The box shows a message
 * instead of a chart when there is no renderer, no rows, or the renderer throws.
 *
 * Colors come from `--gui-chart-color-1` to `--gui-chart-color-6` (by default the theme's primary,
 * amber, success, error, info and secondary text colors, each 3:1 against the page),
 * the text from `--gui-chart-text-color`, the grid from `--gui-chart-grid-color` and the size of
 * the text from `--gui-chart-font-size`. The element reads them when it mounts the chart and before
 * every update.
 *
 * @fires gui-select - The user picked a point of the chart: `{ row, seriesKey, value }`.
 * @cssprop --gui-chart-color-1 - The color of the first series. `-2` to `-6` color the next ones.
 * @cssprop --gui-chart-text-color - The color of the axis labels and the legend.
 * @cssprop --gui-chart-grid-color - The color of the grid lines.
 * @cssprop --gui-chart-font-size - The size of the chart's text.
 */
export class GuiChart extends GuiElement {
  /** The kind of chart: `bar`, `line` or `area`. */
  @property({ type: String, attribute: 'chart-type' }) chartType: ChartType | undefined = 'bar';
  /** The data: one object per category, with the category under `x` and each series' value. */
  @property({ type: Array }) rows: readonly ChartRow[] | undefined = undefined;
  /** The key of each row that holds its category. */
  @property({ type: String }) x: string | undefined = undefined;
  /** The series to draw: `{ key, name }`, where `key` names the value in each row. */
  @property({ type: Array }) series: readonly ChartSeries[] | undefined = undefined;
  /** The proportions of the box, width to height. Defaults to `16/9`. */
  @property({ type: String }) ratio: GuiChartRatio | undefined = DEFAULT_RATIO;
  /** The chart's name, shown below it. Screen readers read it as the figure's name. */
  @property({ type: String }) caption: string | undefined = undefined;
  /** BCP 47 locale the renderer formats numbers in, such as `en-US` or `es`. */
  @property({ type: String, attribute: 'locale-id' }) localeId = 'en';
  /** Gives the element the renderer that draws the chart, see `ChartRendererSource`. */
  @property({ type: Object }) dependencies: { charts?: ChartRendererSource } | undefined =
    undefined;
  /** Overrides the message the box shows when there is no renderer. */
  @property({ type: String, attribute: 'missing-renderer-message' }) missingRendererMessage:
    | string
    | undefined = undefined;

  /** The renderer, once the source resolves it. */
  @state() private renderer: ChartRenderer | undefined = undefined;
  /** Whether the renderer, or its loader, threw. Cleared by new data or a new renderer. */
  @state() private failed = false;

  /** The source the renderer came from, to tell a new one apart. */
  private source: ChartRendererSource | undefined = undefined;
  /** Counts the loads, so a loader that resolves after another source took its place is ignored. */
  private loads = 0;
  private handle: ChartHandle | undefined = undefined;
  private resizes: ResizeObserver | undefined = undefined;
  /** The last size the renderer got, so the same size is never passed twice. */
  private size = { width: 0, height: 0 };

  override createRenderRoot() {
    return this;
  }

  override connectedCallback() {
    super.connectedCallback();
    // Moved in the page: it was destroyed on disconnect, so it mounts again.
    if (this.hasUpdated) this.sync(true);
  }

  override disconnectedCallback() {
    super.disconnectedCallback();
    this.unmount();
  }

  /** The rows, or none when `rows` is not a list. */
  private get rowList(): readonly ChartRow[] {
    return Array.isArray(this.rows) ? this.rows : [];
  }

  /** The series, or none when `series` is not a list. */
  private get seriesList(): readonly ChartSeries[] {
    return Array.isArray(this.series) ? this.series : [];
  }

  /** Whether there is something to draw: rows, a category key and a series. */
  private get hasData(): boolean {
    return this.rowList.length > 0 && !!this.x && this.seriesList.length > 0;
  }

  private get status(): ChartStatus {
    if (!this.dependencies?.charts) return 'missing';
    if (!this.hasData) return 'empty';
    if (this.failed) return 'failed';
    return this.renderer ? 'ready' : 'loading';
  }

  override render() {
    const status = this.status;
    const ratio = RATIOS.includes(this.ratio as GuiChartRatio) ? this.ratio : DEFAULT_RATIO;
    const classes = classMap({
      'gui-chart': true,
      [`gui-chart--ratio-${ratio?.replace('/', '-')}`]: true,
      // A message hides what a failed renderer left in the box.
      'gui-chart--message': status === 'missing' || status === 'empty' || status === 'failed',
    });
    // The box has no binding: Lit never touches the nodes the renderer adds to it.
    return html`<figure id=${this.domId} class=${classes} data-cy=${`${this.uid}_chart`}>
      <div class="gui-chart__plot"></div>
      ${this.renderMessage(status)}
      ${this.caption ? html`<figcaption>${this.caption}</figcaption>` : nothing}
    </figure>`;
  }

  private renderMessage(status: ChartStatus) {
    const text =
      status === 'missing'
        ? message('missingChartRenderer', this.missingRendererMessage)
        : status === 'empty'
          ? message('chartEmpty')
          : status === 'failed'
            ? message('chartFailed')
            : undefined;
    if (text === undefined) return nothing;
    return html`<p class="gui-chart__message" data-cy=${`${this.uid}_chart-message`}>${text}</p>`;
  }

  protected override willUpdate(changed: PropertyValues<this>) {
    super.willUpdate(changed);
    if (changed.has('dependencies')) this.adopt(this.dependencies?.charts);
    // New data gets a new try with the same renderer.
    if (this.failed && this.renderer && DATA_PROPS.some((prop) => changed.has(prop))) {
      this.failed = false;
    }
  }

  protected override updated(changed: PropertyValues<this>) {
    super.updated(changed);
    this.warnAboutProps(changed);
    this.sync(DATA_PROPS.some((prop) => changed.has(prop)));
  }

  private warnAboutProps(changed: PropertyValues<this>) {
    // Checked once the host has passed its dependencies (a form always passes them). A framework
    // that hydrates server markup, such as Vue, sets them after the first update.
    if (
      changed.has('dependencies') &&
      this.dependencies !== undefined &&
      !this.dependencies.charts
    ) {
      warnInDevelopment(
        this,
        'has no renderer to draw its chart. Give it one through dependencies: { charts }.',
      );
    }
    if (!this.caption) {
      warnInDevelopment(this, 'has no caption, so the chart has no accessible name. Set one.');
    }
    if (this.chartType && !CHART_TYPES.includes(this.chartType)) {
      warnInDevelopment(
        this,
        `has the chart type ${JSON.stringify(this.chartType)}, which is not bar, line or area. It draws a bar chart.`,
      );
    }
  }

  /**
   * Takes a new renderer source: destroys the chart of the old one, and resolves the new one, at
   * once for a renderer, later for a loader. A loader runs on the client only.
   */
  private adopt(source: ChartRendererSource | undefined) {
    if (source === this.source) return;
    this.unmount();
    this.source = source;
    this.failed = false;
    const load = ++this.loads;
    if (typeof source !== 'function') {
      this.renderer = source;
      return;
    }
    this.renderer = undefined;
    if (isServer) return;
    Promise.resolve()
      .then(source)
      .then(
        (renderer) => {
          if (load === this.loads) this.renderer = renderer;
        },
        (error: unknown) => {
          if (load !== this.loads) return;
          console.error(`<${this.localName}> could not load its chart renderer.`, error);
          this.failed = true;
        },
      );
  }

  /**
   * Brings the chart in line with the props, after a render: mounts the renderer, updates it with
   * new data, or destroys the chart when there is nothing to draw.
   */
  private sync(dataChanged: boolean) {
    if (!this.isConnected) return;
    const renderer = this.renderer;
    if (!renderer || this.failed || !this.hasData) {
      this.unmount();
      return;
    }

    const plot = this.plot;
    if (!plot) return;
    if (!this.handle) {
      this.attempt(() => {
        this.handle = renderer.mount(plot, this.spec(), this.context());
        this.observe(plot);
      });
    } else if (dataChanged) {
      const handle = this.handle;
      this.attempt(() => handle.update(this.spec(), this.context()));
    }
  }

  /** Runs a call to the renderer; one that throws leaves the box with the failed message. */
  private attempt(call: () => void) {
    try {
      call();
    } catch (error) {
      console.error(`<${this.localName}> could not draw its chart.`, error);
      this.unmount();
      this.failed = true;
    }
  }

  /** Destroys the chart, if one is mounted, and stops watching its box. */
  private unmount() {
    this.resizes?.disconnect();
    this.resizes = undefined;
    const handle = this.handle;
    this.handle = undefined;
    this.size = { width: 0, height: 0 };
    if (!handle) return;
    try {
      handle.destroy();
    } catch (error) {
      console.error(`<${this.localName}> could not destroy its chart.`, error);
    }
  }

  /** Passes the box's size to the renderer whenever it changes. */
  private observe(plot: HTMLElement) {
    this.resizes = new ResizeObserver(([entry]) => {
      const handle = this.handle;
      if (!entry || !handle?.resize) return;
      const width = Math.floor(entry.contentRect.width);
      const height = Math.floor(entry.contentRect.height);
      // A hidden box has no size: the chart keeps the last one until it shows again.
      if (width === 0 || height === 0) return;
      if (width === this.size.width && height === this.size.height) return;
      this.size = { width, height };
      this.attempt(() => handle.resize?.(width, height));
    });
    this.resizes.observe(plot);
  }

  private get plot(): HTMLElement | null {
    return this.querySelector<HTMLElement>(':scope > .gui-chart > .gui-chart__plot');
  }

  private spec(): ChartSpec {
    const chartType = CHART_TYPES.includes(this.chartType as ChartType)
      ? (this.chartType as ChartType)
      : 'bar';
    return { chartType, rows: this.rowList, x: this.x ?? '', series: this.seriesList };
  }

  private context(): ChartContext {
    const style = getComputedStyle(this.plot ?? this);
    const read = (name: string) => style.getPropertyValue(name).trim();
    const colors: string[] = [];
    for (let index = 1; index <= PALETTE_SIZE; index++) {
      const color = read(`--_chart-color-${index}`);
      if (color) colors.push(color);
    }
    return {
      theme: {
        colors,
        text: read('--_chart-text') || style.color,
        grid: read('--_chart-grid') || style.color,
        fontFamily: style.fontFamily,
        fontSize: parseFloat(style.fontSize) || 12,
      },
      locale: this.localeId || 'en',
      dir: style.direction === 'rtl' ? 'rtl' : 'ltr',
      onSelect: (detail) => dispatch<ChartSelectDetail>(this, 'gui-select', detail),
    };
  }
}

declare global {
  interface HTMLElementTagNameMap {
    'gui-chart': GuiChart;
  }
}

safeDefine('gui-chart', GuiChart);
