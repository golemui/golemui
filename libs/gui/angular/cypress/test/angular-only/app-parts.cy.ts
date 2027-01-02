import {
  Component,
  input,
  provideZoneChangeDetection,
  signal,
  type TemplateRef,
  viewChild,
  ViewContainerRef,
  type ViewRef,
} from '@angular/core';
import { NgComponentOutlet } from '@angular/common';
import { appTexts } from '@golemui/apps/internals';
import type { AppRuntime, PageRuntime } from '@golemui/apps/runtime';
import { createAppRuntime, createMemoryRouter, createPageRuntime } from '../../../src';
import { GuiApp } from '../../../src/lib/components/app/app.component';
import { appParts } from '../../../src/lib/components/app/app-parts';

// The two dialogs of a running app need a real browser: only it has a modal `<dialog>`, its first
// focus and its key Escape.

const TITLE_ID = 'gui-app-title-crm';

/** Mounts a part. The element around it gets each event that the part does not stop. */
@Component({
  imports: [NgComponentOutlet],
  template: `<div (gui-toggle)="onOuterToggle()()">
    <button type="button">Before</button>
    @if (dialogTitle(); as title) {
      <ng-template #content><input id="widget" aria-label="Reason" /></ng-template>
      <ng-container
        *ngComponentOutlet="parts.dialog; inputs: { titleId, title, content, onClose: onClose() }"
      />
    } @else {
      <ng-container
        *ngComponentOutlet="parts.leaveDialog; inputs: { titleId, texts, onAnswer: onAnswer() }"
      />
    }
  </div>`,
})
class PartHostComponent {
  dialogTitle = input<string | undefined>();
  onClose = input<() => void>(() => undefined);
  onAnswer = input<(answer: 'leave' | 'stay') => void>(() => undefined);
  onOuterToggle = input.required<() => void>();
  protected readonly parts = appParts;
  protected readonly titleId = TITLE_ID;
  protected readonly texts = appTexts(undefined);
}

const providers = [provideZoneChangeDetection()];

const mountLeaveDialog = () => {
  cy.mount(PartHostComponent, {
    providers,
    componentProperties: {
      onAnswer: cy.spy().as('answer'),
      onOuterToggle: cy.spy().as('outerToggle'),
    },
  });
};

const mountDialog = (dialogTitle: string) => {
  cy.mount(PartHostComponent, {
    providers,
    componentProperties: {
      dialogTitle,
      onClose: cy.spy().as('close'),
      onOuterToggle: cy.spy().as('outerToggle'),
    },
  });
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

describe('a running app in a view that leaves the document and comes back', () => {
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

  /** Keeps the view of the app while it is out of the document, as a `RouteReuseStrategy` does. */
  @Component({
    imports: [GuiApp],
    template: `<button type="button" (click)="onOutsideClick()()">Outside</button>
      @if (!isShown()) {
        <p>Another view</p>
      }
      <ng-container #outlet />
      <ng-template #app><gui-app [runtime]="runtime()" /></ng-template>`,
  })
  class KeepingHostComponent {
    runtime = input.required<AppRuntime>();
    onOutsideClick = input.required<() => void>();
    isShown = signal(false);
    app = viewChild.required<TemplateRef<unknown>>('app');
    outlet = viewChild.required('outlet', { read: ViewContainerRef });
    private keptView: ViewRef | null = null;

    show() {
      this.isShown.set(true);
      if (this.keptView) {
        this.outlet().insert(this.keptView);
      } else {
        this.outlet().createEmbeddedView(this.app());
      }
    }

    keep() {
      this.isShown.set(false);
      this.keptView = this.outlet().detach();
    }
  }

  it('does not block the web page with its dialog while it is away, and opens it again after', () => {
    const runtime = runtimeWithDialog();
    const stop = cy.spy(runtime, 'stop').as('stop');
    cy.mount(KeepingHostComponent, {
      providers,
      componentProperties: { runtime, onOutsideClick: cy.spy().as('outsideClick') },
    }).then(({ fixture }) => {
      const draw = (change: (host: KeepingHostComponent) => void) =>
        cy.then(() => {
          fixture.ngZone?.run(() => change(fixture.componentInstance));
          fixture.detectChanges();
        });

      draw((host) => host.show());
      buttonWith('Ask').click();
      dialog().should('match', ':modal');
      cy.get('[data-cy="text_textinput"]').type('Late');

      draw((host) => host.keep());
      cy.contains('Another view').should('exist');
      cy.contains('button', 'Outside').click();
      cy.get('@outsideClick').should('have.been.calledOnce');
      cy.get('@stop').should('have.been.calledOnce');

      draw((host) => host.show());
      dialog().should('match', ':modal');
      cy.get('[data-cy="text_textinput"]').should('have.value', 'Late');
      cy.then(() => expect(stop).to.have.been.calledOnce);
    });
  });
});

describe('a page in a tab of the host that is closed at first', () => {
  /** Angular gives this element no display, so it is `inline`, and a browser reports no size for it. */
  @Component({
    selector: 'gui-test-sign-up',
    imports: [GuiApp],
    template: `<gui-app [runtime]="runtime()" />`,
  })
  class SignUpComponent {
    runtime = input.required<PageRuntime>();
  }

  /** Its content exists from the start, and it is in the document only while the tab is open. */
  @Component({
    selector: 'gui-test-tab',
    template: `<button type="button" (click)="isOpen.set(!isOpen())">Tab</button>
      @if (isOpen()) {
        <div><ng-content /></div>
      }`,
  })
  class TabComponent {
    isOpen = signal(false);
  }

  @Component({
    imports: [SignUpComponent, TabComponent],
    template: `<gui-test-tab><gui-test-sign-up [runtime]="runtime()" /></gui-test-tab>`,
  })
  class TabHostComponent {
    runtime = input.required<PageRuntime>();
  }

  it('starts when the user opens the tab, and stops when the user closes it', () => {
    const runtime = createPageRuntime(
      [
        { uid: 'name', kind: 'input', type: 'textinput', path: 'name', label: 'Name' },
        { uid: 'save', kind: 'action', type: 'button', label: 'Save', actionType: 'submit' },
      ],
      { name: 'signup', onSubmit: cy.spy().as('submit') },
    );
    cy.spy(runtime, 'start').as('start');
    cy.spy(runtime, 'stop').as('stop');
    cy.mount(TabHostComponent, { providers, componentProperties: { runtime } });
    cy.get('@start').should('not.have.been.called');

    cy.contains('button', 'Tab').click();
    cy.get('@start').should('have.been.calledOnce');
    cy.get('[data-cy="name_textinput"]').type('Ada');
    buttonWith('Save').click();
    cy.get('@submit').should('have.been.calledOnceWithExactly', { name: 'Ada' });

    cy.contains('button', 'Tab').click();
    cy.get('@stop').should('have.been.calledOnce');

    cy.contains('button', 'Tab').click();
    cy.get('@start').should('have.been.calledTwice');
    cy.get('[data-cy="name_textinput"]').should('have.value', 'Ada');
  });
});
