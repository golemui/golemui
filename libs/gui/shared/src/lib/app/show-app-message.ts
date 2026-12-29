import { isDevMode } from '@golemui/core/internals';

/**
 * The part of an `AppMessage` that a toast shows. It is written here and not imported, because the
 * types of this entry must also compile in a project with no `@golemui/apps`.
 */
export type ShownAppMessage = {
  level: 'info' | 'success' | 'warning' | 'error';
  text: string;
};

/**
 * Shows a message of a running app as a toast. The toast goes to the `<gui-toaster>` of the page.
 * With none in the page, the function adds one to the app.
 *
 * @param root - The root element of the component that shows the app. Its child with the class
 * `gui-app-messages` gets the toaster, because the framework keeps this element after a navigation.
 * @param message - The message. Its level is the variant of the toast, so an error stays until the
 * user closes it.
 * @param take - Takes the message out of the runtime. The function calls it after the code of the
 * toasts loaded. With the result `false` it shows nothing, because the component shows another
 * runtime now, or it left the page. The next user must not see a message of the one before.
 */
export function showAppMessage(
  root: HTMLElement,
  { level, text }: ShownAppMessage,
  take: () => boolean,
): void {
  // Loaded at the first message, so a page with no app does not load the code of the toasts.
  import('./app-toast.js')
    .then(({ toast }) => {
      if (!root.isConnected || !take()) {
        return;
      }
      // The document does not find an element inside a shadow root.
      const places = [document, root.getRootNode() as Document | ShadowRoot];
      if (places.every((place) => place.querySelector('gui-toaster') === null)) {
        const own = Array.from(root.children).find(({ classList }) =>
          classList.contains('gui-app-messages'),
        );
        (own ?? root).append(document.createElement('gui-toaster'));
      }
      // No `id`: the ids of two runtimes can be equal, and a toast replaces the one with its id.
      toast({ message: text, variant: level });
    })
    .catch((error: unknown) => {
      // The text can have what the user typed, and a tool of the host can send the console away.
      const detail = isDevMode() ? `: "${text}"` : '.';
      console.error(`A message of the app cannot be shown${detail}`, error);
    });
}
