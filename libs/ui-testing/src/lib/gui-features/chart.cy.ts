import { defineForm, identityTranslator, type FormWidget } from '@golemui/core';
import type {
  ChartContext,
  ChartRenderer,
  ChartSelectDetail,
  ChartSpec,
} from '@golemui/gui-shared';
import {
  dictionaryTranslator,
  eventsNamed,
  type MountComponentFn,
  testDomId,
  withTestFormName,
} from '../utils';

// Behavior tests for the chart widget, with a fake renderer: the suites never load a charts
// library. The fake records what the element gives it and draws one button per point, which
// calls `onSelect` like a library's click handler.

type FakeRenderer = ChartRenderer & {
  mounts: { spec: ChartSpec; context: ChartContext }[];
  updates: { spec: ChartSpec; context: ChartContext }[];
  destroys: number;
};

const fakeRenderer = (): FakeRenderer => {
  const draw = (element: HTMLElement, spec: ChartSpec, context: ChartContext) => {
    element.replaceChildren();
    const chart = element.appendChild(document.createElement('div'));
    chart.className = 'fake-chart';
    chart.dataset['type'] = spec.chartType;
    spec.rows.forEach((row, index) => {
      for (const series of spec.series) {
        const point = chart.appendChild(document.createElement('button'));
        point.type = 'button';
        point.dataset['point'] = `${index}-${series.key}`;
        point.textContent = `${series.name} ${String(row[spec.x])}: ${String(row[series.key])}`;
        point.addEventListener('click', () =>
          context.onSelect({ row: index, seriesKey: series.key, value: row[series.key] }),
        );
      }
    });
  };
  const fake: FakeRenderer = {
    mounts: [],
    updates: [],
    destroys: 0,
    mount(element, spec, context) {
      fake.mounts.push({ spec, context });
      draw(element, spec, context);
      return {
        update(next, nextContext) {
          fake.updates.push({ spec: next, context: nextContext });
          draw(element, next, nextContext);
        },
        destroy() {
          fake.destroys++;
          element.replaceChildren();
        },
      };
    },
  };
  return fake;
};

const rows = [
  { quarter: 'Q1', y2025: 12, y2026: 14 },
  { quarter: 'Q2', y2025: 18, y2026: 21 },
];

const chartWidget = (props: Record<string, unknown> = {}, overrides = {}) =>
  ({
    uid: 'revenue',
    kind: 'display',
    type: 'chart',
    props: {
      chartType: 'bar',
      caption: 'Revenue by quarter',
      rows,
      x: 'quarter',
      series: [
        { key: 'y2025', name: '2025' },
        { key: 'y2026', name: '2026' },
      ],
      ...props,
    },
    ...overrides,
  }) as FormWidget<any>;

/**
 * Defines the chart display tests for one framework.
 *
 * @param mountFn - Mounts a form in the framework under test.
 */
