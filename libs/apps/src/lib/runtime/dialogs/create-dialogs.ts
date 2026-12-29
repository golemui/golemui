import { quoteText } from '../../decode/describe-value.js';
import type { JsonObject, JsonValue } from '../../format/json-value.js';
import { jsonOf, stepFailed } from '../handlers/step-failure.js';
import type { AppState, OpenDialog, RuntimeCore } from '../runtime-core.js';
import type { Dialogs } from './dialogs.js';

function hasDialog({ document }: AppState, dialogId: string): boolean {
  return Object.hasOwn(document.dialogs ?? {}, dialogId);
}

/** Says if a page or dialog is still on the screen. */
function isShown({ page, dialog }: AppState, key: string): boolean {
  return page.key === key || dialog?.key === key;
}

/**
 * Creates the part that opens and closes the dialog of an app. One dialog is open at a time.
 *
 * @param core - What the part gets from the runtime.
 * @returns The part. It keeps only the promise of the step that opened the dialog.
 */
export function createDialogs(core: RuntimeCore): Dialogs {
  /** Gives the result to the step that opened the dialog. */
  let resolveStep: ((result: JsonValue) => void) | undefined;

  function endStep(result: JsonValue): void {
    resolveStep?.(result);
    // Without this line the result stays in memory, and it can be a password.
    resolveStep = undefined;
  }

  // The state does not change any more after `dispose()`, so no change can end the step.
  core.disposed.addEventListener('abort', () => endStep(null));

  return {
    open(dialogId, opener, { context = {}, data }) {
      if (core.disposed.aborted || !core.isStarted()) {
        return Promise.resolve(null);
      }
      if (!hasDialog(core.getState(), dialogId)) {
        return Promise.reject(stepFailed(`The app has no dialog ${quoteText(dialogId)}.`));
      }
      const dialog: OpenDialog = {
        key: core.newSurfaceKey(dialogId),
        id: dialogId,
        context: jsonOf(context) as JsonObject,
        data: data === undefined ? undefined : (jsonOf(data) as JsonObject),
        opener: { key: opener.key, id: opener.id },
      };
      return new Promise((resolve) => {
        let isOver = false;
        core.update((state) => {
          // The work before this change can stop the app, close the opener or remove the dialog.
          const canOpen =
            core.isStarted() && isShown(state, opener.key) && hasDialog(state, dialogId);
          if (isOver || !canOpen) {
            return state;
          }
          endStep(null);
          resolveStep = resolve;
          return { ...state, dialog };
        });
        // The runtime drops a waiting change after too much work. After an error in the work before
        // it, the change can still come, and then nobody waits for the answer of the dialog.
        queueMicrotask(() => {
          if (core.getState().dialog?.key !== dialog.key) {
            isOver = true;
            resolve(null);
          }
        });
      });
    },
    close(result) {
      const { dialog: shownDialog } = core.getState();
      core.update((state) => {
        // The user gave the result in the dialog of the call. The work before this change can open
        // another one, and its step must not get this answer.
        const isAnswerOfOther = result !== undefined && state.dialog?.key !== shownDialog?.key;
        if (state.dialog === null || isAnswerOfOther) {
          return state;
        }
        // Not before the change, because the dialog stays open when the runtime drops the change.
        endStep(result ?? null);
        return { ...state, dialog: null };
      });
    },
    drop: () => endStep(null),
  };
}
