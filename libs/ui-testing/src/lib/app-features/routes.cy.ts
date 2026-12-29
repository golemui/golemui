import { createHistoryRouter } from '@golemui/apps/runtime';
import { afterTwoFrames } from '../utils';
import type { AppTestHost } from './app-test-host';
import { createCustomersServer, customersApp } from './customers-app';
import {
  badgeLoadThatFailsTwice,
  badgeOf,
  button,
  createPageTools,
  elementsNow,
  expectFocus,
  field,
  type WidgetJson,
} from './page-tools';

const rowOf = (name: string) => cy.contains('gui-table tbody tr', name);
const heading = () => cy.get('h1');

const linkOf = (uid: string, href: string, props: Record<string, unknown> = {}): WidgetJson => ({
  uid,
  kind: 'action',
  type: 'link',
  label: uid,
  props: { href, ...props },
});

/**
 * Records which clicks reach the browser, and stops each of them. Without the stop, the browser
 * would leave the page of the test.
 */
const recordBrowserClicks = () => {
  const clicks: string[] = [];
  const onClick = (event: MouseEvent) => {
    const link = (event.target as Element).closest('a');
    if (link !== null && !event.defaultPrevented) {
      clicks.push(link.textContent?.trim() ?? '');
      event.preventDefault();
    }
  };
  window.addEventListener('click', onClick);
  return { clicks, end: () => window.removeEventListener('click', onClick) };
};

/**
 * Registers the tests for the pages of a running app: the navigation, the links, the title of the
 * document, and where the focus is after each change of the page.
 *
 * @param host - What the package of the framework gives.
 */
