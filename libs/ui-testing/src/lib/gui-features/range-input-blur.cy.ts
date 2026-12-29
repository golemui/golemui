import { defineForm } from '@golemui/core';
import { afterTwoFrames, eventsNamed, type MountComponentFn } from '../utils';

const rangeInputs = [
  { type: 'rangeDateInput', element: 'gui-range-date', validatorType: 'range' },
  { type: 'rangeDateTimeInput', element: 'gui-range-date-time', validatorType: 'range' },
  { type: 'rangeTimeInput', element: 'gui-range-time', validatorType: 'range' },
  { type: 'multiRangeDateInput', element: 'gui-multi-range-date', validatorType: 'array' },
  { type: 'multiRangeDateTimeInput', element: 'gui-multi-range-date-time', validatorType: 'array' },
  { type: 'multiRangeTimeInput', element: 'gui-multi-range-time', validatorType: 'array' },
] as const;

const nameInput = { uid: 'name', kind: 'input', type: 'textinput', path: 'name' } as const;

/**
 * Registers the tests for the blur of the inputs that hold a range or a list of ranges.
 *
 * @param mountFn - Mounts a form with the options and the framework of the calling package.
 */
export const runRangeInputBlurTests = (mountFn: MountComponentFn) => {
  describe('The blur of a range input', () => {
    for (const { type, element, validatorType } of rangeInputs) {
      it(`should send one blur event when the focus leaves a ${type}, and none between its parts`, () => {
        const formEventHandler = cy.stub().as('formEventHandler');
        mountFn({
          formDef: defineForm({
            form: [
              { uid: 'range', kind: 'input', type, path: 'range', on: { blur: 'rangeLeft' } },
              nameInput,
            ],
          }),
          formEvent: formEventHandler,
        });
        const expectBlurEvents = (count: number) =>
          // The element waits one frame before it reports that the focus left.
          cy.then(afterTwoFrames).then(() => {
            expect(eventsNamed(formEventHandler, 'rangeLeft')).to.have.length(count);
          });

        cy.get(`${element} input`).should('have.length.at.least', 4);
        cy.get(`${element} input`).each(($part) => {
          cy.wrap($part).focus();
        });
        expectBlurEvents(0);

        cy.get('[data-cy="name_textinput"]').focus();
        expectBlurEvents(1);
        cy.then(() => {
          const [event] = eventsNamed(formEventHandler, 'rangeLeft');
          expect(event.detail).to.equal(undefined);
        });

        cy.get(`${element} input`).first().focus();
        cy.get('[data-cy="name_textinput"]').focus();
        expectBlurEvents(2);
      });

      it(`should show the error of an empty required ${type} when the focus leaves it`, () => {
        const message = 'Enter a range';
        mountFn({
          validateOn: 'blur',
          formDef: defineForm({
            form: [
              {
                uid: 'range',
                kind: 'input',
                type,
                path: 'range',
                validator: {
                  type: validatorType,
                  required: true,
                  messages: { required: message, invalid: message },
                },
              },
              nameInput,
            ],
          }),
        });

        cy.get(`${element} input`).first().focus();
        cy.get(`${element} input`).last().focus();
        cy.then(afterTwoFrames);
        cy.get('[data-cy="range_validator-error"]').should('not.exist');

        cy.get('[data-cy="name_textinput"]').focus();
        cy.get('[data-cy="range_validator-error"]').should('contain.text', message);
      });
    }
  });
};
