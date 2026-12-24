import type { AppWidgetSet } from '@golemui/lit';
import type { GuiButton } from '@golemui/gui-components/button';
import { html } from 'lit';
import { ref } from 'lit/directives/ref.js';

type AppParts = Pick<AppWidgetSet, 'dialog' | 'leaveDialog' | 'showMessage'>;

/** Loads the elements at the first dialog, so a page with no dialog does not load their code. */
const loadDialogElements = () => {
  void import('./app-dialog-elements.js');
};

/**
 * Calls the function when the user closed the dialog. A widget in the dialog, such as an accordion,
 * sends the same event, and it is not the one of the dialog.
 */
const onClosed = (close: () => void) => (event: CustomEvent<{ open: boolean }>) => {
  if (event.target === event.currentTarget) {
    event.stopPropagation();
    if (!event.detail.open) {
      close();
    }
  }
};

/**
 * Sets the focus to a `gui-button` after its first render. The dialog can open before it, and the
 * browser then finds no button for the first focus.
 */
const focusFirst = async (button?: Element) => {
  if (button) {
    await customElements.whenDefined('gui-button');
    await (button as GuiButton).updateComplete;
    button.querySelector('button')?.focus();
  }
};

/** The parts of a running app that draw with the elements of GolemUI. */
export const appParts: AppParts = {
  showMessage(root, message) {
    // Loaded at the first message, because its code comes with the code of many widgets.
    void import('./app-message.js').then(({ showAppMessage }) => showAppMessage(root, message));
  },
  dialog({ titleId, title, content, onClose }) {
    loadDialogElements();
    return html`<gui-dialog open @gui-toggle=${onClosed(onClose)}>
      <dialog class="gui-app-dialog" aria-labelledby=${titleId}>
        <h2 id=${titleId}>${title}</h2>
        ${content}
      </dialog>
    </gui-dialog>`;
  },
  leaveDialog({ titleId, texts, onAnswer }) {
    loadDialogElements();
    const textId = `${titleId}-text`;
    return html`<gui-dialog open alert @gui-toggle=${onClosed(() => onAnswer('stay'))}>
      <dialog class="gui-app-dialog" aria-labelledby=${titleId} aria-describedby=${textId}>
        <h2 id=${titleId}>${texts.leaveTitle}</h2>
        <p id=${textId}>${texts.leaveText}</p>
        <div class="gui-app-dialog-actions">
          <gui-button
            ${ref(focusFirst)}
            variant="outlined"
            .label=${texts.stay}
            @click=${() => onAnswer('stay')}
          ></gui-button>
          <gui-button .label=${texts.leave} @click=${() => onAnswer('leave')}></gui-button>
        </div>
      </dialog>
    </gui-dialog>`;
  },
};
