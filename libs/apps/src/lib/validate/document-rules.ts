import type { AppCatalog } from '../catalog/app-catalog.js';
import type { AppDocument } from '../format/app-document.js';
import type { AnswerSchemas } from './answer-keys.js';
import type { ArgsRules } from './check-args.js';
import type { ImageRules } from './check-image-urls.js';
import type { WidgetNames } from './check-names.js';
import type { Collection } from './check-references.js';
import type { Route } from './check-routes.js';
import type { CompiledPatterns } from './check-shape.js';
import type { DeclaredFunctions, DeclaredRequests } from './checked-options.js';
import type { DocumentScope, HostEvents, Surface } from './validation.js';

/** The sources that one page or dialog loads. */
export type ListedSources = {
  /** The ids of the sources in `uses`, and of the source of `draft.from` of a page. */
  ids: ReadonlySet<string>;
  /** `true` when a reference in `uses` or in `draft.from` got an issue. It can mean any source. */
  hasWrongReference: boolean;
};

/**
 * For each handler and each source that a step of it reads: the pages and dialogs for the issue
 * about that read, or an empty list for no issue.
 */
type SurfacesWithNoSource = Map<string, Map<string, readonly Surface[]>>;

/** The `pick` of a source, for the rules of a read. */
export type PickOfSource = {
  /** The items that have the form of a key. */
  readonly keys: ReadonlySet<string>;
  /** `true` when an item has another form or the list is empty. The right list is not known. */
  readonly hasFault: boolean;
};

/** What the rules of a document read and write in one call. */
export type DocumentRules = ArgsRules & {
  /** The document. The decoder accepted it. */
  document: AppDocument;
  /** The keys of `app`. The call reads them one time, because `app` can have a million of them. */
  appKeys: readonly string[];
  pages: Collection;
  dialogs: Collection;
  sources: Collection;
  /** The requests of the host. It accepts every id when the host gave no list. */
  requests: Collection;
  /** `undefined` when the host gave no list of its requests. */
  declaredRequests: DeclaredRequests | undefined;
  /** What the call has read of the schemas of the answers. */
  answerSchemas: AnswerSchemas;
  /**
   * The severity of a read of a key that an answer does not declare. It is a warning at the start
   * of an app, because the host can change an answer after it stored the document.
   */
  wrongAnswerReadIs: 'error' | 'warning';
  /** `undefined` when the host gave no list of its events. */
  hostEvents: HostEvents | undefined;
  /** `undefined` when the host gave no list of its functions. */
  functions: DeclaredFunctions | undefined;
  /** The catalog of the widgets, for a step that sets a prop of a widget. */
  catalog: AppCatalog;
  /** The compiled `pattern` texts of the shapes of the catalog that a call has used. */
  patterns: CompiledPatterns;
  /** `undefined` when the host gave no list of the origins of images. */
  images: ImageRules | undefined;
  /** The handlers, and the pages and dialogs that run each of them. */
  scope: DocumentScope;
  /** The route of each page whose path has no fault. */
  routes: Map<string, Route>;
  /** The names of the widgets of each page and dialog. */
  namesOfSurface: Map<Surface, WidgetNames>;
  /** The sources that the `uses` of a page names. */
  sourcesOfPages: Set<string>;
  /** The sources that the `draft` of a page names. A page loads such a source when it opens. */
  draftSources: Set<string>;
  /** `true` after a reference in `uses` or `draft` of a page got an issue. */
  hasWrongSourceOfPage: boolean;
  /** The sources that each page and dialog loads, for an expression that reads a source. */
  sourcesOfSurface: Map<Surface, ListedSources>;
  /**
   * The `pick` of each source that an expression has read. A document can hold many reads of one
   * source with a long list, so the call reads each list one time.
   */
  picksOfSources: Map<string, PickOfSource>;
  /** The answers of the rule about a step that reads a source, which the call keeps. */
  surfacesWithNoSource: {
    withCondition: SurfacesWithNoSource;
    withNoCondition: SurfacesWithNoSource;
  };
};
