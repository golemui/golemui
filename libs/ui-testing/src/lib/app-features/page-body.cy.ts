import { afterTwoFrames } from '../utils';
import { type AppTestHost, BADGE_CLASS } from './app-test-host';
import {
  badgeOf,
  createPageTools,
  elementsNow,
  errorsOf,
  field,
  htmlText,
  INJECTED_CLASS,
  nameInput,
  PAGE_NAME,
  recordLife,
  save,
  saveButton,
  storeOf,
  textOf,
  type WidgetJson,
} from './page-tools';

const emailInput: WidgetJson = {
  uid: 'email',
  kind: 'input',
  type: 'textinput',
  path: 'email',
  label: 'Email',
  validator: { type: 'string', required: true, format: 'email' },
};

const PICTURE = `data:image/svg+xml,${encodeURIComponent(
  '<svg xmlns="http://www.w3.org/2000/svg" width="30" height="20"></svg>',
)}`;

/** The events that the core form sends for its host. */
const FORM_EVENTS = ['formEvent', 'formSubmit', 'formHealth', 'widgetErrors'];

/** Counts each event with one of these names that reaches the element. */
const countEvents = (element: HTMLElement, names: readonly string[]) => {
  const counts: Record<string, number> = Object.fromEntries(names.map((name) => [name, 0]));
  const listening = new AbortController();
  for (const name of names) {
    element.addEventListener(name, () => (counts[name] += 1), { signal: listening.signal });
  }
  return { counts, end: () => listening.abort() };
};

/** Waits as `afterTwoFrames` and with no timer, for a test that holds the timers of the page. */
const afterFramesWithNoTimer = () =>
  new Promise<void>((resolve) => {
    requestAnimationFrame(() => requestAnimationFrame(() => resolve()));
  });

/**
 * Presses Enter, so that the browser submits the form of the input with the focus. The command
 * `type` does not do it: it clicks the submit button.
 */
const pressEnter = () => {
  if (Cypress.browser.family !== 'chromium') {
    cy.press(Cypress.Keyboard.Keys.ENTER);
    return;
  }
  // `cy.press` sends the key to Chrome without its text, and Chrome submits only for the text.
  const key = { key: 'Enter', code: 'Enter', windowsVirtualKeyCode: 13 };
  const send = (params: object) =>
    Cypress.automation('remote:debugger:protocol', { command: 'Input.dispatchKeyEvent', params });
  cy.then(() => send({ type: 'keyDown', text: '\r', ...key }));
  cy.then(() => send({ type: 'keyUp', ...key }));
};

/**
 * Registers the tests for the component that shows one running page body: its widgets, the submit,
 * the events, and the life of the runtime while a host moves, renders and removes the component.
 *
 * @param host - What the package of the framework gives.
 */
