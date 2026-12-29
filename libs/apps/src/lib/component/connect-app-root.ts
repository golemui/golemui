import type { AppMessage } from '../runtime/app-runtime-view.js';
import type { GuiAppRuntime } from './app-view-source.js';
import { followAgentChanges } from './announcement.js';
import { followDialogs } from './dialogs.js';
import { type FocusPart, followFocus } from './focus.js';
import { followLinks } from './links.js';
import { followMessages } from './messages.js';
import type { RootPart } from './root-part.js';
import { followTitle } from './title.js';

/** The parts of the component that need the widgets of a widget set. */
export type AppRootParts = {
  /**
   * Shows a short message for the user, or shows nothing when `take` gives `false`.
   *
   * @param root - The root element of the component. A part that adds an element adds it to the
   * child of the root with the class `gui-app-messages`, which the component draws after the page.
   * The framework can remove an element that stands in another place of the root.
   * @param take - Takes the message out of the runtime. Call it one time, when the message can show,
   * for example after its code loaded. It gives `false` when the component shows another runtime
   * now or left the document. The next component of the runtime then gets the message.
   */
  showMessage(root: HTMLElement, message: AppMessage, take: () => boolean): void;
};

/**
 * The number of components that show a runtime. When a host moves a runtime from one component to
 * another in one render, the new one can start before the old one ends.
 */
const connectionCounts = new WeakMap<GuiAppRuntime, number>();

/**
 * Starts the runtime, and does what the component does in the browser besides drawing: the focus,
 * the close of the dialogs, the title of the document, the links, the messages for the user, and
 * the announcement after a change of an agent. A component calls it after its first draw, when its
 * root is in the document.
 *
 * Callbacks of the host run during this call. So a component of Vue or Angular calls it where no
 * read of a `ref` or a signal is followed. Else a change of such a value stops the runtime and
 * starts it again. A callback can also remove the component before this call returns.
 *
 * @param root - The root element of the component. The call adds an element for the announcement
 * below it, and the end removes it.
 * @param runtime - The runtime that the component shows.
 * @param parts - The parts of the widget set.
 * @returns The function that ends everything. It stops the runtime when no other component shows
 * it. Call it when the root leaves the document, and before another runtime comes. A second call
 * does nothing.
 * @throws What `start()` of the runtime throws, for example after `dispose()`.
 */
export function connectAppRoot(
  root: HTMLElement,
  runtime: GuiAppRuntime,
  parts: AppRootParts,
): () => void {
  const { view } = runtime;
  // There is no focus part during the start, and a dialog can close in this time.
  let focus: FocusPart | undefined = undefined;
  const dialogs = followDialogs(root, view, {
    focusPage: () => focus?.focusPage(),
    giveBack: (opener) => (focus === undefined ? opener.focus() : focus.giveBack(opener)),
  });
  // The dialogs come first. The close of a dialog gives the focus back, and each part after it
  // looks where the focus is or which dialog is open.
  let rootParts: readonly RootPart[] = [
    dialogs,
    followAgentChanges(root, view, dialogs.topDialog),
    followTitle(root, view),
    followLinks(root, view),
  ];
  let isEnded = false;

  function update(): void {
    for (const part of rootParts) {
      // A callback or a listener of the host can remove the component during the start, and during
      // the update of one part.
      if (isEnded || !root.isConnected) {
        return;
      }
      part.update();
    }
  }
  // The subscription comes before the start, so that the parts see each change of the start.
  const endSubscription = view.subscribe(update);

  function endParts(): void {
    isEnded = true;
    endSubscription();
    rootParts.forEach((part) => part.end());
  }

  try {
    runtime.start();
  } catch (error) {
    endParts();
    throw error;
  }
  connectionCounts.set(runtime, connectionCountOf(runtime) + 1);

  // The start can open another page, because the address can be another one now. This is no
  // navigation of the user, so the focus is followed only from here.
  focus = followFocus(root, view);
  const messages = followMessages(view, (message, take) => parts.showMessage(root, message, take));
  const [, ...others] = rootParts;
  rootParts = [dialogs, focus, ...others, messages];
  update();

  let connected = true;
  return () => {
    if (connected) {
      connected = false;
      endParts();
      connectionCounts.set(runtime, connectionCountOf(runtime) - 1);
      if (connectionCountOf(runtime) === 0) {
        runtime.stop();
      }
    }
  };
}

function connectionCountOf(runtime: GuiAppRuntime): number {
  return connectionCounts.get(runtime) ?? 0;
}
