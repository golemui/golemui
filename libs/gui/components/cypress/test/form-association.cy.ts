import { nothing } from 'lit';
import { ref } from 'lit/directives/ref.js';
import { html, unsafeStatic } from 'lit/static-html.js';
import type { GuiFormControl } from '../../src/lib/gui-form-control';
import { configureMessages, DEFAULT_MESSAGES } from '../../src/lib/utils/messages';

const form = () => cy.get<HTMLFormElement>('form');
const control = (tag: string) => cy.get<GuiFormControl & HTMLElement>(tag);

describe('native form association', () => {
  it('submits the value under its name', () => {
    cy.mount(html`<form><gui-textinput name="email" label="Email"></gui-textinput></form>`);

    cy.get('gui-textinput input').type('ada@example.com');

    form().then(([element]) => {
      expect(new FormData(element).get('email')).to.equal('ada@example.com');
    });
  });

  it('submits nothing and never blocks submission without a name', () => {
    cy.mount(html`<form><gui-textinput label="Email" required></gui-textinput></form>`);

    form().then(([element]) => {
      expect([...new FormData(element).keys()]).to.deep.equal([]);
    });
    control('gui-textinput').then(([element]) => {
      expect(element.checkValidity()).to.equal(true);
    });
  });

  it('blocks submission while a required value is missing', () => {
    cy.mount(
      html`<form><gui-textinput name="email" label="Email" required></gui-textinput></form>`,
    );

    control('gui-textinput').then(([element]) => {
      expect(element.validity?.valueMissing).to.equal(true);
      expect(element.validationMessage).to.equal('Please fill out this field.');
    });
    form().then(([element]) => expect(element.checkValidity()).to.equal(false));

    cy.get('gui-textinput input').type('ada@example.com');

    form().then(([element]) => expect(element.checkValidity()).to.equal(true));
  });

  it('reports a number outside its bounds', () => {
    cy.mount(
      html`<form><gui-number name="age" label="Age" minimum="18" maximum="99"></gui-number></form>`,
    );

    cy.get('gui-number input').type('12');
    control('gui-number').then(([element]) => {
      expect(element.validity?.rangeUnderflow).to.equal(true);
      expect(element.validationMessage).to.equal('Value must be greater than or equal to 18.');
    });

    cy.get('gui-number input').clear().type('120');
    control('gui-number').then(([element]) => {
      expect(element.validity?.rangeOverflow).to.equal(true);
    });

    cy.get('gui-number input').clear().type('30');
    control('gui-number').then(([element]) => expect(element.checkValidity()).to.equal(true));
    form().then(([element]) => expect(new FormData(element).get('age')).to.equal('30'));
  });

  // A native select can't hold a value that is not one of its options: the element shows the
  // placeholder for it, so it neither submits it nor counts it as a value.
  it('blocks a select value that matches no option, and submits nothing for it', () => {
    cy.mount(
      html`<form>
        <gui-select
          name="color"
          label="Color"
          required
          value="purple"
          .options=${['red', 'green']}
        ></gui-select>
        <gui-select
          name="shade"
          label="Shade"
          value="purple"
          invalid-option-message=""
          .options=${['light', 'dark']}
        ></gui-select>
      </form>`,
    );

    control('gui-select[name="color"]').then(([element]) => {
      expect(element.validity?.valueMissing).to.equal(true);
      expect(element.validationMessage).to.equal('Please fill out this field.');
    });
    control('gui-select[name="shade"]').then(([element]) => {
      expect(element.validity?.customError).to.equal(true);
      expect(element.validationMessage).to.equal(
        "Invalid selection: 'purple' is not a valid option.",
      );
    });
    form().then(([element]) => {
      expect(element.checkValidity()).to.equal(false);
      expect([...new FormData(element).keys()]).to.deep.equal([]);
    });

    cy.get('gui-select[name="color"] select').select('green');
    control('gui-select[name="shade"]').invoke('prop', 'options', ['light', 'purple']);

    // Retried: the new options render in an update after the command.
    form().should(([element]) => {
      expect(element.checkValidity()).to.equal(true);
      expect(Object.fromEntries(new FormData(element))).to.deep.equal({
        color: 'green',
        shade: 'purple',
      });
    });
  });

  it('accepts a select value while its options are still loading', () => {
    cy.mount(
      html`<form>
        <gui-select name="color" label="Color" required value="green"></gui-select>
      </form>`,
    );

    form().then(([element]) => {
      expect(element.checkValidity()).to.equal(true);
      expect(new FormData(element).get('color')).to.equal('green');
    });
  });

  it('submits a checked checkbox as "on" and a required unchecked one as missing', () => {
    cy.mount(
      html`<form><gui-checkbox name="terms" label="I agree" required></gui-checkbox></form>`,
    );

    control('gui-checkbox').then(([element]) => {
      expect(element.validity?.valueMissing).to.equal(true);
    });

    cy.get('gui-checkbox input').check();

    form().then(([element]) => expect(new FormData(element).get('terms')).to.equal('on'));
  });

  it('submits one entry per item of a list value', () => {
    cy.mount(html`<form><gui-tags name="tags" label="Tags"></gui-tags></form>`);

    cy.get('gui-tags input').type('lit{enter}css{enter}');

    form().then(([element]) => {
      expect(new FormData(element).getAll('tags')).to.deep.equal(['lit', 'css']);
    });
  });

  it('restores the initial value on reset', () => {
    cy.mount(
      html`<form><gui-textinput name="name" label="Name" value="Ada"></gui-textinput></form>`,
    );

    cy.get('gui-textinput input').clear().type('Grace');
    form().then(([element]) => element.reset());

    cy.get('gui-textinput input').should('have.value', 'Ada');
    form().then(([element]) => expect(new FormData(element).get('name')).to.equal('Ada'));
  });

  // The inner controls are in the light DOM, so a native reset empties them too: the element must
  // write its value back, also when the value did not change.
  it('shows its initial value again after a reset without edits', () => {
    const options = [
      { label: 'Starter', value: 'starter' },
      { label: 'Team', value: 'team' },
    ];
    cy.mount(
      html`<form>
        <gui-textinput name="name" label="Name" value="Ada"></gui-textinput>
        <gui-password name="secret" label="Password" value="hunter2"></gui-password>
        <gui-textarea name="bio" label="Bio" value="Hello"></gui-textarea>
        <gui-markdown name="notes" label="Notes" value="# Hi"></gui-markdown>
        <gui-checkbox name="terms" label="Terms" .value=${true}></gui-checkbox>
        <gui-toggle name="news" label="News" .value=${true}></gui-toggle>
        <gui-select name="plan" label="Plan" .options=${options} value="team"></gui-select>
        <gui-number name="age" label="Age" value="42"></gui-number>
        <gui-currency name="price" label="Price" value="12.5"></gui-currency>
      </form>`,
    );
    cy.get('gui-select select').should('have.value', 'team');

    form().then(([element]) => element.reset());

    cy.get('gui-textinput input').should('have.value', 'Ada');
    cy.get('gui-password input').should('have.value', 'hunter2');
    cy.get('gui-textarea textarea').should('have.value', 'Hello');
    cy.get('gui-markdown textarea').should('have.value', '# Hi');
    cy.get('gui-checkbox input').should('be.checked');
    cy.get('gui-toggle input').should('be.checked');
    cy.get('gui-select select').should('have.value', 'team');
    cy.get('gui-number input').should('have.value', '42');
    cy.get('gui-currency input').should('have.value', '12.5');
    form().then(([element]) => {
      const data = new FormData(element);
      expect(Object.fromEntries(data)).to.deep.equal({
        name: 'Ada',
        secret: 'hunter2',
        bio: 'Hello',
        notes: '# Hi',
        terms: 'on',
        news: 'on',
        plan: 'team',
        age: '42',
        price: '12.5',
      });
    });
  });

  it('is disabled by a disabled fieldset, and enabled again with it', () => {
    cy.mount(
      html`<form>
        <fieldset disabled>
          <gui-textinput name="name" label="Name"></gui-textinput>
        </fieldset>
      </form>`,
    );

    cy.get('gui-textinput input').should('be.disabled');
    control('gui-textinput').should('have.prop', 'disabled', true);

    cy.get('fieldset').invoke('prop', 'disabled', false);

    cy.get('gui-textinput input').should('not.be.disabled');
  });

  // WebKit (26) passes formDisabledCallback the opposite state when the attribute is added and
  // removed in one step, as disabled="false" is. These calls replay that in every browser.
  it('keeps its real disabled state whatever formDisabledCallback is told', () => {
    type Callback = { formDisabledCallback(disabled: boolean): void };
    cy.mount(
      html`<form>
        <gui-textinput uid="enabled" name="a" label="Enabled"></gui-textinput>
        <fieldset disabled>
          <gui-textinput uid="locked" name="b" label="Locked"></gui-textinput>
        </fieldset>
      </form>`,
    );

    control('gui-textinput[uid="enabled"]').then(([el]) =>
      (el as unknown as Callback).formDisabledCallback(true),
    );
    control('gui-textinput[uid="locked"]').then(([el]) =>
      (el as unknown as Callback).formDisabledCallback(false),
    );

    control('gui-textinput[uid="enabled"]').should('have.prop', 'disabled', false);
    cy.get('#enabled').should('not.be.disabled');
    control('gui-textinput[uid="locked"]').should('have.prop', 'disabled', true);
    cy.get('#locked').should('be.disabled');
  });

  it('validates and submits with disabled="false" and readonly="false"', () => {
    cy.mount(
      html`<form>
        <gui-textinput
          name="email"
          label="Email"
          required
          disabled="false"
          readonly="false"
        ></gui-textinput>
      </form>`,
    );

    control('gui-textinput').should('have.prop', 'disabled', false);
    control('gui-textinput').should('have.prop', 'readOnly', false);
    // The browser skips an element with either attribute, whatever its value.
    control('gui-textinput').should('not.have.attr', 'disabled');
    control('gui-textinput').should('not.have.attr', 'readonly');
    form().then(([element]) => expect(element.checkValidity()).to.equal(false));

    cy.get('gui-textinput input').type('ada@example.com');

    form().then(([element]) => {
      expect(new FormData(element).get('email')).to.equal('ada@example.com');
    });
  });

  it('reports a typed date outside its bounds', () => {
    cy.mount(
      html`<form>
        <gui-date name="start" label="Start" min-date="2026-01-01" locale-id="en-US"></gui-date>
      </form>`,
    );

    cy.get('gui-date [data-type="month"]').type('12');
    cy.get('gui-date [data-type="day"]').type('31');
    cy.get('gui-date [data-type="year"]').type('2025');

    control('gui-date').then(([element]) => {
      expect(element.validity?.rangeUnderflow).to.equal(true);
    });
    form().then(([element]) => expect(new FormData(element).get('start')).to.equal('2025-12-31'));
  });
});

