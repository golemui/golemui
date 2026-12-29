import type { AppDocument } from '../format/app-document.js';
import type { JsonObject, JsonValue } from '../format/json-value.js';
import type { PageReference } from '../format/references.js';
import type { AppRuntimeOperationsResult } from './app-runtime-operation.js';
import type { AppRuntimeView } from './app-runtime-view.js';

/** What a running app and a running page body share. */
type SharedRuntime = {
  /** What a component needs to show the runtime. */
  readonly view: AppRuntimeView;
  /** Starts the work outside the runtime. The component calls it when it is on the screen. */
  start(): void;
  /**
   * Ends each listener outside the runtime. The page and the typed text stay, and `start()` can
   * follow. The component calls it when it leaves the screen.
   */
  stop(): void;
  /**
   * Ends the work for ever, for example at a logout. After it no callback of the host is called,
   * each method does nothing, and `start()` throws. A component does not need it: after `stop()`
   * the browser can free the memory.
   */
  dispose(): void;
  /** Resolves when no work of the runtime is open, except work that waits for a person. */
  idle(): Promise<void>;
};

/** A running app, see `createAppRuntime`. */
export type AppRuntime = SharedRuntime & {
  /** The document now, with each change of an agent. Do not change the object. */
  readonly document: AppDocument;
  /**
   * Gives the data of the page on the screen. With an open dialog it is the page behind the dialog.
   *
   * @param page - The page that must be open.
   * @returns A copy of the data. An input with no value is `null`, and a hidden input has no key.
   * The value of a file input is the same `File` object. A request gets only JSON, so it refuses
   * data with a `File`.
   * @throws RangeError when another page is open.
   */
  getData(page?: PageReference): JsonObject;
  /** Gives a copy of the live values of `app`. */
  getAppValues(): JsonObject;
  /**
   * Loads the sources of these requests again, for example after a message of the server. A source
   * that is not on the screen loads when its page opens. A source with no `auto` that is no source
   * of a `draft` loads only at a step `reload`. Each call stops the load that runs, so do not call
   * it more often than a load takes.
   *
   * @param requests - The ids of the requests.
   * @throws TypeError for an id that the option `requests` does not have.
   */
  refresh(requests: readonly string[]): void;
  /**
   * Changes the running app with a batch of an agent. The batch applies completely or not at all.
   *
   * @param operations - The list of operations. Nobody needs to check it before.
   * @param options - `missingParts: 'accept'` accepts a document that names a part which a later
   * batch adds. This version refuses such a document also with this option.
   * @returns The new document and its changes, or the issues.
   */
  applyOperations(
    operations: unknown,
    options?: { missingParts?: 'refuse' | 'accept' },
  ): Promise<AppRuntimeOperationsResult>;
};

/** A running page body, see `createPageRuntime`. */
export type PageRuntime = SharedRuntime & {
  /**
   * Gives the data of the form, as `onSubmit` gets it.
   *
   * @returns A copy of the data. An input with no value is `null`, and a hidden input has no key.
   * The value of a file input is the same `File` object.
   */
  getData(): JsonObject;
  /**
   * Sets the values of some inputs and keeps all other values and the focus. It counts as a change
   * of the user, and `onEvent` gets no call for it. A call inside a callback of the host is done
   * after that callback.
   *
   * @param values - The key is the path of an input, such as `address.city` or `lines.0.price`.
   * `null` empties the input. An input that shows half a date keeps it, because its value is `null`
   * already. A path with no input gives a warning, and the other values are written.
   * @throws TypeError for a value that is no JSON, also for `undefined`. Then no value is written.
   * @example
   * runtime.updateData({ 'address.city': 'Girona' });
   */
  updateData(values: { readonly [path: string]: JsonValue }): void;
  /**
   * Replaces all values that an expression reads as `$meta.<name>`.
   *
   * @param values - The new values. A name that is not in it is `undefined` from now on.
   * @throws TypeError for a value that is no plain object.
   */
  setValues(values: { [name: string]: unknown }): void;
  /**
   * Shows an error view before the form and stops the form: it sends no submit. The typed text
   * stays.
   *
   * @param error - The `message` is for the user. A `code` is a whole number from 1000, because the
   * smaller codes belong to the package. `null` ends the error view.
   * @throws TypeError for a wrong `code`.
   */
  setError(error: { message: string; code?: number } | null): void;
};
