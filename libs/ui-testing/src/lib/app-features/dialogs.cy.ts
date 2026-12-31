import type { AppRuntime } from '@golemui/apps/runtime';
import { afterTwoFrames, expectNoDuplicateIds } from '../utils';
import type { AppTestHost } from './app-test-host';
import {
  type AppJson,
  buttonOf,
  createCustomersServer,
  customersApp,
  inputOf,
} from './customers-app';
import {
  badgeLoadThatFailsTwice,
  badgeOf,
  button,
  createPageTools,
  elementsNow,
  expectFocus,
  field,
  pressEscape,
  storeOf,
  textOf,
} from './page-tools';

const openDialog = (title: string) => cy.contains('dialog[open]', title);
const expectNoDialog = () => cy.get('dialog').should('not.exist');

/** Gives the kinds of the open surfaces, the page first. */
const kindsOf = (runtime: AppRuntime) => runtime.view.surfaces().map(({ kind }) => kind);

/** Records each call of `close()` of a native dialog, and the state of the dialog before it. */
const recordCloses = () => {
  const { prototype } = HTMLDialogElement;
  const closes: { title: string | undefined; isOpen: boolean; isInPage: boolean }[] = [];
  const close = cy.stub(prototype, 'close').callsFake(function (this: HTMLDialogElement) {
    closes.push({
      title: this.querySelector('h2')?.textContent?.trim(),
      isOpen: this.open,
      isInPage: this.isConnected,
    });
    return close.wrappedMethod.call(this);
  });
  return closes;
};

/**
 * Registers the tests for the dialogs of a running app, and for the question about unsaved changes.
 *
 * @param host - What the package of the framework gives.
 */
