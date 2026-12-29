import type { JsonObject, JsonValue } from '../../format/json-value.js';
import type { AppState, Cause } from '../runtime-core.js';

/** The part that calls the requests of the host and keeps the records of the sources. */
export type Sources = {
  /**
   * Gives the records of the sources for a new state, before a page reads them. A source whose key
   * is another one loses its old data at once. It starts no load. It can run two times for one
   * change, so a second call with the same state changes no record.
   *
   * @returns `state.sources` itself when no record changes.
   */
  recordsFor(state: AppState): AppState['sources'];
  /**
   * Starts the loads that the state needs now, and none that runs already. It runs after each
   * change of the state, and also after a change of a form.
   */
  loadWhatIsNeeded(): void;
  /**
   * Says that a change of an agent causes the next load of these sources. It holds until the next
   * call of `loadWhatIsNeeded`, so a load that the user causes later has the cause of the user.
   */
  startedByAgent(sourceIds: Iterable<string>): void;
  /**
   * The step `reload`. It resolves when the load ends, and it rejects with a `StepFailure`.
   *
   * @param sourceId - The id with no prefix.
   */
  reload(sourceId: string, cause: Cause): Promise<void>;
  /**
   * The step `request`. It checks who can call the request and the args, and after a success it
   * marks the sources that the request makes out of date. It rejects with a `StepFailure`.
   *
   * @param requestId - The id with no prefix.
   * @param args - The computed values. They can share objects with the state of the app, so the
   * host gets a copy.
   * @returns The answer as a copy, or `undefined` for a request with no answer.
   */
  request(requestId: string, args: JsonObject, cause: Cause): Promise<JsonValue | undefined>;
  /**
   * Marks the sources of these requests as out of date. It loads the visible ones that load with no
   * step, and each one whose load runs now.
   */
  refresh(requestIds: readonly string[], cause: Cause): void;
};
