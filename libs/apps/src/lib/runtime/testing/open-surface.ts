import type { AppDocument } from '../../format/app-document.js';
import type { JsonObject } from '../../format/json-value.js';
import { nameWidgets } from '../../operations/name-widgets.js';
import type { AppRuntimeIssue } from '../app-runtime-issue.js';
import type { AppSurfaceView } from '../app-runtime-view.js';
import type { PageRuntimeOptions } from '../app-runtime-options.js';
import { checkedPageOptions } from '../checked-runtime-options.js';
import { compileSurface } from '../compile/compile-surface.js';
import { createPropChange } from '../images/change-props.js';
import { createSurface } from '../surface/create-surface.js';
import type { OpenForm } from '../surface/surface.js';
import { showForm, type ShownForm } from './show-form.js';
import { CATALOG } from './spec-catalog.js';
import type { Json } from './widgets.js';

/** What `openSurface` changes. */
export type OpenSurfaceSetup = {
  /** The first values. With none, the page waits for its first `fill`, as the page of a draft. */
  data?: JsonObject;
  /** The result of `typedText()` of an earlier visit. */
  typedText?: JsonObject;
  states?: { [state: string]: string };
  /** The values of the names of an app, such as `route`. An expression reads them with a `$`. */
  values?: { [name: string]: unknown };
  options?: Partial<PageRuntimeOptions>;
};

/**
 * Opens a page with no runtime around it, for the specs of the methods that only an app calls.
 *
 * @param body - The widgets of the page.
 * @param setup - What is different from the default.
 * @returns The page, a component that shows it, its issues, and the number of its changes.
 */
export function openSurface(
  body: Json[],
  { data, typedText, states, values = {}, options }: OpenSurfaceSetup = {},
): { surface: OpenForm; form: ShownForm; issues: AppRuntimeIssue[]; changeCount(): number } {
  const issues: AppRuntimeIssue[] = [];
  let changes = 0;
  const document = nameWidgets({ pages: { page: { body } } } as unknown as AppDocument);
  const checked = checkedPageOptions({ catalog: CATALOG, name: 'page', ...options });
  const surface = createSurface({
    key: 'page:1',
    id: 'page',
    kind: 'page',
    formName: 'page',
    place: { page: 'pages.page' },
    compiled: compileSurface(
      { states, body: document.pages['page'].body },
      CATALOG,
      data === undefined,
    ),
    options: checked,
    changeProp: createPropChange(checked.catalog, checked.validation.imageOrigins),
    scopeRoots: Object.keys(values),
    values,
    ...(data === undefined ? {} : { data }),
    typedText,
    report: (issue) => issues.push(issue),
    onChange: () => {
      changes += 1;
    },
    busy: () => () => undefined,
  });
  const view = (): AppSurfaceView => ({
    id: surface.id,
    kind: surface.kind,
    key: surface.viewKey(),
    store: surface.store,
    health: surface.health(),
    focusHeading: false,
  });
  return {
    surface,
    form: showForm({
      surfaces: () => [view()],
      handleFormEvent: () => undefined,
      handleFormSubmit: () => undefined,
    }),
    issues,
    changeCount: () => changes,
  };
}
