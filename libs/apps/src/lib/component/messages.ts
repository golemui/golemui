import type { AppMessage, AppRuntimeView } from '../runtime/app-runtime-view.js';
import type { RootPart } from './root-part.js';

/**
 * Shows each message of the runtime one time.
 *
 * @param view - The view of the runtime.
 * @param show - Shows a message with the widgets of the widget set. It calls `take` when the message
 * can show, and it shows nothing when `take` gives `false`.
 * @returns The part. A message that nobody took before its end stays in the runtime, so the next
 * component can show it, and never the component of another runtime.
 */
export function followMessages(
  view: AppRuntimeView,
  show: (message: AppMessage, take: () => boolean) => void,
): RootPart {
  // The code that shows a message can load for a long time. In this time the runtime still has it.
  let knownIds: readonly string[] = [];
  let isEnded = false;

  function take({ id }: AppMessage): boolean {
    if (isEnded || !view.messages().some((message) => message.id === id)) {
      return false;
    }
    view.messagesTaken([id]);
    return true;
  }

  return {
    update() {
      const messages = view.messages();
      const newMessages = messages.filter(({ id }) => !knownIds.includes(id));
      knownIds = messages.map(({ id }) => id);
      for (const message of newMessages) {
        try {
          show(message, () => take(message));
        } catch (error) {
          // The next message can still show, and the start of the component goes on.
          console.error(error);
        }
      }
    },
    end() {
      isEnded = true;
    },
  };
}
