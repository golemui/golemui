import type { AppCatalog } from '@golemui/apps';
import type { GuiAppRuntime } from '@golemui/apps/internals';
import type { AppHealth } from '@golemui/apps/runtime';
import type { ValidatorFn } from '@golemui/core';

/** What the package of a framework gives to the suites of a running app. */
export type AppTestHost = {
  /** The catalog of the widget set that `mount` uses. This package cannot import it. */
  catalog: AppCatalog;
  /** The validator for the runtimes that the suites create. */
  validator: ValidatorFn<any>;
  /**
   * `true` when the component stops and starts the runtime at a move to another parent element.
   * Only a custom element gets notice of a move. With the component of another framework, the
   * runtime keeps running and does not stop.
   */
  restartsAfterMove: boolean;
  /**
   * Mounts the component of the framework in the page. A test can mount again after `unmount()`,
   * and it can have two mounted components at the same time. The framework also draws the parent
   * element of the root, so that a listener on this parent is inside the framework. It uses no
   * timer, because a test can hold the timers of the page.
   */
  mount(options: AppMountOptions): Cypress.Chainable<MountedApp>;
};

/** The props of the component, as a host writes them in its template. */
export type AppMountOptions = {
  runtime: GuiAppRuntime | undefined;
  /**
   * Runs before the code of the own widget {@link BADGE_TYPE} is there. The code never comes while
   * the promise is open, and the load fails when it rejects. With another function, the component
   * gets another loader.
   */
  loadBadge?: () => Promise<void>;
  /** `own`: an `errorView` that draws the element of {@link ownErrorViewContent}. */
  errorView?: 'own';
  /** `own`: a `widgetErrorView` that draws the element of {@link ownWidgetErrorViewText}. */
  widgetErrorView?: 'own';
  /** Attributes of the host on the root of the component, such as `class`, `style` and `data-*`. */
  attributes?: Record<string, string>;
};

/** The mounted component. */
export type MountedApp = {
  /** The root element, with the class `gui-app`. */
  root(): HTMLElement;
  /**
   * Renders the host again, with other props for the same component. Each call gives new map
   * objects for `customWidgetLoaders`, `itemRenderers` and `dependencies`. With equal options, the
   * values in the maps are the same.
   *
   * @returns A promise that resolves when the framework drew the change.
   */
  show(options: AppMountOptions): Promise<void>;
  /** Moves the root to another place in the document, in one task. */
  move(parent: HTMLElement): void;
  /** Removes the component as the framework does it. */
  unmount(): void;
};

/**
 * The type of the own widget that each mount gives in `customWidgetLoaders`: a display widget that
 * draws `<span class="own-badge">` with its prop `text`.
 */
export const BADGE_TYPE = 'acme-badge';

/** The class of the element of {@link BADGE_TYPE}. */
export const BADGE_CLASS = 'own-badge';

/** The class of the element of the own `errorView` of a mount. */
export const OWN_ERROR_VIEW_CLASS = 'own-error-view';

/**
 * What the own `errorView` of a mount draws: one element with the class
 * {@link OWN_ERROR_VIEW_CLASS} and a text. The element is another one for a health with a code, so
 * that a suite can change the markup of the view while the page stays.
 *
 * @param health - The health that the component gives to the view.
 * @returns The tag and the text of the element.
 *
 * @example
 * ownErrorViewContent({ status: 'errored', message: 'Offline' });
 * // { tag: 'p', text: 'own: Offline' }
 */
export const ownErrorViewContent = (health: AppHealth): { tag: 'p' | 'section'; text: string } => ({
  tag: health.code === undefined ? 'p' : 'section',
  text: `own: ${health.message}`,
});

/** The class of the element of the own `widgetErrorView` of a mount, a `span`. */
export const OWN_WIDGET_ERROR_VIEW_CLASS = 'own-widget-error-view';

/**
 * The text that the own `widgetErrorView` of a mount draws.
 *
 * @param error - The error that the component gives to the view.
 * @param uid - The uid of the widget that the component gives to the view.
 * @returns The text.
 */
export const ownWidgetErrorViewText = (error: Error, uid: string): string =>
  `own: ${uid}: ${error.message}`;
