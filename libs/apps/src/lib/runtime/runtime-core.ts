import type { AppDocument } from '../format/app-document.js';
import type { JsonObject, JsonValue, TemplateValue } from '../format/json-value.js';
import type { AppRuntimeIssue, AppRuntimeIssueCode } from './app-runtime-issue.js';
import type { AppMessage, AppToast } from './app-runtime-view.js';
import type { CheckedAppOptions } from './checked-runtime-options.js';
import type { Dialogs } from './dialogs/dialogs.js';
import type { Handlers } from './handlers/handlers.js';
import type { Routes } from './routes/routes.js';
import type { Sources } from './sources/sources.js';
import type { DisplaysOnScreen } from './surface/shown-widgets.js';
import type { Surface } from './surface/surface.js';

/**
 * What each part of a running app gets at its creation. A part writes each fact that a page or a
 * component reads into `AppState`, so that a change of it goes through one queue. What only the
 * part itself needs, such as the key of a load, stays in the part.
 */
export type RuntimeCore = {
  /** The options of the host, checked, with each default. */
  readonly options: CheckedAppOptions;
  /** The state now. Read it again after each `await`. */
  getState(): AppState;
  /**
   * Changes the state and does the work that follows: the records of the sources, the pages and
   * dialogs, the values that they read, the loads, then the callbacks and listeners of the host.
   * A call during this work waits until it is done, so `getState()` can still give the old state
   * after such a call.
   *
   * @param change - Gives the new state. The same object means that nothing changes.
   */
  update(change: (state: AppState) => AppState): void;
  /** The form of an open page or dialog. `undefined` when it is gone. */
  surface(key: string): Surface | undefined;
  /**
   * Gives a new key for a page or dialog that opens now. No other page or dialog of the runtime
   * had this key.
   *
   * @param id - The id of the page or dialog.
   */
  newSurfaceKey(id: string): string;
  /**
   * `true` between `start()` and `stop()`. Otherwise the app is not on the screen, and a step that
   * opens a page or a dialog does nothing.
   */
  isStarted(): boolean;
  /**
   * Computes a value of the document: the args of a request, the value of a step, a title, the
   * `data` of a page. A text that is exactly one `{{ }}` gives the result with its type.
   *
   * @param value - The value as the document has it.
   * @param scope - The values of the names that an expression reads, such as `$app`. `$fn` is
   * always there.
   * @returns The computed value. It is no copy, so a part of it can be a part of the scope.
   * @throws StepFailure when an expression throws, or when the value or the work is too large.
   */
  evaluate(value: TemplateValue, scope: { readonly [name: string]: unknown }): unknown;
  /**
   * Computes the condition `when` of a step.
   *
   * @param expression - The expression with no `{{ }}`.
   * @param scope - As for `evaluate`.
   * @returns `true` only for a result that is exactly `true`.
   * @throws StepFailure as `evaluate`.
   */
  isTrue(expression: string, scope: { readonly [name: string]: unknown }): boolean;
  /**
   * Gives one limit of work to all calls of `evaluate` and `isTrue` in a function. Without it, each
   * call has the complete limit. When the work passes the limit, each later call in the function
   * throws too. A function inside another one uses the limit of the outer one.
   *
   * @param work - It ends before it returns, so it is no `async` function.
   * @returns The result of `work`.
   */
  inOneComputation<Result>(work: () => Result): Result;
  /**
   * Gives an issue to `onIssue`. Before `start()` it waits, and after `dispose()` it is dropped.
   */
  report(issue: AppRuntimeIssue): void;
  /**
   * Shows a short message with `onToast`, or in the component when the host has no `onToast`.
   *
   * @returns `false` when the user does not see it now: it has no text, or it waits because the app
   * is not on the screen.
   */
  showToast(toast: AppToast): boolean;
  /**
   * Shows the fixed message for a run that ended with a failed step and no `onError`.
   *
   * @returns As `showToast`.
   */
  showFailedStep(): boolean;
  /**
   * `true` for the open dialog, and for the page while no dialog is over it. After `stop()`, and
   * behind the question about unsaved changes, nothing is on the screen.
   */
  isOnScreen(surfaceKey: string): boolean;
  /**
   * Lists what the widgets of the kind `display` on the screen show, in the page or dialog on top.
   *
   * @returns No entry for a widget with an empty text. The list is empty when the app is not on the
   * screen.
   */
  displaysOnScreen(): DisplaysOnScreen;
  /**
   * Calls code of the host. Before the first `start()` the call waits, because a component draws
   * the form before it starts the runtime. When it throws, the host gets the issue
   * `CALLBACK_FAILED`.
   */
  callHost(callback: () => void): void;
  /**
   * `true` from a change of the app until the page is drawn. An event `change` that comes then can
   * be the answer of a widget to the change, and not an action of the user.
   */
  isChanging(): boolean;
  /** A step changes a form now. Each call of `update` counts as a change of the app already. */
  noteChange(): void;
  /**
   * Watches a question to a person, such as an open dialog.
   *
   * @param isOpen - `true` while the question is open. It must read only the state.
   * @returns A function that says if a person ended the question. It says so when `isChanging()`
   * was `false` directly before the change that ended it.
   */
  watchQuestion(isOpen: () => boolean): () => boolean;
  /**
   * Counts work that is not finished, for `idle()`.
   *
   * @param isWaitingForPerson - `true` while the work waits for a person, for example until a
   * dialog closes. `idle()` does not wait for this work then. It must read only the state, because
   * the runtime asks it again after a change of the state. Work with no function always counts.
   * @returns The function that ends the count.
   */
  busy(isWaitingForPerson?: () => boolean): () => void;
  /** Aborted by `dispose()`. */
  readonly disposed: AbortSignal;
  /**
   * The other parts. A part calls another one only through this object, and not at its creation.
   */
  readonly parts: RuntimeParts;
};

