import { defineForm } from '@golemui/core';
import { afterTwoFrames, type FormHandle, type MountComponentFn } from '../utils';

type OptionWidget = {
  type: 'select' | 'radiogroup' | 'checkboxGroup' | 'list' | 'dropdown';
  /** The prop that holds the options. */
  optionsProp: 'options' | 'items';
  /** Picks the option at this position, as the user does. */
  pick: (index: number) => void;
  /** Checks which options the widget shows as picked, by position. */
  expectPicked: (indexes: number[]) => void;
};

const expectCheckedInputs = (indexes: number[]) =>
  cy.get('input[data-cy^="choice_"]').should(($inputs) => {
    const checked = $inputs
      .toArray()
      .flatMap((input, index) => ((input as HTMLInputElement).checked ? [index] : []));
    expect(checked, 'picked options').to.deep.equal(indexes);
  });

const listItem = (index: number) => cy.get(`gui-list [role="option"][id$="-item-${index}"]`);

const expectSelectedItems = (indexes: number[]) =>
  cy.get('gui-list [role="option"]').should(($items) => {
    const selected = $items
      .toArray()
      .flatMap((item, index) => (item.getAttribute('aria-selected') === 'true' ? [index] : []));
    expect(selected, 'picked items').to.deep.equal(indexes);
  });

const optionWidgets: OptionWidget[] = [
  {
    type: 'select',
    optionsProp: 'options',
    // The first option of the native select is the placeholder.
    pick: (index) => cy.get('[data-cy="choice_select"]').select(index + 1),
    expectPicked: ([index = -1]) =>
      cy.get('[data-cy="choice_select"]').should('have.prop', 'selectedIndex', index + 1),
  },
  {
    type: 'radiogroup',
    optionsProp: 'options',
    pick: (index) => cy.get(`[data-cy="choice_radiogroup_${index}"]`).click(),
    expectPicked: expectCheckedInputs,
  },
  {
    type: 'checkboxGroup',
    optionsProp: 'options',
    pick: (index) => cy.get(`[data-cy="choice_checkbox_${index}"]`).click(),
    expectPicked: expectCheckedInputs,
  },
  {
    type: 'list',
    optionsProp: 'items',
    pick: (index) => listItem(index).click(),
    expectPicked: expectSelectedItems,
  },
  {
    type: 'dropdown',
    optionsProp: 'items',
    pick: (index) => {
      cy.get('[data-cy="choice_textinput"]').click();
      listItem(index).click();
    },
    expectPicked: expectSelectedItems,
  },
];

/**
 * Registers the tests for the value that a picked option gives to the form.
 *
 * @param mountFn - Mounts a form with the options and the framework of the calling package.
 */
