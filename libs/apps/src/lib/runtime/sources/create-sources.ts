import type { RuntimeCore, StepFailure } from '../runtime-core.js';
import type { Sources } from './sources.js';

/**
 * Creates the part that loads the sources. This version loads nothing: each source stays `idle`.
 *
 * @param _core - What the part gets from the runtime.
 * @returns The part. A step that calls a request fails.
 */
export function createSources(_core: RuntimeCore): Sources {
  const failure: StepFailure = {
    kind: 'stepFailure',
    code: 'REQUEST_FAILED',
    error: { message: 'The app sends no request.' },
  };
  return {
    recordsFor: (state) => state.sources,
    loadWhatIsNeeded: () => undefined,
    reload: () => Promise.resolve(),
    request: () => Promise.reject(failure),
    refresh: () => undefined,
  };
}
