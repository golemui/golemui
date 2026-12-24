import type { RuntimeCore } from '../runtime-core.js';
import type { Handlers } from './handlers.js';

/**
 * Creates the part that runs the handlers. This version runs none.
 *
 * @param _core - What the part gets from the runtime.
 * @returns The part.
 */
export function createHandlers(_core: RuntimeCore): Handlers {
  return { startFromEvent: () => undefined, startFromSubmit: () => undefined };
}
