import { appTexts } from '@golemui/apps/internals';
import { html, type TemplateResult } from 'lit';
import { appParts } from '../../../src/lib/components/app-parts';

// The two dialogs of a running app need a real browser: only it has a modal `<dialog>`, its first
// focus and its key Escape.

const TITLE_ID = 'gui-app-title-crm';

const mountIn = (template: unknown) => {
  const onOuterToggle = cy.spy().as('outerToggle');
  cy.mount(
    html`<div @gui-toggle=${onOuterToggle}>
      <button type="button" id="before">Before</button>
      ${template}
    </div>`,
  );
};

const mountLeaveDialog = () => {
  const onAnswer = cy.spy().as('answer');
  mountIn(appParts.leaveDialog({ titleId: TITLE_ID, texts: appTexts(undefined), onAnswer }));
};

const mountDialog = (title: string, content: TemplateResult) => {
  const onClose = cy.spy().as('close');
  mountIn(appParts.dialog({ titleId: TITLE_ID, title, content, onClose }));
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
  const content = html`<input id="widget" aria-label="Reason" />`;

  it('is modal, with its title as its name and the content after it', () => {
    mountDialog('Delete Grace Hopper?', content);

    dialog().should('match', ':modal').and('not.have.attr', 'role');
    isNamedBy('Delete Grace Hopper?');
    dialog().find('h2 + #widget').should('have.focus');
  });

  it('shows a title with HTML as text', () => {
    const title = '<img src="x" onerror="alert(1)">';
    mountDialog(title, content);

    isNamedBy(title);
    dialog().find('img').should('not.exist');
  });

  it('stays open after a click on the backdrop', () => {
    mountDialog('Delete Grace Hopper?', content);
    dialog().should('match', ':modal');

    clickBackdrop();

    dialog().should('match', ':modal');
    cy.get('@close').should('not.have.been.called');
  });

  it('leaves the event of a widget to the elements around it', () => {
    mountDialog('Delete Grace Hopper?', content);
    dialog().should('match', ':modal');

    sendToggleOfWidget();

    cy.get('@outerToggle').should('have.been.calledOnce');
    cy.get('@close').should('not.have.been.called');
  });

  if (isChromium) {
    it('tells one time that the user closed it with the key Escape', () => {
      mountDialog('Delete Grace Hopper?', content);
      dialog().should('match', ':modal');

      pressEscape();

      dialog().should('not.match', ':modal');
      cy.get('@close').should('have.been.calledOnce');
      cy.get('@outerToggle').should('not.have.been.called');
    });
  }
});

describe('a message of a running app', () => {
  it('shows in a toaster of the app when the page has none', () => {
    cy.mount(html`<div id="app"></div>`);

    cy.get<HTMLElement>('#app').then(([root]) =>
      appParts.showMessage(
        root,
        { id: 'message-1', level: 'success', text: 'Order saved' },
        () => true,
      ),
    );

    cy.get('#app > gui-toaster .gui-toast')
      .should('have.attr', 'data-variant', 'success')
      .and('contain.text', 'Order saved');
  });
});

describe('the styles of a running app', () => {
  it('hides a page with `hidden` also when the host gives it a display', () => {
    cy.mount(html`
      <style>
        .gui-app-surface {
          display: grid;
        }
      </style>
      <div class="gui-app">
        <div class="gui-app-surface" id="shown">Page</div>
        <div class="gui-app-surface" id="hidden" hidden>Page</div>
      </div>
    `);

    cy.get('#shown').should('have.css', 'display', 'grid');
    cy.get('#hidden').should('have.css', 'display', 'none');
  });

  it('does not make the web page longer with the element for a screen reader', () => {
    cy.mount(html`
      <div style="height: 200px; overflow: auto">
        <div class="gui-app">
          <div style="height: 5000px">Page</div>
          <div class="gui-app-announcement" role="status">The page has changed.</div>
        </div>
      </div>
    `);

    cy.get('.gui-app-announcement').should(([element]) => {
      const { documentElement } = element.ownerDocument;
      expect(documentElement.scrollHeight).to.be.at.most(documentElement.clientHeight);
      expect(element.getBoundingClientRect().top).to.be.at.most(0);
    });
  });

  /** The contrast of two colors, as WCAG 2 defines it. */
  const contrastOf = (first: string, second: string) => {
    const luminanceOf = (color: string) => {
      const [red, green, blue] = (color.match(/[\d.]+/g) ?? []).map((text) => {
        const value = Number(text) / 255;
        return value <= 0.04045 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4;
      });
      return 0.2126 * red + 0.7152 * green + 0.0722 * blue;
    };
    const [darker, lighter] = [luminanceOf(first), luminanceOf(second)].sort((a, b) => a - b);
    return (lighter + 0.05) / (darker + 0.05);
  };

  for (const theme of ['light', 'dark']) {
    it(`has readable error texts in the ${theme} theme`, () => {
      cy.mount(html`
        <div class="gui-app" data-theme=${theme}>
          <div class="gui-app-error"><p>This page cannot be shown.</p></div>
          <div class="gui-app-widget-error"><p>This part cannot be shown.</p></div>
        </div>
      `);

      for (const box of ['.gui-app-error', '.gui-app-widget-error']) {
        cy.get(box).should(([element]) => {
          const { backgroundColor } = getComputedStyle(element);
          const { color } = getComputedStyle(element.querySelector('p') as HTMLElement);
          expect(backgroundColor, 'the box has an opaque background').to.match(/^rgb\(/);
          expect(contrastOf(color, backgroundColor)).to.be.at.least(4.5);
        });
      }
    });
  }
});
