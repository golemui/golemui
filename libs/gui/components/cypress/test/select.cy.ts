import { html } from 'lit';
import type { GuiSelect } from '../../src/lib/components/select';
import { configureMessages } from '../../src/lib/utils/messages';

const options = [
  { label: 'Red', value: 'red' },
  { label: 'Green', value: 'green' },
];

const select = () => cy.get('gui-select select');
const element = () => cy.get<GuiSelect>('gui-select');

describe('gui-select', () => {
  afterEach(() => configureMessages(null));

  describe('rendering', () => {
    it('renders its options from its attributes after a placeholder', () => {
      cy.mount(
        html`<gui-select
          label="Color"
          options='[{"name":"Red","id":"red"},{"name":"Green","id":"green"}]'
          label-field="name"
          value-field="id"
          placeholder="Choose a color"
          autocomplete="off"
          required
        ></gui-select>`,
      );

      cy.get('gui-select option').should('have.length', 3);
      cy.get('gui-select option').eq(0).should('contain.text', 'Choose a color');
      cy.get('gui-select option').eq(0).should('be.disabled').and('be.selected');
      cy.get('gui-select option').eq(2).should('have.value', 'green');
      cy.get('gui-select option').eq(2).should('contain.text', 'Green');
      select().should('have.attr', 'autocomplete', 'off');
      // The element validates itself: only the ARIA state is on the native control.
      select().should('have.attr', 'aria-required', 'true').and('not.have.attr', 'required');
      cy.get('gui-select label').should('contain.text', 'Color');
    });

    it('renders plain values and keeps options as they were given', () => {
      const given = ['Red', 'Green'];
      cy.mount(html`<gui-select label="Color" .options=${given}></gui-select>`);

      cy.get('gui-select option').eq(2).should('have.value', 'Green').and('contain.text', 'Green');
      // The element normalizes a copy: the property still holds what the host set.
      element().should(($el) => expect($el[0].options).to.equal(given));
      element().should(($el) => expect($el[0].options).to.deep.equal(['Red', 'Green']));
    });

    it('reads label-field and value-field over the options’ own label and value', () => {
      const onInput = cy.spy().as('input');
      const countries = [
        { id: 1, name: 'Spain', label: 'ES', value: 'es' },
        { id: 2, name: 'France', label: 'FR', value: 'fr' },
      ];
      cy.mount(
        html`<gui-select
          label="Country"
          label-field="name"
          value-field="id"
          .options=${countries}
          @gui-input=${onInput}
        ></gui-select>`,
      );

      cy.get('gui-select option').eq(1).should('contain.text', 'Spain');
      select().select('Spain');

      cy.get('@input').its('lastCall.args.0.detail').should('deep.equal', { value: 1 });
    });

    it('reads label or value for the field that is not set', () => {
      cy.mount(
        html`<gui-select
          label="Country"
          label-field="name"
          .options=${[{ name: 'Spain', value: 'es' }]}
        ></gui-select>`,
      );

      cy.get('gui-select option').eq(1).should('contain.text', 'Spain').and('have.value', 'es');
    });

    it('says "Select an option" without a placeholder', () => {
      cy.mount(html`<gui-select label="Color" .options=${options}></gui-select>`);

      cy.get('gui-select option').eq(0).should('contain.text', 'Select an option');
    });

    it('describes the select with its hint', () => {
      cy.mount(
        html`<gui-select label="Color" hint="Your favorite" .options=${options}></gui-select>`,
      );

      select()
        .invoke('attr', 'aria-describedby')
        .then((id) => cy.get(`#${id}`).should('have.text', 'Your favorite'));
    });

    it('shows its errors and points the select at them', () => {
      cy.mount(
        html`<gui-select label="Color" .options=${options} .errors=${['Pick one']}></gui-select>`,
      );

      select().should('have.attr', 'aria-invalid', 'true');
      select()
        .invoke('attr', 'aria-errormessage')
        .then((id) => cy.get(`#${id}`).should('contain.text', 'Pick one'));
    });

    it('renders its icon hidden from assistive technology', () => {
      cy.mount(
        html`<gui-select label="Color" icon="icon-palette" .options=${options}></gui-select>`,
      );

      cy.get('gui-select .icon-palette').should('have.attr', 'aria-hidden', 'true');
      select().should('have.class', 'gui-select--icon');
    });
  });

  describe('value', () => {
    it('fires gui-input and gui-change when an option is picked', () => {
      const onInput = cy.spy().as('input');
      const onChange = cy.spy().as('change');
      cy.mount(
        html`<gui-select
          label="Color"
          .options=${options}
          @gui-input=${onInput}
          @gui-change=${onChange}
        ></gui-select>`,
      );

      select().select('green');

      cy.get('@input').its('firstCall.args.0.detail').should('deep.equal', { value: 'green' });
      cy.get('@change').should('have.been.calledOnce');
      cy.get('@change').its('firstCall.args.0.detail').should('deep.equal', { value: 'green' });
      element().should('have.prop', 'value', 'green');
    });

    it('keeps number option values as numbers', () => {
      const onChange = cy.spy().as('change');
      cy.mount(
        html`<gui-select
          label="Rating"
          .options=${[1, 2, 3]}
          @gui-change=${onChange}
        ></gui-select>`,
      );

      select().select('2');

      cy.get('@change').its('firstCall.args.0.detail').should('deep.equal', { value: 2 });
    });

    it('fires null for the option with the value null, and the value of an option after it', () => {
      const onChange = cy.spy().as('change');
      cy.mount(
        html`<gui-select
          label="Owner"
          .options=${[
            { label: 'Nobody', value: null },
            { label: 'Ann', value: 'ann' },
          ]}
          @gui-change=${onChange}
        ></gui-select>`,
      );

      select().select('Ann');
      cy.get('@change').its('lastCall.args.0.detail').should('deep.equal', { value: 'ann' });

      select().select('Nobody');
      cy.get('@change').its('lastCall.args.0.detail').should('deep.equal', { value: null });
      select().should('have.prop', 'selectedIndex', 1);
    });

    it('keeps the number 1 and the text "1" apart', () => {
      const onChange = cy.spy().as('change');
      cy.mount(
        html`<gui-select
          label="Code"
          .options=${[
            { label: 'Text', value: '1' },
            { label: 'Number', value: 1 },
          ]}
          @gui-change=${onChange}
        ></gui-select>`,
      );

      select().select('Text');
      cy.get('@change').its('lastCall.args.0.detail').should('deep.equal', { value: '1' });
      select().should('have.prop', 'selectedIndex', 1);

      select().select('Number');
      cy.get('@change').its('lastCall.args.0.detail').should('deep.equal', { value: 1 });
      select().should('have.prop', 'selectedIndex', 2);
    });

    it('gives the value of the option on the screen after the host changed its own array', () => {
      const options = [
        { label: 'Ann', value: 'ann' },
        { label: 'Bob', value: 'bob' },
      ];
      const onChange = cy.spy().as('change');
      cy.mount(
        html`<gui-select label="Owner" .options=${options} @gui-change=${onChange}></gui-select>`,
      );

      select()
        .should('exist')
        .then(() => {
          // The same array, so the element does not draw again.
          options.unshift({ label: 'Eve', value: 'eve' });
        });
      select().select('Ann');
      cy.get('@change').its('firstCall.args.0.detail').should('deep.equal', { value: 'ann' });
    });

    it('gives the value of the picked option when new options repeat a value', () => {
      const labelled = (...values: string[]) =>
        values.map((value, index) => ({ label: `${value}${index}`, value }));
      const newOptions = labelled('c', 'k', 'b', 'e', 'm', 'k');
      const onChange = cy.spy().as('change');
      cy.mount(
        html`<gui-select
          label="Code"
          .options=${labelled('a', 'b', 'c', 'm', 'e', 'k', 'd')}
          @gui-change=${onChange}
        ></gui-select>`,
      );
      cy.get('gui-select option').should('have.length', 8);

      element().invoke('prop', 'options', newOptions);

      cy.get('gui-select option').should('have.length', 7);
      for (const { label, value } of newOptions) {
        select().select(label);
        cy.get('@change').its('lastCall.args.0.detail').should('deep.equal', { value });
      }
    });

    it('selects the number option of a value attribute', () => {
      const onError = cy.spy().as('error');
      const onChange = cy.spy().as('change');
      cy.mount(
        html`<gui-select
          label="Rating"
          value="2"
          options="[1,2,3]"
          @gui-input-error=${onError}
          @gui-change=${onChange}
        ></gui-select>`,
      );

      select().should('have.value', '2');
      cy.get('@error').should('not.have.been.called');

      select().select('3');
      cy.get('@change').its('firstCall.args.0.detail').should('deep.equal', { value: 3 });
    });

    it('fires gui-blur when focus leaves', () => {
      const onBlur = cy.spy().as('blur');
      cy.mount(
        html`<gui-select label="Color" .options=${options} @gui-blur=${onBlur}></gui-select>`,
      );

      select().focus().blur();

      cy.get('@blur').should('have.been.calledOnce');
    });

    it('selects the option of a value set from outside', () => {
      cy.mount(html`<gui-select label="Color" value="red" .options=${options}></gui-select>`);

      select().should('have.value', 'red');
      element().invoke('prop', 'value', 'green');
      select().should('have.value', 'green');
      element().then(([el]) => {
        el.value = undefined;
      });
      cy.get('gui-select option').eq(0).should('be.selected');
    });

    it('fires gui-input-error for a value that matches no option', () => {
      const onError = cy.spy().as('error');
      cy.mount(
        html`<gui-select
          label="Color"
          .options=${options}
          @gui-input-error=${onError}
        ></gui-select>`,
      );

      element().invoke('prop', 'value', 'blue');

      cy.get('@error').should('have.been.calledOnce');
      cy.get('@error')
        .its('firstCall.args.0.detail')
        .should('deep.equal', { message: "Invalid selection: 'blue' is not a valid option." });
      cy.get('@error').its('firstCall.args.0.composed').should('equal', true);
      cy.get('gui-select option').eq(0).should('be.selected');
    });

    it('waits for options that arrive after the value', () => {
      const onError = cy.spy().as('error');
      cy.mount(
        html`<gui-select label="Color" value="green" @gui-input-error=${onError}></gui-select>`,
      );

      element().invoke('prop', 'options', options);

      select().should('have.value', 'green');
      cy.get('@error').should('not.have.been.called');
    });

    it('withdraws its error with an empty message when new options make the value valid', () => {
      const onError = cy.spy().as('error');
      cy.mount(
        html`<gui-select
          label="Color"
          value="blue"
          .options=${options}
          @gui-input-error=${onError}
        ></gui-select>`,
      );

      cy.get('@error').should('have.been.calledOnce');
      element().invoke('prop', 'options', [...options, { label: 'Blue', value: 'blue' }]);

      select().should('have.value', 'blue');
      cy.get('@error').should('have.been.calledTwice');
      cy.get('@error').its('lastCall.args.0.detail').should('deep.equal', { message: '' });
    });

    it('reports an invalid value once while new options keep it invalid', () => {
      const onError = cy.spy().as('error');
      cy.mount(
        html`<gui-select
          label="Color"
          value="blue"
          .options=${options}
          @gui-input-error=${onError}
        ></gui-select>`,
      );

      element().invoke('prop', 'options', [...options]);
      element().invoke('prop', 'options', [...options]);

      cy.get('gui-select option').should('have.length', 3);
      cy.get('@error').should('have.been.calledOnce');
    });

    it('lets the gui-input of a picked option replace its error', () => {
      const onError = cy.spy().as('error');
      const onInput = cy.spy().as('input');
      cy.mount(
        html`<gui-select
          label="Color"
          value="blue"
          .options=${options}
          @gui-input-error=${onError}
          @gui-input=${onInput}
        ></gui-select>`,
      );

      select().select('green');

      cy.get('@input').its('lastCall.args.0.detail').should('deep.equal', { value: 'green' });
      cy.get('@error').should('have.been.calledOnce');
    });

    it('words that error with invalid-option-message', () => {
      const onError = cy.spy().as('error');
      cy.mount(
        html`<gui-select
          label="Color"
          invalid-option-message="{value} is not on the list"
          .options=${options}
          @gui-input-error=${onError}
        ></gui-select>`,
      );

      element().invoke('prop', 'value', 'blue');

      cy.get('@error')
        .its('firstCall.args.0.detail')
        .should('deep.equal', { message: 'blue is not on the list' });
    });

    // An empty message would mean the error cleared.
    it('falls back to the default error for an empty invalid-option-message', () => {
      const onError = cy.spy().as('error');
      cy.mount(
        html`<gui-select
          label="Color"
          invalid-option-message=""
          value="purple"
          .options=${options}
          @gui-input-error=${onError}
        ></gui-select>`,
      );

      cy.get('@error')
        .its('firstCall.args.0.detail')
        .should('deep.equal', { message: "Invalid selection: 'purple' is not a valid option." });
    });

    it('falls back to the default error for an empty translation', () => {
      configureMessages((key) => (key === 'invalidOption' ? '' : undefined));
      const onError = cy.spy().as('error');
      cy.mount(
        html`<gui-select
          label="Color"
          value="purple"
          .options=${options}
          @gui-input-error=${onError}
        ></gui-select>`,
      );

      cy.get('@error')
        .its('firstCall.args.0.detail')
        .should('deep.equal', { message: "Invalid selection: 'purple' is not a valid option." });
    });
  });

  describe('states', () => {
    it('stays enabled and focusable, marked read-only, when read-only', () => {
      cy.mount(
        html`<gui-select label="Color" value="red" readonly .options=${options}></gui-select>`,
      );

      select().should('not.be.disabled').and('have.attr', 'aria-readonly', 'true');
      select().should('not.have.attr', 'aria-disabled');
      select().focus().should('be.focused');
    });

    it('ignores the mouse and the keys that would change it when read-only, firing nothing', () => {
      const onInput = cy.spy().as('input');
      const onChange = cy.spy().as('change');
      cy.mount(
        html`<gui-select
          label="Color"
          value="red"
          readonly
          .options=${options}
          @gui-input=${onInput}
          @gui-change=${onChange}
        ></gui-select>`,
      );

      select().then(([el]) => {
        // Cancelled events are what keep the browser from opening the list or changing the option.
        const press = (key: string) =>
          el.dispatchEvent(new KeyboardEvent('keydown', { key, cancelable: true }));
        expect(press('ArrowDown')).to.equal(false);
        expect(press(' ')).to.equal(false);
        expect(press('g')).to.equal(false);
        expect(press('Tab')).to.equal(true);
        expect(el.dispatchEvent(new MouseEvent('mousedown', { cancelable: true }))).to.equal(false);
      });

      // The mouse still focuses it.
      select().should('be.focused');
      select().should('have.value', 'red');
      element().should('have.prop', 'value', 'red');
      cy.get('@input').should('not.have.been.called');
      cy.get('@change').should('not.have.been.called');
    });

    it('disables the native select', () => {
      cy.mount(html`<gui-select label="Color" disabled .options=${options}></gui-select>`);

      select().should('be.disabled');
    });
  });
});
