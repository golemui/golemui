import type { AppDocument } from '../format/app-document.js';
import type { ArgsRules } from './check-args.js';
import type { WidgetNames } from './check-names.js';
import type { Collection } from './check-references.js';
import type { Route } from './check-routes.js';
import type { DeclaredRequests } from './checked-options.js';
import type { DocumentScope, HostEvents, Surface } from './validation.js';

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
  /** `undefined` when the host gave no list of its events. */
  hostEvents: HostEvents | undefined;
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
};