describe('standalone use', () => {
  it('generates the ids that tie the label to its control', () => {
    cy.mount(html`<gui-textinput label="Email"></gui-textinput>`);

    cy.get('gui-textinput input')
      .invoke('attr', 'id')
      .should('match', /^gui-textinput-\d+$/)
      .then((id) => cy.get(`label[for="${id}"]`).should('contain.text', 'Email'));
  });

  it('shows errors as soon as they are set', () => {
    cy.mount(html`<gui-textinput label="Email" .errors=${['Enter an email']}></gui-textinput>`);

    cy.get('gui-textinput [role="alert"]').should('contain.text', 'Enter an email');
    cy.get('gui-textinput input').should('have.attr', 'aria-invalid', 'true');
  });

  it('fires gui-input while typing and gui-change on commit', () => {
    const onInput = cy.spy().as('input');
    const onChange = cy.spy().as('change');
    cy.mount(
      html`<gui-textinput
        label="Name"
        @gui-input=${onInput}
        @gui-change=${onChange}
      ></gui-textinput>`,
    );

    cy.get('gui-textinput input').type('Ada').blur();

    cy.get('@input').should('have.callCount', 3);
    cy.get('@change').should('have.been.calledOnce');
    cy.get('@change').its('firstCall.args.0.detail').should('deep.equal', { value: 'Ada' });
    cy.get('gui-textinput').should('have.prop', 'value', 'Ada');
  });
});

