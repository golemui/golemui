import type { RuntimeCore } from '../runtime-core.js';
import type { Dialogs } from './dialogs.js';

/**
 * Creates the part that opens the dialogs. This version opens none.
 *
 * @param _core - What the part gets from the runtime.
 * @returns The part. A step that opens a dialog gets `null`, as for a dialog that the user closed.
 */
export function createDialogs(_core: RuntimeCore): Dialogs {
  return { open: () => Promise.resolve(null), close: () => undefined };
}
