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
 * With none in the page, the function adds one to the app. An app that left the page shows nothing.
 *
 * @param root - The root element of the component that shows the app.
 * @param message - The message. Its level is the variant of the toast, so an error stays until the
 * user closes it.
 */
export function showAppMessage(root: HTMLElement, { level, text }: ShownAppMessage): void {
  // Loaded at the first message, so a page with no app does not load the code of the toasts.
  void import('./app-toast.js').then(({ toast }) => {
    if (!root.isConnected) {
      // The app left while the code loaded. The toast would wait, and the next app would show it.
      return;
    }
    // The document does not find an element inside a shadow root.
    const places = [document, root.getRootNode() as Document | ShadowRoot];
    if (places.every((place) => place.querySelector('gui-toaster') === null)) {
      root.append(document.createElement('gui-toaster'));
    }
    // No `id`: the ids of two runtimes can be equal, and a toast replaces the one with its id.
    toast({ message: text, variant: level });
  });
}
