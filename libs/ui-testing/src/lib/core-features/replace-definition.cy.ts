import { defineForm, identityTranslator } from '@golemui/core';
import {
  CUSTOM_WIDGET_ERROR_CLASS,
  type FormHandle,
  type MountComponentFn,
  testDomId,
  withTestFormName,
} from '../utils';

type WidgetJson = Record<string, unknown>;

const textInput = (uid: string, label: string, extra: WidgetJson = {}): WidgetJson => ({
  uid,
  kind: 'input',
  type: 'textinput',
  path: uid,
  label,
  ...extra,
});

const submitButton: WidgetJson = {
  uid: 'submitBtn',
  kind: 'action',
  type: 'button',
  label: 'Submit',
  actionType: 'submit',
};

const formOf = (children: WidgetJson[]) => defineForm({ form: children as never });

const firstName = textInput('firstName', 'First name');
const lastName = textInput('lastName', 'Last name');

const totalAlert = (text: string): WidgetJson => ({
  uid: 'total',
  kind: 'display',
  type: 'alert',
  props: { text },
});

/**
 * Gives the mounted form a new definition.
 *
 * @param handle - The handle of the mounted form.
 * @param formDef - The new definition, as an object or as a JSON text.
 * @throws When the mount of the framework has no `replaceDefinition`.
 */
const replaceDefinition = (handle: FormHandle, formDef: string | Record<string, any>) => {
  if (!handle.replaceDefinition) {
    throw new Error('The mount of this framework has no replaceDefinition');
  }
  handle.replaceDefinition(formDef);
};

/**
 * `replaceDefinition` of the form handle: the form on the screen takes a new definition, and
 * each widget that stays keeps its DOM node, its focus and its value.
 *
 * @param baseMountFn - The mount function of a framework. Its form handle must have
 * `replaceDefinition`.
 */
