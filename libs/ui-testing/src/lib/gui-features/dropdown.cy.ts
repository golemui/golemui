import { defineForm, type FormEvent } from '@golemui/core';
import {
  afterTwoFrames,
  dictionaryTranslator,
  eventsNamed,
  type FormHandle,
  type MountComponentFn,
  testDomId,
  withTestFormName,
} from '../utils';

export const runDropdownComponentTests = (baseMountFn: MountComponentFn) => {
  const mountFn = withTestFormName(baseMountFn);
  describe('Dropdown Component', () => {
    const mountWithItems = (items: unknown[], extraProps: Record<string, unknown> = {}) => {
      mountFn({
        formDef: defineForm({
          form: [
            {
              uid: 'testSubject',
              kind: 'input',
              type: 'dropdown',
              path: 'myField',
              props: {
                items,
                inputDebounce: 0,
                ...extraProps,
              },
            },
          ],
        }),
      });
    };

    const visibleItems = () =>
      cy.get('gui-list:not([hidden]) .gui-list__item-wrapper').filter(':visible');

    it('should filter primitive items with a multi-character search', () => {
      mountWithItems(['React', 'Angular', 'Vue']);

      cy.get('[data-cy="testSubject_textinput"]').type('R');
      visibleItems().should('have.length', 2);

      // Regression: multi-character searches returned no results for
      // primitive items because each character was matched individually
      cy.get('[data-cy="testSubject_textinput"]').type('e');
      visibleItems().should('have.length', 1);
      visibleItems().first().should('contain.text', 'React');
    });

    it('should close the list with Escape from the input', () => {
      mountWithItems(['React', 'Angular', 'Vue']);

      cy.get('[data-cy="testSubject_textinput"]').click();
      cy.get('gui-list:not([hidden])').should('exist');

      cy.get('[data-cy="testSubject_textinput"]').type('{esc}');
      cy.get('gui-list').should('have.attr', 'hidden');
    });

    it('should consume Escape while the list is open so it does not bubble to a modal', () => {
      mountWithItems(['React', 'Angular', 'Vue']);

      // A modal ancestor typically closes on a document-level Escape keydown.
      const escSpy = cy.spy().as('escSpy');
      cy.document().then((doc) => {
        doc.addEventListener('keydown', (e) => {
          if ((e as KeyboardEvent).key === 'Escape') escSpy();
        });
      });

      cy.get('[data-cy="testSubject_textinput"]').click();
      cy.get('gui-list:not([hidden])').should('exist');

      // Escape closes the list and is consumed — it must not reach document
      cy.get('[data-cy="testSubject_textinput"]').type('{esc}');
      cy.get('gui-list').should('have.attr', 'hidden');
      cy.get('@escSpy').should('not.have.been.called');

      // With the list closed, Escape is free to bubble (so a modal can close)
      cy.get('[data-cy="testSubject_textinput"]').type('{esc}');
      cy.get('@escSpy').should('have.been.called');
    });

    it('should close the list with Escape after navigating into it', () => {
      mountWithItems(['React', 'Angular', 'Vue']);

      cy.get('[data-cy="testSubject_textinput"]').click();
      cy.get('gui-list:not([hidden])').should('exist');

      // ArrowDown moves focus into the list; Escape there still closes it
      cy.get('[data-cy="testSubject_textinput"]').type('{downArrow}');
      cy.focused().type('{esc}');
      cy.get('gui-list').should('have.attr', 'hidden');
    });

    it('should show all primitive items again when the search is cleared', () => {
      mountWithItems(['React', 'Angular', 'Vue']);

      cy.get('[data-cy="testSubject_textinput"]').type('Re');
      visibleItems().should('have.length', 1);

      cy.get('[data-cy="testSubject_textinput"]').clear();
      visibleItems().should('have.length', 3);
    });

    it('should send a filter event with what the user typed', () => {
      const formEventHandler = cy.stub().as('formEventHandler');
      mountFn({
        formDef: defineForm({
          form: [
            {
              uid: 'testSubject',
              kind: 'input',
              type: 'dropdown',
              path: 'myField',
              props: { items: ['Spain', 'France'], inputDebounce: 0 },
              on: { filter: 'searched' },
            },
          ],
        }),
        formEvent: formEventHandler,
      });

      // Nothing is sent before the user types. The rendered input is the control.
      cy.get('[data-cy="testSubject_textinput"]').should('exist');
      cy.get('@formEventHandler').should(() => {
        expect(eventsNamed(formEventHandler, 'searched')).to.have.length(0);
      });
      cy.get('[data-cy="testSubject_textinput"]').type('ab');
      cy.get('@formEventHandler').should(() => {
        const details = eventsNamed(formEventHandler, 'searched').map((event) => event.detail);
        expect(details).to.include('ab');
      });
    });

    it('should select a filtered primitive item', () => {
      mountWithItems(['React', 'Angular', 'Vue']);

      cy.get('[data-cy="testSubject_textinput"]').type('Re');
      visibleItems().first().click();

      cy.get('[data-cy="testSubject_textinput"]').should('have.value', 'React');
    });

    it('should show a loaded value that matches no item', () => {
      mountFn({
        formDef: defineForm({
          form: [
            {
              uid: 'testSubject',
              kind: 'input',
              type: 'dropdown',
              path: 'country',
              props: { items: ['Spain', 'France'], inputDebounce: 0 },
            },
          ],
        }),
        data: { country: 'Italy' },
      });

      cy.get('[data-cy="testSubject_textinput"]').should('have.value', 'Italy');
    });

    it('should show the label of the item a loaded value matches', () => {
      mountFn({
        formDef: defineForm({
          form: [
            {
              uid: 'testSubject',
              kind: 'input',
              type: 'dropdown',
              path: 'country',
              props: {
                items: [
                  { label: 'Spain', value: 'es' },
                  { label: 'France', value: 'fr' },
                ],
                labelField: 'label',
                valueField: 'value',
                inputDebounce: 0,
              },
            },
          ],
        }),
        data: { country: 'fr' },
      });

      cy.get('[data-cy="testSubject_textinput"]').should('have.value', 'France');
    });

    it('should show the label of an item that loads after the value', () => {
      let handle!: FormHandle;
      mountFn({
        formDef: defineForm({
          form: [
            {
              uid: 'testSubject',
              kind: 'input',
              type: 'dropdown',
              path: 'country',
              props: { items: '{{ $meta.countries }}', inputDebounce: 0 },
            } as never,
          ],
        }),
        meta: { countries: [] },
        onFormReady: (formHandle) => {
          handle = formHandle;
        },
      });
      const field = () => cy.get('[data-cy="testSubject_textinput"]');
      field().should('have.value', '');

      cy.then(() => handle.setData({ country: 'fr' }));
      cy.then(afterTwoFrames);
      cy.then(() => handle.setMeta({ countries: [{ label: 'France', value: 'fr' }] }));

      field().should('have.value', 'France');
    });

    describe('the label of the value', () => {
      type Customer = { label: string; value: string | number };
      const customers: Customer[] = [
        { label: 'Ada', value: 'c1' },
        { label: 'Bob', value: 'c2' },
        { label: 'Cid', value: 'c3' },
      ];
      let handle!: FormHandle;

      const mountOrder = (
        data: Record<string, unknown> | undefined,
        items: Customer[] = customers,
        extra: {
          on?: { filter: string };
          disabled?: { when: string };
          formEvent?: (event: FormEvent) => void;
          inputDebounce?: number;
        } = {},
      ) =>
        mountFn({
          formDef: defineForm({
            form: [
              {
                uid: 'testSubject',
                kind: 'input',
                type: 'dropdown',
                path: 'customer',
                props: {
                  items: '{{ $meta.customers }}',
                  inputDebounce: extra.inputDebounce ?? 0,
                },
                ...(extra.on ? { on: extra.on } : {}),
                ...(extra.disabled ? { disabled: extra.disabled } : {}),
              } as never,
              { uid: 'note', kind: 'input', type: 'textinput', path: 'note' },
            ],
          }),
          data,
          meta: { customers: items },
          ...(extra.formEvent ? { formEvent: extra.formEvent } : {}),
          onFormReady: (formHandle) => {
            handle = formHandle;
          },
        });
      const field = () => cy.get('[data-cy="testSubject_textinput"]');
      const setData = (data: Record<string, unknown>) => cy.then(() => handle.setData(data));
      const setItems = (items: Customer[]) => cy.then(() => handle.setMeta({ customers: items }));

      it('should show the label of a value that comes after the items', () => {
        mountOrder(undefined);
        field().should('have.value', '');
        cy.then(afterTwoFrames);

        setData({ customer: 'c1' });

        field().should('have.value', 'Ada');
      });

      it('should show the label of each new value', () => {
        mountOrder({ customer: 'c1', note: 'first' });
        field().should('have.value', 'Ada');

        setData({ customer: 'c3', note: 'second' });
        field().should('have.value', 'Cid');

        setData({ customer: 'c2', note: 'third' });
        field().should('have.value', 'Bob');
      });

      it('should show the first label again after a reset, and nothing without a value', () => {
        mountOrder({ customer: 'c1' });
        field().click();
        visibleItems().eq(1).click();
        field().should('have.value', 'Bob');

        setData({ customer: 'c1' });
        field().should('have.value', 'Ada');

        setData({});
        field().should('have.value', '');
      });

      it('should show the new label when the items change and still have the value', () => {
        mountOrder({ customer: 'c1' });
        field().should('have.value', 'Ada');

        setItems([customers[1], { label: 'Ada Lovelace', value: 'c1' }]);

        field().should('have.value', 'Ada Lovelace');
      });

      it('should keep the last label when the new items do not have the value', () => {
        mountOrder({ customer: 'c1' });
        field().should('have.value', 'Ada');

        setItems([customers[1], customers[2]]);
        cy.then(afterTwoFrames);
        field().should('have.value', 'Ada');

        // The label belongs to the value, so another value never shows it.
        setData({ customer: 'c2' });
        field().should('have.value', 'Bob');
        setData({ customer: 'c1' });
        field().should('have.value', 'c1');
      });

      it('should show the value itself when no item has it', () => {
        mountOrder({ customer: 'c1' });
        field().should('have.value', 'Ada');

        setData({ customer: 'c9' });
        field().should('have.value', 'c9');

        setData({ customer: 'c1' });
        field().should('have.value', 'Ada');
      });

      it('should show the label of a number for the same characters as a text', () => {
        mountOrder({ customer: 'c1' }, [
          { label: 'Ada', value: 'c1' },
          { label: 'Seven', value: 7 },
        ]);
        setData({ customer: '7' });
        field().should('have.value', 'Seven');
      });

      it('should keep the typed text when the value or the items change', () => {
        mountOrder({ customer: 'c1' });
        field().should('have.value', 'Ada');
        field().clear();
        field().type('Bo');
        visibleItems().should('have.length', 1);

        setData({ customer: 'c3' });
        cy.then(afterTwoFrames);
        field().should('have.value', 'Bo');

        setItems([...customers, { label: 'Dee', value: 'c4' }]);
        cy.then(afterTwoFrames);
        field().should('have.value', 'Bo').and('have.focus');

        // The user leaves without a pick, so the field shows the label of the new value.
        cy.get('[data-cy="note_textinput"]').focus();
        field().should('have.value', 'Cid');
      });

      it('should show the value itself when the items are not a list', () => {
        mountOrder({ customer: 'c1' }, { results: customers } as never);
        field().should('have.value', 'c1');

        setItems(customers);
        field().should('have.value', 'Ada');
      });

      it('should end the typing when the user goes to another window from the list', () => {
        mountOrder({ customer: 'c1' });
        field().type('{selectall}Bo');
        visibleItems().should('have.length', 1);
        field().type('{downArrow}');
        cy.get('gui-list').should(([list]) => {
          expect(list.contains(list.ownerDocument.activeElement), 'focus in the list').to.equal(
            true,
          );
        });

        // The browser sends this event with no new target, and the list keeps the focus.
        cy.get('gui-list').then(([list]) => {
          list.dispatchEvent(new FocusEvent('focusout', { bubbles: true, composed: true }));
        });

        setData({ customer: 'c3' });
        field().should('have.value', 'Cid');
      });

      it('should end the typing when the dropdown becomes disabled', () => {
        mountOrder({ customer: 'c1' }, customers, { disabled: { when: '!!$form.isSaving' } });
        field().type('{selectall}Bo');
        visibleItems().should('have.length', 1);

        setData({ customer: 'c3', isSaving: true });
        field().should('be.disabled').and('have.value', 'Cid');

        setData({ customer: 'c2', isSaving: false });
        field().should('be.enabled').and('have.value', 'Bob');
      });

      it('should show the label again when the user types and picks the same item', () => {
        mountOrder({ customer: 'c1' });
        field().should('have.value', 'Ada');

        field().type('{selectall}Ad');
        visibleItems().should('have.length', 1);
        visibleItems().first().click();

        field().should('have.value', 'Ada');
      });

      it('should show the label of the picked item when the search then gives other items', () => {
        // The app searches: each text gives other items, and no text gives the first two.
        mountOrder({ customer: 'c1' }, customers.slice(0, 2), {
          on: { filter: 'search' },
          formEvent: (event) => {
            if (event.name !== 'search') {
              return;
            }
            const items = event.detail
              ? customers.filter(({ label }) => label.includes(event.detail))
              : customers.slice(0, 2);
            handle.setMeta({ customers: items });
          },
        });
        field().should('have.value', 'Ada');

        field().type('{selectall}Cid');
        visibleItems().should('have.length', 1);
        field().should('have.value', 'Cid');
        visibleItems().first().should('contain.text', 'Cid').click();

        field().click();
        visibleItems().should('have.length', 2);
        field().should('have.value', 'Cid');
      });

      it('should end the search at a pick, also while the last typed text waits', () => {
        const formEvent = cy.stub();
        mountOrder({ customer: 'c1' }, customers, {
          on: { filter: 'search' },
          formEvent,
          inputDebounce: 400,
        });
        field().click();
        visibleItems().should('have.length', 3);
        field().type('Bo');
        visibleItems().eq(1).click();
        field().should('have.value', 'Bob');

        cy.wait(600);
        cy.then(() => {
          const texts = eventsNamed(formEvent, 'search').map(({ detail }) => detail);
          expect(texts, 'texts of the search').to.deep.equal(['']);
        });
        cy.get('gui-list').should('not.be.visible');
        field().should('have.value', 'Bob');
      });

      it('should send the empty text of the search when it leaves the page with its tab', () => {
        const formEvent = cy.stub();
        const parts = ['customer', 'note'].map((uid) => ({ uid, label: uid }));
        mountFn({
          formDef: defineForm({
            form: [
              {
                uid: 'parts',
                kind: 'layout',
                type: 'tabs',
                props: { tabs: parts, renderMode: 'activeOnly' },
                children: [
                  {
                    uid: 'customer',
                    kind: 'input',
                    type: 'dropdown',
                    path: 'customer',
                    props: { items: customers, inputDebounce: 200 },
                    on: { filter: 'search' },
                  },
                  { uid: 'note', kind: 'input', type: 'textinput', path: 'note' },
                ],
              },
            ],
          }),
          formEvent,
        });
        const searchedTexts = () => eventsNamed(formEvent, 'search').map(({ detail }) => detail);
        cy.get('[data-cy="customer_textinput"]').type('Bo');
        cy.wrap(null).should(() => expect(searchedTexts()).to.deep.equal(['Bo']));

        // As a press of the pointer on the tab does.
        cy.get('[data-cy="tab_parts_note"]').focus().click();
        cy.get('[data-cy="customer_textinput"]').should('not.exist');
        cy.wrap(null).should(() => expect(searchedTexts()).to.deep.equal(['Bo', '']));
      });

      it('should show its value after a click on the page when the browser filled it in', () => {
        mountOrder({ customer: 'c1' });
        // The browser fills in a field without the focus.
        field().then(([element]) => {
          const input = element as HTMLInputElement;
          // React does not see a value that is set on the element itself.
          const value = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value');
          value?.set?.call(input, 'Bob');
          input.dispatchEvent(new Event('input', { bubbles: true }));
        });
        visibleItems().should('have.length', 1);
        field().should('have.value', 'Bob').and('not.have.focus');

        cy.get('body').click('bottomRight');
        cy.get('gui-list').should('not.be.visible');
        field().should('have.value', 'Ada');
        setData({ customer: 'c3' });
        field().should('have.value', 'Cid');
      });

      it('should show the label of the picked item of two items with the same value', () => {
        mountOrder({}, [
          { label: 'USA', value: 'us' },
          { label: 'United States', value: 'us' },
        ]);
        field().type('United');
        visibleItems().should('have.length', 1);
        visibleItems().first().click();
        field().should('have.value', 'United States');

        // The value and the items are the same after this pick, and only the picked item is new.
        field().click();
        visibleItems().should('have.length', 2).first().click();
        field().should('have.value', 'USA');
      });

      it('should show the label of an object that comes back as a copy', () => {
        mountOrder({}, [
          { label: 'Ada', value: { id: 1 } },
          { label: 'Bob', value: { id: 2 } },
        ] as never);
        field().click();
        visibleItems().eq(1).click();
        field().should('have.value', 'Bob');

        cy.then(() => handle.setData(JSON.parse(JSON.stringify(handle.getData()))));
        cy.then(afterTwoFrames);
        field().should('have.value', 'Bob');
      });

      it('should follow the language of the labels, also of a picked item', () => {
        const translator = dictionaryTranslator('en', {
          en: { red: 'Red', blue: 'Blue' },
          es: { red: 'Rojo', blue: 'Azul' },
        });
        mountFn({
          formDef: defineForm({
            form: [
              {
                uid: 'testSubject',
                kind: 'input',
                type: 'dropdown',
                path: 'color',
                props: {
                  items: [
                    { label: { key: 'red', default: 'Red' }, value: 'r' },
                    { label: { key: 'blue', default: 'Blue' }, value: 'b' },
                  ],
                },
              } as never,
            ],
          }),
          data: { color: 'r' },
          localization: translator,
        });
        field().should('have.value', 'Red');
        field().click();
        visibleItems().eq(1).click();
        field().should('have.value', 'Blue');

        cy.then(() => translator.setLang('es'));
        field().should('have.value', 'Azul');
      });

      it('should not read the items again at each key press', () => {
        let reads = 0;
        const items = Array.from({ length: 2_000 }, (_, index) => ({
          label: `Person ${index}`,
          get value() {
            reads += 1;
            return `p${index}`;
          },
        }));
        mountOrder({ customer: 'p1999' }, items, { inputDebounce: 10_000 });
        field().should('have.value', 'Person 1999');
        // The first key press opens the list, and the list reads the items that it shows.
        field().type('{selectall}P');
        cy.then(afterTwoFrames).then(() => (reads = 0));

        field().type('erson');
        cy.get('[data-cy="note_textinput"]').focus();
        cy.get('[data-cy="note_textinput"]').type('abc');
        cy.then(afterTwoFrames);
        field().should('have.value', 'Person 1999');
        cy.then(() => expect(reads, 'reads of the values').to.be.lessThan(2_000));
      });

      it('should show the label of its own row after the row before it is removed', () => {
        mountFn({
          formDef: defineForm({
            form: [
              {
                uid: 'orders',
                kind: 'input',
                type: 'repeater',
                path: 'orders',
                props: {
                  template: {
                    kind: 'layout',
                    type: 'grid',
                    uid: 'row',
                    children: [
                      {
                        uid: 'testSubject',
                        kind: 'input',
                        type: 'dropdown',
                        path: 'orders.items.customer',
                        props: { items: customers, inputDebounce: 0 },
                      },
                    ],
                  },
                },
              } as never,
            ],
          }),
          data: { orders: [{ customer: 'c1' }, { customer: 'c3' }] },
        });
        cy.get('[data-cy="testSubject[0]_textinput"]').should('have.value', 'Ada');
        cy.get('[data-cy="testSubject[1]_textinput"]').should('have.value', 'Cid');

        cy.get('.gui-repeater__remove-btn').first().click();

        cy.get('[data-cy="testSubject[1]_textinput"]').should('not.exist');
        cy.get('[data-cy="testSubject[0]_textinput"]').should('have.value', 'Cid');
      });
    });

    it('should submit the form when the user presses Enter in the field', () => {
      mountFn({
        formDef: defineForm({
          form: [
            {
              uid: 'testSubject',
              kind: 'input',
              type: 'dropdown',
              path: 'country',
              props: { items: ['Spain', 'France'], inputDebounce: 0 },
            },
            { uid: 'submit', kind: 'action', type: 'button', label: 'Send', actionType: 'submit' },
          ],
        }),
        formSubmit: cy.stub().as('formSubmit'),
      });

      cy.get('[data-cy="testSubject_textinput"]').type('Sp');
      visibleItems().first().click();
      cy.get('[data-cy="testSubject_textinput"]').should('have.value', 'Spain');

      // Enter in the field submits implicitly, as it does in a text field.
      cy.get('[data-cy="testSubject_textinput"]').type('{enter}');
      cy.get('@formSubmit').should('have.been.calledOnce');
      cy.get('@formSubmit').its('firstCall.args.0.data').should('deep.equal', { country: 'Spain' });
    });

    it('should clear the filter before the items load and list them once they do', () => {
      let dropdownLoadedCallback!: FormEvent['callback'];
      mountFn({
        formDef: defineForm({
          form: [
            {
              uid: 'testSubject',
              kind: 'input',
              type: 'dropdown',
              path: 'country',
              props: { inputDebounce: 0 },
              on: { load: 'dropdownLoaded' },
            },
          ],
        }),
        formEvent: (event) => {
          if (event.name === 'dropdownLoaded') {
            dropdownLoadedCallback = event.callback;
          }
        },
      });

      // An empty filter copies the items, which are not loaded yet.
      cy.get('[data-cy="testSubject_textinput"]').type('a');
      cy.get('[data-cy="testSubject_textinput"]').clear();

      cy.then(() =>
        dropdownLoadedCallback({
          type: 'OVERRIDE_WIDGET_PROP',
          payload: { uid: 'testSubject', prop: 'items', value: ['Spain', 'France'] },
        }),
      );
      cy.get('[data-cy="testSubject_textinput"]').click();
      visibleItems().should('have.length', 2);
    });

    it('should filter object items by their search fields', () => {
      mountWithItems(
        [
          { label: 'React', value: 'react' },
          { label: 'Angular', value: 'angular' },
          { label: 'Vue', value: 'vue' },
        ],
        { labelField: 'label', valueField: 'value' },
      );

      cy.get('[data-cy="testSubject_textinput"]').type('Re');
      visibleItems().should('have.length', 1);
      visibleItems().first().should('contain.text', 'React');
    });

    describe('field icon', () => {
      it('should render the icon and pad the input clear of it', () => {
        mountWithItems(['one', 'two'], { icon: 'search' });

        cy.get('.gui-dropdown .gui-widget-icon')
          .should('have.attr', 'data-icon', 'search')
          .and('have.attr', 'aria-hidden', 'true');
        cy.get('[data-cy="testSubject_textinput"]')
          .should('have.class', 'gui-dropdown--icon')
          .and('have.css', 'padding-left', '40px'); // 2.5rem clears the icon
      });

      it('should not render the icon span without the icon prop', () => {
        mountWithItems(['one', 'two']);
        cy.get('.gui-dropdown .gui-widget-icon').should('not.exist');
      });
    });

    describe('panel toggle button', () => {
      const toggleSel = 'button.gui-dropdown__arrow';
      const panelSel = '.gui-dropdown .gui-widget > .gui-picker__panel';

      // In the top layer, so no container clips it: under the field and as wide as it.
      // APG combobox: focus alone never opens the list. A click, ArrowDown or typing does.
      it('should open the panel on a click or ArrowDown, not on focus alone', () => {
        mountWithItems(['one', 'two']);

        cy.get('[data-cy="testSubject_textinput"]').focus();
        cy.get(panelSel).should('not.be.visible');
        cy.get('[data-cy="testSubject_textinput"]').type('{downArrow}');
        cy.get(panelSel).should('be.visible');
        cy.get('[data-cy="testSubject_textinput"]').type('{esc}');
        cy.get(panelSel).should('not.be.visible');
        cy.get('[data-cy="testSubject_textinput"]').click();
        cy.get(panelSel).should('be.visible');
      });

      it('should show the panel in the top layer, under its field and as wide as it', () => {
        mountWithItems(['one', 'two']);

        cy.get(toggleSel).click();
        cy.get('.gui-dropdown > .gui-widget').then(([field]) =>
          cy.get('.gui-dropdown .gui-widget > .gui-picker__panel').should(([panel]) => {
            expect(panel.matches(':popover-open'), 'in the top layer').to.equal(true);
            const fieldBox = field.getBoundingClientRect();
            const panelBox = panel.getBoundingClientRect();
            expect(panelBox.top).to.be.closeTo(fieldBox.bottom + 2, 1);
            expect(panelBox.left).to.be.closeTo(fieldBox.left, 1);
            expect(panelBox.width).to.be.closeTo(fieldBox.width, 1);
          }),
        );
      });

      it('should expose a named toggle button wired to the listbox', () => {
        mountWithItems(['one', 'two']);

        cy.get(toggleSel)
          .should('have.attr', 'aria-label', 'Show options')
          .should('have.attr', 'aria-haspopup', 'listbox')
          .should('have.attr', 'aria-expanded', 'false')
          .should('have.attr', 'aria-controls', testDomId('testSubject-list'));
        cy.get(toggleSel).then(($btn) => {
          cy.get(`[id="${$btn.attr('aria-controls')}"]`).should('exist');
        });
      });

      it('should open and close the panel from the toggle button, keeping focus in the input', () => {
        mountWithItems(['one', 'two']);

        cy.get(toggleSel).click();
        cy.get(panelSel).should('be.visible');
        cy.get(toggleSel).should('have.attr', 'aria-expanded', 'true');
        cy.focused().should('have.attr', 'data-cy', 'testSubject_textinput');

        cy.get(toggleSel).click();
        cy.get(panelSel).should('not.be.visible');
        cy.get(toggleSel).should('have.attr', 'aria-expanded', 'false');
        cy.focused().should('have.attr', 'data-cy', 'testSubject_textinput');
      });

      it('should respect a custom toggleAriaLabel', () => {
        mountWithItems(['one'], { toggleAriaLabel: 'Abrir opciones' });
        cy.get(toggleSel).should('have.attr', 'aria-label', 'Abrir opciones');
      });

      // The whole widget is one focus scope, like the pickers: moving focus
      // between its parts keeps the panel open; leaving the widget closes it.
      it('should keep the panel open when focus moves from the input to the toggle button', () => {
        mountWithItems(['one', 'two']);

        cy.get('[data-cy="testSubject_textinput"]').click();
        cy.get(panelSel).should('be.visible');

        cy.get(toggleSel).focus();
        cy.get(panelSel).should('be.visible');
      });

      it('should close the panel when focus leaves the widget from the toggle button', () => {
        mountWithItems(['one', 'two']);

        cy.get('[data-cy="testSubject_textinput"]').focus();
        cy.get(toggleSel).focus();
        cy.get(toggleSel).blur();
        cy.get(panelSel).should('not.be.visible');
      });
    });

    describe('accessibility', () => {
      const inputSel = '[data-cy="testSubject_textinput"]';

      it('should expose the input as a combobox controlling the listbox', () => {
        mountWithItems(['React', 'Angular', 'Vue']);

        cy.get(inputSel)
          .should('have.attr', 'role', 'combobox')
          .should('have.attr', 'aria-autocomplete', 'list')
          .should('have.attr', 'aria-expanded', 'false')
          .should('have.attr', 'aria-controls', testDomId('testSubject-list'));
        cy.get(`gui-list[id="${testDomId('testSubject-list')}"]`).should(
          'have.attr',
          'role',
          'listbox',
        );

        cy.get(inputSel).click();
        cy.get(inputSel).should('have.attr', 'aria-expanded', 'true');
      });

      it('should keep the listbox host as the single tab stop', () => {
        mountWithItems(['React', 'Angular', 'Vue']);

        // The scroll viewport opts out of Chrome's implicit scrollable-region
        // focusability — otherwise a scrollable list gets a second tab stop.
        cy.get('gui-list').should('have.attr', 'tabindex', '0');
        cy.get('gui-list')
          .shadow()
          .find('.gui-list__scroll-viewport')
          .should('have.attr', 'tabindex', '-1');
      });

      it('should not render duplicate ids for the input and the list', () => {
        mountWithItems(['React', 'Angular', 'Vue']);
        cy.get(`[id="${testDomId('testSubject')}"]`).should('have.length', 1);
        cy.get(`[id="${testDomId('testSubject-list')}"]`).should('have.length', 1);
      });

      it('should point aria-activedescendant at a resolvable option', () => {
        mountWithItems(['React', 'Angular', 'Vue']);

        cy.get(inputSel).click();
        cy.get('gui-list').focus();
        cy.get('gui-list').trigger('keydown', { key: 'ArrowDown' });

        cy.get('gui-list')
          .should('have.attr', 'aria-activedescendant')
          .then((activeId) => {
            cy.get(`[id="${activeId}"]`).should('exist').should('have.attr', 'role', 'option');
          });
      });
    });

    describe('panel chrome and in-panel errors', () => {
      const inputSel = '[data-cy="testSubject_textinput"]';
      const panelSel = '.gui-dropdown .gui-widget > .gui-picker__panel';

      const mountWithValidator = (items: unknown[]) => {
        mountFn({
          formDef: defineForm({
            form: [
              {
                uid: 'testSubject',
                kind: 'input',
                type: 'dropdown',
                path: 'myField',
                validator: { type: 'string', required: true } as any,
                props: { items, inputDebounce: 0 },
              },
            ],
          }),
        });
      };

      it('should hide the panel while closed and show it while open', () => {
        mountWithItems(['React', 'Angular', 'Vue']);
        cy.get(panelSel).should('have.attr', 'hidden');

        cy.get(inputSel).click();
        cy.get(panelSel).should('not.have.attr', 'hidden');
        cy.get(panelSel).should('be.visible');
      });

      it('should repeat the field error inside the open panel with the red border', () => {
        mountWithValidator(['React', 'Angular', 'Vue']);

        // Touch and leave → the required error shows below the field
        cy.get(inputSel).focus();
        cy.get(inputSel).blur();
        cy.get('[data-cy="testSubject_validator-error"]').should('be.visible');

        cy.get(inputSel).click();
        cy.get('[data-cy="testSubject_panel-validator-error"]').should('be.visible');
        cy.get(`[id="${testDomId('testSubject_panel_errors')}"]`)
          .should('have.attr', 'aria-hidden', 'true')
          .and('not.have.attr', 'role');
        cy.get(`[id="${testDomId('testSubject_errors')}"]`).should('have.length', 1);

        // Invalid field → input and panel share the red border; the inner
        // listbox keeps its default border (the panel owns the invalid
        // chrome, parity with the pickers)
        cy.get(inputSel).should('have.attr', 'aria-invalid', 'true');
        cy.get('[data-cy="testSubject_validator-error"]').then(($li) => {
          cy.get(panelSel).should('have.css', 'border-top-color', $li.css('color'));
          cy.get('gui-list')
            .should('have.attr', 'aria-invalid', 'true')
            .and('not.have.css', 'border-top-color', $li.css('color'));
        });
      });

      it('should keep the list open when the panel error text is clicked', () => {
        mountWithValidator(['React', 'Angular', 'Vue']);

        cy.get(inputSel).focus();
        cy.get(inputSel).blur();
        cy.get('[data-cy="testSubject_validator-error"]').should('be.visible');

        cy.get(inputSel).click();
        cy.get('[data-cy="testSubject_panel-validator-error"]').should('be.visible');
        cy.get('[data-cy="testSubject_panel-validator-error"]').click();
        cy.get('gui-list:not([hidden])').should('exist');
      });

      it('should not render the panel error copy when the value is valid', () => {
        mountWithItems(['React', 'Angular', 'Vue']);
        cy.get(inputSel).click();
        cy.get(panelSel).should('be.visible');
        cy.get('[data-cy="testSubject_panel-validator-errors"]').should('not.exist');
      });
    });
  });
};