// The parts of a date or time field hold more than its value: a partly typed entry has no value
// yet, and the element must report it as bad input at once, not after focus leaves.
describe('native form association of segmented fields', () => {
  const cases = [
    { tag: 'gui-date', first: 'month', cleared: 'day', value: '2026-03-15' },
    { tag: 'gui-time', first: 'hour', cleared: 'minute', value: '10:30:00' },
    { tag: 'gui-date-time', first: 'month', cleared: 'day', value: '2026-03-15T10:30:00' },
  ] as const;

  for (const { tag, first, cleared, value } of cases) {
    describe(tag, () => {
      const part = (type: string) => cy.get(`${tag} [data-type="${type}"]`);
      const field = (initial?: string) =>
        html`<form>
            <${unsafeStatic(tag)}
              name="when"
              label="When"
              locale-id="en-US"
              value=${initial ?? nothing}
            ></${unsafeStatic(tag)}>
          </form>
          <button id="outside">Outside</button>`;
      const expectValid = (valid: boolean) =>
        form().should(([element]) => expect(element.checkValidity()).to.equal(valid));

      it('blocks submission while an entry is partly typed', () => {
        cy.mount(field());

        part(first).type('12');
        expectValid(false);
        control(tag).should(([el]) => expect(el.validity?.badInput).to.equal(true));

        cy.get('#outside').focus();
        expectValid(false);
      });

      it('is valid again once the partly typed entry is deleted', () => {
        cy.mount(field());

        part(first).type('12');
        cy.get('#outside').focus();
        expectValid(false);

        part(first).clear();
        cy.get('#outside').focus();
        expectValid(true);
        form().then(([element]) => expect(new FormData(element).has('when')).to.equal(false));
      });

      it('restores its value and its validity on reset', () => {
        cy.mount(field(value));

        part(cleared).clear();
        cy.get('#outside').focus();
        expectValid(false);

        form().then(([element]) => element.reset());

        part(cleared).invoke('val').should('not.equal', '');
        expectValid(true);
        form().then(([element]) => expect(new FormData(element).get('when')).to.equal(value));
      });
    });
  }
});

