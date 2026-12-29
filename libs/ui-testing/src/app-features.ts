// ===================================================
// @golemui/ui-testing/app-features - the suites of the component that shows a running app.
//
// Each suite is a function that gets the mount of a framework, so each framework with such a
// component can run the same checks. This entry is not a part of the root entry, because the suites
// load the runtime of an app, and the other suites do not need it.
// ===================================================
export {
  BADGE_CLASS,
  BADGE_TYPE,
  OWN_ERROR_VIEW_CLASS,
  OWN_WIDGET_ERROR_VIEW_CLASS,
  ownErrorViewContent,
  ownWidgetErrorViewText,
} from './lib/app-features/app-test-host';
export type { AppMountOptions, AppTestHost, MountedApp } from './lib/app-features/app-test-host';
export { runAgentChangesTests } from './lib/app-features/agent-changes.cy';
export { runDialogsTests } from './lib/app-features/dialogs.cy';
export { runMessagesTests } from './lib/app-features/messages.cy';
export { runPageBodyTests } from './lib/app-features/page-body.cy';
export { runPageErrorTests } from './lib/app-features/page-errors.cy';
export { runRoutesTests } from './lib/app-features/routes.cy';
export { runSeveralRuntimesTests } from './lib/app-features/several-runtimes.cy';
export { runSourcesTests } from './lib/app-features/sources.cy';
