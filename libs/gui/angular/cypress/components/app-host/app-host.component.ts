import { Component, computed, input, type Type } from '@angular/core';
import type { AppHealth } from '@golemui/apps/runtime';
import type { FormWidget, WithWidget } from '@golemui/core';
import {
  type AppMountOptions,
  BADGE_TYPE,
  OWN_ERROR_VIEW_CLASS,
  OWN_WIDGET_ERROR_VIEW_CLASS,
  ownErrorViewContent,
  ownWidgetErrorViewText,
} from '@golemui/ui-testing/app-features';
import { GuiApp } from '../../../src/lib/components/app/app.component';

@Component({
  selector: 'gui-test-own-error-view',
  template: `@let shown = content();
    @if (shown.tag === 'p') {
      <p [class]="viewClass">{{ shown.text }}</p>
    } @else {
      <section [class]="viewClass">{{ shown.text }}</section>
    }`,
})
class OwnErrorViewComponent {
  health = input.required<AppHealth>();
  protected readonly viewClass = OWN_ERROR_VIEW_CLASS;
  protected content = computed(() => ownErrorViewContent(this.health()));
}

@Component({
  selector: 'gui-test-own-widget-error-view',
  template: `<span [class]="viewClass">{{ text() }}</span>`,
})
class OwnWidgetErrorViewComponent {
  error = input.required<Error>();
  widget = input.required<FormWidget<string>>();
  protected readonly viewClass = OWN_WIDGET_ERROR_VIEW_CLASS;
  protected text = computed(() => ownWidgetErrorViewText(this.error(), this.widget().uid));
}

type BadgeLoader = () => Promise<Type<WithWidget>>;

const loadBadgeComponent: BadgeLoader = async () =>
  (await import('../own-badge/own-badge.component')).OwnBadgeComponent;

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

/**
 * The host of a running app in the browser tests. It also draws the parent element of the root. With
 * no options it draws nothing.
 */
@Component({
  selector: 'gui-test-app-host',
  imports: [GuiApp],
  template: `@if (options(); as shown) {
    <div>
      <gui-app
        [class]="shown.attributes?.['class']"
        [style]="shown.attributes?.['style']"
        [attr.data-owner]="shown.attributes?.['data-owner']"
        [runtime]="shown.runtime"
        [customWidgetLoaders]="customWidgetLoaders()"
        [itemRenderers]="itemRenderers()"
        [dependencies]="dependencies()"
        [errorView]="shown.errorView === 'own' ? ownErrorView : undefined"
        [widgetErrorView]="shown.widgetErrorView === 'own' ? ownWidgetErrorView : undefined"
      />
    </div>
  }`,
})
export class AppHostComponent {
  options = input<AppMountOptions | undefined>();

  protected readonly ownErrorView = OwnErrorViewComponent;
  protected readonly ownWidgetErrorView = OwnWidgetErrorViewComponent;
  // Each object of options gives new maps.
  protected customWidgetLoaders = computed(() => ({
    [BADGE_TYPE]: badgeLoaderOf(this.options()?.loadBadge),
  }));
  protected itemRenderers = computed(() => (this.options(), {}));
  protected dependencies = computed(() => (this.options(), {}));
}