// A picker or a range field keeps its previous value while the user types an entry it cannot use,
// so it must report that entry as bad input, like gui-date does.
describe('native form association of pickers and range fields', () => {
  // The time pickers' fields only take typing with allow-custom-time.
  const mount = (tag: string, value?: string) =>
    cy.mount(
      html`<form>
          <${unsafeStatic(tag)}
            name="when"
            label="When"
            locale-id="en-US"
            value=${value ?? nothing}
            ?allow-custom-time=${tag.endsWith('time-picker') && !tag.includes('date')}
          ></${unsafeStatic(tag)}>
        </form>
        <button id="outside">Outside</button>`,
    );
  const part = (tag: string, type: string) => cy.get(`${tag} [data-type="${type}"]`).first();
  const expectValid = (valid: boolean) =>
    form().should(([element]) => expect(element.checkValidity()).to.equal(valid));

  const partlyTyped = [
    { tag: 'gui-date-picker', first: 'month' },
    { tag: 'gui-time-picker', first: 'hour' },
    { tag: 'gui-date-time-picker', first: 'month' },
    { tag: 'gui-range-date', first: 'month' },
    { tag: 'gui-range-date-picker', first: 'month' },
    { tag: 'gui-multi-range-date', first: 'month' },
    { tag: 'gui-range-time', first: 'hour' },
    { tag: 'gui-range-date-time', first: 'month' },
    { tag: 'gui-range-date-time-picker', first: 'month' },
    { tag: 'gui-range-time-picker', first: 'hour' },
    { tag: 'gui-multi-range-time', first: 'hour' },
    { tag: 'gui-multi-range-date-time', first: 'month' },
    { tag: 'gui-multi-range-date-picker', first: 'month' },
    { tag: 'gui-multi-range-time-picker', first: 'hour' },
    { tag: 'gui-multi-range-date-time-picker', first: 'month' },
  ];

  for (const { tag, first } of partlyTyped) {
    it(`${tag} blocks submission while an entry is partly typed, and not once it is deleted`, () => {
      mount(tag);

      part(tag, first).type('12');
      expectValid(false);
      control(tag).should(([el]) => expect(el.validity?.badInput).to.equal(true));
      cy.get('#outside').focus();
      expectValid(false);

      part(tag, first).clear();
      cy.get('#outside').focus();
      expectValid(true);
    });
  }

  const impossible = [
    { tag: 'gui-date-picker', value: '2024-02-10' },
    { tag: 'gui-date-time-picker', value: '2024-02-10T10:00:00' },
  ];

  for (const { tag, value } of impossible) {
    it(`${tag} blocks submission when the typed date is impossible`, () => {
      mount(tag, value);

      part(tag, 'day').clear().type('31');
      cy.get('#outside').focus();

      expectValid(false);
      control(tag).should(([el]) => expect(el.validity?.badInput).to.equal(true));
    });
  }

  // The parts hold the draft, not the value: a reset must empty them, and the form is valid again.
  for (const { tag, first } of partlyTyped) {
    it(`${tag} drops a partly typed entry on reset`, () => {
      mount(tag);

      part(tag, first).type('12');
      cy.get('#outside').focus();
      expectValid(false);

      form().then(([element]) => element.reset());

      part(tag, first).should('have.value', '');
      expectValid(true);
      control(tag).should(([el]) => expect(el.validity?.badInput).to.equal(false));
    });
  }

  const typedStart = [
    'gui-range-date-picker',
    'gui-multi-range-date-picker',
    'gui-range-date-time-picker',
    'gui-multi-range-date-time-picker',
  ];

  for (const tag of typedStart) {
    it(`${tag} drops a typed start on reset, in the fields and in the calendar`, () => {
      mount(tag);

      // Typing opens the calendar, which follows the typed start.
      part(tag, 'month').type('06');
      cy.focused().type('16');
      cy.focused().type('2026');
      cy.get(`${tag} [data-date="2026-06-16"]`).should('have.class', 'is-anchor');

      form().then(([element]) => element.reset());

      part(tag, 'month').should('have.value', '');
      cy.get(`${tag} [data-date="2026-06-16"]`).should('not.have.class', 'is-anchor');
      expectValid(true);
    });
  }

  it('gui-multi-range-date-picker blocks submission when a typed endpoint is impossible', () => {
    mount('gui-multi-range-date-picker');

    part('gui-multi-range-date-picker', 'month').type('02');
    cy.focused().type('31');
    cy.focused().type('2024');

    expectValid(false);
    control('gui-multi-range-date-picker').should(([el]) =>
      expect(el.validity?.badInput).to.equal(true),
    );
  });
});

