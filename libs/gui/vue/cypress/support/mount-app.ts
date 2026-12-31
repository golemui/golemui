import type { WithWidget } from '@golemui/core';
import { guiCatalog } from '@golemui/gui-shared/runtime';
import { initValidators } from '@golemui/gui-validators';
import { afterTwoFrames } from '@golemui/ui-testing';
import {
  type AppMountOptions,
  type AppTestHost,
  BADGE_TYPE,
  type MountedApp,
  OWN_ERROR_VIEW_CLASS,
  OWN_WIDGET_ERROR_VIEW_CLASS,
  ownErrorViewContent,
  ownWidgetErrorViewText,
} from '@golemui/ui-testing/app-features';
import type { AppErrorViewProps, WidgetErrorFallbackProps } from '@golemui/vue';
import { type Component, createApp, type FunctionalComponent, h, shallowRef } from 'vue';
import { GuiApp } from '../../src/lib/components/App';

const OwnErrorView: FunctionalComponent<AppErrorViewProps> = ({ health }) => {
  const { tag, text } = ownErrorViewContent(health);
  return h(tag, { class: OWN_ERROR_VIEW_CLASS }, text);
};
OwnErrorView.props = ['health'];

const OwnWidgetErrorView: FunctionalComponent<WidgetErrorFallbackProps> = ({ error, widget }) =>
  h(
    'span',
    { class: OWN_WIDGET_ERROR_VIEW_CLASS },
    ownWidgetErrorViewText(error, widget.uid as string),
  );
OwnWidgetErrorView.props = ['error', 'widget'];

type BadgeLoader = () => Promise<Component<WithWidget>>;

const loadBadgeComponent: BadgeLoader = async () =>
  (await import('../components/own-badge/OwnBadge.vue')).default;

const badgeLoaders = new WeakMap<() => Promise<void>, BadgeLoader>();

/** Gives the same loader for the same function, because a new loader builds the widgets again. */
const badgeLoaderOf = (loadBadge: AppMountOptions['loadBadge']): BadgeLoader => {
  if (loadBadge === undefined) {
    return loadBadgeComponent;
  }
  let loader = badgeLoaders.get(loadBadge);
  if (loader === undefined) {
    loader = async () => {
      await loadBadge();
      return loadBadgeComponent();
    };
    badgeLoaders.set(loadBadge, loader);
  }
  return loader;
};

/** Draws the host. The parent element of the root is inside Vue too. */
const drawHost = ({
  runtime,
  loadBadge,
  errorView,
  widgetErrorView,
  attributes,
}: AppMountOptions) =>
  h('div', [
    h(GuiApp, {
      ...attributes,
      runtime,
      customWidgetLoaders: { [BADGE_TYPE]: badgeLoaderOf(loadBadge) },
      itemRenderers: {},
      dependencies: {},
      errorView: errorView === 'own' ? OwnErrorView : undefined,
      widgetErrorView: widgetErrorView === 'own' ? OwnWidgetErrorView : undefined,
    }),
  ]);

/**
 * Each call has a container and a Vue app of its own, so two components can stand beside each other.
 * Vue draws the first time at once, and each other time in a microtask. So it uses no timer.
 */
const mountApp = (options: AppMountOptions): Cypress.Chainable<MountedApp> =>
  cy.then(() => {
    const container = document.createElement('div');
    document.querySelector('[data-cy-root]')?.append(container);
    // Not a `ref`, which would give proxies of the runtime and the functions.
    const shownOptions = shallowRef(options);
    const vueApp = createApp({ render: () => drawHost(shownOptions.value) });
    vueApp.mount(container);
    const root = container.querySelector<HTMLElement>('.gui-app') as HTMLElement;

    const app: MountedApp = {
      root: () => root,
      async show(next) {
        // The host draws again also for the same options.
        shownOptions.value = { ...next };
        await afterTwoFrames();
      },
      move: (parent) => parent.append(container),
      unmount() {
        vueApp.unmount();
        container.remove();
      },
    };
    return app;
  });

/** What the suites of a running app need of Vue. */
export const appTestHost: AppTestHost = {
  catalog: guiCatalog,
  validator: initValidators(),
  restartsAfterMove: false,
  mount: mountApp,
};
