import type { I18nTranslator, ValidateOn, ValidatorFn } from '@golemui/core';
import type { AppCatalog } from '../catalog/app-catalog.js';
import type { AppDocument } from '../format/app-document.js';
import type { JsonObject, JsonValue } from '../format/json-value.js';
import type { AppStateReference, DialogReference, PageReference } from '../format/references.js';
import type { AppChange } from '../operations/operation-issue.js';
import type { ValidateAppDocumentOptions } from '../validate/validate-app-document.js';
import type { AppFailedRequest } from './app-failed-request.js';
import type { AppHostEvent } from './app-host-event.js';
import type { AppFunction, AppRequest } from './app-request.js';
import type { AppRouter } from './app-router.js';
import type { AppRuntimeIssue, AppWidgetError } from './app-runtime-issue.js';
import type { AppHealth, AppToast } from './app-runtime-view.js';

/** The options that a running app and a running page body share. */
export type SharedRuntimeOptions = {
  /**
   * What each widget type accepts. A widget set exports the catalog of its widgets, and a host
   * adds the entries of its own widgets.
   */
  catalog: AppCatalog;
  /**
   * The start of each DOM id. Two apps or page bodies in one web page need two names, because
   * both can have an input with one name.
   */
  name?: string;
  /** The functions that an expression calls as `$fn.<name>(...)`. */
  functions?: { [name: string]: AppFunction };
  /** The events of the host, see `hostEvents` of the validators. */
  hostEvents?: ValidateAppDocumentOptions['hostEvents'];
  /**
   * The code that checks a value with a validation rule, such as `initValidators()` from
   * `@golemui/gui-validators`. A document with no validation rule needs none. With a rule and no
   * `validator`, the creation throws a `TypeError`. A validator must not call the runtime.
   */
  validator?: ValidatorFn<any>;
  /**
   * The validator types that the document can name, see `validators` of the validators. A wrong
   * regular expression does not stop the start: `onIssue` gets a warning, because an older browser
   * can refuse a text that the server accepted.
   */
  validators?: ValidateAppDocumentOptions['validators'];
  /** The widget types that the document can use. With no list it can use the whole catalog. */
  allowedWidgets?: readonly string[];
  /**
   * The servers from which a page can load an image. A browser sends the complete address to the
   * server with no click, so an address with `{{ $form.card }}` sends the typed value.
   *
   * - With no list, only an address of the own server, such as `/photo.png`, and a `data:` address
   *   of an image are accepted.
   * - A list of origins, such as `['https://cdn.example.com']`, also accepts these servers. Each of
   *   them gets the complete address. A complete address of the own server needs its origin here.
   * - `'any'` accepts each server and checks no address.
   *
   * The creation refuses a document that writes another address. When an expression gives another
   * address, the widget gets no address, and `onIssue` gets `ORIGIN_NOT_ALLOWED`.
   *
   * It checks the props that the catalog marks with `format: 'image-url'`. It does not check an
   * image inside a Markdown text, the `href` of a link, or the value of an input that is itself the
   * address of an image. The header `Content-Security-Policy` with `img-src` stops such an image,
   * but not a link.
   */
  imageOrigins?: readonly string[] | 'any';
  /** When an input is validated. The default is `eager`. */
  validateOn?: ValidateOn;
  /** The language and the translations. */
  localization?: I18nTranslator;
  /**
   * The limits of the expressions. `steps` and `builtSize` hold for all expressions of one
   * computation of a page together, and `valuePlaces` for the size of one computed value. A
   * server that renders documents of many authors sets lower numbers.
   */
  limits?: { steps?: number; builtSize?: number; valuePlaces?: number };
  /**
   * `true` shows each action of a form in the browser extension Redux DevTools, and writes `$log`
   * and the cause of each expression that throws to the console, except for the expression of a
   * state. Both show typed values, also a password. Use it only for development.
   */
  devTools?: boolean;
  /** Gets each event that a widget or a step `emit` sends to the host. */
  onEvent?(event: AppHostEvent): void;
  /** Gets the health of the page at the first `start()` and at each change. */
  onHealth?(health: AppHealth): void;
  /**
   * Gets one call for each thing that went wrong. A fault that lasts, such as an expression that
   * throws, gives one call when it starts.
   */
  onIssue?(issue: AppRuntimeIssue): void;
  /**
   * Gets the complete list of the widgets that have an error now: at the first `start()` and after
   * each change of the list, also when the list is empty.
   */
  onWidgetErrors?(errors: readonly AppWidgetError[]): void;
};