// A range calendar holds a pick in progress next to its value: a reset drops it, also when the
// value it restores is the one it had.
describe('native form reset of range calendars', () => {
  const dates = [{ start: '2026-06-20', end: '2026-06-20' }];
  const dateTimes = [{ start: '2026-06-20T00:00:00', end: '2026-06-20T23:59:59' }];
  const cases = [
    {
      tag: 'gui-range-calendar',
      value: { start: '2026-06-01', end: '2026-06-02' },
      disabledRanges: dates,
    },
    {
      tag: 'gui-multi-range-calendar',
      value: [{ start: '2026-06-01', end: '2026-06-02' }],
      disabledRanges: dates,
    },
    {
      tag: 'gui-range-date-time-calendar',
      value: { start: '2026-06-01T09:00:00', end: '2026-06-02T17:00:00' },
      disabledRanges: dateTimes,
    },
    {
      tag: 'gui-multi-range-date-time-calendar',
      value: [{ start: '2026-06-01T09:00:00', end: '2026-06-02T17:00:00' }],
      disabledRanges: dateTimes,
    },
  ];

  for (const { tag, value, disabledRanges } of cases) {
    describe(tag, () => {
      const day = (date: string) => cy.get(`${tag} .gui-calendar__day-button[data-date="${date}"]`);

      beforeEach(() => {
        cy.mount(
          html`<form>
            <${unsafeStatic(tag)}
              ${ref((node) => node && Object.assign(node, { name: 'when', value, disabledRanges }))}
              label="When"
              locale-id="en-US"
            ></${unsafeStatic(tag)}>
          </form>`,
        );
      });

      it('drops a picked day on reset', () => {
        day('2026-06-16').click();
        day('2026-06-16').should('have.class', 'is-anchor');

        form().then(([element]) => element.reset());

        cy.get(`${tag} .is-anchor`).should('not.exist');
        day('2026-06-02').should('have.class', 'range-end');
      });

      it('drops a rejected range on reset', () => {
        day('2026-06-18').click();
        day('2026-06-22').click();
        day('2026-06-18').should('have.class', 'invalid-range-start');

        form().then(([element]) => element.reset());

        cy.get(`${tag} .invalid-range-start`).should('not.exist');
      });
    });
  }
});

// A reset restores the value, so an edit of one of its ranges ends with it.
describe('native form reset of an edit session', () => {
  const dates = [{ start: '2026-06-10', end: '2026-06-12' }];
  const times = [{ start: '09:00:00', end: '10:00:00' }];
  const dateTimes = [{ start: '2026-06-10T09:00:00', end: '2026-06-12T17:00:00' }];
  const cases = [
    { tag: 'gui-multi-range-date', value: dates },
    { tag: 'gui-multi-range-time', value: times },
    { tag: 'gui-multi-range-date-time', value: dateTimes },
    { tag: 'gui-multi-range-calendar', value: dates },
    { tag: 'gui-multi-range-date-time-calendar', value: dateTimes },
  ];

  for (const { tag, value } of cases) {
    it(`${tag} ends an open edit on reset`, () => {
      cy.mount(
        html`<form>
          <${unsafeStatic(tag)}
            ${ref((node) => node && Object.assign(node, { name: 'when', value }))}
            label="When"
            locale-id="en-US"
            allow-edit
          ></${unsafeStatic(tag)}>
        </form>`,
      );

      cy.get(`${tag} .gui-pills__pill`).first().click({ force: true });
      cy.get(`${tag} .gui-pills__pill`).first().type('e', { force: true });
      cy.get(`${tag} .gui-pills__pill--editing`).should('exist');

      form().then(([element]) => element.reset());

      cy.get(`${tag} .gui-pills__pill--editing`).should('not.exist');
      control(tag).should('have.prop', 'value').and('deep.equal', value);
    });
  }
});