export const runChartComponentTests = (baseMountFn: MountComponentFn) => {
  const mountFn = withTestFormName(baseMountFn);
  const figure = (uid = 'revenue') => cy.get(`[data-cy="${uid}_chart"]`);
  const message = (uid = 'revenue') => cy.get(`[data-cy="${uid}_chart-message"]`);

  describe('Chart Component', () => {
    it('renders the box and the caption, and mounts the renderer once with the spec', () => {
      const charts = fakeRenderer();
      mountFn({
        localization: identityTranslator('en-US'),
        dependencies: { charts },
        formDef: defineForm({ form: [chartWidget({ ratio: '4/3' })] }),
      });

      figure()
        .should('have.attr', 'id', testDomId('revenue'))
        .and('have.class', 'gui-chart--ratio-4-3');
      figure()
        .find('figcaption')
        .invoke('text')
        .invoke('trim')
        .should('equal', 'Revenue by quarter');
      figure().closest('.gui-chart-field').should('have.class', 'gui-field');
      figure().find('.gui-chart__plot .fake-chart').should('have.attr', 'data-type', 'bar');
      cy.wrap(charts).its('mounts').should('have.length', 1);
      cy.wrap(charts).should(({ mounts }) => {
        expect(mounts[0].spec).to.deep.equal({
          chartType: 'bar',
          rows,
          x: 'quarter',
          series: [
            { key: 'y2025', name: '2025' },
            { key: 'y2026', name: '2026' },
          ],
        });
        expect(mounts[0].context.locale).to.equal('en-US');
        expect(mounts[0].context.dir).to.equal('ltr');
      });
      message().should('not.exist');
    });

    it('defaults to a 16/9 box, and accepts a loader that resolves the renderer', () => {
      const charts = fakeRenderer();
      mountFn({
        dependencies: { charts: () => Promise.resolve(charts) },
        formDef: defineForm({ form: [chartWidget({ chartType: 'area' })] }),
      });

      figure().should('have.class', 'gui-chart--ratio-16-9');
      figure().find('.fake-chart').should('have.attr', 'data-type', 'area');
      cy.wrap(charts).its('mounts').should('have.length', 1);
    });

    it('gives the renderer a pie, and sends the click form event with the slice', () => {
      const charts = fakeRenderer();
      const formEvent = cy.stub().as('formEvent');
      const sales = [
        { channel: 'Web', sales: 52 },
        { channel: 'Shops', sales: 31 },
      ];
      mountFn({
        dependencies: { charts },
        formEvent,
        formDef: defineForm({
          form: [
            chartWidget(
              {
                chartType: 'pie',
                ratio: '1/1',
                rows: sales,
                x: 'channel',
                series: [{ key: 'sales', name: 'Sales' }],
              },
              { on: { click: 'pickChannel' } },
            ),
          ],
        }),
      });

      figure().should('have.class', 'gui-chart--ratio-1-1');
      figure().find('.fake-chart').should('have.attr', 'data-type', 'pie');
      cy.wrap(charts).should(({ mounts }) =>
        expect(mounts[0]?.spec).to.deep.equal({
          chartType: 'pie',
          rows: sales,
          x: 'channel',
          series: [{ key: 'sales', name: 'Sales' }],
        }),
      );
      figure().find('[data-point="1-sales"]').click();
      cy.get('@formEvent').should(() => {
        const events = eventsNamed(formEvent, 'pickChannel');
        expect(events).to.have.length(1);
        expect(events[0].detail).to.deep.equal({
          row: 1,
          seriesKey: 'sales',
          value: 31,
        } satisfies ChartSelectDetail);
      });
    });

    it('gives the renderer the rows that a `{{ }}` reads from the form data, and again when they change', () => {
      const charts = fakeRenderer();
      mountFn({
        dependencies: { charts },
        data: { march: 210 },
        formDef: defineForm({
          form: [
            { uid: 'march', kind: 'input', type: 'number', path: 'march', label: 'March' },
            chartWidget({
              chartType: 'line',
              rows: "{{ [{ month: 'Feb', signups: 180 }, { month: 'Mar', signups: $form.march }] }}",
              x: 'month',
              series: [{ key: 'signups', name: 'Sign-ups' }],
            }),
          ],
        }),
      });

      figure().find('[data-point="1-signups"]').should('contain.text', 'Mar: 210');
      cy.get('[data-cy="march_number"]').clear();
      cy.get('[data-cy="march_number"]').type('250');
      cy.get('[data-cy="march_number"]').blur();
      figure().find('[data-point="1-signups"]').should('contain.text', 'Mar: 250');
      cy.wrap(charts).should(({ mounts, updates }) => {
        expect(mounts).to.have.length(1);
        expect(updates.at(-1)?.spec.rows).to.deep.equal([
          { month: 'Feb', signups: 180 },
          { month: 'Mar', signups: 250 },
        ]);
      });
    });

    it('translates the caption and the series names, and gives the renderer the new language', () => {
      const charts = fakeRenderer();
      const translator = dictionaryTranslator('en-US', {
        'en-US': { 'revenue.caption': 'Revenue by quarter', 'revenue.y2025': 'Year 2025' },
        'de-DE': { 'revenue.caption': 'Umsatz pro Quartal', 'revenue.y2025': 'Jahr 2025' },
      });
      mountFn({
        localization: translator,
        dependencies: { charts },
        formDef: defineForm({
          form: [
            chartWidget({
              caption: { key: 'revenue.caption' },
              series: [{ key: 'y2025', name: { key: 'revenue.y2025' } }],
            }),
          ],
        }),
      });

      figure()
        .find('figcaption')
        .invoke('text')
        .invoke('trim')
        .should('equal', 'Revenue by quarter');
      figure().find('[data-point="0-y2025"]').should('contain.text', 'Year 2025 Q1: 12');
      cy.then(() => translator.setLang('de-DE'));
      figure()
        .find('figcaption')
        .invoke('text')
        .invoke('trim')
        .should('equal', 'Umsatz pro Quartal');
      figure().find('[data-point="0-y2025"]').should('contain.text', 'Jahr 2025 Q1: 12');
      cy.wrap(charts).should(({ mounts, updates }) => {
        expect(mounts).to.have.length(1);
        expect(updates.at(-1)?.spec.series).to.deep.equal([{ key: 'y2025', name: 'Jahr 2025' }]);
        expect(updates.at(-1)?.context.locale).to.equal('de-DE');
      });
    });

    it('sends the click form event with the point that the user picked', () => {
      const charts = fakeRenderer();
      const formEvent = cy.stub().as('formEvent');
      mountFn({
        dependencies: { charts },
        formEvent,
        formDef: defineForm({ form: [chartWidget({}, { on: { click: 'pickQuarter' } })] }),
      });

      figure().find('[data-point="1-y2026"]').click();
      cy.get('@formEvent').should(() => {
        const events = eventsNamed(formEvent, 'pickQuarter');
        expect(events).to.have.length(1);
        expect(events[0].detail).to.deep.equal({
          row: 1,
          seriesKey: 'y2026',
          value: 21,
        } satisfies ChartSelectDetail);
      });
    });

    it('shows a message in the box when no renderer is configured', () => {
      mountFn({ formDef: defineForm({ form: [chartWidget()] }) });

      message().invoke('text').invoke('trim').should('equal', 'Charts are not configured');
      figure().should('have.class', 'gui-chart--message');
      figure()
        .find('figcaption')
        .invoke('text')
        .invoke('trim')
        .should('equal', 'Revenue by quarter');
    });

    it('shows a message in the box when there are no rows, and mounts no chart', () => {
      const charts = fakeRenderer();
      mountFn({
        dependencies: { charts },
        formDef: defineForm({ form: [chartWidget({ rows: [] })] }),
      });

      message().invoke('text').invoke('trim').should('equal', 'No data to show');
      figure().find('.fake-chart').should('not.exist');
      cy.wrap(charts).its('mounts').should('have.length', 0);
    });
  });
};
