import { afterTwoFrames } from '../utils';
import type { AppTestHost } from './app-test-host';
import { buttonOf, createCustomersServer, customersApp } from './customers-app';
import {
  button,
  createPageTools,
  elementsNow,
  errorsOf,
  field,
  recordPage,
  save,
  storeOf,
  textOf,
} from './page-tools';

const rows = () => cy.get('gui-table tbody tr');
const toastWith = (text: string) => cy.contains('.gui-toast', text);

/**
 * Registers the tests for the data of a running app: the sources that load, and the handlers that
 * save.
 *
 * @param host - What the package of the framework gives.
 */
export const runSourcesTests = (host: AppTestHost): void => {
  describe('The data of a running app', () => {
    const page = createPageTools(host);

    it('[rows-are-array] gives the loaded rows to the table as an array', () => {
      const { requests } = createCustomersServer();
      const runtime = page.app(customersApp(), { requests });

      page.mount({ runtime });
      rows().should('have.length', 3);
      rows().eq(1).find('td').first().should('contain.text', 'Grace Hopper');
      rows().eq(1).find('td').last().should('contain.text', 'grace@example.com');
    });

    it('[loading-and-rows-together] removes the loading text in the same task that shows the rows', () => {
      const server = createCustomersServer();
      const release = server.hold('list');
      const recorded = recordPage(() => ({
        isLoading: document.body.textContent?.includes('Loading customers') === true,
        rows: elementsNow('gui-table tbody tr').length,
      }));

      page.mount({ runtime: page.app(customersApp(), { requests: server.requests }) });
      cy.contains('Loading customers').should('be.visible');
      cy.get('gui-table table').should('exist');
      // The recorder looks in a later task, so the answer of the server must not come before it.
      cy.then(afterTwoFrames).then(release);
      rows().should('have.length', 3);
      cy.contains('Loading customers')
        .should('not.exist')
        .then(() => {
          const looks = recorded.end();
          expect(looks.filter(({ isLoading }) => isLoading)).not.to.have.length(0);
          expect(looks.filter(({ isLoading, rows }) => isLoading && rows > 0)).to.deep.equal([]);
          const firstLoading = looks.findIndex(({ isLoading }) => isLoading);
          expect(
            looks.slice(firstLoading).filter(({ isLoading, rows }) => !isLoading && rows === 0),
          ).to.deep.equal([]);
        });
    });

    it('[typing-keeps-table] does not change the table while the user types in another input', () => {
      const { requests } = createCustomersServer();
      page.mount({ runtime: page.app(customersApp(), { requests }) });
      rows().should('have.length', 3);

      cy.get('gui-table').then(($table) => {
        const changes: MutationRecord[] = [];
        const observer = new MutationObserver((records) => changes.push(...records));
        observer.observe($table[0], {
          subtree: true,
          childList: true,
          characterData: true,
          attributes: true,
        });
        field('search').type('Ada').should('have.value', 'Ada');
        cy.get('gui-table').then(($tableNow) => {
          changes.push(...observer.takeRecords());
          observer.disconnect();
          expect($tableNow[0] === $table[0]).to.equal(true);
          expect(changes).to.have.length(0);
        });
      });
    });

    it('[source-status-agrees] shows one status of a source in a condition, in a text and in a complete value, also in a new component', () => {
      const server = createCustomersServer();
      const document = customersApp();
      const status = '$sources.customers.status';
      document.pages.customers.body.push(
        { ...textOf('condition', 'ready'), include: { when: `${status} === 'ready'` } },
        textOf('text', `Status {{ ${status} }}`),
        textOf('value', `{{ ${status} }}`),
      );
      const runtime = page.app(document, { requests: server.requests });
      const textNow = (uid: string) => elementsNow(`#crm-customers-${uid}`)[0]?.textContent?.trim();
      const recorded = recordPage(() => ({
        isReady: textNow('condition') !== undefined,
        text: textNow('text')?.replace('Status ', ''),
        value: textNow('value'),
      }));

      page.mount({ runtime }).then((app) => {
        cy.get('#crm-customers-condition').should('exist');
        cy.then(() => app.unmount());
      });
      page.mount({ runtime });
      cy.get('#crm-customers-condition').should('exist');
      cy.then(() => {
        const release = server.hold('list');
        runtime.refresh(['customers.list']);
        cy.get('#crm-customers-value').should('not.have.text', 'ready');
        cy.then(release);
      });
      cy.get('#crm-customers-value')
        .should('have.text', 'ready')
        .then(() => {
          const looks = recorded.end().filter(({ value }) => value !== undefined);
          const wrong = looks.filter(
            ({ isReady, text, value }) => text !== value || isReady !== (value === 'ready'),
          );
          expect(looks.map(({ value }) => value)).to.include('ready');
          expect(looks.filter(({ value }) => value !== 'ready')).not.to.have.length(0);
          expect(wrong).to.deep.equal([]);
        });
    });

    it('[save-errors] shows the errors of a failed save, keeps the typed text, and saves the next time', () => {
      const server = createCustomersServer();
      server.failNext('update', { message: 'Email is taken', fields: { email: 'Taken' } });
      const runtime = page.app(customersApp(), {
        requests: server.requests,
        address: '/customers/42',
      });

      page.mount({ runtime });
      field('name').should('have.value', 'Grace Hopper').type(' B.');
      save().click();
      errorsOf('email').should('contain.text', 'Taken');
      toastWith('Save failed: Email is taken').find('.gui-toast__close').click();
      field('name').should('have.value', 'Grace Hopper B.');

      field('email').clear().type('hopper@example.com');
      errorsOf('email').should('not.exist');
      save().click();
      toastWith('Saved Grace Hopper B.').find('.gui-toast__close').click();
      cy.get('.gui-toast').should('not.exist');
      cy.get('h1').should('contain.text', 'Customer Grace Hopper B.');
      cy.then(() => {
        expect(server.calls.filter((call) => call === 'update 42')).to.have.length(2);
        expect(storeOf(runtime).getState().data).to.include({ email: 'hopper@example.com' });
      });
    });

    it('[event-source] gives a handler the widget of its event, and the host the event for the host', () => {
      const onEvent = cy.stub().as('onEvent');
      const document = customersApp();
      document.app['clicked'] = 'nothing';
      document.handlers['remember'] = [
        { effect: 'set', path: 'app.clicked', value: '{{ $event.widget.uid }}' },
      ];
      document.pages.customers.body.push(
        buttonOf('first', 'remember'),
        buttonOf('second', 'remember'),
        { ...buttonOf('help'), on: { click: 'openHelp' } },
        textOf('clicked', 'Clicked: {{ $app.clicked }}'),
      );
      const runtime = page.app(document, {
        requests: createCustomersServer().requests,
        hostEvents: { openHelp: { events: ['click'] } },
        onEvent,
      });

      page.mount({ runtime });
      button('second').click();
      cy.get('#crm-customers-clicked').should('have.text', 'Clicked: second');
      button('first').click();
      cy.get('#crm-customers-clicked').should('have.text', 'Clicked: first');
      cy.then(() => expect(onEvent).not.to.have.been.called);

      button('help').click();
      cy.get('@onEvent').should('have.been.calledOnce');
      cy.then(() => {
        expect(onEvent.lastCall.args[0]).to.include({ name: 'openHelp' });
        expect(onEvent.lastCall.args[0].widget.uid).to.equal('help');
      });
    });

    it('[new-component] shows the loaded values and the typed text in a new component, and loads nothing again', () => {
      const server = createCustomersServer();
      const runtime = page.app(customersApp(), {
        requests: server.requests,
        address: '/customers/42',
      });

      page.mount({ runtime }).then((app) => {
        field('email').should('have.value', 'grace@example.com');
        field('name').type(' B.');
        cy.then(() => app.unmount());
      });
      page.mount({ runtime });
      field('name').should('have.value', 'Grace Hopper B.');
      field('email').should('have.value', 'grace@example.com');
      cy.get('h1').should('contain.text', 'Customer Grace Hopper');
      cy.then(() => runtime.idle()).then(() => expect(server.calls).to.deep.equal(['get 42']));
    });
  });
};