/** The four parts of a running app. */
export type RuntimeParts = {
  readonly sources: Sources;
  readonly handlers: Handlers;
  readonly dialogs: Dialogs;
  readonly routes: Routes;
};

/** Everything that a running app knows, without the data of the open forms. */
export type AppState = {
  readonly document: AppDocument;
  /**
   * The JSON Pointers of the places that name a part which the document does not have yet. Without
   * the key, the document is complete.
   */
  readonly missing?: readonly string[];
  readonly route: RouteState;
  /** The live values of `app`, read as `$app`. */
  readonly app: JsonObject;
  /** The records of the sources, read as `$sources`. A source with no record is `idle`. */
  readonly sources: { readonly [id: string]: SourceState };
  /** The records of the handlers, read as `$handlers`. A handler with no record is `idle`. */
  readonly handlers: { readonly [id: string]: HandlerState };
  readonly page: OpenPage;
  readonly dialog: OpenDialog | null;
  /** The question about unsaved changes, with the id of the page. */
  readonly leaveQuestion: { readonly page: string } | null;
  /** The messages that the component did not show yet. */
  readonly messages: readonly AppMessage[];
};

/** The page and the values of its address, read as `$route`. Each value is a text. */
export type RouteState = {
  /** The id of the page. */
  readonly page: string;
  readonly params: { readonly [name: string]: string };
  readonly query: { readonly [name: string]: string };
};

/** The record of a source. A reload keeps `data`, so `loading` can have `data` too. */
export type SourceState = {
  readonly status: 'idle' | 'loading' | 'ready' | 'error';
  readonly data?: JsonValue;
  readonly error?: AppStepError;
};

/** The record of a handler. `failed` stays until its next run. */
export type HandlerState = { readonly status: 'idle' | 'running' | 'failed' };

/** The reason of a failed step, read as `$error`. The page can show each text in it. */
export type AppStepError = {
  readonly message: string;
  /** The message for each input, by its path. */
  readonly fields?: { readonly [path: string]: string };
  readonly code?: string;
};

/** An open page or dialog. The key is another one for each opening. */
export type OpenSurface = { readonly key: string; readonly id: string };

/** The page on the screen. */
export type OpenPage = OpenSurface & {
  /**
   * The text that the user typed at an earlier visit, as `Surface.typedText` gave it. The form of a
   * draft gets it after the first data of its source, and it counts as typed text again.
   */
  readonly typedText?: JsonObject;
};

/** The open dialog. */
export type OpenDialog = OpenSurface & {
  /** The value that the dialog reads as `$dialog`. */
  readonly context: JsonObject;
  /** The first values of its inputs. */
  readonly data?: JsonObject;
  /** The page or dialog whose step opened it. */
  readonly opener: OpenSurface;
};

/**
 * Who caused a piece of work. Only `click`, `submit` and `change` are an action of the user for a
 * request that is not `readOnly`. `source` is a load with no action.
 */
export type Cause = {
  readonly caller: 'user' | 'agent';
  readonly by: 'click' | 'submit' | 'change' | 'filter' | 'blur' | 'source';
};

/**
 * The only thing that a part throws for a step that fails. It is a plain object and no `Error`,
 * because the reason is a value for the page and the stack of the code is of no use there.
 */
export type StepFailure = {
  readonly kind: 'stepFailure';
  readonly code: AppRuntimeIssueCode;
  /**
   * The reason for the page. The text of `REQUEST_FAILED` can come from a server, so no issue can
   * have it. An issue has the text of the codes of a request and of a size limit, so such a text
   * has no value of the user.
   */
  readonly error: AppStepError;
  /** The reason for an issue, when it is another one. It has no value of the user. */
  readonly issueText?: string;
};