export const runReplaceDefinitionTests = (baseMountFn: MountComponentFn) => {
  const mountFn = withTestFormName(baseMountFn);
  describe('replaceDefinition', () => {
    it('keeps the DOM node, the focus, the caret and the typed value of an unchanged input, and renders the added input', () => {
      let handle!: FormHandle;
      let input!: HTMLInputElement;
      mountFn({ formDef: formOf([firstName, lastName]), onFormReady: (h) => (handle = h) });
      cy.get('[data-cy="firstName_textinput"]').type('Ada');
      cy.get('[data-cy="firstName_textinput"]').then(($input) => {
        input = $input[0] as HTMLInputElement;
        input.focus();
        input.setSelectionRange(1, 1);
        replaceDefinition(handle, formOf([firstName, lastName, textInput('email', 'Email')]));
      });
      cy.get('[data-cy="email_textinput"]').should('exist');
      cy.get('[data-cy="firstName_textinput"]').should(($after) => {
        expect($after[0]).to.equal(input);
        expect(input.ownerDocument.activeElement).to.equal(input);
        expect(input.selectionStart).to.equal(1);
        expect(input.value).to.equal('Ada');
      });
    });

    it('applies a changed label to the same DOM node', () => {
      let handle!: FormHandle;
      let input!: HTMLElement;
      mountFn({ formDef: formOf([firstName, lastName]), onFormReady: (h) => (handle = h) });
      cy.get('[data-cy="lastName_textinput"]').then(($input) => {
        input = $input[0];
        replaceDefinition(handle, formOf([firstName, textInput('lastName', 'Family name')]));
      });
      cy.get(`label[for="${testDomId('lastName')}"]`).should('contain', 'Family name');
      cy.get('[data-cy="lastName_textinput"]').should(($after) => {
        expect($after[0]).to.equal(input);
      });
    });

    it('renders the component of the new type at a kept uid, and removes a removed input', () => {
      let handle!: FormHandle;
      mountFn({ formDef: formOf([firstName, lastName]), onFormReady: (h) => (handle = h) });
      cy.get('[data-cy="firstName_textinput"]').should('exist');
      cy.then(() => replaceDefinition(handle, formOf([{ ...firstName, type: 'number' }])));
      cy.get('[data-cy="firstName_number"]').should('exist');
      cy.get('[data-cy="firstName_textinput"]').should('not.exist');
      cy.get('[data-cy="lastName_textinput"]').should('not.exist');
    });

    it('writes a typed value to the new path of a kept uid, and the value at the old path is removed', () => {
      let handle!: FormHandle;
      const first = textInput('first', 'First name', { path: 'firstName' });
      mountFn({
        data: { firstName: 'Ada' },
        formDef: formOf([first, submitButton]),
        onFormReady: (h) => (handle = h),
      });
      cy.get('[data-cy="first_textinput"]').should('have.value', 'Ada');
      cy.then(() =>
        replaceDefinition(handle, formOf([{ ...first, path: 'givenName' }, submitButton])),
      );
      cy.get('[data-cy="first_textinput"]').should('have.value', '');
      cy.get('[data-cy="first_textinput"]').type('Grace');
      cy.get('[data-cy="submitBtn_button"]').click();
      cy.get('@formSubmit').should((spy: any) => {
        expect(spy.lastCall.args[0].data).to.deep.equal({ givenName: 'Grace' });
      });
    });

    it('sends the new event names of a kept input and a kept button', () => {
      let handle!: FormHandle;
      const formWithEvents = (suffix: string) =>
        formOf([
          textInput('name', 'Name', { on: { change: `nameChanged${suffix}` } }),
          {
            uid: 'save',
            kind: 'action',
            type: 'button',
            label: 'Save',
            on: { click: `saved${suffix}` },
          },
        ]);
      const names: string[] = [];
      mountFn({
        formDef: formWithEvents('Before'),
        formEvent: (event) => {
          names.push(event.name);
        },
        onFormReady: (h) => (handle = h),
      });
      cy.get('[data-cy="name_textinput"]').should('exist');
      cy.then(() => replaceDefinition(handle, formWithEvents('After')));
      cy.get('[data-cy="name_textinput"]').type('x');
      cy.get('[data-cy="save_button"]').click();
      cy.wrap(names).should(() => {
        expect(names).to.deep.equal(['nameChangedAfter', 'savedAfter']);
      });
    });

    it('sends each change of a kept date input one time, with the new event name', () => {
      let handle!: FormHandle;
      const formWithDate = (suffix: string) =>
        formOf([
          {
            uid: 'birth',
            kind: 'input',
            type: 'dateInput',
            path: 'birth',
            label: `Birth date ${suffix}`,
            on: { change: `birthChanged${suffix}` },
          },
        ]);
      const names: string[] = [];
      const inputEvents = cy.spy().as('inputEvents');
      mountFn({
        localization: identityTranslator('en-US'),
        formDef: formWithDate('Before'),
        formEvent: (event) => {
          names.push(event.name);
        },
        onFormReady: (h) => (handle = h),
      });
      cy.get('gui-date').then(($date) => {
        $date[0].addEventListener('gui-input', inputEvents as unknown as EventListener);
        replaceDefinition(handle, formWithDate('After'));
      });
      cy.get(`#${testDomId('birth_label')}`).should('contain', 'Birth date After');
      // en-US has the parts in the order month, day, year.
      cy.get('gui-date input[data-type="month"]').click();
      cy.focused().type('06');
      cy.focused().type('25');
      cy.focused().type('2026');
      cy.get('@inputEvents').should('have.been.called');
      cy.wrap(names).should(() => {
        expect(names).to.have.length(inputEvents.callCount);
        expect(new Set(names)).to.deep.equal(new Set(['birthChangedAfter']));
      });
    });

    it('reports a definition that cannot be decoded, and the next definition recovers the same form', () => {
      let handle!: FormHandle;
      mountFn({ formDef: formOf([firstName]), onFormReady: (h) => (handle = h) });
      cy.get('[data-cy="firstName_textinput"]').type('Ada');
      cy.then(() => replaceDefinition(handle, '{ not json'));
      cy.get('.gui-form-health-error').should('exist');
      cy.then(() => replaceDefinition(handle, formOf([firstName, lastName])));
      cy.get('.gui-form-health-error').should('not.exist');
      cy.get('[data-cy="lastName_textinput"]').should('exist');
      cy.get('[data-cy="firstName_textinput"]').should('have.value', 'Ada');
    });

    it('still starts a new form for a new config', () => {
      let handle!: FormHandle;
      mountFn({ formDef: formOf([firstName]), onFormReady: (h) => (handle = h) });
      cy.get('[data-cy="firstName_textinput"]').type('Ada');
      cy.then(() => replaceDefinition(handle, formOf([firstName, lastName])));
      cy.get('[data-cy="lastName_textinput"]').should('exist');
      cy.then(() => handle.setConfig({ formDef: formOf([firstName]) }));
      cy.get('[data-cy="lastName_textinput"]').should('not.exist');
      cy.get('[data-cy="firstName_textinput"]').should('have.value', '');
    });

    it('shows the default fallback for a widget that was never computed, and the widget when the data or a new definition gives it values', () => {
      let handle!: FormHandle;
      mountFn({
        data: { price: 'abc' },
        formDef: formOf([totalAlert('Total: {{ $form.price.toFixed(2) }}')]),
        onFormReady: (h) => (handle = h),
      });
      cy.contains('.gui-widget-error', 'alert[total]').should('contain.text', '[40]');
      cy.get(`[id="${testDomId('total')}"]`).should('not.exist');
      cy.then(() => handle.setData({ price: 2 }));
      cy.get(`[id="${testDomId('total')}"]`).should('contain.text', 'Total: 2.00');
      cy.get('.gui-widget-error').should('not.exist');
      // A new definition of the same uid has no computed values yet, so its error shows the
      // fallback again.
      cy.then(() =>
        replaceDefinition(handle, formOf([totalAlert('Total: {{ $form.price.toUpperCase() }}')])),
      );
      cy.contains('.gui-widget-error', 'alert[total]').should('contain.text', '[40]');
      cy.get(`[id="${testDomId('total')}"]`).should('not.exist');
      cy.then(() => replaceDefinition(handle, formOf([totalAlert('Total: {{ $form.price }}')])));
      cy.get(`[id="${testDomId('total')}"]`).should('contain.text', 'Total: 2');
      cy.get('.gui-widget-error').should('not.exist');
    });

    it('shows the widgetErrorFallback of the form in the place of the default fallback, also for a new definition', () => {
      let handle!: FormHandle;
      mountFn({
        withCustomWidgetErrorFallback: true,
        formDef: formOf([firstName]),
        onFormReady: (h) => (handle = h),
      });
      cy.get('[data-cy="firstName_textinput"]').type('Ada');
      cy.then(() =>
        replaceDefinition(
          handle,
          formOf([firstName, totalAlert('Total: {{ $form.price.toFixed(2) }}')]),
        ),
      );
      cy.get(`.${CUSTOM_WIDGET_ERROR_CLASS}`)
        .should('have.attr', 'data-code', '40')
        .and('contain.text', 'total: [40] ');
      cy.get('.gui-widget-error').should('not.exist');
      cy.get('[data-cy="firstName_textinput"]').should('have.value', 'Ada');
      cy.then(() => handle.setData({ firstName: 'Ada', price: 3 }));
      cy.get(`[id="${testDomId('total')}"]`).should('contain.text', 'Total: 3.00');
      cy.get(`.${CUSTOM_WIDGET_ERROR_CLASS}`).should('not.exist');
    });
  });
};
