import { afterTwoFrames, assertIdsScopedPerForm } from '../utils';
import type { AppTestHost } from './app-test-host';
import {
  createPageTools,
  elementsNow,
  field,
  nameInput,
  recordLife,
  save,
  saveButton,
  storeOf,
  textOf,
} from './page-tools';

/**
 * Registers the tests for several runtimes in one web page: two components beside each other, and
 * one component that gets another runtime.
 *
 * @param host - What the package of the framework gives.
 */
export const runSeveralRuntimesTests = (host: AppTestHost): void => {
  describe('Several runtimes in one web page', () => {
    const page = createPageTools(host);
    const body = [textOf('greeting', 'Hello {{ $form.name }}'), nameInput, saveButton];

    it('[sibling-forms] shows the forms of two runtimes beside each other, and none inside the other', () => {
      page.mount({ runtime: page.runtime(body, { name: 'orders' }) }).then((orders) => {
        page.mount({ runtime: page.runtime(body, { name: 'invoices' }) }).then((invoices) => {
          field('name', orders).should('exist');
          field('name', invoices).should('exist');
          cy.then(() => {
            expect(elementsNow('form').map(({ id }) => id)).to.deep.equal(['orders', 'invoices']);
            expect(elementsNow('form form')).to.have.length(0);
            expect(orders.root().querySelectorAll('#orders')).to.have.length(1);
            expect(invoices.root().querySelectorAll('#invoices')).to.have.length(1);
            expect(orders.root().contains(invoices.root())).to.equal(false);
          });
        });
      });
    });

    it('[two-runtimes] gives two runtimes with one body and two names their own ids, their own data and their own submit', () => {
      const sendOrder = cy.stub().as('sendOrder');
      const sendInvoice = cy.stub().as('sendInvoice');
      const title = document.title;
      const ordersRuntime = page.runtime(body, { name: 'orders', onSubmit: sendOrder });
      const invoicesRuntime = page.runtime(body, { name: 'invoices', onSubmit: sendInvoice });

      page.mount({ runtime: ordersRuntime }).then((orders) => {
        page.mount({ runtime: invoicesRuntime }).then((invoices) => {
          field('name', orders).type('Ada');
          field('name', invoices).should('have.value', '');
          field('name', invoices).type('Grace');
          field('name', orders).should('have.value', 'Ada');
          cy.get('#orders-greeting').should('have.text', 'Hello Ada');
          cy.get('#invoices-greeting').should('have.text', 'Hello Grace');
          assertIdsScopedPerForm();

          save(orders).click();
          cy.get('@sendOrder').should('have.been.calledOnceWithExactly', { name: 'Ada' });
          cy.then(afterTwoFrames).then(() => expect(sendInvoice).not.to.have.been.called);
          save(invoices).click();
          cy.get('@sendInvoice').should('have.been.calledOnceWithExactly', { name: 'Grace' });
          cy.then(afterTwoFrames).then(() => {
            expect(sendOrder.callCount).to.equal(1);
            expect(document.title).to.equal(title);
          });
        });
      });
    });

    it('[runtime-replaced] shows nothing with no runtime, and a new page for each runtime, also with the same body and the same name', () => {
      const calls: string[] = [];
      const first = page.runtime(body);
      const second = page.runtime(body);
      const expectEmpty = (root: HTMLElement) => {
        expect(root.matches('.gui-app')).to.equal(true);
        // A component of Angular has the element of another component inside, which has no box.
        const elements = [...root.querySelectorAll('*:not(.gui-app-part)')];
        expect(elements).to.have.length(0);
        expect(root.textContent?.trim()).to.equal('');
      };

      page.mount({ runtime: undefined }).then((app) => {
        const root = app.root();
        expectEmpty(root);

        cy.then(() => app.show({ runtime: recordLife(first, calls, 'first') }));
        field('name').type('Ada');
        field('name').then(($firstInput) => {
          cy.then(() => app.show({ runtime: recordLife(second, calls, 'second') }));
          // Both pages have the same ids, so only the elements tell one page from the other.
          field('name').should(($input) => {
            expect($input).to.have.length(1);
            expect($input[0] === $firstInput[0]).to.equal(false);
            expect($input.val()).to.equal('');
          });
          cy.then(() => {
            expect($firstInput[0].isConnected).to.equal(false);
            expect(app.root() === root).to.equal(true);
            expect(root.textContent).not.to.include('Ada');
            expect(calls).to.deep.equal(['start first', 'stop first', 'start second']);
          });
        });

        field('name').type('Grace');
        cy.then(() => {
          expect(storeOf(first).getState().data).to.deep.equal({ name: 'Ada' });
          expect(storeOf(second).getState().data).to.deep.equal({ name: 'Grace' });
        });

        cy.then(() => app.show({ runtime: undefined })).then(() => {
          expectEmpty(root);
          expect(calls).to.deep.equal(['start first', 'stop first', 'start second', 'stop second']);
        });
      });
    });
  });
};
