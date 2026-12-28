import { defineForm, identityTranslator } from '@golemui/core';
import { type FormHandle, type MountComponentFn } from '../utils';

const FORM_NAME = 'rootForm';

type WidgetJson = Record<string, unknown>;

const nameInput: WidgetJson = {
  uid: 'name',
  kind: 'input',
  type: 'textinput',
  path: 'name',
  label: 'Name',
  validator: { type: 'string', required: true },
};

const submitButton: WidgetJson = {
  uid: 'save',
  kind: 'action',
  type: 'button',
  label: 'Save',
  actionType: 'submit',
};

const formOf = (widgets: WidgetJson[], states?: Record<string, string>) =>
  defineForm({ ...(states ? { states } : {}), form: widgets as never });

const rootElement = () => cy.get(`#${FORM_NAME}`);
const nameField = () => cy.get('[data-cy="name_textinput"]');
const nameErrors = () => cy.get('[data-cy="name_validator-errors"]');

const INNER_FIELD_SELECTOR = '[data-cy="inner-field"]';
const INNER_SUBMIT_SELECTOR = '[data-cy="inner-submit"]';

/**
 * Adds a `<form>` with a text field and a submit button inside the root element of the form, as a
 * widget of another library can render one. Its own listener prevents the default action, as such
 * a widget does, so the test page does not navigate. Its submits are counted in `@innerSubmit`.
 */
const addInnerForm = () => {
  rootElement().then((root) => {
    const doc = root[0].ownerDocument;
    const innerForm = doc.createElement('form');
    const field = doc.createElement('input');
    field.setAttribute('data-cy', 'inner-field');
    const button = doc.createElement('button');
    button.type = 'submit';
    button.setAttribute('data-cy', 'inner-submit');
    button.textContent = 'Search';
    innerForm.append(field, button);
    const innerSubmit = cy.stub().as('innerSubmit');
    innerForm.addEventListener('submit', (event) => {
      event.preventDefault();
      innerSubmit();
    });
    root[0].appendChild(innerForm);
  });
};

/** Records the `console.warn` calls in the alias `@consoleWarn`. */
const spyOnInnerFormWarnings = () => {
  cy.window().then((win) => {
    cy.spy(win.console, 'warn').as('consoleWarn');
  });
};

/** The recorded `console.warn` calls about the submit of an inner form. */
const innerFormWarnings = () =>
  cy
    .get<sinon.SinonSpy>('@consoleWarn')
    .then((spy) =>
      spy
        .getCalls()
        .filter((call) => String(call.args[0]).includes('A <form> inside the <form> of the form')),
    );

/**
 * Registers the tests for the root element of the form: a `<form>` only for a definition with a
 * submit button when the mount turns on `formOnlyWithSubmit`, else a `<form>` for every
 * definition, and the submit of a `<form>` inside it, which the form ignores.
 *
 * @param mountFn - Mounts a form with the options and the framework of the calling package. It
 * must support `formOnlyWithSubmit` and `onFormReady` with `replaceDefinition`.
 */
