import type { AppMessage } from '../runtime/app-runtime-view.js';
import type { GuiAppRuntime } from './app-view-source.js';

/** The parts of the component that need the widgets of a widget set. */
export type AppRootParts = {
  /**
   * Shows a short message for the user.
   *
   * @param root - The root element of the component. A part that adds an element adds it here.
   */
  showMessage(root: HTMLElement, message: AppMessage): void;
};

/**
 * The number of components that show a runtime. When a host moves a runtime from one component to
 * another in one render, the new one can start before the old one ends.
 */
const connectionCounts = new WeakMap<GuiAppRuntime, number>();

/**
 * Starts the runtime, and does what the component does in the browser besides drawing. A component
 * calls it after its first draw, when its root is in the document.
 *
 * Callbacks of the host run during this call. So a component of Vue or Angular calls it where no
 * read of a `ref` or a signal is followed. Else a change of such a value stops the runtime and
 * starts it again. A callback can also remove the component before this call returns.
 *
 * @param root - The root element of the component.
 * @param runtime - The runtime that the component shows.
 * @param _parts - The parts of the widget set.
 * @returns The function that ends everything. It stops the runtime when no other component shows
 * it. Call it when the root leaves the document, and before another runtime comes. A second call
 * does nothing.
 * @throws What `start()` of the runtime throws, for example after `dispose()`.
 */
export function connectAppRoot(
  root: HTMLElement,
  runtime: GuiAppRuntime,
  _parts: AppRootParts,
): () => void {
  // The subscription comes before the start, so that the listener sees each change of the start.
  const endSubscription = runtime.view.subscribe(() => undefined);
  try {
    runtime.start();
  } catch (error) {
    endSubscription();
    throw error;
  }
  connectionCounts.set(runtime, connectionCountOf(runtime) + 1);

  let connected = true;
  return () => {
    if (connected) {
      connected = false;
      endSubscription();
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
