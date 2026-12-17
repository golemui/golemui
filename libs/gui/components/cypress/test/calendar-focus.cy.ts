import { ref } from 'lit/directives/ref.js';
import { html, unsafeStatic } from 'lit/static-html.js';

/** The calendars mounted with their props, set before they connect. */
const mount = (tag: string, props: Record<string, unknown>) =>
  cy.mount(
    html`<${unsafeStatic(tag)}
      ${ref((node) => node && Object.assign(node, props))}
      label="When"
      locale-id="en-US"
    ></${unsafeStatic(tag)}>`,
  );

const dates = { start: '2026-06-03', end: '2026-06-05' };
const later = { start: '2026-06-20', end: '2026-06-22' };
const dateTimes = { start: '2026-06-03T09:00:00', end: '2026-06-05T17:00:00' };
const laterDateTimes = { start: '2026-06-20T09:00:00', end: '2026-06-22T17:00:00' };

const calendars = [
  { tag: 'gui-calendar', value: '2026-06-03' },
  { tag: 'gui-date-time-calendar', value: '2026-06-03T10:00:00' },
  { tag: 'gui-range-calendar', value: dates },
  { tag: 'gui-multi-range-calendar', value: [dates, later] },
  { tag: 'gui-range-date-time-calendar', value: dateTimes },
  { tag: 'gui-multi-range-date-time-calendar', value: [dateTimes, laterDateTimes] },
];

// A grid has one tab stop, and the arrow keys move inside it.
describe('the tab stop of a calendar grid', () => {
  for (const { tag, value } of calendars) {
    it(`${tag} puts only the first day of its value in the tab order, not today`, () => {
      cy.clock(new Date(2026, 5, 15).getTime(), ['Date']);
      mount(tag, { value });

      cy.get(`${tag} .gui-calendar__day-button[tabindex="0"]`)
        .should('have.length', 1)
        .and('have.attr', 'data-date', '2026-06-03');
    });
  }
});

// The year grid lists the years of min-date and max-date, where the same month can be outside the
// bounds: the calendar then shows the nearest month with a day to pick.
describe('a year picked in a calendar', () => {
  for (const { tag } of calendars) {
    it(`${tag} shows the first month inside min-date, and focuses its first day`, () => {
      cy.clock(new Date(2026, 2, 15).getTime(), ['Date']);
      mount(tag, { minDate: '2024-06-10', maxDate: '2026-12-31' });

      cy.get(`${tag} .gui-calendar__year-selector`).click();
      cy.focused().should('have.attr', 'data-year', '2026');
      cy.focused().type('{leftArrow}{leftArrow}');
      cy.focused().should('have.attr', 'data-year', '2024').type('{enter}');

      cy.get(`${tag} .gui-calendar__year-value`).should('have.text', '2024');
      cy.get(`${tag} .gui-calendar__month-name`).should('have.text', 'June');
      cy.focused().should('have.attr', 'data-date', '2024-06-10');
    });

    it(`${tag} shows the last month inside max-date`, () => {
      cy.clock(new Date(2026, 2, 15).getTime(), ['Date']);
      mount(tag, { minDate: '2024-01-01', maxDate: '2027-02-20' });

      cy.get(`${tag} .gui-calendar__year-selector`).click();
      cy.focused().type('{rightArrow}');
      cy.focused().should('have.attr', 'data-year', '2027').type('{enter}');

      cy.get(`${tag} .gui-calendar__month-name`).should('have.text', 'February');
      cy.get(`${tag} .gui-calendar__day-button[tabindex="0"]`).should('have.length', 1);
    });
  }
});