// `required` and the bounds block a native submit: a value outside them, set from code or kept by
// the element with an error, makes the element invalid.
describe('native form validity of date and time bounds', () => {
  const cases = [
    {
      tag: 'gui-calendar',
      bounds: { minDate: '2024-01-01' },
      outside: '2020-01-01',
      inside: '2024-06-01',
      flag: 'rangeUnderflow',
    },
    {
      tag: 'gui-date-picker',
      bounds: { maxDate: '2024-12-31' },
      outside: '2025-01-01',
      inside: '2024-06-01',
      flag: 'rangeOverflow',
    },
    {
      tag: 'gui-range-date-picker',
      bounds: { minDate: '2024-01-01' },
      outside: { start: '2023-12-30', end: '2024-01-02' },
      inside: { start: '2024-01-02', end: '2024-01-05' },
      flag: 'rangeUnderflow',
    },
    {
      tag: 'gui-time-picker',
      bounds: { minTime: '09:00:00' },
      outside: '08:00:00',
      inside: '10:00:00',
      flag: 'rangeUnderflow',
    },
    {
      tag: 'gui-date-time-picker',
      bounds: { minTime: '09:00:00', maxTime: '17:00:00' },
      outside: '2024-03-15T18:00:00',
      inside: '2024-03-15T10:00:00',
      flag: 'customError',
    },
    {
      tag: 'gui-date-time-calendar',
      bounds: { minTime: '09:00:00', maxTime: '17:00:00' },
      outside: '2024-03-15T18:00:00',
      inside: '2024-03-15T10:00:00',
      flag: 'customError',
    },
  ] as const;

  for (const { tag, bounds, outside, inside, flag } of cases) {
    it(`${tag} blocks a value outside its bounds`, () => {
      cy.mount(
        html`<form>
          <${unsafeStatic(tag)}
            ${ref((node) => node && Object.assign(node, { name: 'when', ...bounds, value: outside }))}
          ></${unsafeStatic(tag)}>
        </form>`,
      );

      form().should(([element]) => expect(element.checkValidity()).to.equal(false));
      control(tag).should(([el]) => expect(el.validity?.[flag]).to.equal(true));

      control(tag).then(([el]) => {
        (el as unknown as { value: unknown }).value = inside;
      });
      form().should(([element]) => expect(element.checkValidity()).to.equal(true));
    });
  }

  it('gui-date-time-picker blocks a typed time outside min-time and max-time', () => {
    cy.mount(
      html`<form>
          <gui-date-time-picker
            name="at"
            locale-id="en-GB"
            min-time="09:00:00"
            max-time="17:00:00"
          ></gui-date-time-picker>
        </form>
        <button id="outside">Outside</button>`,
    );

    cy.get('gui-date-time-picker [data-type="day"]').type('15');
    cy.focused().type('03');
    cy.focused().type('2024');
    cy.focused().should('have.attr', 'data-type', 'hour').type('18');
    cy.focused().type('00');
    cy.get('#outside').focus();

    form().should(([element]) => expect(element.checkValidity()).to.equal(false));
    form().then(([element]) =>
      expect(new FormData(element).get('at')).to.equal('2024-03-15T18:00:00'),
    );
  });
});

