import { defineForm, type FormEvent, type FormWidget, identityTranslator } from '@golemui/core';
import {
  accessibleNames,
  clearIconNames,
  drawIconNames,
  givesAccessibleNames,
} from '../accessible-names';
import {
  dictionaryTranslator,
  eventsNamed,
  expectNoDuplicateIds,
  type FormHandle,
  type MountComponentFn,
  testDomId,
  withTestFormName,
} from '../utils';

export const runRepeaterComponentTests = (baseMountFn: MountComponentFn) => {
  const mountFn = withTestFormName(baseMountFn);
  describe('Repeater Component', () => {
    const TEAMS_REPEATER_PATH = 'repeaters.teams';
    const DEVELOPERS_REPEATER_PATH = `${TEAMS_REPEATER_PATH}.items.developers`;
    const SKILLS_REPEATER_PATH = `${DEVELOPERS_REPEATER_PATH}.items.skills`;
    const SUBMIT_BUTTON_UID = 'submitBtn';

    const getFormDefinition = () =>
      defineForm({
        states: {
          limitReached: `$form.repeaters?.teams?.[0]?.developers?.length === 5`,
        },
        form: [
          {
            uid: '',
            kind: 'layout',
            type: 'grid',
            children: [
              {
                uid: 'teamRepeater',
                kind: 'input',
                type: 'repeater',
                path: TEAMS_REPEATER_PATH,
                props: {
                  addLabel: 'Add new team',
                  'addLabel.limitReached': `Limit Reached, you can't add more`,
                  removeLabel: 'Remove team',
                  template: {
                    kind: 'layout',
                    type: 'grid',
                    children: [
                      {
                        uid: 'teamName',
                        kind: 'input',
                        type: 'textinput',
                        path: `${TEAMS_REPEATER_PATH}.items.teamName`,
                        label: 'Team Name',
                        validator: { type: 'string', required: true },
                      },
                      {
                        uid: 'devRepeater',
                        kind: 'input',
                        type: 'repeater',
                        path: DEVELOPERS_REPEATER_PATH,
                        props: {
                          addLabel: 'Add new developer',
                          removeLabel: 'Remove developer',
                          template: {
                            kind: 'layout',
                            type: 'grid',
                            children: [
                              {
                                uid: 'firstName',
                                kind: 'input',
                                type: 'textinput',
                                label: 'First Name',
                                path: `${DEVELOPERS_REPEATER_PATH}.items.firstName`,
                                validator: { type: 'string', required: true },
                              },
                              {
                                uid: 'lastName',
                                kind: 'input',
                                type: 'textinput',
                                label: 'Last Name',
                                path: `${DEVELOPERS_REPEATER_PATH}.items.lastName`,
                              },
                              {
                                uid: 'skillRepeater',
                                kind: 'input',
                                type: 'repeater',
                                path: SKILLS_REPEATER_PATH,
                                props: {
                                  addLabel: 'Add new skill',
                                  removeLabel: 'Remove skill',
                                  template: {
                                    kind: 'layout',
                                    type: 'grid',
                                    children: [
                                      {
                                        uid: 'developerSkill',
                                        kind: 'input',
                                        type: 'textinput',
                                        path: `${SKILLS_REPEATER_PATH}.items.skill`,
                                        label: 'Skill',
                                        validator: { type: 'string', required: true },
                                      },
                                    ],
                                  },
                                },
                              },
                            ],
                          },
                        },
                      },
                    ],
                  },
                },
              },
            ],
          },
          {
            uid: SUBMIT_BUTTON_UID,
            kind: 'action',
            type: 'button',
            label: 'Login',
            actionType: 'submit',
          },
        ],
      });

    it('should render initial data correctly with complex paths', () => {
      const initialData = {
        repeaters: {
          teams: [
            {
              teamName: 'Team A',
              developers: [
                {
                  firstName: 'Alice',
                  lastName: 'Smith',
                  skills: [{ skill: 'JavaScript' }, { skill: 'React' }],
                },
              ],
            },
          ],
        },
      };

      mountFn({
        data: initialData,
        formDef: getFormDefinition(),
      });

      cy.get('[data-cy="teamName[0]_textinput"]').should('have.value', 'Team A');
      cy.get('[data-cy="firstName[0][0]_textinput"]').should('have.value', 'Alice');
      cy.get('[data-cy="lastName[0][0]_textinput"]').should('have.value', 'Smith');
      cy.get('[data-cy="developerSkill[0][0][0]_textinput"]').should('have.value', 'JavaScript');
      cy.get('[data-cy="developerSkill[0][0][1]_textinput"]').should('have.value', 'React');
    });

    it('should show "Limit Reached" label when collection hits the limit', () => {
      // Fill the collection to 5 items to trigger the 'limitReached' state
      const limitData = {
        repeaters: {
          teams: [
            {
              teamName: 'Team A',
              developers: new Array(5).fill({ firstName: 'User', lastName: 'Test', skills: [] }),
            },
          ],
        },
      };

      mountFn({
        data: limitData,
        formDef: getFormDefinition(),
      });

      cy.get('.gui-button').contains("Limit Reached, you can't add more").should('be.visible');
    });

    it('should trigger validation error on required field within the repeater', () => {
      const initialData = {
        repeaters: {
          teams: [
            {
              teamName: '',
              developers: [
                {
                  firstName: '',
                  lastName: 'Smith',
                  skills: [{ skill: 'JavaScript' }, { skill: '' }],
                },
              ],
            },
          ],
        },
      };

      mountFn({
        data: initialData,
        formDef: getFormDefinition(),
      });

      cy.get(`[data-cy="${SUBMIT_BUTTON_UID}_button"]`).click();

      // firstName[0][0] is required, so validation should trigger on that specific index
      cy.get('[data-cy="teamName[0]_validator-error"]').should('be.visible');
      cy.get('[data-cy="firstName[0][0]_validator-error"]').should('be.visible');
      cy.get('[data-cy="developerSkill[0][0][1]_validator-error"]').should('be.visible');
    });

    it('should remove items and maintain correct indexing in the DOM', () => {
      const initialData = {
        repeaters: {
          teams: [
            {
              teamName: 'Team A',
              developers: [
                {
                  firstName: 'Alice',
                  lastName: 'Smith',
                  skills: [{ skill: 'JavaScript' }, { skill: 'React' }],
                },
                {
                  firstName: 'John',
                  lastName: 'Doe',
                  skills: [{ skill: 'TypeScript' }, { skill: 'Angular' }],
                },
              ],
            },
          ],
        },
      };

      mountFn({
        data: initialData,
        formDef: getFormDefinition(),
      });

      // Click remove on the first row
      cy.get('.gui-button').contains('Remove developer').first().click();

      // The old second developer (John) should now be at index [0][0]
      cy.get('[data-cy="firstName[0][0]_textinput"]').should('have.value', 'John');
      cy.get('[data-cy="firstName[0][1]_textinput"]').should('not.exist');
    });

    it('should add and then remove items', () => {
      const initialData = {
        repeaters: {
          teams: [{ teamName: 'Team A', developers: [] }],
        },
      };

      mountFn({
        data: initialData,
        formDef: getFormDefinition(),
      });

      // Add three developers inside the existing team
      cy.get('.gui-button').contains('Add new developer').click();
      cy.get('.gui-button').contains('Add new developer').click();
      cy.get('.gui-button').contains('Add new developer').click();

      // Fill the text inputs
      cy.get('[data-cy="firstName[0][0]_textinput"]').type('First');
      cy.get('[data-cy="firstName[0][1]_textinput"]').type('Second');
      cy.get('[data-cy="firstName[0][2]_textinput"]').type('Third');

      // Click remove on the first row
      cy.get('.gui-button').contains('Remove developer').first().click();

      // The index [0][0] now should have "Second"
      cy.get('[data-cy="firstName[0][0]_textinput"]').should('have.value', 'Second');
      cy.get('[data-cy="firstName[0][1]_textinput"]').should('have.value', 'Third');
      cy.get('[data-cy="firstName[0][2]_textinput"]').should('not.exist');
    });

    it('removing the first row shifts the remaining values into the reused rows', () => {
      const ROWS_PATH = 'rows';
      const item = (field: string) => `${ROWS_PATH}.items.${field}`;
      mountFn({
        localization: identityTranslator('en-US'),
        data: {
          rows: [
            {
              name: 'Alice',
              age: 30,
              active: true,
              color: 'red',
              day: '2026-06-10',
              pick: '2026-06-11',
            },
            {
              name: 'Bob',
              age: 40,
              active: false,
              color: 'green',
              day: '2026-06-12',
              pick: '2026-06-13',
            },
            {
              name: 'Carol',
              age: 50,
              active: true,
              color: 'blue',
              day: '2026-06-14',
              pick: '2026-06-15',
            },
          ],
        },
        formDef: defineForm({
          form: [
            {
              uid: 'rowsRepeater',
              kind: 'input',
              type: 'repeater',
              path: ROWS_PATH,
              props: {
                addLabel: 'Add row',
                removeLabel: 'Remove row',
                template: {
                  kind: 'layout',
                  type: 'grid',
                  children: [
                    { uid: 'name', kind: 'input', type: 'textinput', path: item('name') },
                    { uid: 'age', kind: 'input', type: 'number', path: item('age') },
                    { uid: 'active', kind: 'input', type: 'checkbox', path: item('active') },
                    {
                      uid: 'color',
                      kind: 'input',
                      type: 'select',
                      path: item('color'),
                      props: { options: ['red', 'green', 'blue'] },
                    },
                    { uid: 'day', kind: 'input', type: 'dateInput', path: item('day') },
                    { uid: 'pick', kind: 'input', type: 'datePicker', path: item('pick') },
                  ],
                },
              },
            },
          ],
        }),
      });

      // The picker renders its own gui-date, so keep the two families apart
      const plainDateDay = 'gui-date:not(gui-date-picker gui-date) input[data-type="day"]';
      const pickerDateDay = 'gui-date-picker gui-date input[data-type="day"]';

      // Make every control in rows 1 and 2 dirty so a reused DOM node has to follow the store
      cy.get('[data-cy="name[1]_textinput"]').clear().type('Bob typed');
      cy.get('[data-cy="name[2]_textinput"]').clear().type('Carol typed');
      cy.get('[data-cy="age[1]_number"]').clear().type('41');
      cy.get('[data-cy="age[2]_number"]').clear().type('51').blur();
      cy.get('[data-cy="active[1]_checkbox"]').click();
      cy.get('[data-cy="active[2]_checkbox"]').click();
      cy.get('[data-cy="color[1]_select"]').select('blue');
      cy.get('[data-cy="color[2]_select"]').select('red');
      cy.get(plainDateDay).eq(1).clear().type('20');
      cy.get(plainDateDay).eq(2).clear().type('21');
      cy.get(pickerDateDay).eq(1).clear().type('22');
      cy.get(pickerDateDay).eq(2).clear().type('23').blur();

      cy.get('.gui-button').contains('Remove row').first().click();

      cy.get('[data-cy="name[0]_textinput"]').should('have.value', 'Bob typed');
      cy.get('[data-cy="name[1]_textinput"]').should('have.value', 'Carol typed');
      cy.get('[data-cy="name[2]_textinput"]').should('not.exist');
      cy.get('[data-cy="age[0]_number"]').should('have.value', '41');
      cy.get('[data-cy="age[1]_number"]').should('have.value', '51');
      cy.get('[data-cy="active[0]_checkbox"]').should('be.checked');
      cy.get('[data-cy="active[1]_checkbox"]').should('not.be.checked');
      cy.get('[data-cy="color[0]_select"]').should('have.value', 'blue');
      cy.get('[data-cy="color[1]_select"]').should('have.value', 'red');
      cy.get(plainDateDay).eq(0).should('have.value', '20');
      cy.get(plainDateDay).eq(1).should('have.value', '21');
      cy.get(pickerDateDay).eq(0).should('have.value', '22');
      cy.get(pickerDateDay).eq(1).should('have.value', '23');
    });

    it('should expose $formIsInvalid as true when a repeater item field has a validation error', () => {
      mountFn({
        data: {
          repeaters: {
            teams: [{ teamName: '' }],
          },
        },
        formDef: defineForm({
          form: [
            {
              uid: 'teamRepeater',
              kind: 'input',
              type: 'repeater',
              path: TEAMS_REPEATER_PATH,
              props: {
                addLabel: 'Add new team',
                removeLabel: 'Remove team',
                template: {
                  kind: 'layout',
                  type: 'grid',
                  children: [
                    {
                      uid: 'teamName',
                      kind: 'input',
                      type: 'textinput',
                      path: `${TEAMS_REPEATER_PATH}.items.teamName`,
                      label: 'Team Name',
                      validator: { type: 'string', required: true },
                    },
                  ],
                },
              },
            },
            {
              uid: SUBMIT_BUTTON_UID,
              kind: 'action',
              type: 'button',
              label: 'Submit',
              disabled: { when: '$formIsInvalid' },
              actionType: 'submit',
            },
          ],
        }),
      });

      // Initially $formIsInvalid is false -> submit button is enabled
      cy.get(`[data-cy="${SUBMIT_BUTTON_UID}_button"]`).should('not.have.attr', 'disabled');

      // Click submit with empty required teamName -> validation fires -> $formIsInvalid becomes true
      cy.get(`[data-cy="${SUBMIT_BUTTON_UID}_button"]`).click();
      cy.get('[data-cy="teamName[0]_validator-error"]').should('be.visible');
      cy.get(`[data-cy="${SUBMIT_BUTTON_UID}_button"]`).should('have.attr', 'disabled');

      // Fill the teamName field -> errors clear -> $formIsInvalid becomes false -> button re-enabled
      cy.get('[data-cy="teamName[0]_textinput"]').type('Alpha');
      cy.get('[data-cy="teamName[0]_validator-error"]').should('not.exist');
      cy.get(`[data-cy="${SUBMIT_BUTTON_UID}_button"]`).should('not.have.attr', 'disabled');
    });

    describe('states inside repeater items', () => {
      const getStatesFormDefinition = () =>
        defineForm({
          states: {
            isApple: `$form.company === 'appl'`,
            isMsoft: `$form.company === 'msf'`,
            companyHasBeenPicked: `$form.company !== undefined`,
          },
          form: [
            {
              uid: 'companySelect',
              kind: 'input',
              type: 'select',
              path: 'company',
              label: 'Company',
              props: { options: ['msf', 'appl'] },
            },
            {
              uid: 'teamRepeater',
              kind: 'input',
              type: 'repeater',
              path: TEAMS_REPEATER_PATH,
              props: {
                addLabel: 'Add new team',
                removeLabel: 'Remove team',
                template: {
                  kind: 'layout',
                  type: 'grid',
                  children: [
                    {
                      uid: 'pickCompanyAlert',
                      kind: 'display',
                      type: 'alert',
                      props: { level: 'warning', text: 'Pick a company' },
                      exclude: { from: ['companyHasBeenPicked'] },
                    },
                    {
                      uid: 'companyStatusAlert',
                      kind: 'display',
                      type: 'alert',
                      props: {
                        level: 'error',
                        'level.companyHasBeenPicked': 'success',
                        text: 'Company has been picked but is unknown',
                        'text.isApple': 'Company is Apple',
                        'text.isMsoft': 'Company is Msoft',
                      },
                      include: { in: ['companyHasBeenPicked'] },
                    },
                    {
                      uid: 'teamName',
                      kind: 'input',
                      type: 'textinput',
                      path: `${TEAMS_REPEATER_PATH}.items.teamName`,
                      label: 'Team Name',
                    },
                    {
                      uid: 'teamNameTypedAlert',
                      kind: 'display',
                      type: 'alert',
                      props: { level: 'success', text: 'Team name has been typed' },
                      include: { when: `$form.${TEAMS_REPEATER_PATH}.items?.teamName?.length > 0` },
                    },
                    {
                      uid: 'devRepeater',
                      kind: 'input',
                      type: 'repeater',
                      path: DEVELOPERS_REPEATER_PATH,
                      props: {
                        addLabel: 'Add new developer',
                        removeLabel: 'Remove developer',
                        template: {
                          kind: 'layout',
                          type: 'grid',
                          children: [
                            {
                              uid: 'firstNameAlert',
                              kind: 'display',
                              type: 'alert',
                              props: { level: 'success', text: 'First name has been provided' },
                              include: {
                                when: `$form.${DEVELOPERS_REPEATER_PATH}.items?.firstName?.length > 0`,
                              },
                            },
                            {
                              uid: 'firstName',
                              kind: 'input',
                              type: 'textinput',
                              label: 'First Name',
                              path: `${DEVELOPERS_REPEATER_PATH}.items.firstName`,
                            },
                          ],
                        },
                      },
                    },
                  ],
                },
              },
            },
          ],
        });

      it('should show/hide elements inside repeater items based on global states via include.in and exclude.from', () => {
        mountFn({
          data: { repeaters: { teams: [{}] } },
          formDef: getStatesFormDefinition(),
        });

        // pickCompanyAlert excludes from companyHasBeenPicked -> visible while no company is selected
        cy.get(`[id="${testDomId('pickCompanyAlert[0]')}"]`).should('be.visible');
        // companyStatusAlert includes in companyHasBeenPicked -> absent while no company is selected
        cy.get(`[id="${testDomId('companyStatusAlert[0]')}"]`).should('not.exist');

        cy.get('[data-cy="companySelect_select"]').select('appl');

        // After picking a company the visibility flips for both alerts
        cy.get(`[id="${testDomId('pickCompanyAlert[0]')}"]`).should('not.exist');
        cy.get(`[id="${testDomId('companyStatusAlert[0]')}"]`).should('be.visible');
      });

      it('should apply state-suffixed props to elements inside repeater items', () => {
        mountFn({
          data: { company: 'appl', repeaters: { teams: [{}] } },
          formDef: getStatesFormDefinition(),
        });

        // isApple is active -> 'text.isApple' prop overrides the default text
        cy.get(`[id="${testDomId('companyStatusAlert[0]')}"]`).should(
          'contain.text',
          'Company is Apple',
        );

        cy.get('[data-cy="companySelect_select"]').select('msf');

        // isMsoft is now active -> 'text.isMsoft' prop overrides the default text
        cy.get(`[id="${testDomId('companyStatusAlert[0]')}"]`).should(
          'contain.text',
          'Company is Msoft',
        );
      });

      it('should interpolate $item and $index independently per repeater item', () => {
        const LINE_ITEMS_PATH = 'lineItems';
        const getItemScopeFormDefinition = () =>
          defineForm({
            form: [
              {
                uid: 'lineItemsRepeater',
                kind: 'input',
                type: 'repeater',
                path: LINE_ITEMS_PATH,
                props: {
                  addLabel: 'Add line item',
                  removeLabel: 'Remove line item',
                  template: {
                    kind: 'layout',
                    type: 'grid',
                    children: [
                      {
                        uid: 'qty',
                        kind: 'input',
                        type: 'textinput',
                        path: `${LINE_ITEMS_PATH}.items.quantity`,
                        label: 'Quantity',
                      },
                      {
                        uid: 'rowTotal',
                        kind: 'display',
                        type: 'alert',
                        props: {
                          level: 'success',
                          text: 'Row {{$index + 1}} total: {{($item.quantity ?? 0) * 2}}',
                        },
                        include: { when: '$item.quantity !== undefined' },
                      },
                    ],
                  },
                },
              },
            ],
          });

        mountFn({
          data: { lineItems: [{ quantity: 2 }, { quantity: 5 }, {}] },
          formDef: getItemScopeFormDefinition(),
        });

        // Each row reads its own $item and $index
        cy.get(`[id="${testDomId('rowTotal[0]')}"]`).should('contain.text', 'Row 1 total: 4');
        cy.get(`[id="${testDomId('rowTotal[1]')}"]`).should('contain.text', 'Row 2 total: 10');
        // include.when with $item: quantity is undefined on the third item
        cy.get(`[id="${testDomId('rowTotal[2]')}"]`).should('not.exist');

        // Typing in row 1 must only affect row 1's total
        cy.get('[data-cy="qty[1]_textinput"]').clear();
        cy.get('[data-cy="qty[1]_textinput"]').type('7');
        cy.get(`[id="${testDomId('rowTotal[1]')}"]`).should('contain.text', 'Row 2 total: 14');
        cy.get(`[id="${testDomId('rowTotal[0]')}"]`).should('contain.text', 'Row 1 total: 4');

        // Removing row 0 rebinds $item/$index: the old row 1 becomes row 0
        cy.get('.gui-button').contains('Remove line item').first().click();
        cy.get(`[id="${testDomId('rowTotal[0]')}"]`).should('contain.text', 'Row 1 total: 14');
        cy.get(`[id="${testDomId('rowTotal[1]')}"]`).should('not.exist');
      });

      it('should render markdownText displays with $item interpolation inside repeater items', () => {
        const LINE_ITEMS_PATH = 'invoiceLines';
        const getMarkdownItemScopeFormDefinition = () =>
          defineForm({
            form: [
              {
                uid: 'invoiceLinesRepeater',
                kind: 'input',
                type: 'repeater',
                path: LINE_ITEMS_PATH,
                props: {
                  addLabel: 'Add invoice line',
                  removeLabel: 'Remove invoice line',
                  template: {
                    kind: 'layout',
                    type: 'grid',
                    children: [
                      {
                        uid: 'lineQty',
                        kind: 'input',
                        type: 'textinput',
                        path: `${LINE_ITEMS_PATH}.items.quantity`,
                        label: 'Quantity',
                      },
                      {
                        uid: 'lineTotalMd',
                        kind: 'display',
                        type: 'markdownText',
                        props: {
                          md: 'Row {{$index + 1}} total: {{($item.quantity ?? 0) * 2}}',
                        },
                        include: { when: '$item.quantity !== undefined' },
                      },
                    ],
                  },
                },
              },
            ],
          });

        mountFn({
          data: { invoiceLines: [{ quantity: 2 }, {}] },
          formDef: getMarkdownItemScopeFormDefinition(),
          // The markdown widget renders nothing without a parser; a passthrough
          // parser keeps the test dependency-free while still proving the
          // dependency reaches the component and the interpolated text renders.
          dependencies: { markdown: { parse: (markdown: string) => markdown } },
        });

        // Interpolated $item/$index content must actually render in the DOM
        cy.get(`[id="${testDomId('lineTotalMd[0]')}"]`).should('contain.text', 'Row 1 total: 4');
        // include.when with $item: quantity is undefined on the second item
        cy.get(`[id="${testDomId('lineTotalMd[1]')}"]`).should('not.exist');

        // Editing the row updates the rendered markdown
        cy.get('[data-cy="lineQty[0]_textinput"]').clear();
        cy.get('[data-cy="lineQty[0]_textinput"]').type('5');
        cy.get(`[id="${testDomId('lineTotalMd[0]')}"]`).should('contain.text', 'Row 1 total: 10');
      });

      it('should scope $item and $index to the innermost item in nested repeaters', () => {
        const ORDERS_PATH = 'orders';
        const LINES_PATH = `${ORDERS_PATH}.items.lines`;
        const getNestedItemScopeFormDefinition = () =>
          defineForm({
            form: [
              {
                uid: 'orderRepeater',
                kind: 'input',
                type: 'repeater',
                path: ORDERS_PATH,
                props: {
                  addLabel: 'Add order',
                  removeLabel: 'Remove order',
                  template: {
                    kind: 'layout',
                    type: 'grid',
                    children: [
                      {
                        uid: 'customer',
                        kind: 'input',
                        type: 'textinput',
                        path: `${ORDERS_PATH}.items.customer`,
                        label: 'Customer',
                      },
                      {
                        uid: 'lineRepeater',
                        kind: 'input',
                        type: 'repeater',
                        path: LINES_PATH,
                        props: {
                          addLabel: 'Add line',
                          removeLabel: 'Remove line',
                          template: {
                            kind: 'layout',
                            type: 'grid',
                            children: [
                              {
                                uid: 'qty',
                                kind: 'input',
                                type: 'textinput',
                                path: `${LINES_PATH}.items.quantity`,
                                label: 'Quantity',
                              },
                              {
                                uid: 'lineSubtotal',
                                kind: 'display',
                                type: 'alert',
                                props: {
                                  level: 'success',
                                  text: 'Line {{$index + 1}} subtotal: {{($item.quantity ?? 0) * ($item.price ?? 0)}}',
                                },
                                include: { when: '$item.quantity !== undefined' },
                              },
                            ],
                          },
                        },
                      },
                    ],
                  },
                },
              },
            ],
          });

        mountFn({
          data: {
            orders: [
              {
                customer: 'Acme',
                lines: [{ quantity: 2, price: 10 }, { quantity: 1, price: 5 }, {}],
              },
              { customer: 'Globex', lines: [{ quantity: 3, price: 4 }] },
            ],
          },
          formDef: getNestedItemScopeFormDefinition(),
        });

        // $item and $index are the innermost line, so each line reads its own values.
        // $index restarts at 0 inside every order's line repeater.
        cy.get(`[id="${testDomId('lineSubtotal[0][0]')}"]`).should(
          'contain.text',
          'Line 1 subtotal: 20',
        );
        cy.get(`[id="${testDomId('lineSubtotal[0][1]')}"]`).should(
          'contain.text',
          'Line 2 subtotal: 5',
        );
        // The first line of the second order is index 0 again and reads its own $item (3 * 4).
        cy.get(`[id="${testDomId('lineSubtotal[1][0]')}"]`).should(
          'contain.text',
          'Line 1 subtotal: 12',
        );
        // include.when with $item: the third line of the first order has no quantity
        cy.get(`[id="${testDomId('lineSubtotal[0][2]')}"]`).should('not.exist');

        // Typing in the second order's line only affects that line's subtotal
        cy.get('[data-cy="qty[1][0]_textinput"]').clear();
        cy.get('[data-cy="qty[1][0]_textinput"]').type('10');
        cy.get(`[id="${testDomId('lineSubtotal[1][0]')}"]`).should(
          'contain.text',
          'Line 1 subtotal: 40',
        );
        cy.get(`[id="${testDomId('lineSubtotal[0][0]')}"]`).should(
          'contain.text',
          'Line 1 subtotal: 20',
        );
      });

      it('should evaluate index-aware include.when expressions independently per repeater item', () => {
        mountFn({
          data: {
            repeaters: {
              teams: [
                { teamName: 'Alpha', developers: [{ firstName: 'Alice' }, { firstName: '' }] },
                { teamName: '', developers: [] },
              ],
            },
          },
          formDef: getStatesFormDefinition(),
        });

        // Team at index 0 has a teamName -> alert is present
        cy.get(`[id="${testDomId('teamNameTypedAlert[0]')}"]`).should('be.visible');
        // Team at index 1 has no teamName -> alert is absent
        cy.get(`[id="${testDomId('teamNameTypedAlert[1]')}"]`).should('not.exist');

        // Developer [0][0] has a firstName -> alert is present for that specific item
        cy.get(`[id="${testDomId('firstNameAlert[0][0]')}"]`).should('be.visible');
        // Developer [0][1] has no firstName -> alert is absent for that specific item
        cy.get(`[id="${testDomId('firstNameAlert[0][1]')}"]`).should('not.exist');
      });
    });

    describe('layouts nested in a repeater row', () => {
      const NESTED_ROWS_PATH = 'nestedRows';
      const nestedRowsData = {
        nestedRows: [
          { first: 'Alice', second: 'Ann' },
          { first: 'Bob', second: 'Bea' },
        ],
      };

      const threeNestedRowsData = {
        nestedRows: [
          { first: 'Alice', second: 'Ann' },
          { first: 'Bob', second: 'Bea' },
          { first: 'Carol', second: 'Cid' },
        ],
      };

      const tabsRowsForm = (tabsOn?: Record<string, string>) =>
        defineForm({
          form: [
            {
              uid: 'nestedRowsRepeater',
              kind: 'input',
              type: 'repeater',
              path: NESTED_ROWS_PATH,
              props: {
                addLabel: 'Add row',
                removeLabel: 'Remove row',
                template: {
                  uid: 'rowTabs',
                  kind: 'layout',
                  type: 'tabs',
                  ...(tabsOn ? { on: tabsOn } : {}),
                  props: {
                    renderMode: 'activeOnly',
                    tabs: [
                      { uid: 'firstPanel', label: 'First' },
                      { uid: 'secondPanel', label: 'Second' },
                    ],
                  },
                  children: [
                    {
                      uid: 'firstPanel',
                      kind: 'input',
                      type: 'textinput',
                      path: `${NESTED_ROWS_PATH}.items.first`,
                      label: 'First',
                      on: { load: 'firstPanelLoaded' },
                    },
                    {
                      uid: 'secondPanel',
                      kind: 'input',
                      type: 'textinput',
                      path: `${NESTED_ROWS_PATH}.items.second`,
                      label: 'Second',
                    },
                  ],
                },
              },
            },
          ],
        });

      const accordionRowsForm = () =>
        defineForm({
          form: [
            {
              uid: 'nestedRowsRepeater',
              kind: 'input',
              type: 'repeater',
              path: NESTED_ROWS_PATH,
              props: {
                addLabel: 'Add row',
                removeLabel: 'Remove row',
                template: {
                  uid: 'rowAccordion',
                  kind: 'layout',
                  type: 'accordion',
                  props: {
                    renderMode: 'activeOnly',
                    defaultOpen: { firstSection: true },
                    sections: [
                      { uid: 'firstSection', label: 'First' },
                      { uid: 'secondSection', label: 'Second' },
                    ],
                  },
                  children: [
                    {
                      uid: 'firstSection',
                      kind: 'input',
                      type: 'textinput',
                      path: `${NESTED_ROWS_PATH}.items.first`,
                      label: 'First',
                    },
                    {
                      uid: 'secondSection',
                      kind: 'input',
                      type: 'textinput',
                      path: `${NESTED_ROWS_PATH}.items.second`,
                      label: 'Second',
                    },
                  ],
                },
              },
            },
          ],
        });

      it('renders the active panel of a tabs layout in every repeater row', () => {
        mountFn({
          localization: identityTranslator('en-US'),
          data: nestedRowsData,
          formDef: tabsRowsForm(),
        });

        // Every row shows its own value in the tab that is open by default
        cy.get('[data-cy="firstPanel[0]_textinput"]').should('have.value', 'Alice');
        cy.get('[data-cy="firstPanel[1]_textinput"]').should('have.value', 'Bob');
        cy.get('[data-cy="secondPanel[0]_textinput"]').should('not.exist');

        // Switching a tab in the second row opens that row's panel only
        cy.get('[data-cy="tab_rowTabs[1]_secondPanel"]').click();
        cy.get('[data-cy="secondPanel[1]_textinput"]').should('have.value', 'Bea');
        cy.get('[data-cy="secondPanel[0]_textinput"]').should('not.exist');

        // Each row's tabs address their own panel, the layout uid carries the row index
        cy.get('[data-cy="tab_rowTabs[0]_firstPanel"]').should(
          'have.attr',
          'aria-controls',
          `${testDomId('rowTabs[0]')}_tabpanel_firstPanel`,
        );
        cy.get('[data-cy="tab_rowTabs[1]_secondPanel"]').should(
          'have.attr',
          'aria-controls',
          `${testDomId('rowTabs[1]')}_tabpanel_secondPanel`,
        );
        expectNoDuplicateIds();
      });

      it('renders the open section of an accordion in every repeater row', () => {
        mountFn({
          localization: identityTranslator('en-US'),
          data: nestedRowsData,
          formDef: accordionRowsForm(),
        });

        // Every row shows its own value in the section that is open by default
        cy.get('[data-cy="firstSection[0]_textinput"]').should('have.value', 'Alice');
        cy.get('[data-cy="firstSection[1]_textinput"]').should('have.value', 'Bob');
        cy.get('[data-cy="secondSection[1]_textinput"]').should('not.exist');

        // The section buttons carry the layout uid with its row index, so address the second row
        cy.get(`[id="${testDomId('rowAccordion[1]')}_accordion_button_secondSection"]`).click();
        cy.get('[data-cy="secondSection[1]_textinput"]').should('have.value', 'Bea');
        cy.get('[data-cy="secondSection[0]_textinput"]').should('not.exist');

        // Each row's region is labelled by its own row's header
        cy.get(`[id="${testDomId('rowAccordion[0]')}_accordion_section_firstSection"]`).should(
          'have.attr',
          'aria-labelledby',
          `${testDomId('rowAccordion[0]')}_accordion_button_firstSection`,
        );
        cy.get(`[id="${testDomId('rowAccordion[1]')}_accordion_section_secondSection"]`).should(
          'have.attr',
          'aria-labelledby',
          `${testDomId('rowAccordion[1]')}_accordion_button_secondSection`,
        );
        expectNoDuplicateIds();
      });

      it('a hidden section child renders no section', () => {
        mountFn({
          localization: identityTranslator('en-US'),
          data: {
            nestedRows: [
              { first: 'Alice', second: 'Ann' },
              { first: 'Bob', second: '' },
            ],
          },
          formDef: defineForm({
            form: [
              {
                uid: 'nestedRowsRepeater',
                kind: 'input',
                type: 'repeater',
                path: NESTED_ROWS_PATH,
                props: {
                  addLabel: 'Add row',
                  removeLabel: 'Remove row',
                  template: {
                    uid: 'rowAccordion',
                    kind: 'layout',
                    type: 'accordion',
                    props: {
                      defaultOpen: { firstSection: true, secondSection: true },
                      sections: [
                        { uid: 'firstSection', label: 'First' },
                        { uid: 'secondSection', label: 'Second' },
                      ],
                    },
                    children: [
                      {
                        uid: 'firstSection',
                        kind: 'input',
                        type: 'textinput',
                        path: `${NESTED_ROWS_PATH}.items.first`,
                        label: 'First',
                      },
                      {
                        uid: 'secondSection',
                        kind: 'input',
                        type: 'textinput',
                        path: `${NESTED_ROWS_PATH}.items.second`,
                        label: 'Second',
                        include: { when: '$item.second?.length > 0' },
                      },
                    ],
                  },
                },
              },
            ],
          }),
        });

        // The second row's `second` value is empty, so its section child is hidden
        cy.get('[data-cy="secondSection[0]_textinput"]').should('have.value', 'Ann');
        cy.get('[data-cy="secondSection[1]_textinput"]').should('not.exist');

        // The header button still renders in both rows, the region only where the child exists
        cy.get(`[id="${testDomId('rowAccordion[0]')}_accordion_button_secondSection"]`).should(
          'exist',
        );
        cy.get(`[id="${testDomId('rowAccordion[1]')}_accordion_button_secondSection"]`).should(
          'exist',
        );
        cy.get(`[id="${testDomId('rowAccordion[0]')}_accordion_section_secondSection"]`).should(
          'exist',
        );
        cy.get(`[id="${testDomId('rowAccordion[1]')}_accordion_section_secondSection"]`).should(
          'not.exist',
        );
      });

      it('keeps the selected tab at its row position when an earlier row is removed', () => {
        mountFn({
          localization: identityTranslator('en-US'),
          data: threeNestedRowsData,
          formDef: tabsRowsForm(),
        });

        cy.get('[data-cy="tab_rowTabs[1]_secondPanel"]').click();
        cy.get('[data-cy="secondPanel[1]_textinput"]').should('have.value', 'Bea');

        cy.get('.gui-repeater__remove-btn').eq(0).click();

        // Rows are identified by their position, so the selected tab stays at index 1
        cy.get('[data-cy="secondPanel[1]_textinput"]').should('have.value', 'Cid');
        cy.get('[data-cy="firstPanel[1]_textinput"]').should('not.exist');
        cy.get('[data-cy="firstPanel[0]_textinput"]').should('have.value', 'Bob');
        cy.get('[data-cy="secondPanel[0]_textinput"]').should('not.exist');
        cy.get('[data-cy="firstPanel[2]_textinput"]').should('not.exist');
        cy.get('[data-cy="secondPanel[2]_textinput"]').should('not.exist');
        expectNoDuplicateIds();
      });

      it('keeps the open accordion section at its row position when an earlier row is removed', () => {
        mountFn({
          localization: identityTranslator('en-US'),
          data: threeNestedRowsData,
          formDef: accordionRowsForm(),
        });

        cy.get(`[id="${testDomId('rowAccordion[1]')}_accordion_button_secondSection"]`).click();
        cy.get('[data-cy="secondSection[1]_textinput"]').should('have.value', 'Bea');

        cy.get('.gui-repeater__remove-btn').eq(0).click();

        cy.get('[data-cy="secondSection[1]_textinput"]').should('have.value', 'Cid');
        cy.get('[data-cy="firstSection[1]_textinput"]').should('have.value', 'Carol');
        cy.get('[data-cy="firstSection[0]_textinput"]').should('have.value', 'Bob');
        cy.get('[data-cy="secondSection[0]_textinput"]').should('not.exist');
        cy.get('[data-cy="firstSection[2]_textinput"]').should('not.exist');
        expectNoDuplicateIds();
      });

      it('drops the open accordion section of the last row position when an earlier row is removed', () => {
        mountFn({
          localization: identityTranslator('en-US'),
          data: nestedRowsData,
          formDef: accordionRowsForm(),
        });

        cy.get(`[id="${testDomId('rowAccordion[1]')}_accordion_button_secondSection"]`).click();
        cy.get('[data-cy="secondSection[1]_textinput"]').should('have.value', 'Bea');

        cy.get('.gui-repeater__remove-btn').eq(0).click();

        cy.get('[data-cy="firstSection[0]_textinput"]').should('have.value', 'Bob');
        cy.get('[data-cy="secondSection[0]_textinput"]').should('not.exist');
        cy.get('[data-cy="firstSection[1]_textinput"]').should('not.exist');

        // A row added at index 1 opens only the default section
        cy.get('.gui-button').contains('Add row').click();
        cy.get('[data-cy="firstSection[1]_textinput"]').should('have.value', '');
        cy.get('[data-cy="secondSection[1]_textinput"]').should('not.exist');
      });

      it('keeps the selected tab of every row when the host reverses the rows, without a new load', () => {
        const formEventHandler = cy.stub().as('formEventHandler');
        const loadCallCount = () =>
          formEventHandler.getCalls().filter((call) => call.args[0].name === 'firstPanelLoaded')
            .length;
        let handle!: FormHandle;

        mountFn({
          localization: identityTranslator('en-US'),
          data: nestedRowsData,
          formDef: tabsRowsForm(),
          formEvent: formEventHandler,
          onFormReady: (formHandle) => {
            handle = formHandle;
          },
        });

        cy.get('[data-cy="tab_rowTabs[1]_secondPanel"]').click();
        cy.get('[data-cy="secondPanel[1]_textinput"]').should('have.value', 'Bea');
        cy.get('@formEventHandler').should(() => expect(loadCallCount()).to.equal(2));

        cy.then(() =>
          handle.setData({
            nestedRows: [
              { first: 'Bob', second: 'Bea' },
              { first: 'Alice', second: 'Ann' },
            ],
          }),
        );

        cy.get('[data-cy="firstPanel[0]_textinput"]').should('have.value', 'Bob');
        cy.get('[data-cy="secondPanel[1]_textinput"]').should('have.value', 'Ann');
        cy.get('[data-cy="secondPanel[0]_textinput"]').should('not.exist');
        cy.get('[data-cy="firstPanel[1]_textinput"]').should('not.exist');

        // Opening the first tab of row 1 again mounts its panel and sends one load. A load sent by
        // setData would make the count 4.
        cy.get('[data-cy="tab_rowTabs[1]_firstPanel"]').click();
        cy.get('[data-cy="firstPanel[1]_textinput"]').should('have.value', 'Alice');
        cy.get('@formEventHandler').should(() => expect(loadCallCount()).to.equal(3));
      });

      it('keeps the selected tab of the existing rows when a row is added', () => {
        mountFn({
          localization: identityTranslator('en-US'),
          data: nestedRowsData,
          formDef: tabsRowsForm(),
        });

        cy.get('[data-cy="tab_rowTabs[1]_secondPanel"]').click();
        cy.get('[data-cy="secondPanel[1]_textinput"]').should('have.value', 'Bea');

        cy.get('.gui-button').contains('Add row').click();

        cy.get('[data-cy="firstPanel[2]_textinput"]').should('have.value', '');
        cy.get('[data-cy="secondPanel[2]_textinput"]').should('not.exist');
        cy.get('[data-cy="secondPanel[1]_textinput"]').should('have.value', 'Bea');
        cy.get('[data-cy="firstPanel[0]_textinput"]').should('have.value', 'Alice');
        cy.get('[data-cy="secondPanel[0]_textinput"]').should('not.exist');
      });

      it('sends the row of the tabs with a tab change in a row', () => {
        const formEventHandler = cy.stub().as('formEventHandler');
        mountFn({
          localization: identityTranslator('en-US'),
          data: nestedRowsData,
          formDef: tabsRowsForm({ change: 'rowTabChanged' }),
          formEvent: formEventHandler,
        });

        cy.get('[data-cy="tab_rowTabs[1]_secondPanel"]').click();

        cy.get('@formEventHandler').should(() => {
          const events = eventsNamed(formEventHandler, 'rowTabChanged');
          expect(events).to.have.length(1);
          expect(events[0].detail).to.equal('secondPanel');
          expect(events[0].row).to.deep.equal({
            index: 1,
            indexes: [1],
            path: 'nestedRows.1',
          });
        });
      });
    });

    describe('row positions after a removal', () => {
      const ROWS_PATH = 'rows';
      const item = (field: string) => `${ROWS_PATH}.items.${field}`;

      const rowsForm = (children: FormWidget<string>[]) =>
        defineForm({
          form: [
            {
              uid: 'rowsRepeater',
              kind: 'input',
              type: 'repeater',
              path: ROWS_PATH,
              props: {
                addLabel: 'Add row',
                removeLabel: 'Remove row',
                template: { kind: 'layout', type: 'grid', children },
              },
            },
          ],
        });

      it('shifts the values of a toggle and a textarea into the rows that stay', () => {
        mountFn({
          data: {
            rows: [
              { name: 'Alice', active: true, note: 'note A' },
              { name: 'Bob', active: false, note: 'note B' },
              { name: 'Carol', active: false, note: 'note C' },
            ],
          },
          formDef: rowsForm([
            { uid: 'name', kind: 'input', type: 'textinput', path: item('name') },
            { uid: 'active', kind: 'input', type: 'toggle', path: item('active') },
            { uid: 'note', kind: 'input', type: 'textarea', path: item('note') },
          ]),
        });

        // Make the last row dirty so the row that takes its values has to follow the store
        cy.get('[data-cy="active[2]_toggle"]').click({ force: true }).should('be.checked');
        cy.get('[data-cy="note[2]_textarea"]').clear().type('note C typed');

        cy.get('.gui-repeater__remove-btn').eq(1).click();

        cy.get('[data-cy="name[0]_textinput"]').should('have.value', 'Alice');
        cy.get('[data-cy="active[0]_toggle"]').should('be.checked');
        cy.get('[data-cy="note[0]_textarea"]').should('have.value', 'note A');
        cy.get('[data-cy="name[1]_textinput"]').should('have.value', 'Carol');
        cy.get('[data-cy="active[1]_toggle"]').should('be.checked');
        cy.get('[data-cy="note[1]_textarea"]').should('have.value', 'note C typed');
        cy.get('[data-cy="name[2]_textinput"]').should('not.exist');
        cy.get('[data-cy="active[2]_toggle"]').should('not.exist');
        cy.get('[data-cy="note[2]_textarea"]').should('not.exist');
      });

      it('keeps a revealed password at its row position when an earlier row is removed', () => {
        mountFn({
          data: {
            rows: [{ secret: 'secret A' }, { secret: 'secret B' }, { secret: 'secret C' }],
          },
          formDef: rowsForm([
            { uid: 'secret', kind: 'input', type: 'password', path: item('secret') },
          ]),
        });

        cy.get('.gui-password__toggle').eq(1).click();
        cy.get('[data-cy="secret[1]_password"]').should('have.attr', 'type', 'text');

        cy.get('.gui-repeater__remove-btn').eq(0).click();

        cy.get('[data-cy="secret[0]_password"]').should('have.value', 'secret B');
        cy.get('[data-cy="secret[0]_password"]').should('have.attr', 'type', 'password');
        cy.get('[data-cy="secret[1]_password"]').should('have.value', 'secret C');
        cy.get('[data-cy="secret[1]_password"]').should('have.attr', 'type', 'text');
        cy.get('[data-cy="secret[2]_password"]').should('not.exist');
      });

      it('shifts the teams and their nested rows when a team is removed', () => {
        const formSubmitHandler = cy.stub().as('formSubmitHandler');
        // Every rendered field has a value, so the submitted rows have no undefined fields
        const alice = { firstName: 'Alice', lastName: 'Smith', skills: [] };
        const john = { firstName: 'John', lastName: 'Doe', skills: [] };
        const jane = { firstName: 'Jane', lastName: 'Roe', skills: [] };
        mountFn({
          data: {
            repeaters: {
              teams: [
                { teamName: 'T0', developers: [alice] },
                { teamName: 'T1', developers: [john, jane] },
              ],
            },
          },
          formDef: getFormDefinition(),
          formSubmit: formSubmitHandler,
        });

        cy.get('.gui-repeater__remove-btn').filter(':contains("Remove team")').eq(0).click();

        cy.get('[data-cy="teamName[0]_textinput"]').should('have.value', 'T1');
        cy.get('[data-cy="firstName[0][0]_textinput"]').should('have.value', 'John');
        cy.get('[data-cy="firstName[0][1]_textinput"]').should('have.value', 'Jane');
        cy.get('[data-cy="teamName[1]_textinput"]').should('not.exist');
        cy.get('[data-cy="firstName[1][0]_textinput"]').should('not.exist');

        cy.get(`[data-cy="${SUBMIT_BUTTON_UID}_button"]`).click();
        cy.get('@formSubmitHandler').should('have.been.calledOnce');
        cy.get('@formSubmitHandler').then((stub: any) => {
          expect(stub.getCall(0).args[0].data).to.deep.equal({
            repeaters: {
              teams: [{ teamName: 'T1', developers: [john, jane] }],
            },
          });
        });

        // A new team starts with an empty nested repeater
        cy.get('.gui-button').contains('Add new team').click();
        cy.get('[data-cy="teamName[1]_textinput"]').should('have.value', '');
        cy.get(`[id="${testDomId('devRepeater[1]')}"]`).should('exist');
        cy.get('[data-cy="firstName[1][0]_textinput"]').should('not.exist');
      });

      it('renders unique ids with the shifted indexes after an add, a remove and a nested remove', () => {
        mountFn({
          data: {
            repeaters: {
              teams: [
                { teamName: 'T0', developers: [{ firstName: 'A' }] },
                {
                  teamName: 'T1',
                  developers: [{ firstName: 'B' }, { firstName: 'C' }, { firstName: 'D' }],
                },
              ],
            },
          },
          formDef: getFormDefinition(),
        });

        cy.get('.gui-button').contains('Add new team').click();
        cy.get('[data-cy="teamName[2]_textinput"]').should('exist');
        cy.get('.gui-repeater__remove-btn').filter(':contains("Remove team")').eq(0).click();
        cy.get('[data-cy="teamName[2]_textinput"]').should('not.exist');
        cy.get('.gui-repeater__remove-btn').filter(':contains("Remove developer")').eq(1).click();

        cy.get('gui-textinput input[data-cy$="_textinput"]').should(($elements) => {
          const order = $elements.toArray().map((element) => element.getAttribute('data-cy'));
          expect(order).to.deep.equal([
            'teamName[0]_textinput',
            'firstName[0][0]_textinput',
            'lastName[0][0]_textinput',
            'firstName[0][1]_textinput',
            'lastName[0][1]_textinput',
            'teamName[1]_textinput',
          ]);
        });
        cy.get('[data-cy="teamName[0]_textinput"]').should('have.value', 'T1');
        cy.get('[data-cy="firstName[0][0]_textinput"]').should('have.value', 'B');
        cy.get('[data-cy="firstName[0][1]_textinput"]').should('have.value', 'D');
        cy.get('[data-cy="teamName[1]_textinput"]').should('have.value', '');
        cy.get(`.gui-repeater__main-card[id^="${testDomId('devRepeater')}"]`).should(
          ($elements) => {
            const ids = $elements.toArray().map((element) => element.id);
            expect(ids).to.deep.equal([testDomId('devRepeater[0]'), testDomId('devRepeater[1]')]);
          },
        );
        expectNoDuplicateIds();
      });
    });

    describe('row state after a removal', () => {
      const nameInput = (index: number) => `[data-cy="name[${index}]_textinput"]`;
      const nameError = (index: number) => `[data-cy="name[${index}]_validator-error"]`;
      const removeButton = (index: number) => cy.get('.gui-repeater__remove-btn').eq(index);
      const addButton = () => cy.get('.gui-repeater__add-btn');

      const peopleForm = (extraWidgets: FormWidget<string>[] = []) =>
        defineForm({
          form: [
            {
              uid: 'people',
              kind: 'input',
              type: 'repeater',
              path: 'people',
              props: {
                template: {
                  kind: 'layout',
                  type: 'grid',
                  children: [
                    {
                      uid: 'name',
                      kind: 'input',
                      type: 'textinput',
                      path: 'people.items.name',
                      validator: { type: 'string', required: true },
                    },
                  ],
                },
              },
            },
            ...extraWidgets,
          ],
        });

      it('moves a shown error with its row when an earlier row is removed', () => {
        mountFn({
          data: { people: [{ name: 'Alice' }, { name: 'Bob' }] },
          formDef: peopleForm(),
        });

        cy.get(nameInput(1)).clear().blur();
        cy.get(nameError(1)).should('be.visible');
        cy.get(nameError(0)).should('not.exist');

        removeButton(0).click();

        cy.get(nameInput(0)).should('have.value', '');
        cy.get(nameError(0)).should('be.visible');
        cy.get(nameInput(1)).should('not.exist');

        addButton().click();
        cy.get(nameInput(1)).should('have.value', '');
        cy.get(nameError(0)).should('be.visible');
        cy.get(nameError(1)).should('not.exist');
      });

      it('removes the error of the removed row, so the row that takes its position shows none', () => {
        mountFn({
          data: { people: [{ name: 'Alice' }, { name: 'Bob' }] },
          formDef: peopleForm(),
        });

        cy.get(nameInput(0)).clear().blur();
        cy.get(nameError(0)).should('be.visible');

        removeButton(0).click();

        cy.get(nameInput(0)).should('have.value', 'Bob');
        cy.get(nameError(0)).should('not.exist');
      });

      it('keeps the error of an earlier row when a later row is removed', () => {
        mountFn({
          data: { people: [{ name: 'Alice' }, { name: 'Bob' }, { name: 'Carol' }] },
          formDef: peopleForm(),
        });

        cy.get(nameInput(0)).clear().blur();
        cy.get(nameError(0)).should('be.visible');

        removeButton(1).click();

        cy.get(nameInput(1)).should('have.value', 'Carol');
        cy.get(nameError(0)).should('be.visible');
        cy.get(nameError(1)).should('not.exist');
      });

      describe('a date with rejected text', () => {
        const dateError = (index: number) => `[data-cy="date[${index}]_validator-error"]`;
        const datePart = (part: 'month' | 'day', index: number) =>
          cy.get(`gui-date input[data-type="${part}"]`).eq(index);

        const datesForm = () =>
          defineForm({
            form: [
              {
                uid: 'people',
                kind: 'input',
                type: 'repeater',
                path: 'people',
                props: {
                  template: {
                    kind: 'layout',
                    type: 'grid',
                    children: [
                      { uid: 'date', kind: 'input', type: 'dateInput', path: 'people.items.date' },
                    ],
                  },
                },
              },
            ],
          });

        const typeRejectedDate = (index: number) => {
          datePart('month', index).type('02');
          cy.focused().type('31');
          cy.focused().type('2026');
          cy.get(dateError(index)).should('contain.text', 'Invalid date');
        };

        it('keeps the error next to the text when the row of the text is removed', () => {
          mountFn({
            localization: identityTranslator('en-US'),
            data: { people: [{}, {}] },
            formDef: datesForm(),
          });

          typeRejectedDate(0);
          removeButton(0).click();

          cy.get('gui-date').should('have.length', 1);
          datePart('day', 0).should('have.value', '31');
          cy.get(dateError(0)).should('contain.text', 'Invalid date');
        });

        it('shows no error on the row that moves into a position without text', () => {
          mountFn({
            localization: identityTranslator('en-US'),
            data: { people: [{ date: '2024-01-15' }, {}] },
            formDef: datesForm(),
          });

          typeRejectedDate(1);
          removeButton(0).click();

          cy.get('gui-date').should('have.length', 1);
          datePart('month', 0).should('have.value', '');
          cy.get(dateError(0)).should('not.exist');
        });
      });

      it('moves a prop override with its row, and a new row does not have it', () => {
        const formEventHandler = cy.stub().as('formEventHandler');
        formEventHandler.callsFake((event: FormEvent) => {
          if (event.name === 'approveBob') {
            event.callback?.({
              type: 'OVERRIDE_WIDGET_PROP',
              payload: { path: 'people.1.name', prop: 'readonly', value: true },
            });
          }
        });

        mountFn({
          data: { people: [{ name: 'Alice' }, { name: 'Bob' }] },
          formDef: peopleForm([
            {
              uid: 'approve',
              kind: 'action',
              type: 'button',
              label: 'Approve Bob',
              on: { click: 'approveBob' },
            },
          ]),
          formEvent: formEventHandler,
        });

        cy.get('[data-cy="approve_button"]').click();
        cy.get(nameInput(1)).should('have.attr', 'readonly');
        cy.get(nameInput(0)).should('not.have.attr', 'readonly');

        removeButton(0).click();

        cy.get(nameInput(0)).should('have.value', 'Bob');
        cy.get(nameInput(0)).should('have.attr', 'readonly');

        addButton().click();
        cy.get(nameInput(1)).should('have.value', '');
        cy.get(nameInput(1)).should('not.have.attr', 'readonly');
        cy.get(nameInput(0)).should('have.attr', 'readonly');
      });

      it('moves the error of a nested row when a nested row or its outer row is removed', () => {
        const john = { firstName: 'John', lastName: 'Doe', skills: [] };
        const jane = { firstName: 'Jane', lastName: 'Roe', skills: [] };
        mountFn({
          data: {
            repeaters: {
              teams: [
                { teamName: 'T0', developers: [john] },
                { teamName: 'T1', developers: [john, jane] },
              ],
            },
          },
          formDef: getFormDefinition(),
        });

        cy.get('[data-cy="firstName[1][1]_textinput"]').clear().blur();
        cy.get('[data-cy="firstName[1][1]_validator-error"]').should('be.visible');

        // The nested repeater of the first team stays as it is.
        cy.get('.gui-repeater__remove-btn').filter(':contains("Remove developer")').eq(1).click();

        cy.get('[data-cy="firstName[1][0]_textinput"]').should('have.value', '');
        cy.get('[data-cy="firstName[1][0]_validator-error"]').should('be.visible');
        cy.get('[data-cy="firstName[0][0]_validator-error"]').should('not.exist');

        cy.get('.gui-repeater__remove-btn').filter(':contains("Remove team")').eq(0).click();

        cy.get('[data-cy="teamName[0]_textinput"]').should('have.value', 'T1');
        cy.get('[data-cy="firstName[0][0]_validator-error"]').should('be.visible');
        cy.get('[data-cy="firstName[1][0]_textinput"]').should('not.exist');
      });
    });

    describe('data and props of the repeater', () => {
      const MEMBERS_PATH = 'members';

      const membersForm = (
        repeaterProps: Record<string, unknown> = {},
        repeaterOn?: Record<string, string>,
      ) =>
        defineForm({
          form: [
            {
              uid: 'membersRepeater',
              kind: 'input',
              type: 'repeater',
              path: MEMBERS_PATH,
              ...(repeaterOn ? { on: repeaterOn } : {}),
              props: {
                template: {
                  kind: 'layout',
                  type: 'grid',
                  children: [
                    {
                      uid: 'memberName',
                      kind: 'input',
                      type: 'textinput',
                      path: `${MEMBERS_PATH}.items.name`,
                    },
                    {
                      uid: 'memberRole',
                      kind: 'input',
                      type: 'textinput',
                      path: `${MEMBERS_PATH}.items.role`,
                    },
                  ],
                },
                ...repeaterProps,
              },
            } as FormWidget<string>,
            {
              uid: 'outsideInput',
              kind: 'input',
              type: 'textinput',
              path: 'outside',
            },
            {
              uid: SUBMIT_BUTTON_UID,
              kind: 'action',
              type: 'button',
              label: 'Submit',
              actionType: 'submit',
            },
          ],
        });

      it('sends a change with the new rows for each add and removal', () => {
        const formEventHandler = cy.stub().as('formEventHandler');
        const formSubmitHandler = cy.stub().as('formSubmitHandler');
        mountFn({
          formDef: membersForm({}, { change: 'rowsChanged' }),
          formEvent: formEventHandler,
          formSubmit: formSubmitHandler,
        });

        cy.get('.gui-repeater__add-btn').click();
        cy.get('.gui-repeater__add-btn').click();

        cy.get('@formEventHandler').should(() => {
          const events = eventsNamed(formEventHandler, 'rowsChanged');
          expect(events).to.have.length(2);
          // A new row has a key for each input of the template, with no value
          const emptyRow = { name: undefined, role: undefined };
          expect(events[0].data[MEMBERS_PATH]).to.deep.equal([emptyRow]);
          expect(events[1].data[MEMBERS_PATH]).to.deep.equal([emptyRow, emptyRow]);
        });

        // Every field of the row that stays has a value, so the removal keeps the same keys in
        // every framework
        cy.get('[data-cy="memberName[1]_textinput"]').type('Bob');
        cy.get('[data-cy="memberRole[1]_textinput"]').type('Dev');
        cy.get('.gui-repeater__remove-btn').eq(0).click();
        cy.get('@formEventHandler').should(() => {
          const events = eventsNamed(formEventHandler, 'rowsChanged');
          expect(events).to.have.length(3);
          expect(events[2].data[MEMBERS_PATH]).to.deep.equal([{ name: 'Bob', role: 'Dev' }]);
        });

        cy.get(`[data-cy="${SUBMIT_BUTTON_UID}_button"]`).click();
        cy.get('@formSubmitHandler').should('have.been.calledOnce');
        cy.get('@formSubmitHandler').then((stub: any) => {
          expect(stub.getCall(0).args[0].data[MEMBERS_PATH]).to.deep.equal([
            { name: 'Bob', role: 'Dev' },
          ]);
        });
      });

      it('numbers the row titles, and numbers them again after a removal', () => {
        mountFn({
          data: { members: [{ name: 'Ann' }, { name: 'Bob' }, { name: 'Cid' }] },
          formDef: membersForm({ title: 'Member' }),
        });

        const titles = () =>
          cy
            .get('.gui-repeater__card-title')
            .then(($titles) => $titles.toArray().map((title) => title.textContent?.trim()));

        titles().should('deep.equal', ['Member 1', 'Member 2', 'Member 3']);
        cy.get('.gui-repeater__remove-btn').eq(0).click();
        cy.get('[data-cy="memberName[0]_textinput"]').should('have.value', 'Bob');
        titles().should('deep.equal', ['Member 1', 'Member 2']);
      });

      it('shows no row title without a title prop', () => {
        mountFn({
          data: { members: [{ name: 'Ann' }] },
          formDef: membersForm(),
        });

        cy.get('[data-cy="memberName[0]_textinput"]').should('have.value', 'Ann');
        cy.get('.gui-repeater__card-title').should('not.exist');
      });

      it('shows the default labels without addLabel and removeLabel', () => {
        mountFn({
          data: { members: [{ name: 'Ann' }] },
          formDef: membersForm(),
        });

        cy.get('.gui-repeater__add-btn').invoke('text').invoke('trim').should('equal', 'Add');
        cy.get('.gui-repeater__remove-btn').invoke('text').invoke('trim').should('equal', 'Remove');
      });

      it('translates addLabel and removeLabel given as a translation config', () => {
        const translator = dictionaryTranslator('en', {
          en: { 'members.add': 'Add member', 'members.remove': 'Remove member' },
          es: { 'members.add': 'Añadir miembro', 'members.remove': 'Quitar miembro' },
        });
        mountFn({
          localization: translator,
          data: { members: [{ name: 'Ann' }] },
          formDef: membersForm({
            addLabel: { key: 'members.add' },
            removeLabel: { key: 'members.remove' },
          }),
        });

        cy.get('.gui-repeater__add-btn')
          .invoke('text')
          .invoke('trim')
          .should('equal', 'Add member');
        cy.get('.gui-repeater__remove-btn')
          .invoke('text')
          .invoke('trim')
          .should('equal', 'Remove member');

        cy.then(() => translator.setLang('es'));
        cy.get('.gui-repeater__add-btn')
          .invoke('text')
          .invoke('trim')
          .should('equal', 'Añadir miembro');
        cy.get('.gui-repeater__remove-btn')
          .invoke('text')
          .invoke('trim')
          .should('equal', 'Quitar miembro');
      });

      describe('icons of the buttons', () => {
        const icons = { addButtonIcon: 'person_add', removeButtonIcon: 'delete' };
        const mountWithIcons = (repeaterProps: Record<string, unknown> = {}) => {
          mountFn({
            data: { members: [{ name: 'Ann' }, { name: 'Bob' }] },
            formDef: membersForm({ ...icons, ...repeaterProps }),
          });
          drawIconNames();
          cy.get('.gui-repeater .gui-widget-icon').should('have.length', 3);
        };
        const expectNames = ({ add, remove }: { add: string; remove: string }) => {
          accessibleNames('.gui-repeater__add-btn').should('deep.equal', [add]);
          accessibleNames('.gui-repeater__remove-btn').should('deep.equal', [remove, remove]);
        };

        afterEach(clearIconNames);

        it('hides the icons from screen readers', () => {
          mountWithIcons();

          cy.get('.gui-repeater .gui-widget-icon[aria-hidden="true"]').should('have.length', 3);
        });

        it('gives a button with an empty label an aria-label, and no other button', () => {
          mountWithIcons({ removeLabel: '' });

          cy.get('.gui-repeater__remove-btn[aria-label="Remove"]').should('have.length', 2);
          cy.get('.gui-repeater__add-btn').should('not.have.attr', 'aria-label');
        });

        it('gives a button with the label false an aria-label', () => {
          mountWithIcons({ addLabel: false, removeLabel: false });

          cy.get('.gui-repeater__add-btn').should('have.attr', 'aria-label', 'Add');
          cy.get('.gui-repeater__remove-btn[aria-label="Remove"]').should('have.length', 2);
        });

        it('shows only the label of a button whose icon has no name', () => {
          mountFn({
            data: { members: [{ name: 'Ann' }] },
            formDef: membersForm({ addButtonIcon: 0, removeButtonIcon: '' }),
          });

          cy.get('.gui-repeater__add-btn').invoke('text').invoke('trim').should('equal', 'Add');
          cy.get('.gui-repeater__remove-btn')
            .invoke('text')
            .invoke('trim')
            .should('equal', 'Remove');
          cy.get('.gui-repeater .gui-widget-icon').should('not.exist');
        });

        it('reads the label of a button and not the name of its icon', function () {
          if (!givesAccessibleNames()) {
            this.skip();
          }
          mountWithIcons({ addLabel: 'Add member', removeLabel: 'Remove member' });

          expectNames({ add: 'Add member', remove: 'Remove member' });
        });

        it('reads the default label of a button that shows only its icon', function () {
          if (!givesAccessibleNames()) {
            this.skip();
          }
          mountWithIcons({ addLabel: '', removeLabel: ' ' });

          expectNames({ add: 'Add', remove: 'Remove' });
        });
      });

      it('sends blur when the focus leaves the repeater for an input outside it', () => {
        const formEventHandler = cy.stub().as('formEventHandler');
        mountFn({
          data: { members: [{ name: 'Ann', role: 'Dev' }] },
          formDef: membersForm({}, { blur: 'rowsLeft' }),
          formEvent: formEventHandler,
        });

        cy.get('[data-cy="memberName[0]_textinput"]').focus();
        cy.get('[data-cy="outsideInput_textinput"]').focus();

        cy.get('@formEventHandler').should(() => {
          expect(eventsNamed(formEventHandler, 'rowsLeft')).to.have.length(1);
        });
      });
    });

    describe('a form that recovers from an errored derive', () => {
      it('shows every row of the data after the derive that recovers', () => {
        let handle!: FormHandle;
        mountFn({
          data: { config: { title: 'a' }, users: [{ name: 'Ada' }] },
          formDef: defineForm({
            form: [
              { uid: 'title', kind: 'input', type: 'textinput', path: 'config.title' },
              // The input of its row has a path outside the row, so each derive fails while it
              // has a row. It has the path of the title, so a text in the title gives it no row.
              {
                uid: 'broken',
                kind: 'input',
                type: 'repeater',
                path: 'config.title',
                props: {
                  template: {
                    kind: 'layout',
                    type: 'grid',
                    children: [
                      {
                        uid: 'brokenName',
                        kind: 'input',
                        type: 'textinput',
                        path: 'other.items.name',
                      },
                    ],
                  },
                },
              } as FormWidget<string>,
              {
                uid: 'users',
                kind: 'input',
                type: 'repeater',
                path: 'users',
                props: {
                  template: {
                    kind: 'layout',
                    type: 'grid',
                    children: [
                      { uid: 'name', kind: 'input', type: 'textinput', path: 'users.items.name' },
                    ],
                  },
                },
              } as FormWidget<string>,
            ],
          }),
          onFormReady: (formHandle) => {
            handle = formHandle;
          },
        });
        cy.get('[data-cy="name[0]_textinput"]').should('have.value', 'Ada');

        // A row at the path of the title fails this derive, and the new row gets no widgets.
        cy.then(() =>
          handle.setData({ config: { title: [{}] }, users: [{ name: 'Ada' }, { name: 'Bob' }] }),
        );
        cy.get('.gui-form-health-error').should(
          'contain.text',
          '[11] Path "other.items.name" is not inside the repeater row "config.title.items".',
        );
        cy.get('[data-cy="name[1]_textinput"]').should('not.exist');

        // The title is text again, so the derive succeeds. The array of the rows is the array of
        // the failed derive, because a write of the title does not copy it.
        cy.get('[data-cy="title_textinput"]').clear().type('b');

        cy.get('.gui-form-health-error').should('not.exist');
        cy.get('[data-cy="name[0]_textinput"]').should('have.value', 'Ada');
        cy.get('[data-cy="name[1]_textinput"]').should('have.value', 'Bob');
      });
    });

    describe('keyboard focus when rows are removed', () => {
      const MEMBERS_PATH = 'members';
      const THREE_MEMBERS = [{ name: 'Alice' }, { name: 'Bob' }, { name: 'Carol' }];
      const nameInput = (row: number) => `[data-cy="memberName[${row}]_textinput"]`;
      const outsideInput = '[data-cy="outsideInput_textinput"]';

      const membersForm = (repeaterFields: Record<string, unknown>) =>
        defineForm({
          form: [
            {
              uid: 'membersRepeater',
              kind: 'input',
              type: 'repeater',
              path: MEMBERS_PATH,
              ...repeaterFields,
              props: {
                template: {
                  kind: 'layout',
                  type: 'grid',
                  children: [
                    {
                      uid: 'memberName',
                      kind: 'input',
                      type: 'textinput',
                      path: `${MEMBERS_PATH}.items.name`,
                    },
                    {
                      uid: 'memberRole',
                      kind: 'input',
                      type: 'textinput',
                      path: `${MEMBERS_PATH}.items.role`,
                    },
                  ],
                },
              },
            } as FormWidget<string>,
            { uid: 'outsideInput', kind: 'input', type: 'textinput', path: 'outside' },
          ],
        });

      /** Mounts the members form and returns a function that calls `setData` on the host. */
      const mountMembers = (
        members: Record<string, unknown>[],
        repeaterFields: Record<string, unknown> = {},
      ) => {
        let handle!: FormHandle;
        mountFn({
          data: { members },
          formDef: membersForm(repeaterFields),
          onFormReady: (formHandle) => {
            handle = formHandle;
          },
        });
        return (data: Record<string, unknown>) => cy.then(() => handle.setData(data));
      };

      // Reads `document.activeElement` itself, because `cy.focused()` sees no element when the
      // focus is on the body.
      const hasFocus = ($element: JQuery<HTMLElement>) => {
        expect($element[0].ownerDocument.activeElement, 'document.activeElement').to.equal(
          $element[0],
        );
      };

      const expectNoFocus = () => {
        cy.document().should((doc) => {
          expect(doc.activeElement, 'document.activeElement').to.be.oneOf([null, doc.body]);
        });
      };

      it('moves the focus to the same input of the last row when the host removes the row of the focus', () => {
        const setData = mountMembers(THREE_MEMBERS);

        cy.get(nameInput(2)).focus();
        setData({ members: [{ name: 'Bob' }, { name: 'Carol' }] });

        cy.get(nameInput(2)).should('not.exist');
        cy.get(nameInput(1)).should('have.value', 'Carol').and(hasFocus);
        // `.type()` on the input would focus it first. Typing into the focused element sends the
        // keys to the body when the focus is lost.
        cy.focused().type('!');
        cy.get(nameInput(1)).should('have.value', 'Carol!');
      });

      it('keeps the focus on the same node when the row of the focus still exists', () => {
        const setData = mountMembers(THREE_MEMBERS);
        let focusedInput: HTMLElement | undefined;

        cy.get(nameInput(0))
          .focus()
          .then(($input) => {
            focusedInput = $input[0];
          });
        setData({ members: [{ name: 'Bob' }, { name: 'Carol' }] });

        cy.get(nameInput(2)).should('not.exist');
        cy.get(nameInput(0))
          .should('have.value', 'Bob')
          .and(($input) => {
            expect($input[0], 'name input of row 0').to.equal(focusedInput);
            hasFocus($input);
          });
      });

      it('does not move the focus when the user removes the last row with its Remove button', () => {
        mountMembers(THREE_MEMBERS);

        cy.get('.gui-repeater__remove-btn').eq(2).focus().click();

        cy.get(nameInput(2)).should('not.exist');
        cy.get('.gui-repeater__remove-btn').should('have.length', 2);
        // A held Enter key would remove one row after another from a moved focus.
        expectNoFocus();
      });

      it('moves the focus to the Add button when the host removes every row', () => {
        const setData = mountMembers([{ name: 'Alice' }]);

        cy.get(nameInput(0)).focus();
        setData({ members: [] });

        cy.get(nameInput(0)).should('not.exist');
        cy.get('.gui-repeater__add-btn').should(hasFocus);
      });

      it('moves the focus nowhere and throws no error when a read-only repeater loses every row', () => {
        const setData = mountMembers([{ name: 'Alice' }], { readonly: true });

        cy.get(nameInput(0)).focus();
        setData({ members: [] });

        cy.get(nameInput(0)).should('not.exist');
        expectNoFocus();
      });

      it('keeps the focus in an input outside the repeater when the rows get shorter', () => {
        const setData = mountMembers(THREE_MEMBERS);
        let focusedInput: HTMLElement | undefined;

        cy.get(outsideInput)
          .focus()
          .then(($input) => {
            focusedInput = $input[0];
          });
        setData({ members: [{ name: 'Bob' }, { name: 'Carol' }] });

        cy.get(nameInput(2)).should('not.exist');
        cy.get(outsideInput).should(($input) => {
          expect($input[0], 'outside input').to.equal(focusedInput);
          hasFocus($input);
        });
      });

      it('moves the focus to the same input of the last inner row when the host removes the inner row of the focus', () => {
        const team = (developers: Record<string, unknown>[]) => ({
          repeaters: { teams: [{ teamName: 'Team A', developers }] },
        });
        let handle!: FormHandle;
        mountFn({
          data: team([{ firstName: 'Alice' }, { firstName: 'Bob' }]),
          formDef: getFormDefinition(),
          onFormReady: (formHandle) => {
            handle = formHandle;
          },
        });

        cy.get('[data-cy="firstName[0][1]_textinput"]').focus();
        cy.then(() => handle.setData(team([{ firstName: 'Bob' }])));

        cy.get('[data-cy="firstName[0][1]_textinput"]').should('not.exist');
        cy.get('[data-cy="firstName[0][0]_textinput"]').should('have.value', 'Bob').and(hasFocus);
      });
    });

    describe('readonly and disabled', () => {
      const MEMBERS_PATH = 'members';
      const MEMBERS = [
        { name: 'Ann', role: 'Dev' },
        { name: 'Bob', role: 'QA' },
      ];

      // The repeater host: the element with the `gui-repeater` class around the card with the id.
      const repeaterHost = (uid: string) =>
        cy.get(`[id="${testDomId(uid)}"]`).closest('.gui-repeater');

      const membersForm = (
        repeaterFields: Record<string, unknown>,
        extra: { states?: Record<string, string>; repeaterProps?: Record<string, unknown> } = {},
      ) =>
        defineForm({
          ...(extra.states ? { states: extra.states } : {}),
          form: [
            {
              uid: 'membersRepeater',
              kind: 'input',
              type: 'repeater',
              path: MEMBERS_PATH,
              ...repeaterFields,
              props: {
                template: {
                  kind: 'layout',
                  type: 'grid',
                  children: [
                    {
                      uid: 'memberName',
                      kind: 'input',
                      type: 'textinput',
                      path: `${MEMBERS_PATH}.items.name`,
                    },
                    {
                      uid: 'memberRole',
                      kind: 'input',
                      type: 'textinput',
                      path: `${MEMBERS_PATH}.items.role`,
                    },
                  ],
                },
                ...extra.repeaterProps,
              },
            } as FormWidget<string>,
            { uid: 'lock', kind: 'input', type: 'textinput', path: 'lock' },
            {
              uid: SUBMIT_BUTTON_UID,
              kind: 'action',
              type: 'button',
              label: 'Submit',
              actionType: 'submit',
            },
          ],
        });

      const expectLocked = () => {
        cy.get('.gui-repeater__add-btn').should('not.exist');
        cy.get('.gui-repeater__remove-btn').should('not.exist');
        repeaterHost('membersRepeater').should('have.class', 'gui-repeater--readonly');
      };

      const expectUnlocked = (rows: number) => {
        cy.get('.gui-repeater__add-btn').should('exist').and('not.be.disabled');
        cy.get('.gui-repeater__remove-btn').should('have.length', rows);
        repeaterHost('membersRepeater').should('not.have.class', 'gui-repeater--readonly');
      };

      it('renders the rows but no add or remove button when readonly is true', () => {
        mountFn({ data: { members: MEMBERS }, formDef: membersForm({ readonly: true }) });

        cy.get('[data-cy="memberName[0]_textinput"]').should('have.value', 'Ann');
        cy.get('[data-cy="memberRole[1]_textinput"]').should('have.value', 'QA');
        expectLocked();
        repeaterHost('membersRepeater').should('not.have.class', 'gui-repeater--disabled');
        // The flag does not pass down: the widgets of the template stay editable
        cy.get('[data-cy="memberName[0]_textinput"]').should('not.have.attr', 'readonly');
        cy.get('[data-cy="memberName[0]_textinput"]').type('e');
        cy.get('[data-cy="memberName[0]_textinput"]').should('have.value', 'Anne');
      });

      it('renders no button when readonly and disabled are both true', () => {
        mountFn({
          data: { members: MEMBERS },
          formDef: membersForm({ readonly: true, disabled: true }),
        });

        cy.get('[data-cy="memberName[1]_textinput"]').should('have.value', 'Bob');
        expectLocked();
        repeaterHost('membersRepeater').should('have.class', 'gui-repeater--disabled');
      });

      it('hides and shows the buttons by a state, and keeps what the user typed', () => {
        mountFn({
          data: { members: MEMBERS },
          formDef: membersForm(
            { 'readonly.locked': true },
            { states: { locked: `$form.lock === 'yes'` } },
          ),
        });

        expectUnlocked(2);
        cy.get('[data-cy="memberName[0]_textinput"]').clear().type('Carla');

        cy.get('[data-cy="lock_textinput"]').type('yes');
        expectLocked();
        cy.get('[data-cy="memberName[0]_textinput"]').should('have.value', 'Carla');

        cy.get('[data-cy="lock_textinput"]').clear();
        expectUnlocked(2);
        cy.get('[data-cy="memberName[0]_textinput"]').should('have.value', 'Carla');
        cy.get('[data-cy="memberRole[1]_textinput"]').should('have.value', 'QA');
      });

      it('hides and shows the buttons by { when } on $meta, and keeps what the user typed', () => {
        let handle!: FormHandle;
        mountFn({
          data: { members: MEMBERS },
          meta: { answered: false },
          formDef: membersForm({ readonly: { when: '$meta.answered === true' } }),
          onFormReady: (h) => {
            handle = h;
          },
        });

        expectUnlocked(2);
        cy.get('[data-cy="memberRole[1]_textinput"]').clear().type('Ops');

        cy.then(() => handle.setMeta({ answered: true }));
        expectLocked();
        cy.get('[data-cy="memberRole[1]_textinput"]').should('have.value', 'Ops');

        cy.then(() => handle.setMeta({ answered: false }));
        expectUnlocked(2);
        cy.get('[data-cy="memberRole[1]_textinput"]').should('have.value', 'Ops');
      });

      it('disables both buttons when disabled is true, and a click changes nothing', () => {
        const formEventHandler = cy.stub().as('formEventHandler');
        mountFn({
          data: { members: MEMBERS },
          formDef: membersForm({ disabled: true, on: { change: 'rowsChanged' } }),
          formEvent: formEventHandler,
        });

        repeaterHost('membersRepeater')
          .should('have.class', 'gui-repeater--disabled')
          .and('not.have.class', 'gui-repeater--readonly');
        cy.get('.gui-repeater__add-btn').should('have.attr', 'disabled');
        cy.get('.gui-repeater__remove-btn').should('have.length', 2);
        cy.get('.gui-repeater__remove-btn').each(($btn) => {
          cy.wrap($btn).should('have.attr', 'disabled');
        });

        cy.get('.gui-repeater__add-btn').click({ force: true });
        cy.get('.gui-repeater__remove-btn').first().click({ force: true });
        // The handlers check the flag too: a button enabled behind the binding's back adds and
        // removes nothing
        cy.get('.gui-repeater__add-btn').then(($btn) => {
          ($btn[0] as HTMLButtonElement).disabled = false;
          $btn[0].click();
        });
        cy.get('.gui-repeater__remove-btn')
          .first()
          .then(($btn) => {
            ($btn[0] as HTMLButtonElement).disabled = false;
            $btn[0].click();
          });

        cy.get('[data-cy="memberName[0]_textinput"]').should('have.value', 'Ann');
        cy.get('[data-cy="memberName[1]_textinput"]').should('have.value', 'Bob');
        cy.get('[data-cy="memberName[2]_textinput"]').should('not.exist');
        cy.then(() => {
          expect(eventsNamed(formEventHandler, 'rowsChanged')).to.have.length(0);
        });
      });

      it('locks an inner repeater that is read only, and not the outer one', () => {
        const TEAMS = 'teams';
        const MEMBERS_OF_TEAM = `${TEAMS}.items.members`;
        mountFn({
          data: { teams: [{ name: 'Core', members: [{ name: 'Ann' }, { name: 'Bob' }] }] },
          formDef: defineForm({
            form: [
              {
                uid: 'teamsRepeater',
                kind: 'input',
                type: 'repeater',
                path: TEAMS,
                props: {
                  addLabel: 'Add team',
                  removeLabel: 'Remove team',
                  template: {
                    kind: 'layout',
                    type: 'grid',
                    children: [
                      {
                        uid: 'teamName',
                        kind: 'input',
                        type: 'textinput',
                        path: `${TEAMS}.items.name`,
                      },
                      {
                        uid: 'membersOfTeam',
                        kind: 'input',
                        type: 'repeater',
                        path: MEMBERS_OF_TEAM,
                        readonly: true,
                        props: {
                          addLabel: 'Add member',
                          removeLabel: 'Remove member',
                          template: {
                            kind: 'layout',
                            type: 'grid',
                            children: [
                              {
                                uid: 'memberOfTeam',
                                kind: 'input',
                                type: 'textinput',
                                path: `${MEMBERS_OF_TEAM}.items.name`,
                              },
                            ],
                          },
                        },
                      },
                    ],
                  },
                },
              },
            ],
          }),
        });

        cy.get('[data-cy="memberOfTeam[0][1]_textinput"]').should('have.value', 'Bob');
        repeaterHost('membersOfTeam[0]').should('have.class', 'gui-repeater--readonly');
        repeaterHost('teamsRepeater').should('not.have.class', 'gui-repeater--readonly');
        cy.get('.gui-button').contains('Add member').should('not.exist');
        cy.get('.gui-button').contains('Remove member').should('not.exist');
        cy.get('.gui-button').contains('Remove team').should('exist');

        cy.get('.gui-button').contains('Add team').click();
        cy.get('[data-cy="teamName[1]_textinput"]').should('exist');
        repeaterHost('membersOfTeam[1]').should('have.class', 'gui-repeater--readonly');
        cy.get('.gui-button').contains('Add member').should('not.exist');
      });

      it('still validates a read-only repeater with a maxItems validator', () => {
        const formSubmitHandler = cy.stub().as('formSubmitHandler');
        mountFn({
          data: { members: [...MEMBERS, { name: 'Cleo', role: 'Ops' }] },
          formDef: membersForm({
            readonly: true,
            validator: { type: 'array', maxItems: 2 },
          }),
          formSubmit: formSubmitHandler,
        });

        expectLocked();
        cy.get(`[data-cy="${SUBMIT_BUTTON_UID}_button"]`).click();
        cy.get('[data-cy="membersRepeater_validator-error"]').contains(
          'Too big: expected array to have <=2 items',
        );
        cy.get('@formSubmitHandler').should('not.have.been.called');
      });
    });

    it('keeps Date, undefined and NaN values of the other rows when a row is removed', () => {
      const formSubmitHandler = cy.stub().as('formSubmitHandler');
      const createdAt = new Date('2026-01-01T00:00:00.000Z');
      mountFn({
        data: {
          rows: [
            { name: 'Alice' },
            { name: 'Bob', nickname: undefined, score: NaN, createdAt },
            { name: 'Carol', nickname: undefined, score: NaN, createdAt },
          ],
        },
        formDef: defineForm({
          form: [
            {
              uid: 'rowsRepeater',
              kind: 'input',
              type: 'repeater',
              path: 'rows',
              props: {
                removeLabel: 'Remove row',
                template: {
                  kind: 'layout',
                  type: 'grid',
                  children: [
                    { uid: 'name', kind: 'input', type: 'textinput', path: 'rows.items.name' },
                  ],
                },
              },
            },
            { uid: SUBMIT_BUTTON_UID, kind: 'action', type: 'button', actionType: 'submit' },
          ],
        }),
        formSubmit: formSubmitHandler,
      });

      cy.get('.gui-button').contains('Remove row').first().click();
      cy.get('[data-cy="name[0]_textinput"]').should('have.value', 'Bob');
      cy.get(`[data-cy="${SUBMIT_BUTTON_UID}_button"]`).click();

      cy.get('@formSubmitHandler').should('have.been.calledOnce');
      cy.get('@formSubmitHandler').then((stub: any) => {
        const rows = stub.getCall(0).args[0].data.rows;
        expect(rows).to.have.length(2);
        expect(Object.keys(rows[0])).to.include('nickname');
        expect(rows[0].nickname).to.equal(undefined);
        expect(rows[0].score).to.be.NaN;
        expect(rows[0].createdAt).to.be.instanceOf(Date);
        expect(rows[0].createdAt.getTime()).to.equal(createdAt.getTime());
        expect(rows[1].createdAt).to.be.instanceOf(Date);
      });
    });

    it('submits the nested arrays after a removal, additions and typing in nested rows', () => {
      const formSubmitHandler = cy.stub().as('formSubmitHandler');
      mountFn({
        data: {
          repeaters: {
            teams: [
              {
                teamName: 'T0',
                developers: [
                  { firstName: 'Alice', lastName: 'Smith', skills: [{ skill: 'JS' }] },
                  { firstName: 'John', lastName: 'Doe', skills: [] },
                ],
              },
            ],
          },
        },
        formDef: getFormDefinition(),
        formSubmit: formSubmitHandler,
      });

      // Vue removes a row with a JSON copy, which drops keys that hold undefined. The removal comes
      // before the additions, so the rows it copies have a value in each field.
      cy.get('.gui-repeater__remove-btn').filter(':contains("Remove developer")').eq(0).click();
      cy.get('[data-cy="firstName[0][0]_textinput"]').should('have.value', 'John');

      cy.get('.gui-button').contains('Add new developer').click();
      cy.get('[data-cy="firstName[0][1]_textinput"]').type('Jane');
      cy.get('[data-cy="lastName[0][1]_textinput"]').type('Roe');
      cy.get('.gui-repeater__add-btn').filter(':contains("Add new skill")').eq(0).click();
      cy.get('[data-cy="developerSkill[0][0][0]_textinput"]').type('Go');
      // Without a skill, the new row submits `skills: undefined`, which a later Vue removal drops
      cy.get('.gui-repeater__add-btn').filter(':contains("Add new skill")').eq(1).click();
      cy.get('[data-cy="developerSkill[0][1][0]_textinput"]').type('Rust');

      cy.get(`[data-cy="${SUBMIT_BUTTON_UID}_button"]`).click();
      cy.get('@formSubmitHandler').should('have.been.calledOnce');
      cy.get('@formSubmitHandler').then((stub: any) => {
        expect(stub.getCall(0).args[0].data).to.deep.equal({
          repeaters: {
            teams: [
              {
                teamName: 'T0',
                developers: [
                  { firstName: 'John', lastName: 'Doe', skills: [{ skill: 'Go' }] },
                  { firstName: 'Jane', lastName: 'Roe', skills: [{ skill: 'Rust' }] },
                ],
              },
            ],
          },
        });
      });
    });
  });
};