export const runOptionValuesTests = (mountFn: MountComponentFn) => {
  describe('The value of a picked option', () => {
    for (const { type, optionsProp, pick, expectPicked } of optionWidgets) {
      describe(type, () => {
        const holdsList = type === 'checkboxGroup';
        let handle!: FormHandle;

        const mountOptions = (
          options: { label: string; value?: unknown }[],
          data?: Record<string, unknown>,
        ) =>
          mountFn({
            data,
            formDef: defineForm({
              form: [
                {
                  uid: 'choice',
                  kind: 'input',
                  type,
                  path: 'choice',
                  label: 'Choice',
                  props: { [optionsProp]: options },
                } as never,
              ],
            }),
            onFormReady: (formHandle) => {
              handle = formHandle;
            },
          });

        const expectValue = (value: unknown) =>
          cy.wrap(null).should(() => {
            expect(handle.getData()['choice'], 'value').to.deep.equal(value);
          });

        it('should be null for the option with the value null, and the other options work', () => {
          mountOptions([
            { label: 'Nobody', value: null },
            { label: 'Without a value' },
            { label: 'Ann', value: 'ann' },
          ]);

          pick(2);
          expectValue(holdsList ? ['ann'] : 'ann');
          expectPicked([2]);

          pick(0);
          expectValue(holdsList ? [null, 'ann'] : null);
          expectPicked(holdsList ? [0, 2] : [0]);
        });

        it('should show the option with the value null as picked when the data holds null', () => {
          const inData = (value: unknown) => ({ choice: holdsList ? [value] : value });
          mountOptions(
            [
              { label: 'Nobody', value: null },
              { label: 'Ann', value: 'ann' },
            ],
            inData(null),
          );
          expectPicked([0]);

          cy.then(() => handle.setData(inData('ann')));
          expectPicked([1]);

          cy.then(() => handle.setData(inData(null)));
          expectPicked([0]);
        });

        if (optionsProp === 'options') {
          it('should show no option as picked before the first pick', () => {
            mountOptions([
              { label: 'None', value: '' },
              { label: 'Nobody', value: null },
            ]);
            cy.get('gui-select option, gui-radiogroup input, gui-checkbox-group input').should(
              'exist',
            );
            cy.then(afterTwoFrames);
            expectPicked([]);
            expectValue(undefined);
          });
        }

        it('should keep a number and a text with the same characters apart', () => {
          mountOptions([
            { label: 'Text', value: '1' },
            { label: 'Number', value: 1 },
          ]);

          pick(0);
          expectValue(holdsList ? ['1'] : '1');
          expectPicked([0]);

          pick(1);
          expectValue(holdsList ? ['1', 1] : 1);
          expectPicked(holdsList ? [0, 1] : [1]);
        });

        it('should be the object of the picked option', () => {
          mountOptions([
            { label: 'Madrid', value: { id: 1 } },
            { label: 'Paris', value: { id: 2 } },
          ]);

          pick(1);
          expectValue(holdsList ? [{ id: 2 }] : { id: 2 });
          expectPicked([1]);
        });
      });
    }

    // A dropdown without these two props reads the same keys, `label` and `value`.
    for (const fields of [{}, { labelField: 'label', valueField: 'value' }]) {
      const title = fields.valueField ? 'that names its keys' : 'that names no keys';
      it(`should show the picked item with the value null in the field of a dropdown ${title}`, () => {
        const field = () => cy.get('[data-cy="choice_textinput"]');
        let handle!: FormHandle;
        mountFn({
          data: { choice: null },
          onFormReady: (formHandle) => {
            handle = formHandle;
          },
          formDef: defineForm({
            form: [
              {
                uid: 'choice',
                kind: 'input',
                type: 'dropdown',
                path: 'choice',
                props: {
                  ...fields,
                  items: [
                    { label: 'Nobody', value: null },
                    { label: 'Ann', value: 'ann' },
                  ],
                },
              },
            ],
          }),
        });
        field().should('have.value', 'Nobody');

        field().click();
        listItem(0).click();
        cy.get('gui-list').should('not.be.visible');
        field().should('have.value', 'Nobody');

        field().click();
        listItem(1).click();
        field().should('have.value', 'Ann');

        // The user empties the field, so it stays empty.
        field().clear();
        field().type('{enter}');
        cy.wrap(null).should(() => expect(handle.getData()['choice']).to.equal(null));
        cy.then(afterTwoFrames);
        field().should('have.value', '');
        expectSelectedItems([0]);
      });
    }
  });

  describe('The options and the value that change later', () => {
    const ann = { label: 'Ann', value: 'a' };
    const bob = { label: 'Bob', value: 'b' };
    const cid = { label: 'Cid', value: 'c' };

    const pickedInputLabels = () =>
      cy.get('gui-radiogroup, gui-checkbox-group').then(([group]) =>
        Array.from(group.querySelectorAll('input'))
          .filter((input) => input.checked)
          .map((input) => input.closest('label')?.textContent?.trim()),
      );
    const pickedItemLabels = () =>
      cy
        .get('gui-list, gui-multi-list')
        .then(([list]) =>
          Array.from(list.querySelectorAll('[role="option"][aria-selected="true"]')).map((item) =>
            item.textContent?.trim(),
          ),
        );
    const pillLabels = () =>
      cy
        .get('gui-multi-select-trigger')
        .then(([trigger]) =>
          Array.from(trigger.querySelectorAll('.gui-pills__strip .gui-pills__pill-text')).map(
            (pill) => pill.textContent?.trim(),
          ),
        );
    const selectedLabels = () =>
      cy
        .get<HTMLSelectElement>('[data-cy="choice_select"]')
        .then(([select]) => Array.from(select.selectedOptions).map((option) => option.label));

    const widgets = [
      { type: 'select', optionsProp: 'options', labels: selectedLabels },
      { type: 'radiogroup', optionsProp: 'options', labels: pickedInputLabels },
      { type: 'checkboxGroup', optionsProp: 'options', labels: pickedInputLabels },
      { type: 'list', optionsProp: 'items', labels: pickedItemLabels },
      { type: 'multiList', optionsProp: 'items', labels: pickedItemLabels },
      { type: 'multiDropdown', optionsProp: 'items', labels: pillLabels },
    ];

    for (const { type, optionsProp, labels } of widgets) {
      it(`should show the option of the value in the widget ${type}`, () => {
        const holdsList = ['checkboxGroup', 'multiList', 'multiDropdown'].includes(type);
        const inData = (value: string) => ({ choice: holdsList ? [value] : value });
        const expectLabel = (label: string) => {
          cy.then(afterTwoFrames);
          labels().should('deep.equal', [label]);
        };
        let handle!: FormHandle;
        mountFn({
          data: inData('a'),
          meta: { options: [] },
          formDef: defineForm({
            form: [
              {
                uid: 'choice',
                kind: 'input',
                type,
                path: 'choice',
                label: 'Choice',
                props: { [optionsProp]: '{{ $meta.options }}' },
              } as never,
            ],
          }),
          onFormReady: (formHandle) => {
            handle = formHandle;
          },
        });
        cy.contains('Choice').should('be.visible');

        cy.then(() => handle.setMeta({ options: [ann, bob, cid] }));
        expectLabel('Ann');

        cy.then(() => handle.setData(inData('c')));
        expectLabel('Cid');

        cy.then(() => handle.setMeta({ options: [{ label: 'Cid Ray', value: 'c' }, ann] }));
        expectLabel('Cid Ray');

        cy.then(() => handle.setData(inData('a')));
        expectLabel('Ann');
      });
    }
  });
};
