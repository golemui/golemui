import { afterTwoFrames } from '../utils';
import type { AppTestHost } from './app-test-host';
import { buttonOf, createCustomersServer, customersApp, inputOf } from './customers-app';
import { badgeOf, button, createPageTools, elementsNow, errorsOf } from './page-tools';

const TOAST_TEXT = 'Hello Ada';

const toast = () => cy.contains('.gui-toast', TOAST_TEXT);

/** The queue of the toasts belongs to the web page, so a toast can reach the next test. */
const closeToast = () => {
  toast().find('.gui-toast__close').click();
  cy.get('.gui-toast').should('not.exist');
};

/**
 * Registers the tests for the messages of a running app.
 *
 * @param host - What the package of the framework gives.
 */
export const runMessagesTests = (host: AppTestHost): void => {
  describe('The messages of a running app', () => {
    const page = createPageTools(host);

    const greetingApp = (options: { onToast?: (toast: unknown) => void } = {}) => {
      const document = customersApp();
      const greet = { effect: 'toast', level: 'success', text: TOAST_TEXT };
      document.handlers['greet'] = [greet];
      document.handlers['greetAndOpen'] = [
        greet,
        { effect: 'navigate', page: 'pages.customer', params: { id: '42' } },
      ];
      document.pages.customers.body.push(buttonOf('greet'), buttonOf('greetAndOpen'));
      document.pages.customer.body.push(buttonOf('greet'));
      document.dialogs.confirmDelete.body.push(buttonOf('greetInDialog', 'greet'));
      return (address?: string) =>
        page.app(document, { requests: createCustomersServer().requests, address, ...options });
    };

    const cases: { what: string; run: () => void }[] = [
      {
        what: 'shows a message one time in the toaster of the web page, and adds no other one',
        run() {
          const toaster = document.createElement('gui-toaster');
          page.addElement().append(toaster);
          page.mount({ runtime: greetingApp()() });

          button('greet').click();
          toast().should('be.visible');
          cy.then(afterTwoFrames).then(() => {
            expect(elementsNow('.gui-toast')).to.have.length(1);
            expect(elementsNow('gui-toaster')).to.deep.equal([toaster]);
          });
          closeToast();
        },
      },
      {
        what: 'shows a message in a toaster of the app, which stays after a navigation',
        run() {
          page.mount({ runtime: greetingApp()() }).then((app) => {
            button('greetAndOpen').click();
            cy.get('h1').should('contain.text', 'Customer Grace Hopper');
            toast().should('be.visible');
            cy.then(() => {
              expect(elementsNow('.gui-toast')).to.have.length(1);
              expect(elementsNow('gui-toaster')).to.have.length(1);
              expect(app.root().contains(elementsNow('gui-toaster')[0])).to.equal(true);
            });
            closeToast();
          });
        },
      },
      {
        what: 'shows a message inside the open dialog, where the user can close it',
        run() {
          page.mount({ runtime: greetingApp()('/customers/42') });
          button('delete').click();
          button('greetInDialog').click();
          cy.contains('dialog[open] .gui-toast', TOAST_TEXT).should('be.visible');
          closeToast();
          cy.get('dialog[open]').should('contain.text', 'Delete Grace Hopper?');
        },
      },
      {
        what: 'shows no message of the app before in the app of the next user',
        run() {
          const document = customersApp();
          document.handlers['signOut'] = [
            { effect: 'toast', level: 'error', text: TOAST_TEXT },
            { effect: 'emit', name: 'signedOut' },
          ];
          document.pages.customers.body.push(buttonOf('signOut'));
          const next = greetingApp()('/customers/42');
          let onEvent: () => void = () => undefined;
          const runtime = page.app(document, {
            requests: createCustomersServer().requests,
            onEvent: () => onEvent(),
          });
          page.mount({ runtime }).then((app) => {
            onEvent = () => app.show({ runtime: next });
            button('signOut').click();
            cy.get('h1').should('contain.text', 'Customer Grace Hopper');
            button('greet').click();
            toast().should('have.attr', 'data-variant', 'success');
            cy.get('.gui-toast').should('have.length', 1);
            closeToast();
          });
        },
      },
      {
        what: 'gives each message only to onToast when the host has it',
        run() {
          const onToast = cy.stub().as('onToast');
          page.mount({ runtime: greetingApp({ onToast })() });
          button('greet').click();
          cy.get('@onToast').should('have.been.calledOnce');
          cy.wait(500).then(() => {
            expect(onToast.lastCall.args[0]).to.include({ level: 'success', text: TOAST_TEXT });
            expect(elementsNow('.gui-toast')).to.have.length(0);
            expect(elementsNow('gui-toaster')).to.have.length(0);
          });
        },
      },
      {
        what: 'tells the host what the user sees of a failed request',
        run() {
          const server = createCustomersServer();
          const app = customersApp();
          app.app['hasFailed'] = false;
          app.handlers['order'] = [
            { effect: 'set', path: 'app.hasFailed', value: false },
            {
              effect: 'request',
              request: 'requests.customers.delete',
              args: { id: '7' },
              onError: [
                { effect: 'formErrors', issues: '{{ $error.fields ?? {} }}' },
                {
                  effect: 'set',
                  path: 'app.hasFailed',
                  value: '{{ $error.fields === undefined }}',
                },
              ],
            },
          ];
          app.pages.customers.body.push(
            buttonOf('order'),
            {
              uid: 'parts',
              kind: 'layout',
              type: 'tabs',
              props: {
                tabs: [
                  { uid: 'note', label: 'Note' },
                  { uid: 'city', label: 'City' },
                ],
              },
              children: [inputOf('note'), inputOf('city')],
            },
            {
              uid: 'problem',
              kind: 'display',
              type: 'alert',
              include: { when: '$app.hasFailed' },
              props: { level: 'error', text: 'Not ordered' },
            },
            {
              ...badgeOf('No customers'),
              include: { when: "$sources.customers.status === 'error'" },
            },
          );
          const shown: string[] = [];
          const runtime = page.app(app, {
            requests: server.requests,
            onRequestFailed: (failure) => shown.push(failure.shown.join()),
          });
          const orderFails = (fields?: Record<string, string>) => {
            cy.then(() => server.failNext('delete', { message: 'No', fields }));
            button('order').click();
          };
          const expectShown = (...expected: string[]) =>
            cy.wrap(shown).should('deep.equal', expected);

          page.mount({ runtime });
          orderFails({ city: 'Unknown' });
          expectShown('');
          errorsOf('city').should('not.be.visible');
          cy.contains('Not ordered').should('not.exist');

          cy.contains('[role="tab"]', 'City').click();
          orderFails({ city: 'Unknown' });
          expectShown('', 'inputMessage');
          errorsOf('city').should('be.visible').and('contain.text', 'Unknown');

          // A step wrote the value of this alert, and the app does not know what the alert says.
          orderFails();
          expectShown('', 'inputMessage', '');
          cy.contains('Not ordered').should('be.visible');

          cy.then(() => {
            server.failNext('list', { message: 'No' });
            runtime.refresh(['customers.list']);
          });
          expectShown('', 'inputMessage', '', 'widget');
          cy.contains('No customers').should('be.visible');
        },
      },
    ];
    cases.forEach(({ what, run }) => {
      it(`[messages] ${what}`, run);
    });
  });
};
