import { defineForm, type FormWidget } from '@golemui/core';
import type { MountComponentFn } from '../utils';

const choices = [{ label: 'Red', value: 'red' }];

/** The inputs that draw an `icon` next to their value, with the props that they cannot go without. */
const inputs: { type: string; props?: Record<string, unknown> }[] = [
  { type: 'textinput' },
  { type: 'password' },
  { type: 'currency' },
  { type: 'select', props: { options: choices } },
  { type: 'dropdown', props: { items: choices } },
  { type: 'multiDropdown', props: { items: choices } },
  { type: 'tags' },
  { type: 'dateInput' },
  { type: 'timeInput' },
  { type: 'dateTimeInput' },
  { type: 'rangeDateInput' },
  { type: 'rangeTimeInput' },
  { type: 'rangeDateTimeInput' },
  { type: 'multiRangeDateInput' },
  { type: 'multiRangeTimeInput' },
  { type: 'multiRangeDateTimeInput' },
  { type: 'datePicker' },
  { type: 'timePicker' },
  { type: 'dateTimePicker' },
  { type: 'rangeDatePicker' },
  { type: 'rangeTimePicker' },
  { type: 'rangeDateTimePicker' },
  { type: 'multiRangeDatePicker' },
  { type: 'multiRangeTimePicker' },
  { type: 'multiRangeDateTimePicker' },
];

const menuItems = (icon: string) => [
  { label: 'Home', value: 'home', icon },
  { label: 'More', value: 'more', icon, items: [{ label: 'Docs', value: 'docs', icon }] },
];

/**
 * The widgets that draw icons in other places than an input: the props that have the names, and how
 * many icons they show.
 */
const otherWidgets: {
  widget: Record<string, unknown>;
  iconProps: (icon: string) => Record<string, unknown>;
  count: number;
}[] = [
  { widget: { kind: 'action', type: 'button' }, iconProps: (icon) => ({ icon }), count: 1 },
  {
    widget: { kind: 'action', type: 'link', props: { href: '/docs' } },
    iconProps: (icon) => ({ icon }),
    count: 1,
  },
  {
    widget: {
      kind: 'action',
      type: 'menuButton',
      props: { items: [{ label: 'Edit', value: 'edit' }] },
    },
    iconProps: (icon) => ({ icon }),
    count: 1,
  },
  {
    widget: { kind: 'action', type: 'menu' },
    iconProps: (icon) => ({ items: menuItems(icon) }),
    count: 3,
  },
  {
    widget: {
      kind: 'input',
      type: 'repeater',
      path: 'members',
      props: {
        template: {
          uid: 'row',
          kind: 'layout',
          type: 'grid',
          children: [
            { uid: 'member', kind: 'input', type: 'textinput', path: 'members.items.name' },
          ],
        },
      },
    },
    iconProps: (icon) => ({ addButtonIcon: icon, removeButtonIcon: icon }),
    count: 2,
  },
];

/**
 * Registers the tests for an icon name that is no valid class name.
 *
 * @param mountFn - Mounts a form with the options and the framework of the calling package.
 */
export const runIconNamesTests = (mountFn: MountComponentFn) => {
  describe('The name of an icon', () => {
    const mountWithState = (widget: Record<string, unknown>) =>
      mountFn({
        data: { members: [{ name: 'Ann' }] },
        formDef: defineForm({
          states: { typed: '!!$form.name' },
          form: [
            { uid: 'name', kind: 'input', type: 'textinput', path: 'name' },
            {
              uid: 'subject',
              label: 'Before',
              'label.typed': 'After',
              ...widget,
            } as unknown as FormWidget<'typed'>,
          ],
        }),
      });
    const mountInput = (type: string, props: Record<string, unknown>, typedName: unknown) =>
      mountWithState({
        kind: 'input',
        type,
        path: 'subject',
        props: { ...props, icon: 'home', 'icon.typed': typedName },
      });
    const nameInput = () => cy.get('[data-cy="name_textinput"]');
    const icon = (name: string) => cy.get(`.gui-widget-icon[data-icon="${name}"]`);

    for (const { type, props = {} } of inputs) {
      it(`updates a ${type} when a state gives it a name with a space, and back`, () => {
        mountInput(type, props, 'Arrow Back');
        icon('home').should('have.class', 'home');

        nameInput().type('a');
        icon('Arrow Back').should('have.class', 'Arrow').and('not.have.class', 'home');
        cy.contains('.gui-label', 'After').should('exist');

        nameInput().clear();
        icon('home').should('have.class', 'home').and('not.have.class', 'Arrow');
        cy.contains('.gui-label', 'Before').should('exist');
      });
    }

    for (const { widget, iconProps, count } of otherWidgets) {
      it(`updates a ${widget['type']} when a state gives its icons a name with a space, and back`, () => {
        const typedProps = Object.entries(iconProps('Arrow Back')).map(([prop, value]) => [
          `${prop}.typed`,
          value,
        ]);
        mountWithState({
          ...widget,
          props: {
            ...(widget['props'] as Record<string, unknown>),
            ...iconProps('home'),
            ...Object.fromEntries(typedProps),
          },
        });
        icon('home').should('have.length', count).and('have.class', 'home');

        nameInput().type('a');
        icon('Arrow Back').should('have.length', count).and('have.class', 'Arrow');

        nameInput().clear();
        icon('home').should('have.length', count).and('have.class', 'home');
      });
    }

    it('gives the icon of a dropdown the class of a name that is a number', () => {
      mountInput('dropdown', { items: choices }, 5);

      nameInput().type('a');
      icon('5').should('have.class', '5').and('not.have.class', 'home');
    });

    for (const typedName of ['', 0]) {
      it(`shows nothing in the place of the icon for the name ${JSON.stringify(typedName)}`, () => {
        mountInput('dropdown', { items: choices }, typedName);
        icon('home').should('exist');

        nameInput().type('a');
        cy.contains('.gui-label', 'After').should('exist');
        cy.get('.gui-dropdown .gui-widget-icon').should('not.exist');
        cy.get('.gui-dropdown .gui-widget').should(([field]) => {
          const texts = [...field.childNodes].filter((node) => node.nodeName === '#text');
          expect(texts.map((text) => text.textContent?.trim()).join('')).to.equal('');
        });
      });
    }
  });
};
