import type { WithWidget } from '@golemui/core';
import { guiCatalog } from '@golemui/gui-shared/runtime';
import { initValidators } from '@golemui/gui-validators';
import type { AppErrorView, Type, WidgetErrorView } from '@golemui/lit';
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
import { html, noChange, nothing, render } from 'lit';
import { Directive, directive, type ElementPart } from 'lit/directive.js';
import '../../src/lib/components/app.element';
import type { GuiAppElement } from '../../src/lib/components/app.element';

const ownErrorView: AppErrorView = (health) => {
  const { tag, text } = ownErrorViewContent(health);
  return tag === 'p'
    ? html`<p class=${OWN_ERROR_VIEW_CLASS}>${text}</p>`
    : html`<section class=${OWN_ERROR_VIEW_CLASS}>${text}</section>`;
};

const ownWidgetErrorView: WidgetErrorView = (error, widget) =>
  html`<span class=${OWN_WIDGET_ERROR_VIEW_CLASS}
    >${ownWidgetErrorViewText(error, widget.uid as string)}</span
  >`;

type BadgeLoader = () => Promise<Type<WithWidget>>;

const loadBadgeElement: BadgeLoader = async () =>
  (await import('../components/own-badge/own-badge.element')).OwnBadgeElement;

const badgeLoaders = new WeakMap<() => Promise<void>, BadgeLoader>();

/** Gives the same loader for the same function, because a new loader builds the widgets again. */
const badgeLoaderOf = (loadBadge: AppMountOptions['loadBadge']): BadgeLoader => {
  if (loadBadge === undefined) {
    return loadBadgeElement;
  }
  let loader = badgeLoaders.get(loadBadge);
  if (loader === undefined) {
    loader = async () => {
      await loadBadge();
      return loadBadgeElement();
    };
    badgeLoaders.set(loadBadge, loader);
  }
  return loader;
};

/**
 * Writes only the attributes whose value changed since the last render. A template with one
 * expression for each attribute does the same.
 */
class HostAttributes extends Directive {
  private written: Record<string, string> = {};

  override render(_attributes: Record<string, string>) {
    return noChange;
  }

  override update(part: ElementPart, [attributes]: [Record<string, string>]) {
    for (const name of Object.keys(this.written)) {
      if (!(name in attributes)) {
        part.element.removeAttribute(name);
      }
    }
    for (const [name, value] of Object.entries(attributes)) {
      if (this.written[name] !== value) {
        part.element.setAttribute(name, value);
      }
    }
    this.written = { ...attributes };
    return noChange;
  }
}

const hostAttributes = directive(HostAttributes);

const templateOf = (options: AppMountOptions) =>
  html`<div>
    <gui-app
      ${hostAttributes(options.attributes ?? {})}
      .runtime=${options.runtime}
      .customWidgetLoaders=${{ [BADGE_TYPE]: badgeLoaderOf(options.loadBadge) }}
      .itemRenderers=${{}}
      .dependencies=${{}}
      .errorView=${options.errorView === 'own' ? ownErrorView : undefined}
      .widgetErrorView=${options.widgetErrorView === 'own' ? ownWidgetErrorView : undefined}
    ></gui-app>
  </div>`;

/** Each call has a container of its own, so two components can stand beside each other. */
const mountApp = (options: AppMountOptions): Cypress.Chainable<MountedApp> =>
  cy.then(() => {
    const container = document.createElement('div');
    document.querySelector('[data-cy-root]')?.append(container);
    render(templateOf(options), container);
    const root = container.querySelector('gui-app') as GuiAppElement;

    const app: MountedApp = {
      root: () => root,
      async show(next) {
        render(templateOf(next), container);
        await root.updateComplete;
        // The form and the widgets are elements of their own, which render after the root.
        await afterTwoFrames();
      },
      move: (parent) => parent.append(container),
      unmount() {
        render(nothing, container);
        container.remove();
      },
    };
    return app;
  });

/** What the suites of a running app need of Lit. */
export const appTestHost: AppTestHost = {
  catalog: guiCatalog,
  validator: initValidators(),
  restartsAfterMove: true,
  mount: mountApp,
};
