import { defineForm } from '@golemui/core';
import { mountFramework } from '../../support/mount';

// Lit-local: only Lit has a wrapper element for each widget. The custom heading gets new loader
// functions on each mount, so a preload in one test does not change the path of the heading in
// the other test. The loaded components of the gui widgets, the root grid included, stay loaded
// for the next tests.
const headingForm = defineForm({
  form: [
    { uid: 'title', kind: 'display', type: 'app-heading', props: { text: 'Hello', level: 2 } },
  ],
});

// A row of two fields with labels of other lengths. The grid lines up the parts of the fields,
// so a wrapper that changed the layout would move the inputs.
const rowForm = defineForm({
  form: [
    {
      uid: 'row',
      kind: 'layout',
      type: 'grid',
      props: { direction: 'row' },
      children: [
        { uid: 'first', kind: 'input', type: 'textinput', path: 'first', label: 'First' },
        {
          uid: 'second',
          kind: 'input',
          type: 'textinput',
          path: 'second',
          label: 'A second label that is long enough to wrap onto more lines than the first one',
        },
      ],
    },
  ],
});

type Box = { left: number; top: number; width: number; height: number };

/** The boxes of the two inputs of `rowForm`, relative to the form. */
const inputBoxes = (): Cypress.Chainable<Box[]> =>
  cy.get('form').then(($form) => {
    const formBox = $form[0].getBoundingClientRect();
    return ['first', 'second'].map((uid) => {
      const input = $form[0].querySelector(`[data-cy="${uid}_textinput"]`) as HTMLElement;
      const box = input.getBoundingClientRect();
      return {
        left: Math.round(box.left - formBox.left),
        top: Math.round(box.top - formBox.top),
        width: Math.round(box.width),
        height: Math.round(box.height),
      };
    });
  });

describe('Lit widget load paths', () => {
  // Runs first: no test before it preloads the gui widgets.
  it('renders a row grid with the same boxes on both load paths', () => {
    cy.viewport(800, 600);
    let boxesAfterImport: Box[] = [];
    mountFramework({ formDef: rowForm, formName: 'load' });
    cy.get('[data-cy="second_textinput"]').should('be.visible');
    cy.get('[id^="host-load-"]').parent().should('match', 'gui-widget');
    inputBoxes().then((boxes) => {
      boxesAfterImport = boxes;
      // The grid puts the two inputs on one line, below labels of other heights.
      expect(boxes[0].top).to.equal(boxes[1].top);
      expect(boxes[0].left).to.be.lessThan(boxes[1].left);
    });

    mountFramework({ formDef: rowForm, formName: 'load', preloadWidgets: true });
    cy.get('[data-cy="second_textinput"]').should('be.visible');
    cy.get('[id^="host-load-"]').parent().should('match', 'gui-widget');
    inputBoxes().then((boxes) => {
      expect(boxes).to.deep.equal(boxesAfterImport);
    });
  });

  it('keeps the gui-widget element with display contents as the parent of the widget element after a dynamic import', () => {
    mountFramework({ withCustomComponent: true, formDef: headingForm, formName: 'load' });

    cy.get('app-heading').should('have.id', 'host-load-title');
    cy.get('app-heading').parent().should('match', 'gui-widget');
    cy.get('gui-widget').should('have.length', 2);
    cy.get('gui-widget').each((wrapper) => expect(wrapper).to.have.css('display', 'contents'));
  });

  it('keeps the gui-widget element with display contents when the widget was preloaded', () => {
    mountFramework({
      withCustomComponent: true,
      preloadWidgets: true,
      formDef: headingForm,
      formName: 'load',
    });

    cy.get('app-heading').should('have.id', 'host-load-title');
    cy.get('app-heading').parent().should('match', 'gui-widget');
    // One for the root layout of the form and one for the heading.
    cy.get('gui-widget').should('have.length', 2);
    cy.get('gui-widget').each((wrapper) => expect(wrapper).to.have.css('display', 'contents'));
  });
});
