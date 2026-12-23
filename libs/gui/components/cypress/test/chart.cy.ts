import { html } from 'lit';
import type { ChartContext, ChartRenderer, ChartRow, ChartSpec } from '../../src/lib/chart/types';
import type { GuiChart } from '../../src/lib/components/chart';
import { configureMessages } from '../../src/lib/utils/messages';

// The element draws no chart: a renderer does. This fake one records what the element asks of it,
// and draws a node of its own, so the spec can tell what a renderer leaves in the box. No charts
// library is involved: a new version of one can't break these tests.

type Call =
  | { name: 'mount'; element: HTMLElement; spec: ChartSpec; context: ChartContext }
  | { name: 'update'; spec: ChartSpec; context: ChartContext }
  | { name: 'resize'; width: number; height: number }
  | { name: 'destroy' };

function fakeRenderer() {
  const calls: Call[] = [];
  const renderer: ChartRenderer = {
    mount(element, spec, context) {
      calls.push({ name: 'mount', element, spec, context });
      const drawn = document.createElement('div');
      drawn.className = 'fake-chart';
      element.append(drawn);
      return {
        update: (next, nextContext) =>
          calls.push({ name: 'update', spec: next, context: nextContext }),
        resize: (width, height) => calls.push({ name: 'resize', width, height }),
        destroy() {
          calls.push({ name: 'destroy' });
          drawn.remove();
        },
      };
    },
  };
  const names = () => calls.map((call) => call.name);
  const last = <Name extends Call['name']>(name: Name) =>
    calls.filter((call): call is Extract<Call, { name: Name }> => call.name === name).at(-1);
  return { renderer, calls, names, last };
}

const rows: ChartRow[] = [
  { quarter: 'Q1', y2025: 12, y2026: 14 },
  { quarter: 'Q2', y2025: 18, y2026: 21 },
];
const series = [
  { key: 'y2025', name: '2025' },
  { key: 'y2026', name: '2026' },
];

const chart = () => cy.get<GuiChart>('gui-chart');
const plot = () => cy.get('gui-chart .gui-chart__plot');
const chartMessage = () => cy.get('gui-chart .gui-chart__message');

/**
 * A chart with the fake renderer, in a 480px wide container. The props are set before the element
 * connects, as a framework sets them.
 */
const mountChart = (fake = fakeRenderer(), props: Partial<GuiChart> = {}) => {
  const all: Partial<GuiChart> = {
    chartType: 'bar',
    rows,
    series,
    dependencies: { charts: fake.renderer },
    ...props,
  };
  cy.mount(
    html`<div id="container" style="inline-size: 480px">
      <gui-chart
        uid="revenue"
        caption="Revenue by quarter"
        x="quarter"
        locale-id="en-US"
        .chartType=${all.chartType}
        .ratio=${all.ratio ?? '16/9'}
        .rows=${all.rows}
        .series=${all.series}
        .dependencies=${all.dependencies}
      ></gui-chart>
    </div>`,
  );
  return fake;
};

