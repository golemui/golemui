import { type DotPath } from '../../shared.js';
import { isReportedByWidget } from '../../utils/reported-by-widget.js';
import { type INJECT_VALIDATION_ISSUES } from '../actions.js';
import { type State } from '../model.js';

/**
 * Writes the issues of one input that the app or a widget sent.
 *
 * @param state - The state of the form.
 * @param action - The action. `issues: null` removes the issues of the path.
 * @param keepsIssueOfWidget - True ignores the action of the app while a widget reports an issue
 *   for the same path. Only the issue of the widget makes the form invalid then, so the action
 *   of the app must not replace it.
 * @returns The new state, or `state` itself for an action that is ignored.
 */
export function injectValidationIssues(
  state: State,
  action: INJECT_VALIDATION_ISSUES,
  keepsIssueOfWidget = false,
): State {
  const { path, issues, reportedByWidget } = action.payload;
  if (keepsIssueOfWidget && reportedByWidget !== true && isReportedByWidget(state, path)) {
    return state;
  }

  // Mark as touched any control that has injected validation issues
  const touched = issues?.length
    ? {
        touched: true,
        touchedControls: { ...state.touchedControls, [path]: true },
      }
    : {};

  return {
    ...state,
    ...touched,
    injectedValidations: {
      ...state.injectedValidations,
      // A copy, because the app can change its array and inject it again.
      [path]: issues ? [...issues] : issues,
    },
    widgetReportedIssuePaths: updateReportedPaths(
      state.widgetReportedIssuePaths,
      path,
      reportedByWidget === true && Boolean(issues?.length),
    ),
  };
}

/**
 * Removes the issues that the app injected. An issue that a widget reported itself stays.
 *
 * @param state - The state of the form.
 * @param path - The path of one input. Without it, the issues of every path are removed.
 * @returns The state without these issues. `state` itself when it has none.
 */
export function removeIssuesOfApp(state: State, path?: DotPath): State {
  const { injectedValidations } = state;
  const paths = path === undefined ? Object.keys(injectedValidations) : [path];
  const pathsOfApp = paths.filter(
    (candidate) =>
      Object.prototype.hasOwnProperty.call(injectedValidations, candidate) &&
      !isReportedByWidget(state, candidate),
  );
  if (pathsOfApp.length === 0) {
    return state;
  }
  const remaining = { ...injectedValidations };
  for (const pathOfApp of pathsOfApp) {
    delete remaining[pathOfApp];
  }
  return { ...state, injectedValidations: remaining };
}

function updateReportedPaths(
  reportedPaths: State['widgetReportedIssuePaths'],
  path: DotPath,
  isReported: boolean,
): State['widgetReportedIssuePaths'] {
  const wasReported = Object.prototype.hasOwnProperty.call(reportedPaths, path);
  if (wasReported === isReported) {
    return reportedPaths;
  }
  if (isReported) {
    return { ...reportedPaths, [path]: true };
  }
  const remaining = { ...reportedPaths };
  delete remaining[path];
  return remaining;
}
