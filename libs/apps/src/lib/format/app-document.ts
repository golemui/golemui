import type { AppWidget } from './app-widget.js';
import type { AppFirstValues } from './first-values.js';
import type { AppHandler } from './handler-steps.js';
import type { JsonValue, TemplateValue } from './json-value.js';
import type {
  HandlerReference,
  PageReference,
  RequestReference,
  SourceReference,
} from './references.js';

/**
 * The states of a page or dialog. The key is the name of the state. The value is an expression
 * with no `{{ }}`, and the state is active when the result is exactly `true`.
 *
 * @example
 * const states: AppStates = { business: "$form.type === 'business'" };
 */
export type AppStates = { [state: string]: string };

/** The events of a page. */
export type AppPageEvents = {
  /** The handler that runs when the user submits a valid form. It reads the data as `$event.data`. */
  submit?: HandlerReference;
};

/**
 * What happens to changes that are not saved when the user leaves the page. `confirm` asks the
 * user. `keep` holds the changes until a save succeeds, and the next visit starts with them.
 * `discard` drops them.
 */
export type AppDraftLeave = 'confirm' | 'keep' | 'discard';

/** The form of the page starts with the data of a source, and the user edits a copy of it. */
export type AppPageDraft = {
  from: SourceReference;
  /** The default is `confirm`. */
  leave?: AppDraftLeave;
};

/** One screen of the app, with a route. */
export type AppPage = {
  /** The route of the page. A part such as `:id` is a param, read as `$route.params.id`. */
  path: string;
  /** The title of the browser tab. It can hold `{{ }}` expressions. */
  title?: string;
  /**
   * The sources that the page reads as `$sources`. When the page opens, it loads each one that
   * has `auto: true`, and the source of `draft`.
   */
  uses?: SourceReference[];
  draft?: AppPageDraft;
  /**
   * The first values of the inputs. The page computes them one time, when it opens, so a later
   * value of `$app` and another query of the address do not change them. An expression reads
   * `$route`, `$app` and `$fn`. A page with `draft` cannot have this key, because the source of the
   * draft fills the page. TypeScript does not report a page with both keys.
   *
   * @example
   * ```ts
   * { path: '/products', data: { category: '{{ $app.category }}' }, body }
   * { path: '/products', data: '{{ $app.filters }}', body }
   * ```
   */
  data?: AppFirstValues;
  on?: AppPageEvents;
  states?: AppStates;
  /** The widgets of the page. They are one form, and expressions read its data as `$form`. */
  body: AppWidget[];
};

/** A dialog: a body with no route. A step with the effect `openDialog` opens it. */
export type AppDialog = {
  /** The title of the dialog. It can hold `{{ }}` expressions. */
  title?: string;
  /** The sources that the dialog reads as `$sources`. */
  uses?: SourceReference[];
  states?: AppStates;
  /** The widgets of the dialog. They are one form, and expressions read its data as `$form`. */
  body: AppWidget[];
};

/** Data that a page or dialog loads through a request of the host. */
export type AppSource = {
  request: RequestReference;
  /** `true` loads the source when a page that uses it opens, and again when its args change. */
  auto?: boolean;
  /** `true` also loads the source on the server, before the first render of the page. */
  ssr?: boolean;
  /** The keys of the response that the app keeps. For a list, the keys of each item. */
  pick?: string[];
  args?: { [name: string]: TemplateValue };
};

/** The newest version of the format of an app document. */
export const appFormatVersion = 1;

/** The version of the format that the type `AppDocument` describes. */
export type AppFormatVersion = typeof appFormatVersion;

/**
 * An app as one JSON object. It holds no function: a request is an id, and the host has the code.
 *
 * @example
 * const document: AppDocument = {
 *   formatVersion: 1,
 *   start: 'pages.customers',
 *   sources: { customers: { request: 'requests.customers.list', auto: true } },
 *   pages: {
 *     customers: { path: '/customers', uses: ['sources.customers'], body: [] },
 *   },
 * };
 */
export type AppDocument = {
  /** The address of the JSON Schema of the document, for an editor. */
  $schema?: string;
  /** The version of the format, so that a later release can upgrade a stored document. */
  formatVersion: AppFormatVersion;
  /** The page that the app shows when the address matches no page. */
  start: PageReference;
  /**
   * The state of the app with its first values. Expressions read it as `$app`. The values are
   * data: nothing evaluates a `{{ }}` in them.
   */
  app?: { [key: string]: JsonValue };
  sources?: { [id: string]: AppSource };
  handlers?: { [id: string]: AppHandler };
  pages: { [id: string]: AppPage };
  dialogs?: { [id: string]: AppDialog };
};