export const runDialogsTests = (host: AppTestHost): void => {
  describe('The dialogs of a running app', () => {
    const page = createPageTools(host);

    /** Starts the app with the page of one customer. */
    const customerPage = (document: AppJson = customersApp()) => {
      const server = createCustomersServer();
      const runtime = page.app(document, { requests: server.requests, address: '/customers/42' });
      return { server, runtime };
    };

    it('[dialog-open] opens a dialog beside the page, with a name and ids of its own, and closes it', () => {
      const { runtime, server } = customerPage();
      page.mount({ runtime });
      field('name').should('have.value', 'Grace Hopper');

      button('delete').click();
      openDialog('Delete Grace Hopper?').should(($dialog) => {
        const [dialog] = $dialog;
        const title = document.getElementById(dialog.getAttribute('aria-labelledby') ?? '');
        expect(dialog.matches(':modal')).to.equal(true);
        expect(title?.textContent?.trim()).to.equal('Delete customer');
        expect(dialog.closest('form')).to.equal(null);
      });
      field('name').should('have.value', 'Grace Hopper');
      expectNoDuplicateIds();
      cy.then(() => expect(kindsOf(runtime)).to.deep.equal(['page', 'dialog']));

      button('cancel').click();
      expectNoDialog();
      expectFocus('button', 'delete');
      cy.then(() => {
        expect(kindsOf(runtime)).to.deep.equal(['page']);
        expect(server.calls).to.deep.equal(['get 42']);
      });
    });

    it('[dialog-escape] closes the dialog in the runtime too after Escape, and opens it again', () => {
      const { runtime } = customerPage();
      page.mount({ runtime });

      ['first', 'second'].forEach(() => {
        button('delete').click();
        openDialog('Delete Grace Hopper?').should('be.visible');
        pressEscape();
        expectNoDialog();
        expectFocus('button', 'delete');
        cy.then(() => expect(kindsOf(runtime)).to.deep.equal(['page']));
      });
    });

    /** The app opens the dialog some time after the click, when the server answers. */
    const appWithSlowDialog = () => {
      const document = customersApp();
      const [openStep] = document.handlers['delete'];
      document.handlers['deleteLater'] = [
        { effect: 'request', request: 'requests.customers.list' },
        openStep,
      ];
      document.pages.customer.body.push(buttonOf('deleteLater'));
      const { runtime, server } = customerPage(document);
      return { runtime, release: server.hold('list') };
    };

    it('[dialog-first-focus] gives the focus to the first control of a dialog, and to the dialog itself while the user works outside the app', () => {
      const outside = document.createElement('input');
      outside.id = 'outside';
      page.addElement().append(outside);
      const { runtime, release } = appWithSlowDialog();
      page.mount({ runtime });

      ['first', 'second'].forEach(() => {
        button('delete').click();
        expectFocus('dialog [data-cy="reason_textinput"]');
        pressEscape();
        expectNoDialog();
      });

      button('deleteLater').click();
      cy.get('#outside').focus();
      cy.then(release);
      openDialog('Delete Grace Hopper?').should('be.visible');
      cy.then(afterTwoFrames);
      // The next keys of the user must not go into an input of the app.
      expectFocus('dialog');
      pressEscape();
      expectNoDialog();
      expectFocus('#outside');
    });

    it('[dialog-hidden-app] opens a dialog of a hidden app only when the user sees the app again', () => {
      const outside = document.createElement('button');
      outside.textContent = 'Outside';
      const onClick = cy.stub().as('onClick');
      outside.addEventListener('click', onClick);
      page.addElement().append(outside);
      const { runtime, release } = appWithSlowDialog();
      page.mount({ runtime }).then((app) => {
        const panel = app.root().parentElement as HTMLElement;
        button('deleteLater').click();
        cy.then(() => {
          panel.hidden = true;
          release();
        });
        cy.wrap(runtime.view).should((view) => expect(view.surfaces()).to.have.length(2));
        cy.then(afterTwoFrames);
        // A modal dialog blocks the complete web page, also when nobody sees it.
        cy.contains('button', 'Outside').click();
        cy.get('@onClick').should('have.been.calledOnce');

        cy.then(() => {
          panel.hidden = false;
        });
        openDialog('Delete Grace Hopper?').should(($dialog) =>
          expect($dialog[0].matches(':modal')).to.equal(true),
        );
        button('cancel').click();
        expectNoDialog();
      });
    });

    it('[dialog-error-close] has a button that closes a dialog with an error', () => {
      const document = customersApp();
      document.dialogs.confirmDelete.body.push(badgeOf('Late'));
      const { runtime } = customerPage(document);
      page.mount({ runtime, loadBadge: () => Promise.reject(new Error('No code')) });

      button('delete').click();
      cy.get('dialog[open] .gui-app-error').should('contain.text', 'This page cannot be shown.');
      cy.contains('dialog[open] .gui-app-close', /^\s*Close\s*$/).click();
      expectNoDialog();
      expectFocus('button', 'delete');
      cy.then(() => expect(kindsOf(runtime)).to.deep.equal(['page']));
    });

    it('[dialog-confirm] runs the confirmed action, closes the dialog, loads the list again and shows a message', () => {
      const { runtime, server } = customerPage();
      page.mount({ runtime });

      button('delete').click();
      button('confirm').click();
      cy.contains('.gui-toast', 'Deleted Grace Hopper').find('.gui-toast__close').click();
      expectNoDialog();
      cy.get('gui-table tbody tr').should('have.length', 2);
      cy.get('gui-table').should('not.contain.text', 'Grace');
      cy.then(() => {
        expect(server.calls).to.include('delete 42');
        expect(server.calls).to.include('list');
      });
    });

    it('[leave-dialog] keeps the page and the typed text with Stay and Escape, and opens the next page with Leave', () => {
      const { runtime } = customerPage();
      const question = () => openDialog('Leave this page?');
      page.mount({ runtime });
      field('name').type(' B.');

      button('back').click();
      question().should('have.attr', 'role', 'alertdialog');
      // The first focus is on the answer that loses nothing.
      expectFocus('button', 'Stay');
      cy.contains('dialog button', 'Stay').click();
      expectNoDialog();
      expectFocus('button', 'back');
      field('name').should('have.value', 'Grace Hopper B.');

      button('back').click();
      expectFocus('button', 'Stay');
      pressEscape();
      expectNoDialog();
      field('name').should('have.value', 'Grace Hopper B.');
      cy.then(() => expect(runtime.view.leaveQuestion()).to.equal(null));

      button('back').click();
      question().contains('button', 'Leave').click();
      expectNoDialog();
      cy.get('h1').should('contain.text', 'Customers');
      expectFocus('h1', 'Customers');
    });

    it('[dialog-result] writes the result of a dialog into an input of the page', () => {
      const document = customersApp();
      document.handlers['editEmail'] = [
        {
          effect: 'openDialog',
          id: 'edited',
          dialog: 'dialogs.editEmail',
          data: { newEmail: '{{ $event.data.email }}' },
        },
        {
          effect: 'formData',
          when: '$results.edited !== null',
          path: 'email',
          value: '{{ $results.edited.newEmail }}',
        },
      ];
      document.handlers['apply'] = [{ effect: 'closeDialog', result: '{{ $event.data }}' }];
      document.pages.customer.body.push(buttonOf('editEmail'));
      document.dialogs['editEmail'] = { body: [inputOf('newEmail'), buttonOf('apply')] };
      page.mount({ runtime: customerPage(document).runtime });
      field('email').should('have.value', 'grace@example.com');

      button('editEmail').click();
      field('newEmail').should('have.value', 'grace@example.com').clear().type('new@example.com');
      button('apply').click();
      expectNoDialog();
      field('email').should('have.value', 'new@example.com');
    });

    it('[dialog-close] closes the native dialog while it is still in the page, for a dialog and for the question', () => {
      const closes = recordCloses();
      page.mount({ runtime: customerPage().runtime });

      button('delete').click();
      openDialog('Delete Grace Hopper?').should('be.visible');
      button('cancel').click();
      expectNoDialog();
      field('name').type(' B.');
      button('back').click();
      expectFocus('button', 'Stay');
      cy.contains('dialog button', 'Stay').click();
      expectNoDialog();
      cy.then(() =>
        expect(closes).to.deep.equal([
          { title: 'Delete customer', isOpen: true, isInPage: true },
          { title: 'Leave this page?', isOpen: true, isInPage: true },
        ]),
      );
    });

    const hideOpener = { effect: 'set', path: 'app.canDelete', value: false };
    const close = { effect: 'closeDialog' };
    [
      { when: 'after the dialog closes', cancel: [close, hideOpener] },
      { when: 'before the dialog closes', cancel: [hideOpener, close] },
    ].forEach(({ when, cancel }) => {
      it(`[dialog-opener-gone] gives the focus to the heading of the page when the opener leaves ${when}`, () => {
        const document = customersApp();
        document.handlers['cancel'] = cancel;
        page.mount({ runtime: customerPage(document).runtime });

        button('delete').click();
        openDialog('Delete Grace Hopper?').should('be.visible');
        button('cancel').click();
        expectNoDialog();
        button('delete').should('not.exist');
        expectFocus('h1', 'Customer Grace Hopper');
      });
    });

    it('[dialog-replaced] keeps the dialog open that a step of another dialog opens', () => {
      const document = customersApp();
      document.handlers['cancel'] = [{ effect: 'openDialog', dialog: 'dialogs.why' }];
      document.dialogs['why'] = { title: 'Why not?', body: [inputOf('answer')] };
      const { runtime } = customerPage(document);
      page.mount({ runtime });

      button('delete').click();
      openDialog('Delete Grace Hopper?').should('be.visible');
      button('cancel').click();
      openDialog('Why not?').should('be.visible');
      field('answer').type('Later').should('have.value', 'Later');
      cy.then(afterTwoFrames).then(() => {
        expect(elementsNow('dialog')).to.have.length(1);
        expect(elementsNow('dialog')[0].matches(':modal')).to.equal(true);
        expect(kindsOf(runtime)).to.deep.equal(['page', 'dialog']);
      });
      pressEscape();
      expectNoDialog();
      cy.then(() => expect(kindsOf(runtime)).to.deep.equal(['page']));
    });

    it('[dialog-redrawn] keeps the dialog open with its text, its focus and its caret when it is drawn again', () => {
      const document = customersApp();
      document.dialogs.confirmDelete.body.push(badgeOf('Late'));
      const { runtime } = customerPage(document);
      const { loadBadge, failAgain } = badgeLoadThatFailsTwice();
      page.mount({ runtime, loadBadge });

      button('delete').click();
      field('reason')
        .type('Twice{leftArrow}{leftArrow}')
        .then(($before) => {
          const keyBefore = runtime.view.surfaces()[1].key;
          cy.then(failAgain);
          cy.get('.own-badge').should('have.text', 'Late');
          field('reason').should(($now) => {
            const input = $now[0] as HTMLInputElement;
            expect(runtime.view.surfaces()[1].key).not.to.equal(keyBefore);
            expect(input === $before[0]).to.equal(false);
            expect(input.value).to.equal('Twice');
            expect(input.ownerDocument.activeElement === input, 'the focus').to.equal(true);
            expect(input.selectionStart).to.equal(3);
          });
        });
      openDialog('Delete Grace Hopper?').should(($dialog) =>
        expect($dialog[0].matches(':modal')).to.equal(true),
      );
      pressEscape();
      expectNoDialog();
      expectFocus('button', 'delete');
    });

    it('[live-store] shows what the store of the dialog gets in the dialog, and changes nothing in the page', () => {
      const { runtime } = customerPage();
      page.mount({ runtime });

      button('delete').click();
      field('reason').type('Twice');
      cy.then(() => {
        expect(storeOf(runtime, 'dialog').getState().data).to.deep.equal({ reason: 'Twice' });
        expect(storeOf(runtime).getState().data).not.to.have.property('reason');
        storeOf(runtime, 'dialog').dispatch({
          type: 'SET_WIDGET_DATA',
          payload: { path: 'reason', data: 'Moved' },
        });
      });
      field('reason').should('have.value', 'Moved');
      field('name').should('have.value', 'Grace Hopper');
    });

    it('[widget-error] keeps the last good text of a widget in the dialog that throws, and the dialog stays open', () => {
      const document = customersApp();
      document.dialogs.confirmDelete.body.push(
        textOf('checked', 'Checked: {{ $fn.check($form.reason) }}'),
      );
      const server = createCustomersServer();
      const runtime = page.app(document, {
        requests: server.requests,
        address: '/customers/42',
        functions: {
          check: (reason: unknown) => {
            if (reason === 'wrong') {
              throw new Error('The check failed');
            }
            return 'yes';
          },
        },
      });
      page.mount({ runtime });

      button('delete').click();
      cy.get('dialog').should('contain.text', 'Checked: yes');
      field('reason').type('wrong');
      cy.then(afterTwoFrames);
      cy.get('dialog[open]').should('contain.text', 'Checked: yes');
      cy.get('.gui-app-error').should('not.exist');
      button('cancel').click();
      expectNoDialog();
      field('name').should('have.value', 'Grace Hopper');
    });

    it('[dialog-closed-part] opens the tab with the wrong input at a step `validate`, and the dialog stays open', () => {
      const document = customersApp();
      document.handlers['check'] = [{ effect: 'validate' }, { effect: 'closeDialog' }];
      document.dialogs.confirmDelete.body = [
        {
          uid: 'parts',
          kind: 'layout',
          type: 'tabs',
          props: {
            tabs: [
              { uid: 'reason', label: 'Reason' },
              { uid: 'code', label: 'Code' },
            ],
          },
          children: [
            inputOf('reason'),
            { ...inputOf('code'), validator: { type: 'string', required: true } },
          ],
        },
        buttonOf('check'),
      ];
      page.mount({ runtime: customerPage(document).runtime });
      button('delete').click();
      field('reason').should('be.visible');

      ['first', 'second'].forEach(() => {
        button('check').click();

        field('code').should('be.visible').and('have.attr', 'aria-invalid', 'true');
        field('reason').should('not.be.visible');
        cy.get('[data-cy="tab_parts_reason"]').click();
        field('reason').should('be.visible');
      });

      button('check').click();
      field('code').type('42');
      button('check').click();
      expectNoDialog();
    });

    it('[sibling-forms] shows the form of the dialog beside the form of the page, and none inside the other', () => {
      const document = customersApp();
      // Only a page or dialog with a submit button has a `<form>`.
      document.dialogs.confirmDelete.body.push({
        ...buttonOf('send', 'cancel'),
        actionType: 'submit',
      });
      page.mount({ runtime: customerPage(document).runtime });

      button('delete').click();
      openDialog('Delete Grace Hopper?')
        .should('be.visible')
        .then(() => {
          const forms = elementsNow('form').map(({ id }) => id);
          expect(forms).to.deep.equal(['crm-customer', 'crm-confirmDelete']);
          expect(elementsNow('form form')).to.have.length(0);
        });
    });
  });
};
