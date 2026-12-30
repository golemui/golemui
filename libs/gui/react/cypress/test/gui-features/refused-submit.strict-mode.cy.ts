import { defineForm } from '@golemui/core';
import { mount } from 'cypress/react';
import { createElement, StrictMode } from 'react';
import { GuiForm } from '../../../src/lib/components/Form';

// In development, React runs the effects of a new component, cleans them up, and runs them again.
describe('A refused submit in the StrictMode of React', () => {
  it('should open the drawer of a sidebar that comes to the page after the submit', () => {
    cy.viewport(500, 600);
    const formDef = defineForm({
      form: [
        {
          uid: 'parts',
          kind: 'layout',
          type: 'tabs',
          props: {
            tabs: [
              { uid: 'name', label: 'Name' },
              { uid: 'shell', label: 'Orders' },
            ],
            renderMode: 'activeOnly',
          },
          children: [
            { uid: 'name', kind: 'input', type: 'textinput', path: 'name' },
            {
              uid: 'shell',
              kind: 'layout',
              type: 'sidebar',
              children: [
                {
                  uid: 'filter',
                  kind: 'input',
                  type: 'textinput',
                  path: 'filter',
                  validator: { type: 'string', required: true },
                },
                { uid: 'note', kind: 'input', type: 'textinput', path: 'note' },
              ],
            },
          ],
        },
        { uid: 'save', kind: 'action', type: 'button', label: 'Save', actionType: 'submit' },
      ],
    });
    mount(createElement(StrictMode, null, createElement(GuiForm, { config: { formDef } })));

    cy.get('[data-cy="save_button"]').click();

    cy.get('[data-cy="tab_parts_shell"]').should('have.attr', 'aria-selected', 'true');
    cy.get('[data-cy="shell_side"]:popover-open').should('exist');
    cy.get('[data-cy="filter_textinput"]').should('be.visible');
  });
});
