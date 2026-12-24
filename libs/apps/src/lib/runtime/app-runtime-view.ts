import type { FormEvent, I18nTranslator } from '@golemui/core';
import type { FormStore } from '@golemui/core/internals';
import type { ToastLevel } from '../format/handler-steps.js';

/**
 * Says if a page works. With `errored` the user sees an error view and not the page.
 *
 * - A `code` below 1000 is a fault that core or the runtime found, for example 30 for a widget
 *   whose code did not load. The `message` is for a developer. `tooManyRowsHealthCode` is the code
 *   for a page whose first data makes too many widgets.
 * - With no `code`, or with a code from 1000, the `message` is the one of `setError`. The host
 *   wrote it for the user.
 *
 * A later release can add a status.
 */
export type AppHealth = { status: 'ok' | 'errored'; message?: string; code?: number };

/** What a component draws for one page or dialog. */
export type AppSurfaceView = {
  /** The id of the page or dialog. For one page body it is the option `name`. */
  id: string;
  kind: 'page' | 'dialog';
  /**
   * The component draws the form again from the start when this text changes. The `store` stays the
   * same object until then. After a widget whose code did not load, the text changes one time and
   * the store stays. Two runtimes can have the same key, so a component also draws the form again
   * for another runtime.
   */
  key: string;
  /** The computed title. It is missing for one page body and for a page or dialog with no title. */
  title?: string;
  /** The started form store. The form component of a binding shows it. */
  store: FormStore;
  /** The error view of the page comes before the form. */
  health: AppHealth;
  /** `true` after a navigation. The component then sets the focus to the heading of the page. */
  focusHeading: boolean;
};

/** A short message for the user. */
export type AppToast = {
  /** The level of the step `toast`. It is `error` for a step that failed. */
  level: ToastLevel;
  text: string;
  /**
   * `true` for a step that failed with no `onError`. The text is then a fixed one, which
   * `localization` translates with the key `golemui.app.stepFailed`. It never has the message of
   * the request.
   */
  failed?: true;
};

/** A message that waits for the component. */
export type AppMessage = AppToast & {
  /** Another text for each message of one runtime. */
  id: string;
};

/**
 * What a component needs to show a running app or a running page body. An app calls no method of it
 * itself: the component of the widget set does.
 */
export type AppRuntimeView = {
  /**
   * Calls the listener after a change of what the methods below return, and after a change of the
   * language. The listener gets no value. The result ends it.
   */
  subscribe(listener: () => void): () => void;
  /**
   * The page, and the dialog when one is open. It is the same list, with the same objects, until
   * something in it changes.
   */
  surfaces(): readonly AppSurfaceView[];
  /** The option `localization`, for the form component and for the fixed texts of the component. */
  readonly localization: I18nTranslator | undefined;
  /**
   * The text for `document.title`. It is `undefined` for one page body, for a page with no title,
   * and when the host has the option `onTitle`. The component then gives the document the title
   * back that it had before.
   */
  documentTitle(): string | undefined;
  /**
   * The messages that wait for the component, the oldest first. It is the same list until it
   * changes. It is always empty when the host has the option `onToast`, and for one page body. The
   * newest 20 messages wait.
   */
  messages(): readonly AppMessage[];
  /** The component shows these messages now, so they leave the list. */
  messagesTaken(ids: readonly string[]): void;
  /**
   * The question about unsaved changes, with the id of the page. It is the same object while the
   * question is open, and `null` with no question.
   */
  leaveQuestion(): { readonly page: string } | null;
  /** The answer of the user. It does nothing with no question. */
  answerLeave(answer: 'leave' | 'stay'): void;
  /** The user closed the dialog, for example with the key Escape. */
  closeDialog(): void;
  /**
   * An event of a widget, as the form component gives it.
   *
   * @param surfaceKey - The `key` of the page or dialog. A key that is not on the screen any more
   * does nothing.
   */
  handleFormEvent(surfaceKey: string, event: FormEvent): void;
  /**
   * A submit of the form. The runtime checks that the form is valid.
   *
   * @param surfaceKey - The `key` of the page or dialog, as for `handleFormEvent`.
   */
  handleFormSubmit(surfaceKey: string): void;
  /**
   * A click on a link.
   *
   * @param address - The text of the attribute `href`.
   * @returns `true` when the address is a page of the app and the app opens it. The component then
   * stops the browser.
   */
  openAddress(address: string): boolean;
};
