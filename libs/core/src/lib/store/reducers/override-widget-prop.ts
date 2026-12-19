import { instancesByUid } from '../../instances/instances-by-uid.js';
import { forEachInstance } from '../../instances/widget-instance.js';
import { inputPath } from '../../utils/form.js';
import type { OVERRIDE_WIDGET_PROP } from '../actions.js';
import { type State } from '../model.js';

/**
 * Stores a prop override for one widget, addressed by uid or by the path its input owns.
 *
 * The target is looked up among all the widget instances, not only the computed ones, so a hidden
 * widget can be addressed too. The props pass applies the stored value on the derive that reveals
 * it.
 */
export const overrideWidgetProp = (state: State, { payload }: OVERRIDE_WIDGET_PROP): State => {
  const uid =
    'path' in payload ? findUidByPath(state, payload.path) : findUidByUid(state, payload.uid);
  if (uid === undefined) {
    return state;
  }

  const propOverrides = state.widgetPropOverrides[uid] || {};
  return {
    ...state,
    widgetPropOverrides: {
      ...state.widgetPropOverrides,
      [uid]: { ...propOverrides, [payload.prop]: payload.value },
    },
  };
};

function findUidByUid(state: State, uid: string): string | undefined {
  if (instancesByUid(state.instances).has(uid)) {
    return uid;
  }
  console.warn(`Widget with uid "${uid}" not found`);
  return undefined;
}

/**
 * @returns The uid of the first computed instance in the order of the document whose input has
 *   the path, so a visible input comes before a hidden one. Else the uid of the first instance
 *   whose definition has the path. `undefined`, with a warning, when no instance has the path.
 */
function findUidByPath(state: State, path: string): string | undefined {
  let visibleOwner: string | undefined;
  let firstOwner: string | undefined;
  forEachInstance(state.instances.root, ({ uid, source, calculated }) => {
    if (
      visibleOwner === undefined &&
      calculated !== undefined &&
      (inputPath(calculated.current) ?? inputPath(calculated.source)) === path
    ) {
      visibleOwner = uid;
    }
    if (firstOwner === undefined && inputPath(source) === path) {
      firstOwner = uid;
    }
  });
  const uid = visibleOwner ?? firstOwner;
  if (uid === undefined) {
    console.warn(`Input with path "${path}" not found`);
  }
  return uid;
}
