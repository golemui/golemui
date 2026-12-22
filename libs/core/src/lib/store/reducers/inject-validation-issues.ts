import { type DotPath } from '../../shared.js';
import { type INJECT_VALIDATION_ISSUES } from '../actions.js';
import { type State } from '../model.js';

export function injectValidationIssues(state: State, action: INJECT_VALIDATION_ISSUES): State {
  const { path, issues, reportedByWidget } = action.payload;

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
