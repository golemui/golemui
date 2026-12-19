import { forEachInstance, type WidgetInstanceTree } from '../../instances/widget-instance.js';
import { type DotPath, type Uid } from '../../shared.js';
import { type State } from '../model.js';

/**
 * Removes the entries that belong to widgets the current data no longer produces, for example
 * the widgets of a repeater row that was deleted.
 *
 * `widgetPropOverrides` is keyed by uid, the others are keyed by the input path, so a path that no
 * live input owns is dropped from them.
 *
 * @param state - The state to clean, after `instances` has been built for the current data
 * @returns The same state object when nothing was removed, otherwise a new one. Each record is
 *   also returned by reference when it did not lose an entry.
 */
export const dropRemovedWidgetEntries = (state: State): State => {
  // Only the overrides are keyed by uid, and most forms have none.
  const withUids = Object.keys(state.widgetPropOverrides).length > 0;
  const { liveUids, livePaths } = collectLiveKeys(state.instances, withUids);

  const widgetPropOverrides = keepLiveKeys(state.widgetPropOverrides, (uid) => liveUids.has(uid));
  const touchedControls = keepLiveKeys(state.touchedControls, (path) => livePaths.has(path));
  const validations = keepLiveKeys(state.validations, (path) => livePaths.has(path));
  const validatorErrors = keepLiveKeys(state.validatorErrors, (path) => livePaths.has(path));
  const injectedValidations = keepLiveKeys(state.injectedValidations, (path) =>
    livePaths.has(path),
  );
  const widgetReportedIssuePaths = keepLiveKeys(state.widgetReportedIssuePaths, (path) =>
    livePaths.has(path),
  );

  if (
    widgetPropOverrides === state.widgetPropOverrides &&
    touchedControls === state.touchedControls &&
    validations === state.validations &&
    validatorErrors === state.validatorErrors &&
    injectedValidations === state.injectedValidations &&
    widgetReportedIssuePaths === state.widgetReportedIssuePaths
  ) {
    return state;
  }

  return {
    ...state,
    widgetPropOverrides,
    touchedControls,
    validations,
    validatorErrors,
    injectedValidations,
    widgetReportedIssuePaths,
  };
};

/**
 * The uid of every widget instance and the path of every input. A visit and no map by uid,
 * because this runs inside every derive.
 *
 * @param withUids - False gives no uids, for a state without overrides.
 */
function collectLiveKeys(
  tree: WidgetInstanceTree,
  withUids: boolean,
): {
  liveUids: Set<Uid>;
  livePaths: Set<DotPath>;
} {
  const liveUids = new Set<Uid>();
  const livePaths = new Set<DotPath>();
  forEachInstance(tree.root, ({ uid, path }) => {
    if (withUids) {
      liveUids.add(uid);
    }
    if (path !== undefined) {
      livePaths.add(path);
    }
  });
  return { liveUids, livePaths };
}

function keepLiveKeys<T>(
  record: Record<string, T>,
  isLive: (key: string) => boolean,
): Record<string, T> {
  const liveKeys = Object.keys(record).filter(isLive);
  if (liveKeys.length === Object.keys(record).length) {
    return record;
  }
  const kept: Record<string, T> = {};
  for (const key of liveKeys) {
    kept[key] = record[key];
  }
  return kept;
}