export const runRoutesTests = (host: AppTestHost): void => {
  describe('The pages of a running app', () => {
    const page = createPageTools(host);
    const address = window.location.href;
    const documentTitle = document.title;
    let browserClicks: ReturnType<typeof recordBrowserClicks>;

    beforeEach(() => {
      browserClicks = recordBrowserClicks();
    });

    afterEach(() => {
      browserClicks.end();
      window.history.replaceState(null, '', address);
      document.title = documentTitle;
    });

    const appWithServer = (document = customersApp(), firstAddress = '/customers') => {
      const server = createCustomersServer();
      const runtime = page.app(document, { requests: server.requests, address: firstAddress });
      return { server, runtime };
    };

    it('[navigation] opens a page after a click on a row, and returns with a button of the app and with the browser', () => {
      window.history.replaceState(null, '', '/customers');
      const runtime = page.app(customersApp(), {
        requests: createCustomersServer().requests,
        router: createHistoryRouter(),
      });
      page.mount({ runtime });

      rowOf('Grace').click();
      heading().should('contain.text', 'Customer Grace Hopper');
      cy.location('pathname').should('equal', '/customers/42');
      button('back').click();
      heading().should('contain.text', 'Customers');
      cy.location('pathname').should('equal', '/customers');

      cy.then(() => window.history.back());
      heading().should('contain.text', 'Customer Grace Hopper');
      cy.location('pathname').should('equal', '/customers/42');
      field('name').should('have.value', 'Grace Hopper');
    });

    it('[row-click] opens the page of the clicked row, with the values of this row', () => {
      const { runtime, server } = appWithServer();
      page.mount({ runtime });

      rowOf('Alan').click();
      field('name').should('have.value', 'Alan Turing');
      cy.then(() => expect(server.calls).to.deep.equal(['list', 'get 99']));
    });

    it('[row-click-keyboard] opens the page of the row that has the focus after the key Enter', () => {
      page.mount({ runtime: appWithServer().runtime });

      rowOf('Ada').focus();
      cy.press(Cypress.Keyboard.Keys.ENTER);
      field('name').should('have.value', 'Ada Lovelace');
    });

    it('[link-click] opens a page of the app for a normal click on its link, and leaves each other click to the browser', () => {
      const document = customersApp();
      document.pages.customers.body.push(
        linkOf('grace', '/customers/42'),
        linkOf('tab', '/customers/42', { target: '_blank' }),
        linkOf('part', '/customers/42#notes'),
        linkOf('other', 'https://example.com/customers/42'),
      );
      const { runtime } = appWithServer(document);
      const { clicks } = browserClicks;
      const link = (uid: string) => cy.contains('a', uid);
      page.mount({ runtime });

      link('tab').click();
      link('part').click();
      link('other').click();
      link('grace').click({ ctrlKey: true });
      link('grace').click({ metaKey: true });
      link('grace').click({ shiftKey: true });
      cy.then(() => {
        expect(clicks).to.deep.equal(['tab', 'part', 'other', 'grace', 'grace', 'grace']);
        expect(runtime.view.surfaces()[0].id).to.equal('customers');
      });

      link('grace').click();
      field('name').should('have.value', 'Grace Hopper');
      cy.then(() => expect(clicks).to.have.length(6));
    });

    it('[link-base-path] shows the complete address in a link below a base path, and opens its page', () => {
      window.history.replaceState(null, '', '/crm/customers');
      const document = customersApp();
      document.pages.customers.body.push(linkOf('grace', '/customers/42'));
      const runtime = page.app(document, {
        requests: createCustomersServer().requests,
        router: createHistoryRouter({ basePath: '/crm' }),
      });
      page.mount({ runtime });

      cy.contains('a', 'grace')
        .should('have.attr', 'href', '/crm/customers/42')
        .click({ ctrlKey: true });
      cy.location('pathname').should('equal', '/crm/customers');
      cy.then(() => expect(browserClicks.clicks).to.deep.equal(['grace']));

      cy.contains('a', 'grace').click();
      cy.location('pathname').should('equal', '/crm/customers/42');
      field('name').should('have.value', 'Grace Hopper');
      cy.then(() => expect(browserClicks.clicks).to.have.length(1));
    });

    it('[navigation-focus] gives the focus to the heading of each new page, and moves no focus for the first page', () => {
      const { runtime } = appWithServer();
      page.mount({ runtime });
      rowOf('Grace').should('be.visible');
      cy.then(afterTwoFrames);
      expectFocus('body');

      rowOf('Grace').click();
      expectFocus('h1', 'Customer Grace Hopper');
      button('back').click();
      expectFocus('h1', 'Customers');
      cy.then(() => runtime.view.openAddress('/customers/7'));
      expectFocus('h1', 'Customer Ada Lovelace');
    });

    it('[heading-late] gives the focus to the first heading also when it is deep in the page, and to the one that replaces it', () => {
      const headingWith = (uid: string, text: string, when: string): WidgetJson => ({
        uid,
        kind: 'display',
        type: 'typography',
        include: { when },
        props: { text, variant: 'h1' },
      });
      const document = customersApp();
      document.pages.customer.body.splice(
        0,
        1,
        {
          uid: 'top',
          kind: 'layout',
          type: 'grid',
          children: [
            headingWith('loading', 'Loading', "$sources.customer.status === 'loading'"),
            headingWith(
              'loaded',
              'Customer {{ $sources.customer.data?.name }}',
              "$sources.customer.status !== 'loading'",
            ),
          ],
        },
        {
          uid: 'details',
          kind: 'display',
          type: 'typography',
          props: { text: 'Details', variant: 'h2' },
        },
      );
      const { runtime, server } = appWithServer(document);
      page.mount({ runtime });
      const release = server.hold('get');

      rowOf('Grace').click();
      expectFocus('h1', 'Loading');
      cy.then(release);
      expectFocus('h1', 'Customer Grace Hopper');
    });

    it('[heading-redrawn] gives the focus back to the heading when its page is drawn again', () => {
      const document = customersApp();
      document.pages.customer.body.push(badgeOf('Late'));
      const { runtime } = appWithServer(document);
      const { loadBadge, failAgain } = badgeLoadThatFailsTwice();
      page.mount({ runtime, loadBadge });

      rowOf('Grace').click();
      expectFocus('h1', 'Customer Grace Hopper');
      heading().then(($before) => {
        failAgain();
        cy.get('.own-badge').should('have.text', 'Late');
        heading().should(($now) => expect($now[0] === $before[0]).to.equal(false));
        expectFocus('h1', 'Customer Grace Hopper');
      });
    });

    it('[focus-stays] leaves a focus outside the app there, and gives a page that is drawn again its focus and its caret', () => {
      const outside = document.createElement('button');
      outside.textContent = 'Outside';
      page.addElement().append(outside);
      const app = customersApp();
      app.pages.customer.body.push(badgeOf('Late'));
      const { runtime } = appWithServer(app);
      const { loadBadge, failAgain } = badgeLoadThatFailsTwice();
      page.mount({ runtime, loadBadge });
      rowOf('Grace').should('be.visible');

      cy.contains('button', 'Outside').focus();
      cy.then(() => runtime.view.openAddress('/customers/42'));
      field('name').should('have.value', 'Grace Hopper');
      cy.then(afterTwoFrames);
      expectFocus('button', 'Outside');

      field('name')
        .type('{end}{leftArrow}{leftArrow}')
        .then(($before) => {
          cy.then(failAgain);
          cy.get('.own-badge').should('have.text', 'Late');
          field('name').should(($now) => {
            const input = $now[0] as HTMLInputElement;
            expect(input === $before[0]).to.equal(false);
            expect(input.ownerDocument.activeElement === input, 'the focus').to.equal(true);
            expect(input.selectionStart).to.equal('Grace Hopper'.length - 2);
          });
        });
    });

    it('[page-without-heading] gives the focus to a page with no heading, and the title of the page as its name', () => {
      const document = customersApp();
      document.pages.customer.body.shift();
      const { runtime, server } = appWithServer(document);
      page.mount({ runtime });
      const release = server.hold('get');

      rowOf('Grace').click();
      expectFocus('.gui-app-surface');
      cy.then(release);
      cy.get('.gui-app-surface')
        .should('have.attr', 'aria-label', 'Customer Grace Hopper')
        .and('have.attr', 'role', 'group');
      cy.press(Cypress.Keyboard.Keys.TAB);
      expectFocus('[data-cy="name_textinput"]');
    });

    it('[document-title] writes the title of each page into the document, and gives the title of before back', () => {
      document.title = 'The host';
      const { runtime } = appWithServer();
      page.mount({ runtime }).then((app) => {
        cy.title().should('equal', 'Customers');
        rowOf('Grace').click();
        cy.title().should('equal', 'Customer Grace Hopper');
        cy.then(() => app.unmount());
        cy.title().should('equal', 'The host');
      });
    });

    it('[two-apps-focus] moves no focus of another app on the same web page', () => {
      const { runtime: orders } = appWithServer();
      const invoices = page.app(customersApp(), {
        name: 'invoices',
        requests: createCustomersServer().requests,
        address: '/customers/42',
      });
      page.mount({ runtime: orders }).then((first) => {
        page.mount({ runtime: invoices }).then((second) => {
          field('name', second).type(' B.');
          cy.then(() => orders.view.openAddress('/customers/7'));
          field('name', first).should('have.value', 'Ada Lovelace');
          cy.then(afterTwoFrames).then(() => {
            const [input] = second.root().querySelectorAll('[data-cy="name_textinput"]');
            expect(document.activeElement === input, 'the focus').to.equal(true);
            expect(elementsNow('h1[tabindex]')).to.have.length(0);
          });
        });
      });
    });
  });
};
