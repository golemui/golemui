import { appTexts } from '@golemui/apps/internals';
import { mount } from 'cypress/react';
import { createElement as h, type ReactNode, Suspense, useState } from 'react';
import { createAppRuntime, createMemoryRouter } from '../../../src';
import { GuiApp } from '../../../src/lib/components/App';
import { appParts } from '../../../src/lib/components/app-parts';

// The two dialogs of a running app need a real browser: only it has a modal `<dialog>`, its first
// focus and its key Escape.

const TITLE_ID = 'gui-app-title-crm';

/** Mounts a part. The element around it gets each event that the part does not stop. */
const mountPart = (part: ReactNode) => {
  const onOuterToggle = cy.spy().as('outerToggle');
  const listen = (element: HTMLElement | null) =>
    element?.addEventListener('gui-toggle', onOuterToggle);
  mount(h('div', { ref: listen }, h('button', { type: 'button' }, 'Before'), part));
};

const mountLeaveDialog = () => {
  const onAnswer = cy.spy().as('answer');
  mountPart(h(appParts.leaveDialog, { titleId: TITLE_ID, texts: appTexts(undefined), onAnswer }));
};

const mountDialog = (title: string) => {
  const onClose = cy.spy().as('close');
  const children = h('input', { id: 'widget', 'aria-label': 'Reason' });
  mountPart(h(appParts.dialog, { titleId: TITLE_ID, title, onClose, children }));
};

const dialog = () => cy.get<HTMLDialogElement>('gui-dialog > dialog');
const buttonWith = (text: string) => cy.contains('gui-button button', text);

const isNamedBy = (title: string) =>
  dialog().should(([element]) => {
    const titleElement = element.ownerDocument.getElementById(TITLE_ID);
    expect(element.getAttribute('aria-labelledby')).to.equal(TITLE_ID);
    expect(element.contains(titleElement), 'the title is in the dialog').to.equal(true);
    expect(titleElement?.textContent).to.equal(title);
  });

/** An event of a widget in the dialog, such as an accordion that closes. */
const sendToggleOfWidget = () =>
  dialog()
    .find('p, #widget')
    .first()
    .then(([element]) =>
      element.dispatchEvent(
        new CustomEvent('gui-toggle', { bubbles: true, composed: true, detail: { open: false } }),
      ),
    );

/** A click outside the dialog. */
const clickBackdrop = () =>
  dialog()
    .trigger('pointerdown', { clientX: 2, clientY: 2 })
    .trigger('click', { clientX: 2, clientY: 2 });

// The browser closes a modal dialog only for a trusted key, which Cypress sends only in Chromium.
const isChromium = Cypress.isBrowser({ family: 'chromium' });
const pressEscape = () =>
  cy.then(async () => {
    const key = { key: 'Escape', code: 'Escape', windowsVirtualKeyCode: 27 };
    for (const type of ['rawKeyDown', 'keyUp']) {
      await Cypress.automation('remote:debugger:protocol', {
        command: 'Input.dispatchKeyEvent',
        params: { type, ...key },
      });
    }
  });

describe('the question about unsaved changes of a running app', () => {
  // The first test loads the code of the dialog and of the button. The next one has both already.
  for (const code of ['loads', 'is loaded']) {
    it(`has the first focus on the button that stays while the code ${code}`, () => {
      mountLeaveDialog();

      dialog().should('match', ':modal');
      buttonWith('Stay').should('have.focus');
    });
  }

  it('is an alert dialog with its title as its name and its text as its description', () => {
    mountLeaveDialog();

    dialog().should('match', ':modal').and('have.attr', 'role', 'alertdialog');
    isNamedBy('Leave this page?');
    dialog().should(([element]) => {
      const textId = element.getAttribute('aria-describedby') ?? '';
      const text = element.ownerDocument.getElementById(textId);
      expect(text?.textContent).to.equal('Your changes on this page are not saved.');
    });
  });

  for (const [text, answer] of [
    ['Stay', 'stay'],
    ['Leave', 'leave'],
  ]) {
    it(`gives the answer "${answer}" one time for a click on "${text}"`, () => {
      mountLeaveDialog();

      buttonWith(text).click();
      cy.get('@answer').should('have.been.calledOnceWithExactly', answer);
    });
  }

  it('gives no answer for a click on the backdrop and for the event of a widget', () => {
    mountLeaveDialog();
    buttonWith('Stay').should('exist');

    clickBackdrop();
    sendToggleOfWidget();

    dialog().should('match', ':modal');
    cy.get('@answer').should('not.have.been.called');
  });

  if (isChromium) {
    it('gives the answer "stay" one time for the key Escape', () => {
      mountLeaveDialog();
      buttonWith('Stay').should('have.focus');

      pressEscape();

      dialog().should('not.match', ':modal');
      cy.get('@answer').should('have.been.calledOnceWithExactly', 'stay');
      cy.get('@outerToggle').should('not.have.been.called');
    });
  }
});

