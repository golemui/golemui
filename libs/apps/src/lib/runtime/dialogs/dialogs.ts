import type { JsonObject, JsonValue } from '../../format/json-value.js';
import type { OpenSurface } from '../runtime-core.js';

/** The part that opens and closes the dialog. */
export type Dialogs = {
  /**
   * The step `openDialog`. An open dialog closes first, with the result `null`. The dialog opens in
   * the moment of the call, or after the work that is open. A refusal comes in the moment of the
   * call too, because a step that does not wait for the result has no other sign of it.
   *
   * @param dialogId - The id with no prefix.
   * @param opener - The page or dialog whose step opens the dialog.
   * @param values - `context` is the value of `$dialog`, and `data` has the first values of the
   * inputs.
   * @returns A promise of the `result` of the step `closeDialog`. It is `null` when the user or the
   * app closed the dialog in another way, and when nothing opened because the page or the dialog of
   * the step is gone. It rejects with a `StepFailure` for a dialog that does not exist.
   */
  open(
    dialogId: string,
    opener: OpenSurface,
    values: { context?: JsonObject; data?: JsonObject },
  ): Promise<JsonValue>;
  /**
   * Closes the open dialog. With no dialog it does nothing.
   *
   * @param result - The answer for the step that opened the dialog. The default is `null`. The call
   * can wait for the work that is open. With a result it does nothing when this work opened another
   * dialog, because the answer is not for that one.
   */
  close(result?: JsonValue): void;
  /**
   * Ends the step of the open dialog with `null`. A change of the document calls it in the same
   * change of the state that removes the dialog.
   */
  drop(): void;
};