// A file that failed or is still uploading has no data to submit: it blocks a native submit.
describe('native form validity of file uploads', () => {
  const pick = (tag: string, fileName: string) =>
    cy
      .get(`${tag} input[type=file]`)
      .selectFile({ contents: Cypress.Buffer.from('abc'), fileName }, { force: true });

  /** An upload service whose uploads settle when the test says so. */
  const service = () => {
    const pending: { resolve: (data: unknown) => void; reject: (err: Error) => void }[] = [];
    const uploadService = {
      upload: () => new Promise((resolve, reject) => pending.push({ resolve, reject })),
    };
    return { uploadService, pending };
  };

  for (const tag of ['gui-file-upload', 'gui-multi-file-upload']) {
    describe(tag, () => {
      const mount = (uploadService: unknown, props: Record<string, unknown> = {}) =>
        cy.mount(
          html`<form>
            <${unsafeStatic(tag)}
              ${ref(
                (node) =>
                  node &&
                  Object.assign(node, {
                    name: 'files',
                    label: 'Files',
                    dependencies: { uploadService },
                    ...props,
                  }),
              )}
            ></${unsafeStatic(tag)}>
          </form>`,
        );
      const expectValid = (valid: boolean) =>
        form().should(([element]) => expect(element.checkValidity()).to.equal(valid));

      it('blocks submission with a refused file', () => {
        mount(service().uploadService, { required: true, accept: ['.pdf'] });

        pick(tag, 'photo.png');

        expectValid(false);
        control(tag).should(([el]) => {
          expect(el.validity?.customError).to.equal(true);
          expect(el.validationMessage).to.equal(
            'photo.png failed to upload. Retry it or remove it.',
          );
        });
      });

      it('blocks submission while an upload runs, and not once it finished', () => {
        const { uploadService, pending } = service();
        mount(uploadService);

        pick(tag, 'notes.txt');

        expectValid(false);
        control(tag).should(([el]) =>
          expect(el.validationMessage).to.equal('Wait for the upload to finish.'),
        );
        cy.then(() => pending[0].resolve({ url: '/files/1' }));
        expectValid(true);
      });

      it('blocks submission when an upload failed', () => {
        const { uploadService, pending } = service();
        mount(uploadService, { required: true });

        pick(tag, 'notes.txt');
        cy.then(() => pending[0].reject(new Error('Network down')));

        expectValid(false);
        control(tag).should(([el]) => expect(el.validity?.customError).to.equal(true));
      });
    });
  }
});

// An error message must not be empty: an empty one would read as no error, so the form would submit
// the bad entry and `gui-input-error` would clear the error. An empty message attribute or
// translation falls back to the English default.
describe('native form validity with empty error messages', () => {
  afterEach(() => configureMessages(null));

  const mount = (tag: string, props: Record<string, unknown>) => {
    const onInputError = cy.spy().as('inputError');
    cy.mount(
      html`<form>
          <${unsafeStatic(tag)}
            ${ref((node) => node && Object.assign(node, { name: 'when', ...props }))}
            label="When"
            locale-id="en-US"
            ?allow-custom-time=${tag.endsWith('time-picker') && !tag.includes('date')}
            @gui-input-error=${onInputError}
          ></${unsafeStatic(tag)}>
        </form>
        <button id="outside">Outside</button>`,
    );
  };
  const part = (tag: string, type: string) => cy.get(`${tag} [data-type="${type}"]`).first();
  const expectBadInput = (tag: string, text: string) => {
    form().should(([element]) => expect(element.checkValidity()).to.equal(false));
    control(tag).should(([el]) => {
      expect(el.validity?.badInput).to.equal(true);
      expect(el.validationMessage).to.equal(text);
    });
    cy.get('@inputError').its('lastCall.args.0.detail.message').should('equal', text);
  };
  const incompleteText = (tag: string) =>
    tag.includes('date-time')
      ? DEFAULT_MESSAGES.incompleteDateTime
      : tag.includes('date')
        ? DEFAULT_MESSAGES.incompleteDate
        : DEFAULT_MESSAGES.incompleteTime;

  const partlyTyped = [
    { tag: 'gui-date', first: 'month' },
    { tag: 'gui-time', first: 'hour' },
    { tag: 'gui-date-time', first: 'month' },
    { tag: 'gui-date-picker', first: 'month' },
    { tag: 'gui-time-picker', first: 'hour' },
    { tag: 'gui-date-time-picker', first: 'month' },
    { tag: 'gui-range-date', first: 'month' },
    { tag: 'gui-range-time', first: 'hour' },
    { tag: 'gui-range-date-time', first: 'month' },
    { tag: 'gui-range-date-picker', first: 'month' },
    { tag: 'gui-range-time-picker', first: 'hour' },
    { tag: 'gui-range-date-time-picker', first: 'month' },
    { tag: 'gui-multi-range-date', first: 'month' },
    { tag: 'gui-multi-range-time', first: 'hour' },
    { tag: 'gui-multi-range-date-time', first: 'month' },
    { tag: 'gui-multi-range-date-picker', first: 'month' },
    { tag: 'gui-multi-range-time-picker', first: 'hour' },
    { tag: 'gui-multi-range-date-time-picker', first: 'month' },
  ];

  for (const { tag, first } of partlyTyped) {
    it(`${tag} reports a partly typed entry with an empty incomplete-message`, () => {
      mount(tag, { incompleteMessage: '' });

      part(tag, first).type('12');
      cy.get('#outside').focus();

      expectBadInput(tag, incompleteText(tag));
    });
  }

  const impossible = [
    'gui-date',
    'gui-date-picker',
    'gui-range-date',
    'gui-range-date-picker',
    'gui-multi-range-date',
    'gui-multi-range-date-picker',
  ];

  for (const tag of impossible) {
    it(`${tag} reports an impossible date with an empty invalid-date-message`, () => {
      mount(tag, { invalidDateMessage: '' });

      part(tag, 'month').type('02');
      cy.focused().type('31');
      cy.focused().type('2024');
      cy.get('#outside').focus();

      expectBadInput(tag, DEFAULT_MESSAGES.invalidDate);
    });
  }

  const bounds = [
    {
      tag: 'gui-date-picker',
      props: { maxDate: '2024-12-31', maxDateMessage: '', value: '2025-01-01' },
      text: DEFAULT_MESSAGES.maxDate,
    },
    {
      tag: 'gui-range-date-picker',
      props: {
        minDate: '2024-01-01',
        minDateMessage: '',
        value: { start: '2023-12-30', end: '2024-01-02' },
      },
      text: DEFAULT_MESSAGES.minDate,
    },
    {
      tag: 'gui-time-picker',
      props: { minTime: '09:00:00', minTimeMessage: '', value: '08:00:00' },
      text: DEFAULT_MESSAGES.minTime,
    },
    {
      tag: 'gui-date-time-picker',
      props: { maxTime: '17:00:00', maxTimeMessage: '', value: '2024-03-15T18:00:00' },
      text: DEFAULT_MESSAGES.maxTime,
    },
  ];

  for (const { tag, props, text } of bounds) {
    it(`${tag} blocks a value outside its bounds with an empty bounds message`, () => {
      mount(tag, props);

      form().should(([element]) => expect(element.checkValidity()).to.equal(false));
      control(tag).should(([el]) => expect(el.validationMessage).to.equal(text));
    });
  }

  it('falls back to the default text when the translation is empty', () => {
    configureMessages(() => '');
    cy.mount(
      html`<form>
          <gui-textinput name="email" label="Email" required></gui-textinput>
          <gui-number name="age" label="Age" minimum="18" value="12"></gui-number>
          <gui-date name="day" label="Day" locale-id="en-US"></gui-date>
        </form>
        <button id="outside">Outside</button>`,
    );

    cy.get('gui-date [data-type="month"]').type('12');
    cy.get('#outside').focus();

    form().should(([element]) => expect(element.checkValidity()).to.equal(false));
    control('gui-textinput').should(([el]) =>
      expect(el.validationMessage).to.equal(DEFAULT_MESSAGES.valueMissing),
    );
    control('gui-number').should(([el]) =>
      expect(el.validationMessage).to.equal('Value must be greater than or equal to 18.'),
    );
    control('gui-date').should(([el]) =>
      expect(el.validationMessage).to.equal(DEFAULT_MESSAGES.incompleteDate),
    );
  });
});

