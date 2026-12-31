import type { GuiButton } from '@golemui/gui-components/button';

/**
 * Gives the first focus of a dialog of a running app to a `gui-button`, after the first render of the
 * button. The dialog can open before this render. The browser then finds no button for the first
 * focus, and it gives the focus to the dialog.
 *
 * @param button - The button. It is in a native `<dialog>`.
 */
export async function focusFirstButton(button: GuiButton): Promise<void> {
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
}