export const runFormRootComponentTests = (mountFn: MountComponentFn) => {
  describe('Root element of the form', () => {
    describe('with formOnlyWithSubmit', () => {
      it('renders a <form> for a definition with a submit button, which a click submits once', () => {
        mountFn({
          formDef: formOf([nameInput, submitButton]),
          formName: FORM_NAME,
          data: { name: 'Joan' },
          formOnlyWithSubmit: true,
          formSubmit: cy.stub().as('formSubmit'),
        });

        rootElement().should('match', 'form');
        nameField().should('have.value', 'Joan');
        cy.get('[data-cy="save_button"]').click();
        cy.get('@formSubmit').should('have.been.calledOnce');
        cy.get('@formSubmit').its('firstCall.args.0.data').should('deep.equal', { name: 'Joan' });
      });

      it('submits once when the user presses Enter in a text field of a definition with a submit button', () => {
        mountFn({
          formDef: formOf([nameInput, submitButton]),
          formName: FORM_NAME,
          formOnlyWithSubmit: true,
          formSubmit: cy.stub().as('formSubmit'),
        });

        nameField().type('Joan{enter}');
        cy.get('@formSubmit').should('have.been.calledOnce');
        cy.get('@formSubmit').its('firstCall.args.0.data').should('deep.equal', { name: 'Joan' });
      });

      it('stops the native submit event at the <form>, and still submits once', () => {
        mountFn({
          formDef: formOf([nameInput, submitButton]),
          formName: FORM_NAME,
          data: { name: 'Joan' },
          formOnlyWithSubmit: true,
          formSubmit: cy.stub().as('formSubmit'),
        });

        nameField().should('have.value', 'Joan');
        const parentSubmit = cy.stub().as('parentSubmit');
        rootElement()
          .parent()
          .then((parent) => parent[0].addEventListener('submit', () => parentSubmit()));
        cy.get('[data-cy="save_button"]').click();
        cy.get('@formSubmit').should('have.been.calledOnce');
        cy.get('@parentSubmit').should('not.have.been.called');

        // Control: the listener of the parent works.
        rootElement()
          .parent()
          .then((parent) => {
            parent[0].dispatchEvent(new SubmitEvent('submit', { cancelable: true }));
          });
        cy.get('@parentSubmit').should('have.been.calledOnce');
      });

      it('renders a <form> for a submit button in a nested layout that a state excludes', () => {
        mountFn({
          formDef: formOf(
            [
              nameInput,
              {
                uid: 'actions',
                kind: 'layout',
                type: 'flex',
                children: [{ ...submitButton, exclude: { from: ['locked'] } }],
              },
            ],
            { locked: 'true' },
          ),
          formName: FORM_NAME,
          formOnlyWithSubmit: true,
        });

        nameField().should('exist');
        cy.get('[data-cy="save_button"]').should('not.exist');
        rootElement().should('match', 'form');
      });

      it('renders a div with the id and the dir, and no <form>, for a definition without a submit button', () => {
        mountFn({
          formDef: formOf([nameInput]),
          formName: FORM_NAME,
          formOnlyWithSubmit: true,
          localization: identityTranslator('ar'),
        });

        nameField().should('exist');
        rootElement().should('match', 'div');
        rootElement().should('have.attr', 'dir', 'rtl');
        rootElement().parent().should('have.class', 'gui-form');
        cy.get('form').should('not.exist');
      });

      it('does not submit and shows no error when the user presses Enter in the only field of a definition without a submit button', () => {
        mountFn({
          formDef: formOf([nameInput]),
          formName: FORM_NAME,
          formOnlyWithSubmit: true,
          formSubmit: cy.stub().as('formSubmit'),
        });

        // The field is required, so a submit of the empty field would show its error.
        nameField().type('{enter}');
        nameField().type('Joan{enter}');
        nameField().should('have.value', 'Joan');
        nameErrors().should('not.exist');
        cy.get('[data-cy$="_validator-errors"]').should('not.exist');
        cy.get('@formSubmit').should('not.have.been.called');
      });

      it('changes the div to a <form> and keeps the values when a new definition adds the first submit button', () => {
        let handle!: FormHandle;
        mountFn({
          formDef: formOf([nameInput]),
          formName: FORM_NAME,
          formOnlyWithSubmit: true,
          formSubmit: cy.stub().as('formSubmit'),
          onFormReady: (h) => (handle = h),
        });

        nameField().type('Joan');
        rootElement().should('match', 'div');
        cy.then(() => handle.replaceDefinition?.(formOf([nameInput, submitButton])));

        rootElement().should('match', 'form');
        nameField().should('have.value', 'Joan');
        cy.get('[data-cy="save_button"]').click();
        cy.get('@formSubmit').should('have.been.calledOnce');
        cy.get('@formSubmit').its('firstCall.args.0.data').should('deep.equal', { name: 'Joan' });
      });

      it('ignores and warns once about the submit of a <form> inside the <form>', () => {
        mountFn({
          formDef: formOf([nameInput, submitButton]),
          formName: FORM_NAME,
          data: { name: 'Joan' },
          formOnlyWithSubmit: true,
          formSubmit: cy.stub().as('formSubmit'),
        });

        nameField().should('have.value', 'Joan');
        spyOnInnerFormWarnings();
        addInnerForm();
        cy.get(INNER_SUBMIT_SELECTOR).click();
        // Enter in the field of the inner form submits the inner form. The Enter of Cypress clicks
        // the first submit button of the outer form instead, so the test asks the browser.
        cy.get(INNER_FIELD_SELECTOR).type('shoes');
        cy.get<HTMLInputElement>(INNER_FIELD_SELECTOR).then((field) =>
          field[0].form?.requestSubmit(),
        );

        cy.get('@innerSubmit').should('have.been.calledTwice');
        cy.get('@formSubmit').should('not.have.been.called');
        innerFormWarnings().should('have.length', 1);
      });
    });

    describe('without formOnlyWithSubmit', () => {
      it('renders a <form> for a definition without a submit button', () => {
        mountFn({
          formDef: formOf([nameInput]),
          formName: FORM_NAME,
          autocomplete: 'off',
          localization: identityTranslator('en'),
        });

        nameField().should('exist');
        rootElement().should('match', 'form');
        rootElement().should('have.attr', 'novalidate');
        rootElement().should('have.attr', 'dir', 'ltr');
        rootElement().should('have.attr', 'autocomplete', 'off');
      });

      it('ignores and warns once about the submit of a <form> inside the <form>, and leaves its default action', () => {
        mountFn({
          formDef: formOf([nameInput, submitButton]),
          formName: FORM_NAME,
          data: { name: 'Joan' },
          formSubmit: cy.stub().as('formSubmit'),
        });

        nameField().should('have.value', 'Joan');
        spyOnInnerFormWarnings();
        addInnerForm();
        cy.get(INNER_SUBMIT_SELECTOR).click();
        cy.get(INNER_SUBMIT_SELECTOR).click();
        cy.get('@innerSubmit').should('have.been.calledTwice');
        cy.get('@formSubmit').should('not.have.been.called');
        innerFormWarnings().should('have.length', 1);

        // The form does not prevent the default action of the submit of an inner form, so this inner
        // form has no listener of its own. Firefox submits a form for a dispatched submit event that
        // nobody prevents, and a form with `method="dialog"` outside a dialog submits nowhere.
        rootElement().then((root) => {
          const bareForm = root[0].ownerDocument.createElement('form');
          bareForm.method = 'dialog';
          root[0].appendChild(bareForm);
          const event = new SubmitEvent('submit', { bubbles: true, cancelable: true });
          expect(bareForm.dispatchEvent(event), 'dispatchEvent result').to.equal(true);
        });
        cy.get('@formSubmit').should('not.have.been.called');

        // Control: the submit button of the form still submits it.
        cy.get('[data-cy="save_button"]').click();
        cy.get('@formSubmit').should('have.been.calledOnce');
      });
    });
  });
};
