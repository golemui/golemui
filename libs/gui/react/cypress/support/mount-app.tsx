import type { WithWidget } from '@golemui/core';
import { guiCatalog } from '@golemui/gui-shared/runtime';
import { initValidators } from '@golemui/gui-validators';
import type { AppErrorView, WidgetErrorView } from '@golemui/react';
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
import type { ComponentType, CSSProperties } from 'react';
import { flushSync } from 'react-dom';
import { createRoot } from 'react-dom/client';
import { GuiApp } from '../../src/lib/components/App';

const OwnErrorView: AppErrorView = ({ health }) => {
  const { tag: Tag, text } = ownErrorViewContent(health);
  return <Tag className={OWN_ERROR_VIEW_CLASS}>{text}</Tag>;
};

const ownWidgetErrorView: WidgetErrorView = (error, widget) => (
  <span className={OWN_WIDGET_ERROR_VIEW_CLASS}>
    {ownWidgetErrorViewText(error, widget.uid as string)}
  </span>
);

type BadgeLoader = () => Promise<ComponentType<WithWidget>>;

const loadBadgeComponent: BadgeLoader = async () =>
  (await import('../components/own-badge/OwnBadge')).OwnBadge;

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

/** Makes the `style` prop of React from the text of a `style` attribute. */
const styleOf = (style = ''): CSSProperties =>
  Object.fromEntries(
    style
      .split(';')
      .filter((declaration) => declaration.includes(':'))
      .map((declaration) => {
        const [name, value] = declaration.split(':');
        const propName = name.trim().replace(/-./g, ([, letter]) => letter.toUpperCase());
        return [propName, value.trim()];
      }),
  );

/** The component of a host. The parent element of the root is inside React too. */
const Host = ({ runtime, loadBadge, errorView, widgetErrorView, attributes }: AppMountOptions) => {
  const { class: className, style, ...otherAttributes } = attributes ?? {};
  return (
    <div>
      <GuiApp
        {...otherAttributes}
        className={className}
        style={styleOf(style)}
        runtime={runtime}
        customWidgetLoaders={{ [BADGE_TYPE]: badgeLoaderOf(loadBadge) }}
        itemRenderers={{}}
        dependencies={{}}
        errorView={errorView === 'own' ? OwnErrorView : undefined}
        widgetErrorView={widgetErrorView === 'own' ? ownWidgetErrorView : undefined}
      />
    </div>
  );
};

/**
 * Each call has a container and a React root of its own, so two components can stand beside each
 * other. `flushSync` draws at once and uses no timer. The host has no strict mode, because the tests
 * count the calls of `start()` and `stop()`.
 */
const mountApp = (options: AppMountOptions): Cypress.Chainable<MountedApp> =>
  cy.then(() => {
    const container = document.createElement('div');
    document.querySelector('[data-cy-root]')?.append(container);
    const reactRoot = createRoot(container);
    flushSync(() => reactRoot.render(<Host {...options} />));
    const root = container.querySelector<HTMLElement>('.gui-app') as HTMLElement;

    const app: MountedApp = {
      root: () => root,
      async show(next) {
        flushSync(() => reactRoot.render(<Host {...next} />));
        await afterTwoFrames();
      },
      move: (parent) => parent.append(container),
      unmount() {
        reactRoot.unmount();
        container.remove();
      },
    };
    return app;
  });

/** What the suites of a running app need of React. */
export const appTestHost: AppTestHost = {
  catalog: guiCatalog,
  validator: initValidators(),
  restartsAfterMove: false,
  mount: mountApp,
};
