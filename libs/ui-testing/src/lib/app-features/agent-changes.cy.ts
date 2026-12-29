import { afterTwoFrames } from '../utils';
import type { AppTestHost } from './app-test-host';
import { buttonOf, createCustomersServer, customersApp, headingOf, inputOf } from './customers-app';
import {
  button,
  createPageTools,
  elementsNow,
  expectFocus,
  field,
  recordPage,
  storeOf,
  type WidgetJson,
} from './page-tools';

type App = ReturnType<ReturnType<typeof createPageTools>['app']>;

const ANNOUNCEMENT = 'The page has changed.';
/** An announcement comes one second after the last change. */
const AFTER_THE_ANNOUNCEMENT = 1_500;

const region = () => cy.get('.gui-app-announcement');

/** Sends one batch, as the host does it for an agent. */
const send = (runtime: App, ...operations: Record<string, unknown>[]) =>
  cy.then(async () => {
    const result = await runtime.applyOperations(operations);
    expect(result.ok, JSON.stringify(result.issues)).to.equal(true);
  });

const put = (page: string, widget: WidgetJson, place: Record<string, unknown> = {}) => ({
  op: 'upsertWidget',
  page: `pages.${page}`,
  widget,
  ...place,
});

/**
 * Registers the tests for the changes that an agent makes in a running app.
 *
 * @param host - What the package of the framework gives.
 */
export const runAgentChangesTests = (host: AppTestHost): void => {
  describe('The changes of an agent in a running app', () => {
    const page = createPageTools(host);

    const customers = (address?: string, options: Parameters<typeof page.app>[1] = {}) =>
      page.app(customersApp(), {
        requests: createCustomersServer().requests,
        address,
        approveChange: () => true,
        ...options,
      });

    it('[operation-keeps-focus] keeps the input, the typed text, the focus and the caret', () => {
      const runtime = customers('/customers/42');
      page.mount({ runtime });
      field('name').should('have.value', 'Grace Hopper');
      cy.then(() => storeOf(runtime)).as('store');
      field('name').type(' Jr').type('{leftArrow}{leftArrow}');
      field('name').then(([input]) => {
        const { selectionStart } = input as HTMLInputElement;

        send(
          runtime,
          put('customer', inputOf('city'), { before: 'name' }),
          put('customer', { ...inputOf('name'), label: 'Full name' }),
        );

        cy.contains('label', 'Full name').should('be.visible');
        field('city').should('exist');
        cy.then(afterTwoFrames).then(() => {
          expect(elementsNow('[data-cy="name_textinput"]')).to.deep.equal([input]);
          expect(document.activeElement).to.equal(input);
          expect((input as HTMLInputElement).selectionStart).to.equal(selectionStart);
        });
        field('name').should('have.value', 'Grace Hopper Jr');
        cy.get('@store').then((store) => expect(storeOf(runtime) === store).to.equal(true));
      });
    });

    it('[operation-changes-widgets] gives a table its first handler, and a card a child of another type', () => {
      const document = customersApp();
      const { body } = document.pages.customers;
      const table = body.find(({ uid }) => uid === 'list') as WidgetJson;
      const { on, ...tableWithNoHandler } = table;
      const card = (child: WidgetJson): WidgetJson => ({
        uid: 'card',
        kind: 'layout',
        type: 'card',
        props: { title: 'Summary', body: 'child' },
        children: [child],
      });
      const childText = {
        uid: 'child',
        kind: 'display',
        type: 'typography',
        props: { text: 'Three customers' },
      };
      document.pages.customers.body = [
        ...body.filter((widget) => widget !== table),
        tableWithNoHandler,
        card(childText),
      ];
      const runtime = page.app(document, {
        requests: createCustomersServer().requests,
        approveChange: () => true,
      });
      page.mount({ runtime });
      cy.contains('td', 'Grace Hopper').click();
      cy.contains('Three customers').should('be.visible');
      cy.then(afterTwoFrames).then(() => cy.get('h1').should('contain.text', 'Customers'));

      send(
        runtime,
        put('customers', { ...tableWithNoHandler, on }),
        put('customers', buttonOf('child', 'back')),
      );

      button('child').should('be.visible');
      cy.contains('Three customers').should('not.exist');
      cy.contains('td', 'Grace Hopper').click();
      cy.get('h1').should('contain.text', 'Customer Grace Hopper');
    });

    const announcementCases: { what: string; run: () => void }[] = [
      {
        what: 'says one sentence after three changes, and empties the region later',
        run() {
          const runtime = customers();
          page.mount({ runtime });
          cy.contains('td', 'Grace Hopper').should('be.visible');
          region().should('have.text', '').and('have.attr', 'role', 'status');
          cy.then(() => {
            const record = recordPage(
              () => elementsNow('.gui-app-announcement')[0]?.textContent ?? 'no region',
            );
            send(runtime, put('customers', inputOf('city')));
            send(runtime, put('customers', inputOf('country')));
            send(runtime, put('customers', headingOf('All customers')));
            region().should('have.text', ANNOUNCEMENT);
            cy.get('.gui-app-announcement', { timeout: 10_000 }).should('have.text', '');
            cy.then(() => {
              const texts = record.end().filter((text, i, all) => i === 0 || text !== all[i - 1]);
              expect(texts).to.deep.equal(['', ANNOUNCEMENT, '']);
            });
          });
        },
      },
      {
        what: 'says nothing for a change of a page that the user left, and nothing after a navigation',
        run() {
          const runtime = customers();
          page.mount({ runtime });
          cy.contains('td', 'Grace Hopper').should('be.visible');
          send(runtime, put('customers', inputOf('city')));
          cy.contains('td', 'Grace Hopper').click();
          cy.get('h1').should('contain.text', 'Customer Grace Hopper');
          cy.wait(AFTER_THE_ANNOUNCEMENT);
          region().should('have.text', '');
        },
      },
      {
        what: 'says nothing when the translation is empty',
        run() {
          const runtime = customers('/customers', {
            localization: {
              lang: 'en',
              translate: (key) => (key === 'golemui.app.pageChanged' ? '' : key),
              subscribe: () => () => undefined,
            },
          });
          page.mount({ runtime });
          cy.contains('td', 'Grace Hopper').should('be.visible');
          send(runtime, put('customers', inputOf('city')));
          field('city').should('exist');
          cy.wait(AFTER_THE_ANNOUNCEMENT);
          region().should('have.text', '');
        },
      },
      {
        what: 'says it inside the open dialog, because the page behind it is inert',
        run() {
          const runtime = customers('/customers/42');
          page.mount({ runtime });
          field('name').should('have.value', 'Grace Hopper');
          button('delete').click();
          cy.get('dialog[open]').should('contain.text', 'Delete Grace Hopper?');
          send(runtime, put('customer', inputOf('city')));
          cy.get('dialog[open] .gui-app-announcement').should('have.text', ANNOUNCEMENT);
          button('cancel').click();
          cy.get('dialog[open]').should('not.exist');
          region().should('have.length', 1);
          expectFocus('button', 'delete');
        },
      },
    ];
    announcementCases.forEach(({ what, run }) => {
      it(`[change-announcement] ${what}`, run);
    });
  });
};
