import { type FormHealth, defineForm } from '@golemui/core';
import { type MountComponentFn } from '../utils';

export const runUidTests = (mountFn: MountComponentFn) => {
  describe('Field Uid', () => {
    it('should send an error when the same uid is used more than once', () => {
      mountFn({
        formDef: defineForm({
          form: [
            {
              uid: 'uid1',
              kind: 'input',
              type: 'textinput',
              label: 'Something 1',
              path: 'something1',
            },
            {
              uid: 'uid1',
              kind: 'display',
              type: 'alert',
              props: { text: 'You have been alerted' },
              include: { in: ['showAlert'] },
            },
          ],
        }),
      });

      // The first call, so an ok health before the error fails the test.
      cy.get('@formHealth')
        .its('firstCall.args.0')
        .should('deep.equal', {
          status: 'errored',
          message:
            '[21] Duplicate UID "uid1": Assigned to widget "textinput" at "something1" and "alert".',
          code: 21,
        } satisfies FormHealth);
    });

    it('should send an error when a uid is a name that every JavaScript object has', () => {
      mountFn({
        formDef: defineForm({
          form: [
            {
              uid: 'toString',
              kind: 'input',
              type: 'textinput',
              label: 'Something',
              path: 'something',
            },
          ],
        }),
      });

      cy.get('@formHealth')
        .its('firstCall.args.0')
        .should('deep.equal', {
          status: 'errored',
          message:
            '[22] form.children[0].uid: Uid "toString" is a name that every JavaScript object has. A uid cannot be constructor, hasOwnProperty, isPrototypeOf, propertyIsEnumerable, toLocaleString, toString, valueOf, __proto__, __defineGetter__, __defineSetter__, __lookupGetter__ or __lookupSetter__.',
          code: 22,
        } satisfies FormHealth);
    });

    it('should send an error when a written uid ends with an index in brackets', () => {
      mountFn({
        formDef: defineForm({
          form: [
            {
              uid: 'contacts',
              kind: 'input',
              type: 'repeater',
              path: 'contacts',
              props: {
                template: {
                  kind: 'layout',
                  type: 'grid',
                  children: [
                    {
                      uid: 'phone',
                      kind: 'input',
                      type: 'textinput',
                      label: 'Phone',
                      path: 'contacts.items.phone',
                    },
                  ],
                },
              },
            },
            {
              uid: 'phone[0]',
              kind: 'input',
              type: 'textinput',
              label: 'Other phone',
              path: 'outside',
            },
          ],
        }),
      });

      cy.get('@formHealth')
        .its('firstCall.args.0')
        .should('deep.equal', {
          status: 'errored',
          message:
            '[22] form.children[1].uid: Uid "phone[0]" ends with an index in brackets. The form adds the row indexes to the uids of the widgets of a repeater row, so a written uid cannot end with one.',
          code: 22,
        } satisfies FormHealth);
    });
  });
};
