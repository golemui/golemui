import { isDevMode } from '@golemui/core/internals';
import type { GuiButton } from '@golemui/gui-components/button';
import type { AppDialogProps, AppLeaveDialogProps, AppWidgetSet } from '@golemui/react';
import { type RefObject, useEffect, useLayoutEffect, useRef } from 'react';

type AppParts = Pick<AppWidgetSet, 'dialog' | 'leaveDialog' | 'showMessage'>;

/**
 * Loads the elements at the first dialog, so a page with no dialog does not load their code. Then it
 * opens the dialog, and calls the function each time that the user closes it.
 *
 * @param close - Tells the component that the dialog is closed. It also runs when the code cannot
 * load, because the user never sees the dialog then, and the runtime would wait for its end.
 * @returns The ref for the `<gui-dialog>`.
 */
function useGuiDialog(close: () => void): RefObject<HTMLElement | null> {
  const dialogRef = useRef<HTMLElement>(null);
  const latestClose = useRef(close);
  useEffect(() => {
    latestClose.current = close;
  });
  // Not with a prop. After React changed the page, it gives the focus back to the element that had
  // it before. So a dialog that opens during the change would compete with React for the focus.
  useLayoutEffect(() => {
    dialogRef.current?.setAttribute('open', '');
  }, []);
  useEffect(() => {
    import('./app-dialog-elements.js').catch((error: unknown) => {
      console.error(error);
      latestClose.current();
    });
    const dialog = dialogRef.current;
    // React 18 has no prop for an event of an element.
    const onToggle = (event: Event) => {
      // A widget in the dialog, such as an accordion, sends the same event.
      if (event.target !== event.currentTarget) {
        return;
      }
      event.stopPropagation();
      if (!(event as CustomEvent<{ open: boolean }>).detail.open) {
        latestClose.current();
      }
    };
    dialog?.addEventListener('gui-toggle', onToggle);
    return () => dialog?.removeEventListener('gui-toggle', onToggle);
  }, []);
  return dialogRef;
}

/**
 * Sets the focus to a `gui-button` after its first render. The dialog can open before it, and the
 * browser then finds no button for the first focus and gives it to the dialog.
 */
const focusFirst = async (button: GuiButton) => {
  await customElements.whenDefined('gui-button');
  await button.updateComplete;
  // During the wait, the dialog can close, or the user can choose the other button.
  const dialog = button.closest('dialog');
  // Not `:focus`: in Firefox, the dialog can be the active element before `:focus` matches it. In
  // an older browser a dialog cannot have the focus, so no element of it has the focus.
  const { activeElement } = button.getRootNode() as Document | ShadowRoot;
  if (dialog?.open && (dialog === activeElement || !dialog.contains(activeElement))) {
    button.querySelector('button')?.focus();
  }
};

function AppDialog({ titleId, title, children, onClose }: AppDialogProps) {
  const dialogRef = useGuiDialog(onClose);
  return (
    <gui-dialog ref={dialogRef}>
      <dialog className="gui-app-dialog" aria-labelledby={titleId}>
        <h2 id={titleId}>{title}</h2>
        {children}
      </dialog>
    </gui-dialog>
  );
}

function AppLeaveDialog({ titleId, texts, onAnswer }: AppLeaveDialogProps) {
  const dialogRef = useGuiDialog(() => onAnswer('stay'));
  const stayRef = useRef<HTMLElement>(null);
  useEffect(() => {
    void focusFirst(stayRef.current as GuiButton);
  }, []);
  const textId = `${titleId}-text`;
  return (
    <gui-dialog ref={dialogRef} alert>
      <dialog className="gui-app-dialog" aria-labelledby={titleId} aria-describedby={textId}>
        <h2 id={titleId}>{texts.leaveTitle}</h2>
        <p id={textId}>{texts.leaveText}</p>
        <div className="gui-app-dialog-actions">
          <gui-button
            ref={stayRef}
            variant="outlined"
            label={texts.stay}
            onClick={() => onAnswer('stay')}
          />
          <gui-button label={texts.leave} onClick={() => onAnswer('leave')} />
        </div>
      </dialog>
    </gui-dialog>
  );
}

/** The parts of a running app that draw with the elements of GolemUI. */
export const appParts: AppParts = {
  dialog: AppDialog,
  leaveDialog: AppLeaveDialog,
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
};
