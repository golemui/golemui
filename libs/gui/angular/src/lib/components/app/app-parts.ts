import type { AppWidgetSet } from '@golemui/angular';
import { isDevMode } from '@golemui/core/internals';
import { AppDialogComponent } from './app-dialog.component';
import { AppLeaveDialogComponent } from './app-leave-dialog.component';

/** The parts of a running app that draw with the elements of GolemUI. */
export const appParts: Pick<AppWidgetSet, 'dialog' | 'leaveDialog' | 'showMessage'> = {
  dialog: AppDialogComponent,
  leaveDialog: AppLeaveDialogComponent,
  showMessage(root, message, take) {
    // Loaded at the first message, because its code comes with the code of many widgets.
    import('./app-message')
      .then(({ showAppMessage }) => showAppMessage(root, message, take))
      .catch((error: unknown) => {
        // The text can have what the user typed, and a tool of the host can send the console away.
        const text = isDevMode() ? `: "${message.text}"` : '.';
        console.error(`A message of the app cannot be shown${text}`, error);
      });
  },
};