export const runPageBodyTests = (host: AppTestHost): void => {
  describe('A running page body', () => {
    const page = createPageTools(host);

    it('[live-store] shows what the store of the page gets, and writes the typed text into this store', () => {
      const runtime = page.runtime([textOf('title', 'Customers'), nameInput]);
      page.mount({ runtime });

      cy.get(`#${PAGE_NAME}-title`).should('have.text', 'Customers');
      cy.then(() => {
        storeOf(runtime).dispatch({
          type: 'OVERRIDE_WIDGET_PROP',
          payload: { uid: 'title', prop: 'text', value: 'Clients' },
        });
      });
      cy.get(`#${PAGE_NAME}-title`).should('have.text', 'Clients');

      field('name').type('Ada');
      cy.then(() => {
        expect(storeOf(runtime).getState().data).to.deep.equal({ name: 'Ada' });
        runtime.updateData({ name: 'Grace' });
      });
      field('name').should('have.value', 'Grace');
    });

    it('[hidden-input] stops the submit for an empty required input, and sends no value of a hidden input', () => {
      const onSubmit = cy.stub().as('onSubmit');
      const runtime = page.runtime(
        [
          { uid: 'isPerson', kind: 'input', type: 'checkbox', path: 'isPerson', label: 'Person' },
          {
            ...nameInput,
            uid: 'vat',
            path: 'vat',
            label: 'VAT',
            include: { when: '$form.isPerson !== true' },
          },
          nameInput,
          saveButton,
        ],
        { data: { name: 'Ada', vat: 'ES1' }, onSubmit },
      );
      page.mount({ runtime });

      field('vat').clear();
      save().click();
      errorsOf('vat').should('exist');
      cy.then(afterTwoFrames).then(() => expect(onSubmit).not.to.have.been.called);

      field('vat').type('ES2');
      cy.get('[data-cy="isPerson_checkbox"]').click();
      field('vat').should('not.exist');
      save().click();
      cy.get('@onSubmit').should('have.been.calledOnceWithExactly', {
        isPerson: true,
        name: 'Ada',
      });
    });

    it('[new-component] shows the typed text and the shown errors again in a new component with the same runtime', () => {
      const calls: string[] = [];
      const runtime = page.runtime([nameInput, emailInput, saveButton]);
      const recorded = recordLife(runtime, calls);

      page.mount({ runtime: recorded }).then((app) => {
        field('name').type('Ada');
        save().click();
        errorsOf('email').should('exist');
        errorsOf('email')
          .invoke('text')
          .then((text) => {
            app.unmount();
            expect(elementsNow('.gui-app')).to.have.length(0);
            expect(calls).to.deep.equal(['start page', 'stop page']);

            page.mount({ runtime: recorded });
            field('name').should('have.value', 'Ada');
            errorsOf('email').should('have.text', text);
            errorsOf('name').should('not.exist');
          });
      });
      cy.then(() => expect(calls).to.deep.equal(['start page', 'stop page', 'start page']));
    });

    it('[rejected-text] ends the error of half a date in a new component, and keeps the error of a date that the page has', () => {
      const onSubmit = cy.stub().as('onSubmit');
      const dateOf = (path: string, props: Record<string, unknown> = {}): WidgetJson => ({
        uid: path,
        kind: 'input',
        type: 'dateInput',
        path,
        label: path,
        props,
      });
      const runtime = page.runtime(
        [nameInput, dateOf('start'), dateOf('end', { maxDate: '2020-12-31' }), saveButton],
        { data: { name: 'Ada' }, onSubmit },
      );
      const dateParts = (uid: string) => cy.get(`#${PAGE_NAME}-${uid} input`);

      page.mount({ runtime }).then((app) => {
        dateParts('start').first().type('5');
        field('name').focus();
        errorsOf('start').should('exist');
        cy.then(() => app.unmount());
      });
      page.mount({ runtime }).then((app) => {
        dateParts('start').first().should('have.value', '');
        errorsOf('start').should('not.exist');
        save().click();
        cy.get('@onSubmit').should('have.been.calledOnce');

        dateParts('end').eq(0).type('01');
        dateParts('end').eq(1).type('01');
        dateParts('end').eq(2).type('2021');
        errorsOf('end').should('exist');
        cy.then(() => app.unmount());
      });
      page.mount({ runtime });
      dateParts('end').eq(2).should('have.value', '2021');
      errorsOf('end').should('exist');
      save().click();
      cy.then(afterTwoFrames).then(() => expect(onSubmit).to.have.been.calledOnce);
    });

    it('[card-links-image] shows a card with its children, the address of each link and the picture', () => {
      const runtime = page.runtime(
        [
          {
            uid: 'product',
            kind: 'layout',
            type: 'card',
            props: { title: 'Ink', media: 'photo', body: 'self', footer: 'back' },
            children: [
              {
                uid: 'photo',
                kind: 'display',
                type: 'image',
                props: { src: PICTURE, alt: 'A bottle of ink' },
              },
              {
                uid: 'self',
                kind: 'action',
                type: 'link',
                label: 'This product',
                props: { href: '/products/{{ $form.id }}' },
              },
              {
                uid: 'back',
                kind: 'action',
                type: 'link',
                label: 'All products',
                props: { href: '/products' },
              },
            ],
          },
          { uid: 'id', kind: 'input', type: 'textinput', path: 'id', label: 'Id' },
        ],
        { data: { id: 'p1' } },
      );
      page.mount({ runtime });

      cy.get('.gui-card').should('contain.text', 'Ink');
      cy.get('.gui-card [data-cy="self_link"]')
        .should('match', 'a')
        .and('have.attr', 'href', '/products/p1');
      cy.get('.gui-card [data-cy="back_link"]')
        .should('match', 'a')
        .and('have.attr', 'href', '/products');
      cy.get('.gui-card img').should('have.length', 1).and('have.attr', 'src', PICTURE);
      field('id').type('2');
      cy.get('.gui-card [data-cy="self_link"]').should('have.attr', 'href', '/products/p12');
    });

    it('[submit-validates] shows the error of each invalid input after the key Enter, and submits a valid page', () => {
      const onSubmit = cy.stub().as('onSubmit');
      const noteInput = {
        uid: 'note',
        kind: 'input',
        type: 'textinput',
        path: 'note',
        label: 'Note',
      };
      const runtime = page.runtime([nameInput, emailInput, noteInput, saveButton], { onSubmit });
      page.mount({ runtime });

      field('note').click();
      errorsOf('name').should('not.exist');
      errorsOf('email').should('not.exist');
      pressEnter();
      errorsOf('name').should('exist');
      errorsOf('email').should('exist');
      errorsOf('note').should('not.exist');
      cy.then(afterTwoFrames).then(() => expect(onSubmit).not.to.have.been.called);

      field('name').type('Ada');
      field('email').type('ada@example.com');
      pressEnter();
      cy.get('@onSubmit').should('have.been.calledOnceWithExactly', {
        name: 'Ada',
        email: 'ada@example.com',
        note: null,
      });
    });

    it('[move-in-document] keeps the typed text and still works after a move to another parent, with one stop and one start at most', () => {
      const calls: string[] = [];
      const onEvent = cy.stub().as('onEvent');
      const onSubmit = cy.stub().as('onSubmit');
      const runtime = page.runtime([{ ...nameInput, on: { change: 'nameChanged' } }, saveButton], {
        onEvent,
        onSubmit,
      });

      page.mount({ runtime: recordLife(runtime, calls) }).then((app) => {
        field('name').type('Ada');
        cy.then(afterTwoFrames).then(() => {
          expect(calls).to.deep.equal(['start page']);
          const parent = page.addElement();
          app.move(parent);
          expect(parent.contains(app.root())).to.equal(true);
          onEvent.resetHistory();
        });
        cy.then(afterTwoFrames).then(() => {
          const callsAfterMove = host.restartsAfterMove ? ['stop page', 'start page'] : [];
          expect(calls).to.deep.equal(['start page', ...callsAfterMove]);
        });
        field('name').should('have.value', 'Ada');

        // The two listeners for the form, and the one for the runtime.
        field('name').type('!');
        cy.get('@onEvent').should('have.been.calledOnce');
        save().click();
        cy.get('@onSubmit').should('have.been.calledOnceWithExactly', { name: 'Ada!' });
        cy.then(() => runtime.setError({ message: 'Offline' }));
        cy.get('.gui-app-error').should('contain.text', 'Offline');
      });
    });

    it('[equal-maps] keeps the input element, the focus and the caret when the host gives new equal maps, and only the typed text when it gives another loader', () => {
      const loadBadge = () => Promise.resolve();
      const runtime = page.runtime([nameInput, badgeOf('New')]);

      page.mount({ runtime, loadBadge }).then((app) => {
        cy.get(`.${BADGE_CLASS}`).should('have.text', 'New');
        field('name').type('Ada');
        field('name').then(($input) => {
          const input = $input[0] as HTMLInputElement;
          input.setSelectionRange(1, 2);
          cy.then(() => app.show({ runtime, loadBadge }));
          cy.then(() => app.show({ runtime, loadBadge }));
          cy.then(afterTwoFrames).then(() => {
            expect(elementsNow('[data-cy="name_textinput"]')[0] === input).to.equal(true);
            expect(document.activeElement === input).to.equal(true);
            expect([input.selectionStart, input.selectionEnd]).to.deep.equal([1, 2]);
          });
        });

        cy.then(() => app.show({ runtime, loadBadge: () => Promise.resolve() }));
        cy.get(`.${BADGE_CLASS}`).should('have.text', 'New');
        field('name').should('have.value', 'Ada');
      });
    });

    it('[native-submit] sends the submit of the page to no element around it, and leaves the submit of a form inside a widget to its listener', () => {
      const onSubmit = cy.stub().as('onSubmit');
      const innerSubmit = cy.stub().as('innerSubmit');
      const runtime = page.runtime([nameInput, badgeOf('Search'), saveButton], { onSubmit });

      page.mount({ runtime }).then((app) => {
        const outerElement = page.addElement();
        app.move(outerElement);
        // The mount draws the parent of the root with its framework, so this listener is inside
        // the root of React. `stopPropagation()` in a handler of React comes too late for it.
        const nearElement = app.root().parentElement as HTMLElement;
        const near = countEvents(nearElement, ['submit']);
        const outer = countEvents(outerElement, ['submit']);

        cy.get(`.${BADGE_CLASS}`).then(($badge) => {
          const innerForm = document.createElement('form');
          const innerButton = document.createElement('button');
          innerButton.type = 'submit';
          innerButton.setAttribute('data-cy', 'inner-submit');
          innerButton.textContent = 'Search';
          innerForm.append(innerButton);
          innerForm.addEventListener('submit', (event) => {
            event.preventDefault();
            innerSubmit();
          });
          $badge[0].append(innerForm);
        });
        cy.get('[data-cy="inner-submit"]').click();
        cy.get('@innerSubmit').should('have.been.calledOnce');
        // A submit of the page would show the error of the empty input.
        cy.then(afterTwoFrames).then(() => {
          expect(elementsNow('[data-cy="name_validator-errors"]')).to.have.length(0);
          near.counts['submit'] = 0;
          outer.counts['submit'] = 0;
        });

        field('name').type('Ada');
        save().click();
        cy.get('@onSubmit').should('have.been.calledOnceWithExactly', { name: 'Ada' });
        cy.then(afterTwoFrames).then(() => {
          expect([near.counts, outer.counts]).to.deep.equal([{ submit: 0 }, { submit: 0 }]);
          expect(innerSubmit.callCount).to.equal(1);

          // The two listeners work: they get a submit that no page sent.
          app.root().dispatchEvent(new Event('submit', { bubbles: true }));
          expect([near.counts, outer.counts]).to.deep.equal([{ submit: 1 }, { submit: 1 }]);
        });
      });
    });

    it('[form-events] sends the event of a widget element to the elements around it, and the events of the form only to the runtime', () => {
      const onEvent = cy.stub().as('onEvent');
      const onSubmit = cy.stub().as('onSubmit');
      const runtime = page.runtime(
        [
          { ...nameInput, on: { change: 'nameChanged' } },
          { uid: 'birth', kind: 'input', type: 'dateInput', path: 'birth', label: 'Birth' },
          saveButton,
        ],
        { onEvent, onSubmit },
      );
      // The form sends the first health and the first errors in the mount.
      const inBody = countEvents(document.body, FORM_EVENTS);

      page.mount({ runtime }).then((app) => {
        const parent = countEvents(app.root().parentElement as HTMLElement, [
          'gui-input-error',
          ...FORM_EVENTS,
        ]);
        field('name').type('A');
        cy.get('@onEvent').should('have.been.calledOnce');
        cy.get('@onEvent').its('firstCall.args.0.name').should('equal', 'nameChanged');
        save().click();
        cy.get('@onSubmit').should('have.been.calledOnceWithExactly', { name: 'A', birth: null });

        // A date with only one part is wrong when the user leaves the input.
        cy.get(`[id^="${PAGE_NAME}-birth"] input, input[id^="${PAGE_NAME}-birth"]`)
          .first()
          .type('1');
        field('name').click();
        cy.wrap(parent.counts).its('gui-input-error').should('be.greaterThan', 0);

        cy.then(() => runtime.setError({ message: 'Offline' }));
        cy.get('.gui-app-error').should('exist');
        cy.then(afterTwoFrames).then(() => {
          inBody.end();
          const noEvent = { formEvent: 0, formSubmit: 0, formHealth: 0, widgetErrors: 0 };
          expect(inBody.counts).to.deep.equal(noEvent);
          expect(parent.counts).to.include(noEvent);
          expect(onEvent.callCount).to.equal(1);
          expect(onSubmit.callCount).to.equal(1);
        });
      });
    });

    it('[host-attributes] keeps the attributes, the classes and the style of the host on the root after each render', () => {
      const runtime = page.runtime([nameInput]);

      page
        .mount({
          runtime,
          attributes: { class: 'first large', 'data-owner': 'crm', style: 'max-width: 600px' },
        })
        .then((app) => {
          const root = app.root();
          field('name').type('Ada');
          cy.then(() => {
            expect([...root.classList]).to.include.members(['gui-app', 'first', 'large']);
            expect(root.getAttribute('data-owner')).to.equal('crm');
            expect(root.style.maxWidth).to.equal('600px');
            runtime.setError({ message: 'Offline' });
          });
          cy.get('.gui-app-error').then(() => {
            expect([...root.classList]).to.include.members(['gui-app', 'first', 'large']);
            expect(root.getAttribute('data-owner')).to.equal('crm');
          });

          cy.then(() =>
            app.show({
              runtime,
              attributes: {
                class: 'second large',
                'data-owner': 'shop',
                style: 'max-width: 500px',
              },
            }),
          ).then(() => {
            expect(app.root() === root).to.equal(true);
            expect([...root.classList]).to.include.members(['gui-app', 'second', 'large']);
            expect([...root.classList]).not.to.include('first');
            expect(root.getAttribute('data-owner')).to.equal('shop');
            expect(root.style.maxWidth).to.equal('500px');
          });
        });
    });

    it('[slow-widget] shows the page after two seconds without a widget whose code does not come, and the widget when it comes', () => {
      let sendCode!: () => void;
      const codeComes = new Promise<void>((resolve) => (sendCode = resolve));
      const runtime = page.runtime([nameInput, badgeOf('Late')]);
      const surfaces = () => elementsNow('.gui-app-surface');

      // The test moves the timers. The computer can be slow, so a real wait shows nothing.
      cy.clock(Date.now(), ['setTimeout', 'clearTimeout']);
      page.mount({ runtime, loadBadge: () => codeComes });
      // The component starts its wait after the first draw.
      cy.then(afterFramesWithNoTimer);
      cy.tick(1999);
      cy.then(afterFramesWithNoTimer).then(() => {
        expect(elementsNow('.gui-app')).to.have.length(1);
        expect(surfaces()).to.have.length(0);
      });
      cy.tick(1);
      cy.get('.gui-app-surface').should('exist');
      field('name').should('exist');
      cy.then(() => expect(elementsNow(`.${BADGE_CLASS}`)).to.have.length(0));
      cy.clock().then((clock) => clock.restore());

      field('name').type('Ada');
      cy.then(() => sendCode());
      cy.get(`.${BADGE_CLASS}`).should('have.text', 'Late');
      field('name').should('have.value', 'Ada');
      cy.get('.gui-app-error').should('not.exist');
    });

    it('[html-as-text] shows the HTML in a text, a label, a title and the typed data as characters', () => {
      const runtime = page.runtime(
        [
          textOf('title', htmlText('text')),
          textOf('greeting', 'Hello {{ $form.name }}'),
          {
            uid: 'card',
            kind: 'layout',
            type: 'card',
            props: { title: htmlText('title'), body: 'note' },
            children: [textOf('note', 'Note')],
          },
          { ...nameInput, label: htmlText('label') },
          { ...saveButton, label: htmlText('button') },
        ],
        { data: { name: htmlText('data') } },
      );

      page.mount({ runtime }).then((app) => {
        cy.get(`#${PAGE_NAME}-title`).should('have.text', htmlText('text'));
        cy.get(`#${PAGE_NAME}-greeting`).should('have.text', `Hello ${htmlText('data')}`);
        cy.get('.gui-card').should('contain.text', htmlText('title'));
        cy.get(`label[for^="${PAGE_NAME}-name"]`).should('contain.text', htmlText('label'));
        save().should('contain.text', htmlText('button'));
        cy.then(() => {
          expect(app.root().querySelectorAll(`.${INJECTED_CLASS}`)).to.have.length(0);
        });
      });
    });
  });
};
