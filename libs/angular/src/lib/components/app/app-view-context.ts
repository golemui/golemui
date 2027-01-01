import type { Signal } from '@angular/core';
import type { AppTexts, TextDirection } from '@golemui/apps/internals';
import type { AppRuntimeView } from '@golemui/apps/runtime';
import type { WidgetSetFormBundle } from '@golemui/core/internals';
import type { AppErrorView, WidgetErrorView } from './app-widget-set';

/**
 * What all pages and dialogs of one app component have in common. The app component provides itself
 * as this, so its parts need no import of it.
 */
export abstract class AppViewContext {
  abstract readonly runtimeView: Signal<AppRuntimeView | undefined>;
  abstract readonly texts: Signal<AppTexts>;
  /** With `undefined`, the parts outside a form have the direction of the web page. */
  abstract readonly dir: Signal<TextDirection | undefined>;
  abstract readonly form: Signal<WidgetSetFormBundle>;
  abstract readonly errorView: Signal<AppErrorView | undefined>;
  abstract readonly widgetErrorView: Signal<WidgetErrorView | undefined>;
}
