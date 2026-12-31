import { isDevMode } from '@golemui/core/internals';
import type { AppWidgetSet } from '@golemui/vue';
import AppDialog from './AppDialog.vue';
import AppLeaveDialog from './AppLeaveDialog.vue';

/** The parts of a running app that draw with the elements of GolemUI. */
export const appParts: Pick<AppWidgetSet, 'dialog' | 'leaveDialog' | 'showMessage'> = {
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
