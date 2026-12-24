import type { JsonObject } from '../../format/json-value.js';
import type { AppState, OpenSurface, RuntimeCore } from '../runtime-core.js';
import { MOST_ROUNDS } from '../runtime-limits.js';
import type { TestApp } from '../testing/run-app.js';
import type { Json } from '../testing/widgets.js';

/** Waits until each promise that has its result now called its functions. */
export async function promisesDone(): Promise<void> {
  await new Promise((resolve) => setImmediate(resolve));
}

/**
 * Opens a dialog from the page, as the step `openDialog` does.
 *
 * @param app - The running app.
 * @param id - The id of the dialog.
 * @param values - The context and the first values of the dialog.
 * @returns A list that gets the result or the failure of the step at its end.
 */
export function open(
  { core }: Pick<TestApp, 'core'>,
  id: string,
  values: { context?: JsonObject; data?: JsonObject } = {},
): unknown[] {
  const ends: unknown[] = [];
  const note = (end: unknown) => ends.push(end);
  const { page } = core.getState();
  // An object with more keys fits the type too, and the state must not keep them.
  const opener: OpenSurface = core.surface(page.key) ?? page;
  core.parts.dialogs.open(id, opener, values).then(note, note);
  return ends;
}

/**
 * Removes dialogs from the document of a running app, as a change of the document does.
 *
 * @param core - What the parts of the app got.
 * @param dialogs - The dialogs that stay. With none, the value of `dialogs` is `undefined`.
 */
export function removeDialogs(core: RuntimeCore, dialogs?: Json): void {
  core.update((state): AppState => ({ ...state, document: { ...state.document, dialogs } }));
}

/**
 * Starts work that does not end, and makes a call during one of its rounds. The runtime stops the
 * work at its limit and drops each change that waits then.
 *
 * @param core - What the parts of the app got.
 * @param call - The call.
 * @param round - The number of the round. A change of the call in the last round is dropped.
 */
export function callDuringLoop(core: RuntimeCore, call: () => void, round = MOST_ROUNDS): void {
  let rounds = 0;
  const work = () =>
    core.update((state) => {
      rounds += 1;
      if (rounds === round) {
        call();
      }
      work();
      return state;
    });
  work();
}