/** The options of `createAppRuntime`. */
export type AppRuntimeOptions = SharedRuntimeOptions & {
  /** The requests of the host by their id, which can hold dots. */
  requests?: { [id: string]: AppRequest };
  /** The address of the app. With no router the app keeps its address in memory. */
  router?: AppRouter;
  /** The keys of `app` that an agent can change. The default is an empty list. */
  agentWritable?: readonly string[];
  /**
   * Decides about a change of an agent that can change what the user sends. Only `true` accepts it.
   * With no function, such a change is refused.
   */
  approveChange?(change: AppChangeToApprove): boolean | Promise<boolean>;
  /**
   * Shows a short message: the one of a step `toast`, or the fixed one for a step that failed with
   * no `onError`. With no function the component shows both.
   */
  onToast?(toast: AppToast): void;
  /**
   * Gets one call for each request that failed, of a step or of a source, also when an `onError`
   * handled it. `shown` says what the user saw of the failure, so a host can show its own message
   * only for an empty list. It comes at the end of the run of the handler, and a fault still gives
   * its issue to `onIssue`.
   */
  onRequestFailed?(failure: AppFailedRequest): void;
  /**
   * Gets the title of the page at the first `start()` and at each change. The text is empty for a
   * page with no title. With no function the component writes `document.title`.
   */
  onTitle?(title: string): void;
};

/** The options of `createPageRuntime`. */
export type PageRuntimeOptions = SharedRuntimeOptions & {
  /** The start of each DOM id. It is another text for each page body of a web page. */
  name: string;
  /** The states of the page body, as the key `states` of a page. */
  states?: { [state: string]: string };
  /**
   * The first values of the inputs. It wins against a `defaultValue`. A key with `undefined` is
   * left out, and `null` is an input with no value. Another value that is no JSON throws a
   * `TypeError`.
   */
  data?: { readonly [key: string]: unknown };
  /** The values that an expression reads as `$meta.<name>`. `setValues` replaces them. */
  values?: { [name: string]: unknown };
  /**
   * Gets the data of a valid form. While its promise is open, another submit does nothing. A
   * rejection with `fields`, a map from the path of an input to a message or to a list of messages,
   * shows the messages at the inputs. After another rejection the form stays as it is, and the host
   * shows the fault.
   */
  onSubmit?(data: JsonObject): unknown;
};

/** The change of a live value of `app`, which only a running app has. */
export type AppLiveValue = { path: AppStateReference; before?: JsonValue; value: JsonValue };

/**
 * A change of an agent that needs the decision of the host.
 *
 * - `request`: a page or a dialog that can start a request which an agent cannot start itself, or
 *   which needs a click.
 * - `sensitiveInput`: a page or a dialog with an input for a secret value.
 * - `typedText`: text that the user typed would be lost.
 * - `appValue`: a live value of `app` that such a request reads, or that decides what the user sees
 *   before the click. It has the ids of the requests, or the page or dialog of a secret input.
 *
 * A later release can add a kind.
 */
export type AppChangeToApprove = {
  before: AppDocument;
  after: AppDocument;
  /** Each difference between the two documents. */
  changes: AppChange[];
  /** The live values that the change writes. */
  liveValues: AppLiveValue[];
  /**
   * Why the host decides. There is one reason at least. `page` or `dialog` can be gone from both
   * documents, because a run that it started goes on.
   */
  reasons: {
    kind: 'request' | 'sensitiveInput' | 'typedText' | 'appValue';
    page?: PageReference;
    dialog?: DialogReference;
    /** The differences that count for this reason. */
    changes: AppChange[];
    /** The ids of the requests. */
    requests?: string[];
  }[];
};