describe('the dialog of a running app', () => {
  it('is modal, with its title as its name and the content after it', () => {
    mountDialog('Delete Grace Hopper?');

    dialog().should('match', ':modal').and('not.have.attr', 'role');
    isNamedBy('Delete Grace Hopper?');
    dialog().find('h2 + #widget').should('have.focus');
  });

  it('stays open after a click on the backdrop', () => {
    mountDialog('Delete Grace Hopper?');
    dialog().should('match', ':modal');

    clickBackdrop();

    dialog().should('match', ':modal');
    cy.get('@close').should('not.have.been.called');
  });

  it('leaves the event of a widget to the elements around it', () => {
    mountDialog('Delete Grace Hopper?');
    dialog().should('match', ':modal');

    sendToggleOfWidget();

    cy.get('@outerToggle').should('have.been.calledOnce');
    cy.get('@close').should('not.have.been.called');
  });

  if (isChromium) {
    it('tells one time that the user closed it with the key Escape', () => {
      mountDialog('Delete Grace Hopper?');
      dialog().should('match', ':modal');

      pressEscape();

      dialog().should('not.match', ':modal');
      cy.get('@close').should('have.been.calledOnce');
      cy.get('@outerToggle').should('not.have.been.called');
    });
  }
});

describe('a running app in a Suspense', () => {
  const runtimeWithDialog = () =>
    createAppRuntime(
      {
        formatVersion: 1,
        start: 'pages.home',
        handlers: { ask: [{ effect: 'openDialog', dialog: 'dialogs.reason' }] },
        pages: {
          home: {
            path: '/',
            body: [
              {
                uid: 'ask',
                kind: 'action',
                type: 'button',
                label: 'Ask',
                on: { click: 'handlers.ask' },
              },
            ],
          },
        },
        dialogs: {
          reason: {
            title: 'Reason',
            body: [{ uid: 'text', kind: 'input', type: 'textinput', path: 'text', label: 'Text' }],
          },
        },
      },
      { name: 'crm', requests: {}, router: createMemoryRouter('/') },
    );

  it('does not block the web page with its dialog while the Suspense waits', () => {
    const runtime = runtimeWithDialog();
    const onClick = cy.spy().as('outsideClick');
    let setIsWaiting!: (isWaiting: boolean) => void;
    const never = new Promise<void>(() => undefined);
    const Waiting = ({ isWaiting }: { isWaiting: boolean }) => {
      if (isWaiting) {
        throw never;
      }
      return null;
    };
    const Host = () => {
      const [isWaiting, setter] = useState(false);
      setIsWaiting = setter;
      return h(
        'div',
        null,
        h('button', { type: 'button', onClick }, 'Outside'),
        h(Suspense, { fallback: 'Loading' }, h(GuiApp, { runtime }), h(Waiting, { isWaiting })),
      );
    };
    mount(h(Host));
    buttonWith('Ask').click();
    dialog().should('match', ':modal');
    cy.get('[data-cy="text_textinput"]').type('Late');

    cy.then(() => setIsWaiting(true));
    cy.contains('Loading').should('be.visible');
    cy.contains('button', 'Outside').click();
    cy.get('@outsideClick').should('have.been.calledOnce');

    cy.then(() => setIsWaiting(false));
    dialog().should('match', ':modal');
    cy.get('[data-cy="text_textinput"]').should('have.value', 'Late');
  });
});
