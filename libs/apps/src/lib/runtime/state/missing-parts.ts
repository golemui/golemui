import type { AppState } from '../runtime-core.js';

/**
 * Finds a part of the document that names something which the document does not have yet, such as a
 * step that opens a dialog which a later batch adds.
 *
 * @param state - The state of the app.
 * @param pointer - The JSON Pointer of the part, such as `/handlers/save`.
 * @returns The JSON Pointer of the first such place in the part, or `undefined`.
 */
export function missingPlaceIn({ missing = [] }: AppState, pointer: string): string | undefined {
  return missing.find((place) => place === pointer || place.startsWith(`${pointer}/`));
}
