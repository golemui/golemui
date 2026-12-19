import { type Uid } from '../shared.js';
import {
  forEachInstance,
  type WidgetInstance,
  type WidgetInstanceTree,
} from './widget-instance.js';

// The root is a new object exactly when an instance of its tree changed, so a map of a root is
// never out of date. The garbage collector frees the map together with its root.
const instancesByRoot = new WeakMap<WidgetInstance, ReadonlyMap<Uid, WidgetInstance>>();

const NO_INSTANCES: ReadonlyMap<Uid, WidgetInstance> = new Map();

/**
 * Gives every instance of a tree by its uid, the hidden ones too. The first call for a tree
 * visits it one time. Every later call for the same tree gives the same map.
 *
 * @param tree - The widget instances.
 * @returns A map from the uid to the instance. When two instances have one uid, the map has the
 *   last one in the order of the document. A tree without a root gives an empty map.
 *
 * @example
 * ```ts
 * const instances = instancesByUid(state.instances);
 * // instances.get('name[1]')?.path is 'users.1.name'
 * ```
 */
export function instancesByUid(tree: WidgetInstanceTree): ReadonlyMap<Uid, WidgetInstance> {
  const { root } = tree;
  if (root === undefined) {
    return NO_INSTANCES;
  }
  const known = instancesByRoot.get(root);
  if (known !== undefined) {
    return known;
  }
  const instances = new Map<Uid, WidgetInstance>();
  forEachInstance(root, (instance) => {
    instances.set(instance.uid, instance);
  });
  instancesByRoot.set(root, instances);
  return instances;
}