describe('gui-chart', () => {
  describe('rendering', () => {
    it('renders a figure with an empty box and the caption', () => {
      cy.mount(
        html`<gui-chart uid="revenue" caption="Revenue by quarter" id-prefix="report"></gui-chart>`,
      );

      cy.get('gui-chart > figure.gui-chart')
        .should('have.id', 'report-revenue')
        .and('have.class', 'gui-chart--ratio-16-9');
      cy.get('gui-chart figure > .gui-chart__plot').should('be.empty');
      cy.get('gui-chart figure > figcaption').should('have.text', 'Revenue by quarter');
    });

    it('takes the height of its ratio, and 16/9 for an unknown one', () => {
      mountChart(fakeRenderer(), { ratio: '1/1' });

      cy.get('gui-chart figure').should('have.class', 'gui-chart--ratio-1-1');
      plot().should(([box]) => {
        expect(box.clientWidth).to.equal(480);
        expect(box.clientHeight).to.equal(480);
      });

      chart().invoke('prop', 'ratio', '5/4');
      cy.get('gui-chart figure').should('have.class', 'gui-chart--ratio-16-9');
      plot().should(([box]) => expect(box.clientHeight).to.equal(270));
    });
  });

  describe('mount', () => {
    it('mounts the renderer once, in the box, with the spec and the context', () => {
      const fake = mountChart();

      cy.get('gui-chart .gui-chart__plot > .fake-chart').should('have.length', 1);
      cy.wrap(fake).should(({ names, last }) => {
        expect(names().filter((name) => name === 'mount')).to.have.length(1);
        const mount = last('mount');
        expect(mount?.element).to.equal(document.querySelector('gui-chart .gui-chart__plot'));
        expect(mount?.spec).to.deep.equal({ chartType: 'bar', rows, x: 'quarter', series });
        expect(mount?.context.locale).to.equal('en-US');
        expect(mount?.context.dir).to.equal('ltr');
      });
    });

    it('gives the box its size when it mounts', () => {
      const fake = mountChart();

      cy.wrap(fake).should(({ last }) => {
        const element = last('mount')?.element;
        expect([element?.clientWidth, element?.clientHeight]).to.deep.equal([480, 270]);
      });
    });

    it('reads the theme from the tokens', () => {
      cy.document().then(({ documentElement }) =>
        documentElement.style.setProperty('--gui-chart-color-2', '#123456'),
      );
      const fake = mountChart();

      cy.wrap(fake).should(({ last }) => {
        const { theme } = last('mount')?.context ?? ({} as ChartContext);
        const page = getComputedStyle(document.documentElement);
        expect(theme.colors).to.have.length(12);
        expect(theme.colors[0]).to.equal(page.getPropertyValue('--gui-intent-primary').trim());
        expect(theme.colors[1]).to.equal('#123456');
        // Seven to twelve are shades of one to six, resolved to colors every library reads: Chrome
        // gives `rgb()`, Firefox `#rrggbb`. Never the `color-mix()` of the stylesheet.
        for (const color of theme.colors.slice(6)) {
          expect(color).to.match(/^(#[\da-f]{6}|rgb\(\d+, \d+, \d+\))$/);
        }
        expect(new Set(theme.colors)).to.have.property('size', 12);
        expect(theme.text).to.equal(page.getPropertyValue('--gui-text-secondary').trim());
        expect(theme.grid).to.equal(page.getPropertyValue('--gui-border-subtle').trim());
        expect(theme.fontFamily).to.equal(
          getComputedStyle(document.querySelector('gui-chart') as Element).fontFamily,
        );
        expect(theme.fontSize).to.equal(12);
      });
      cy.document().then(({ documentElement }) =>
        documentElement.style.removeProperty('--gui-chart-color-2'),
      );
    });

    it('reads the theme again on an update: the dark one after a switch', () => {
      const fake = mountChart();
      cy.wrap(fake).its('calls').should('have.length.at.least', 1);

      cy.document().then(({ documentElement }) =>
        documentElement.setAttribute('data-theme', 'dark'),
      );
      chart().invoke('prop', 'rows', [...rows]);

      cy.wrap(fake).should(({ last }) => {
        const page = getComputedStyle(document.documentElement);
        expect(last('mount')?.context.theme.colors[0]).not.to.equal(
          last('update')?.context.theme.colors[0],
        );
        expect(last('update')?.context.theme.colors[0]).to.equal(
          page.getPropertyValue('--gui-intent-primary').trim(),
        );
      });
      cy.document().then(({ documentElement }) => documentElement.removeAttribute('data-theme'));
    });

    it('tells the renderer the direction of the page', () => {
      cy.document().then(({ documentElement }) => (documentElement.dir = 'rtl'));
      const fake = mountChart();

      cy.wrap(fake).should(({ last }) => expect(last('mount')?.context.dir).to.equal('rtl'));
      cy.document().then(({ documentElement }) => documentElement.removeAttribute('dir'));
    });

    it('takes the shades from their overrides too', () => {
      cy.document().then(({ documentElement }) =>
        documentElement.style.setProperty('--gui-chart-color-8', '#abcdef'),
      );
      const fake = mountChart();

      cy.wrap(fake).should(({ last }) =>
        expect(last('mount')?.context.theme.colors[7]).to.equal('#abcdef'),
      );
      cy.document().then(({ documentElement }) =>
        documentElement.style.removeProperty('--gui-chart-color-8'),
      );
    });

    it('passes a pie to the renderer', () => {
      const fake = mountChart(fakeRenderer(), { chartType: 'pie', series: [series[0]] });

      cy.wrap(fake).should(({ last }) =>
        expect(last('mount')?.spec).to.deep.equal({
          chartType: 'pie',
          rows,
          x: 'quarter',
          series: [series[0]],
        }),
      );
    });

    it('draws a bar chart for an unknown chart type, and warns in development', () => {
      cy.stub(console, 'warn').as('warn');
      const fake = mountChart(fakeRenderer(), { chartType: 'donut' as GuiChart['chartType'] });

      cy.wrap(fake).should(({ last }) => expect(last('mount')?.spec.chartType).to.equal('bar'));
      cy.get('@warn').should(
        'have.been.calledWithMatch',
        'has the chart type "donut", which is not bar, line, area or pie. It draws a bar chart.',
      );
    });

    it('passes every series of a pie, and warns in development that it draws the first', () => {
      cy.stub(console, 'warn').as('warn');
      const fake = mountChart(fakeRenderer(), { chartType: 'pie' });

      cy.wrap(fake).should(({ last }) => expect(last('mount')?.spec.series).to.deep.equal(series));
      cy.get('@warn').should(
        'have.been.calledWithMatch',
        'is a pie with more than one series. A pie draws the first series only',
      );
    });

    it('does not warn about the series of a pie with one, or of a bar chart with two', () => {
      cy.stub(console, 'warn').as('warn');
      const fake = mountChart(fakeRenderer(), { chartType: 'pie', series: [series[0]] });
      cy.wrap(fake).its('calls').should('have.length.at.least', 1);

      chart().invoke('prop', 'chartType', 'bar');
      chart().invoke('prop', 'series', series);

      cy.wrap(fake).should(({ last }) => expect(last('update')?.spec.series).to.equal(series));
      cy.get('@warn').should('not.have.been.calledWithMatch', /is a pie/);
    });
  });

  describe('update', () => {
    it('updates the chart on a change of data, without mounting it again', () => {
      const fake = mountChart();
      const next = [...rows, { quarter: 'Q3', y2025: 20, y2026: 25 }];
      cy.wrap(fake).its('calls').should('have.length', 2);

      chart().invoke('prop', 'rows', next);

      cy.wrap(fake).should(({ names, last }) => {
        expect(names()).to.deep.equal(['mount', 'resize', 'update']);
        expect(last('update')?.spec.rows).to.equal(next);
      });
    });

    it('updates the chart on a change of type, of x, of series or of locale', () => {
      const fake = mountChart();
      cy.wrap(fake).its('calls').should('have.length', 2);

      chart().invoke('prop', 'chartType', 'line');
      cy.wrap(fake).should(({ last }) => expect(last('update')?.spec.chartType).to.equal('line'));

      chart().invoke('prop', 'series', [series[0]]);
      cy.wrap(fake).should(({ last }) =>
        expect(last('update')?.spec.series).to.deep.equal([series[0]]),
      );

      chart().invoke('prop', 'localeId', 'es-ES');
      cy.wrap(fake).should(({ last, names }) => {
        expect(last('update')?.context.locale).to.equal('es-ES');
        expect(names().filter((name) => name === 'update')).to.have.length(3);
        expect(names().filter((name) => name === 'mount')).to.have.length(1);
      });
    });

    it('leaves the chart alone on a change of caption', () => {
      const fake = mountChart();
      cy.wrap(fake).its('calls').should('have.length', 2);

      chart().invoke('prop', 'caption', 'Revenue, in thousands');

      cy.get('gui-chart figcaption').should('have.text', 'Revenue, in thousands');
      cy.wrap(fake).should(({ names }) => expect(names()).to.deep.equal(['mount', 'resize']));
    });

    it('destroys the chart and mounts the new renderer on a change of renderer', () => {
      const first = mountChart();
      const second = fakeRenderer();
      cy.wrap(first).its('calls').should('have.length', 2);

      chart().invoke('prop', 'dependencies', { charts: second.renderer });

      cy.wrap(first).should(({ names }) => expect(names().at(-1)).to.equal('destroy'));
      cy.wrap(second).should(({ names }) => expect(names()[0]).to.equal('mount'));
      cy.get('gui-chart .fake-chart').should('have.length', 1);
    });

    it('keeps the chart when the dependencies change but the renderer does not', () => {
      const fake = mountChart();
      cy.wrap(fake).its('calls').should('have.length', 2);

      chart().invoke('prop', 'dependencies', { charts: fake.renderer });

      cy.wrap(fake).should(({ names }) => expect(names()).to.deep.equal(['mount', 'resize']));
    });
  });

  describe('resize', () => {
    it('passes the size of the box to the renderer when its container changes', () => {
      const fake = mountChart();
      cy.wrap(fake).should(({ last }) =>
        expect(last('resize')).to.deep.include({ width: 480, height: 270 }),
      );

      cy.get('#container').invoke('css', 'inline-size', '320px');

      cy.wrap(fake).should(({ last }) =>
        expect(last('resize')).to.deep.include({ width: 320, height: 180 }),
      );
    });

    it('passes no size while the box is hidden', () => {
      const fake = mountChart();
      cy.wrap(fake).its('calls').should('have.length', 2);

      cy.get('#container').invoke('css', 'display', 'none');
      cy.get('#container').invoke('css', 'display', 'block');
      cy.get('#container').invoke('css', 'inline-size', '400px');

      cy.wrap(fake).should(({ calls }) => {
        const sizes = calls.flatMap((call) => (call.name === 'resize' ? [call.width] : []));
        expect(sizes).to.deep.equal([480, 400]);
      });
    });

    it('works with a renderer that has no resize', () => {
      const fake = fakeRenderer();
      const renderer: ChartRenderer = {
        mount(element, spec, context) {
          const { update, destroy } = fake.renderer.mount(element, spec, context);
          return { update, destroy };
        },
      };
      mountChart({ ...fake, renderer });

      cy.get('#container').invoke('css', 'inline-size', '320px');

      cy.get('gui-chart .fake-chart').should('exist');
      cy.wrap(fake).should(({ names }) => expect(names()).to.deep.equal(['mount']));
    });
  });

  describe('destroy', () => {
    it('destroys the chart when it leaves the page, and mounts it again when it comes back', () => {
      const fake = mountChart();
      cy.wrap(fake).its('calls').should('have.length', 2);

      cy.get('gui-chart').then(([element]) => {
        const container = element.parentElement as HTMLElement;
        element.remove();
        expect(fake.names().at(-1)).to.equal('destroy');
        expect(element.querySelector('.fake-chart')).to.equal(null);
        container.append(element);
      });

      cy.wrap(fake).should(({ names }) =>
        expect(names()).to.deep.equal(['mount', 'resize', 'destroy', 'mount', 'resize']),
      );
      cy.get('gui-chart .fake-chart').should('have.length', 1);
    });
  });

  describe('a renderer loaded later', () => {
    it('calls the loader once, shows the empty box while it loads, then mounts', () => {
      const fake = fakeRenderer();
      let resolve: (renderer: ChartRenderer) => void = () => undefined;
      const loader = cy
        .stub()
        .as('loader')
        .returns(new Promise<ChartRenderer>((done) => (resolve = done)));
      cy.mount(
        html`<gui-chart
          caption="Revenue"
          x="quarter"
          .rows=${rows}
          .series=${series}
          .dependencies=${{ charts: loader }}
        ></gui-chart>`,
      );

      cy.get('@loader').should('have.been.calledOnce');
      cy.get('gui-chart figure').should('exist');
      cy.get('gui-chart .gui-chart__message').should('not.exist');
      cy.wrap(fake).its('calls').should('have.length', 0);

      chart().invoke('prop', 'rows', [...rows]);
      cy.then(() => resolve(fake.renderer));

      cy.get('gui-chart .fake-chart').should('have.length', 1);
      cy.get('@loader').should('have.been.calledOnce');
      cy.wrap(fake).should(({ names }) => expect(names()[0]).to.equal('mount'));
    });

    it('ignores a loader that resolves after another renderer took its place', () => {
      const late = fakeRenderer();
      const now = fakeRenderer();
      let resolve: (renderer: ChartRenderer) => void = () => undefined;
      const loader = () => new Promise<ChartRenderer>((done) => (resolve = done));
      mountChart(fakeRenderer(), { dependencies: { charts: loader } });

      chart().invoke('prop', 'dependencies', { charts: now.renderer });
      cy.wrap(now).its('calls').should('have.length.at.least', 1);
      cy.then(() => resolve(late.renderer));

      cy.get('gui-chart .fake-chart').should('have.length', 1);
      cy.wrap(late).its('calls').should('have.length', 0);
    });

    it('shows the failed message when the loader rejects', () => {
      cy.stub(console, 'error').as('error');
      mountChart(fakeRenderer(), {
        dependencies: { charts: () => Promise.reject(new Error('offline')) },
      });

      chartMessage().should('have.text', 'The chart could not be drawn');
      cy.get('@error').should('have.been.calledWithMatch', 'could not load its chart renderer');
    });
  });

  describe('messages', () => {
    afterEach(() => configureMessages(null));

    it('shows a message in the box when there is no renderer', () => {
      cy.mount(
        html`<gui-chart
          uid="revenue"
          caption="Revenue"
          x="quarter"
          .rows=${rows}
          .series=${series}
        ></gui-chart>`,
      );

      cy.get('[data-cy="revenue_chart-message"]').should('have.text', 'Charts are not configured');
      cy.get('gui-chart figure').should('have.class', 'gui-chart--message');
      plot().should('not.be.visible');
    });

    it('overrides the no-renderer message with its prop', () => {
      cy.mount(
        html`<gui-chart
          caption="Revenue"
          missing-renderer-message="Load the charts first"
          .dependencies=${{}}
        ></gui-chart>`,
      );

      chartMessage().should('have.text', 'Load the charts first');
    });

    it('warns in development when its dependencies have no renderer', () => {
      cy.stub(console, 'warn').as('warn');
      cy.mount(html`<gui-chart caption="Revenue" .dependencies=${{}}></gui-chart>`);

      cy.get('@warn').should('have.been.calledWithMatch', /has no renderer/);
    });

    it('shows a message and mounts nothing without rows, then mounts when rows arrive', () => {
      const fake = mountChart(fakeRenderer(), { rows: [] });

      chartMessage().should('have.text', 'No data to show');
      cy.wrap(fake).its('calls').should('have.length', 0);

      chart().invoke('prop', 'rows', rows);

      chartMessage().should('not.exist');
      cy.wrap(fake).should(({ names }) => expect(names()[0]).to.equal('mount'));
    });

    it('destroys the chart when its rows empty', () => {
      const fake = mountChart();
      cy.wrap(fake).its('calls').should('have.length', 2);

      chart().invoke('prop', 'rows', []);

      chartMessage().should('have.text', 'No data to show');
      cy.wrap(fake).should(({ names }) => expect(names().at(-1)).to.equal('destroy'));
      cy.get('gui-chart .fake-chart').should('not.exist');
    });

    it('catches a renderer that throws, shows a message, and tries again with new data', () => {
      cy.stub(console, 'error').as('error');
      let throws = true;
      const fake = fakeRenderer();
      const renderer: ChartRenderer = {
        mount(element, spec, context) {
          if (throws) throw new Error('No canvas');
          return fake.renderer.mount(element, spec, context);
        },
      };
      mountChart({ ...fake, renderer });

      chartMessage().should('have.text', 'The chart could not be drawn');
      cy.get('@error').should('have.been.calledWithMatch', 'could not draw its chart');

      cy.then(() => (throws = false));
      chart().invoke('prop', 'rows', [...rows]);

      chartMessage().should('not.exist');
      cy.get('gui-chart .fake-chart').should('have.length', 1);
    });

    it('catches an update that throws', () => {
      cy.stub(console, 'error').as('error');
      const fake = fakeRenderer();
      const renderer: ChartRenderer = {
        mount(element, spec, context) {
          const handle = fake.renderer.mount(element, spec, context);
          return {
            ...handle,
            update: () => {
              throw new Error('Bad data');
            },
          };
        },
      };
      mountChart({ ...fake, renderer });
      cy.get('gui-chart .fake-chart').should('exist');

      chart().invoke('prop', 'chartType', 'line');

      chartMessage().should('have.text', 'The chart could not be drawn');
      cy.wrap(fake).should(({ names }) => expect(names().at(-1)).to.equal('destroy'));
    });

    it('translates its messages through configureMessages', () => {
      cy.stub(console, 'error');
      configureMessages(
        (key) =>
          ({
            missingChartRenderer: 'Gráficos sin configurar',
            chartEmpty: 'Sin datos',
            chartFailed: 'No se pudo dibujar el gráfico',
          })[key as string],
      );
      cy.mount(
        html`<gui-chart caption="Ingresos" .dependencies=${{}}></gui-chart>
          <gui-chart
            caption="Ingresos"
            .rows=${[]}
            .dependencies=${{ charts: fakeRenderer().renderer }}
          ></gui-chart>
          <gui-chart
            caption="Ingresos"
            x="quarter"
            .rows=${rows}
            .series=${series}
            .dependencies=${{
              charts: {
                mount: () => {
                  throw new Error('No canvas');
                },
              },
            }}
          ></gui-chart>`,
      );

      cy.get('gui-chart .gui-chart__message').should(($messages) => {
        expect($messages.toArray().map((node) => node.textContent)).to.deep.equal([
          'Gráficos sin configurar',
          'Sin datos',
          'No se pudo dibujar el gráfico',
        ]);
      });
    });
  });

  describe('gui-select', () => {
    /** Mounts a chart, and stubs a `gui-select` listener on its container as `@select`. */
    const mountWithListener = () => {
      const fake = mountChart();
      const onSelect = cy.stub().as('select');
      cy.get('#container').then(([container]) =>
        container.addEventListener('gui-select', (event) =>
          onSelect((event as CustomEvent).detail),
        ),
      );
      cy.wrap(fake).its('calls').should('have.length.at.least', 1);
      return fake;
    };

    it('fires the row, its position and the series when the user picks a point', () => {
      const fake = mountWithListener();

      cy.then(() => fake.last('mount')?.context.onSelect({ index: 1, key: 'y2026' }));

      cy.get('@select').should('have.been.calledOnceWith', {
        row: rows[1],
        index: 1,
        key: 'y2026',
      });
      // The object of the host, not a copy.
      cy.get<sinon.SinonStub>('@select').should((select) =>
        expect(select.firstCall.args[0].row).to.equal(rows[1]),
      );
    });

    it('fires nothing for a position with no row', () => {
      const fake = mountWithListener();

      cy.then(() => fake.last('mount')?.context.onSelect({ index: rows.length, key: 'y2026' }));

      cy.get('@select').should('not.have.been.called');
    });
  });
});
