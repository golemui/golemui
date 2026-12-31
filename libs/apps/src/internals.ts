// The entry for the packages of GolemUI that draw a running app. It is no public API: a name can
// change in each release.
//
// The code of `lib/component` is what the component of each framework shares. It uses the DOM and
// the types of the runtime. It knows no framework and no widget of a widget set.
export { createAppFormConfig } from './lib/component/app-form-config.js';
export type { AppFormProps } from './lib/component/app-form-config.js';
export { appTexts } from './lib/component/app-texts.js';
export type { AppTexts } from './lib/component/app-texts.js';
export { createAppViewSource } from './lib/component/app-view-source.js';
export type {
  AppViewSource,
  AppViewState,
  AppViewSurface,
  GuiAppRuntime,
  TextDirection,
} from './lib/component/app-view-source.js';
export { connectAppRoot } from './lib/component/connect-app-root.js';
export type { AppRootParts } from './lib/component/connect-app-root.js';
export { dialogTitleId, leaveTitleId } from './lib/component/dom-ids.js';
export { pageErrorContent, widgetErrorContent } from './lib/component/error-content.js';
export type { PageErrorContent, WidgetErrorContent } from './lib/component/error-content.js';
export { loadSurfaceWidgets } from './lib/component/load-surface-widgets.js';
export type { WidgetLoad } from './lib/component/load-surface-widgets.js';
export { numberOf } from './lib/component/number-of.js';
export { followVisibility, isHidden } from './lib/component/visibility.js';