// When the form reports an invalid value, the browser focuses the anchor and shows the message
// there. In a range field that is the field the user types in, not a pill of a range.
describe('native form validation anchor of range fields', () => {
  const dates = [{ start: '2026-06-01', end: '2026-06-05' }];
  const times = [{ start: '14:00:00', end: '15:00:00' }];
  const dateTimes = [{ start: '2026-06-01T09:00:00', end: '2026-06-05T17:00:00' }];
  const cases = [
    { tag: 'gui-multi-range-date', value: dates },
    { tag: 'gui-multi-range-time', value: times },
    { tag: 'gui-multi-range-date-time', value: dateTimes },
    { tag: 'gui-multi-range-date-picker', value: dates },
    { tag: 'gui-multi-range-time-picker', value: times },
    { tag: 'gui-multi-range-date-time-picker', value: dateTimes },
  ];

  for (const { tag, value } of cases) {
    it(`${tag} points at its first field, not at a pill`, () => {
      cy.mount(
        html`<form>
            <${unsafeStatic(tag)}
              ${ref((node) => node && Object.assign(node, { name: 'when', value }))}
              label="When"
              locale-id="en-US"
              ?allow-custom-time=${tag === 'gui-multi-range-time-picker'}
            ></${unsafeStatic(tag)}>
          </form>
          <button id="outside">Outside</button>`,
      );

      cy.get(`${tag} input[data-group="start"]`).first().type('12');
      cy.get('#outside').focus();
      form().then(([element]) => expect(element.reportValidity()).to.equal(false));

      cy.focused()
        .should('have.attr', 'data-group', 'start')
        .and('match', 'input')
        .and(($input) => expect($input[0].closest('gui-pills')).to.equal(null));
    });
  }
});
