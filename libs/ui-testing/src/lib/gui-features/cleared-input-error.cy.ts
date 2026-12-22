import { defineForm } from '@golemui/core';
import { type FormHandle, type MountComponentFn } from '../utils';

const elementByWidgetType = {
  dateTimeCalendar: 'gui-date-time-calendar',
  dateTimePicker: 'gui-date-time-picker',
  rangeDateTimeCalendar: 'gui-range-date-time-calendar',
  rangeDateTimePicker: 'gui-range-date-time-picker',
  multiRangeDateTimeCalendar: 'gui-multi-range-date-time-calendar',
  multiRangeDateTimePicker: 'gui-multi-range-date-time-picker',
} as const;

export const runClearedInputErrorTests = (mountFn: MountComponentFn) => {
  describe('The empty message of gui-input-error', () => {
    for (const [widgetType, elementName] of Object.entries(elementByWidgetType)) {
      it(`should remove the error of a ${widgetType} from the form`, () => {
        mountFn({
          formDef: defineForm({
            form: [
              { uid: 'testSubject', kind: 'input', type: widgetType, path: 'when' },
              {
                uid: 'nextButton',
                kind: 'action',
                type: 'button',
                label: 'Next',
                disabled: { when: '$formIsInvalid' },
              },
            ],
          }),
        });
        // The element sends this event, so the test does not depend on how a user makes the error.
        const sendInputError = (message: string) =>
          cy.get(elementName).then(($element) => {
            $element[0].dispatchEvent(new CustomEvent('gui-input-error', { detail: { message } }));
          });

        cy.get('[data-cy="nextButton_button"]').should('not.be.disabled');

        sendInputError('The time is too late');
        cy.get('[data-cy="nextButton_button"]').should('be.disabled');

        sendInputError('');
        cy.get('[data-cy="nextButton_button"]').should('not.be.disabled');
        cy.get('[data-cy="testSubject_validator-errors"]').should('not.exist');
      });
    }
  });

  describe('setData after an incomplete date', () => {
    it('should remove the error when the input gets another value', () => {
      let handle!: FormHandle;
      mountFn({
        formDef: defineForm({
          form: [
            { uid: 'birth', kind: 'input', type: 'dateInput', path: 'birth' },
            { uid: 'name', kind: 'input', type: 'textinput', path: 'name' },
            {
              uid: 'nextButton',
              kind: 'action',
              type: 'button',
              label: 'Next',
              disabled: { when: '$formIsInvalid' },
            },
          ],
        }),
        onFormReady: (formHandle) => {
          handle = formHandle;
        },
      });

      cy.get('gui-date input').first().type('1');
      cy.get('[data-cy="name_textinput"]').click();
      cy.get('[data-cy="birth_validator-errors"]').should('exist');
      cy.get('[data-cy="nextButton_button"]').should('be.disabled');

      // The new data has no date, so the text that the user typed and its error stay.
      cy.then(() => handle.setData({ name: 'Ada' }));
      cy.get('[data-cy="name_textinput"]').should('have.value', 'Ada');
      cy.get('[data-cy="nextButton_button"]').should('be.disabled');

      cy.then(() => handle.setData({ name: 'Ada', birth: '2000-01-01' }));
      cy.get('[data-cy="birth_validator-errors"]').should('not.exist');
      cy.get('[data-cy="nextButton_button"]').should('not.be.disabled');
    });
  });
};
