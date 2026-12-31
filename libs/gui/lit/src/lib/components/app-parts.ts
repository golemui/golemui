import { isDevMode } from '@golemui/core/internals';
import type { AppWidgetSet } from '@golemui/lit';
import type { GuiButton } from '@golemui/gui-components/button';
import { html } from 'lit';
import { ref } from 'lit/directives/ref.js';

type AppParts = Pick<AppWidgetSet, 'dialog' | 'leaveDialog' | 'showMessage'>;

/**
 * Loads the elements at the first dialog, so a page with no dialog does not load their code. With
 * no code the user never sees the dialog. The runtime would wait for its end.
 */
const loadDialogElements = (close: () => void) => {
  import('./app-dialog-elements.js').catch((error: unknown) => {
    console.error(error);
    close();
  });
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

/** One function for all renders, because `ref` calls a new function again after each render. */
const focusFirst = (button?: Element) => {
  if (button) {
    import('./app-dialog-elements.js').then(
      ({ focusFirstButton }) => focusFirstButton(button as GuiButton),
      // `loadDialogElements` closes the dialog after this error.
      () => undefined,
    );
  }
};

/** The parts of a running app that draw with the elements of GolemUI. */
export const appParts: AppParts = {
  showMessage(root, message, take) {
    // Loaded at the first message, because its code comes with the code of many widgets.
    import('./app-message.js')
      .then(({ showAppMessage }) => showAppMessage(root, message, take))
      .catch((error: unknown) => {
        // The text can have what the user typed, and a tool of the host can send the console away.
        const text = isDevMode() ? `: "${message.text}"` : '.';
        console.error(`A message of the app cannot be shown${text}`, error);
      });
  },
  dialog({ titleId, title, content, onClose }) {
    loadDialogElements(onClose);
    return html`<gui-dialog open @gui-toggle=${onClosed(onClose)}>
      <dialog class="gui-app-dialog" aria-labelledby=${titleId}>
        <h2 id=${titleId}>${title}</h2>
        ${content}
      </dialog>
    </gui-dialog>`;
  },
  leaveDialog({ titleId, texts, onAnswer }) {
    loadDialogElements(() => onAnswer('stay'));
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
