import type { JsonObject, JsonValue } from '../../format/json-value.js';
import type { OpenSurface } from '../runtime-core.js';

/** The part that opens and closes the dialog. */
export type Dialogs = {
  /**
   * The step `openDialog`. An open dialog closes first, with the result `null`.
   *
   * @param dialogId - The id with no prefix.
   * @param opener - The page or dialog whose step opens the dialog.
   * @param values - `context` is the value of `$dialog`, and `data` has the first values of the
   * inputs.
   * @returns A promise of the `result` of the step `closeDialog`. It is `null` when the user or the
   * app closed the dialog in another way.
   */
  open(
    dialogId: string,
    opener: OpenSurface,
    values: { context?: JsonObject; data?: JsonObject },
  ): Promise<JsonValue>;
  /** Closes the open dialog. With no dialog it does nothing. The default result is `null`. */
  close(result?: JsonValue): void;
};
