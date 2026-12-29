import { childPointer } from '../../decode/json-pointer.js';
import type { CheckedAppOptions } from '../checked-runtime-options.js';
import type { AppState } from '../runtime-core.js';
import { missingPlaceIn } from '../state/missing-parts.js';
import { pointerOfSurface } from './compared-parts.js';
import { createDocumentReader, type SurfaceReference } from './document-reader.js';

const pointerOfHandler = (id: string) => childPointer('/handlers', id);

/**
 * Says why a handler cannot run while a part of the document is missing. A handler with a missing
 * part in its own steps never runs. A handler that can start a request which an agent cannot start
 * alone also waits for each missing part of its page or dialog. Without this rule, a user could
 * send a form that is not complete.
 *
 * @param state - The state of the app.
 * @param surface - The page or the dialog of the event.
 * @param handlerId - The id of the handler.
 * @param options - The options of the host.
 * @returns The JSON Pointer of a missing part, or `undefined` for a handler that can run.
 */
export function missingPlaceFor(
  state: AppState,
  surface: SurfaceReference,
  handlerId: string,
  options: CheckedAppOptions,
): string | undefined {
  if ((state.missing ?? []).length === 0) {
    return undefined;
  }
  const ownPlace = missingPlaceIn(state, pointerOfHandler(handlerId));
  const reader = createDocumentReader(state.document, options);
  if (ownPlace !== undefined || reader.requestsOfHandler(handlerId).size === 0) {
    return ownPlace;
  }
  const pointers = [pointerOfSurface(surface), ...reader.handlersOf(surface).map(pointerOfHandler)];
  return pointers.flatMap((pointer) => missingPlaceIn(state, pointer) ?? []).at(0);
}
