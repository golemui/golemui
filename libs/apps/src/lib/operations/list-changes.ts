import { ROW_TEMPLATE_PROP } from '../decode/decode-widget.js';
import type { PlainObject } from '../decode/describe-value.js';
import { isPlainObject } from '../decode/describe-value.js';
import { childPointer } from '../decode/json-pointer.js';
import { nameOfWidget } from '../validate/check-names.js';
import type { SurfaceOfWidget } from './app-operation.js';
import { longestGrowingList } from './growing-list.js';
import { OperationFault } from './operation-fault.js';
import type { AppChange, AppPartChange, AppWidgetChange } from './operation-issue.js';
import { differenceOf, keysWithValue, newBatchWork } from './walk-value.js';
import { rowTemplateOf, walkWidgets } from './walk-widgets.js';

/**
 * The most characters of a name and of an id that the entries of the widgets repeat. Each widget of
 * a page has an entry with the id of the page, so a longer id makes a list that no host can store.
 * V8 needs much time for a `Map` with many very long names.
 */
const MOST_NAME_LENGTH = 200;

/** The two values at one place. `undefined` is no value. */
type Pair = { before: unknown; after: unknown };

/** Lists what is different between the two values at a path. */
type Comparison = (path: string, pair: Pair, changes: AppChange[]) => void;

/** One widget of a body, with what the comparison needs to know about its place. */
type WidgetNode = {
  value: unknown;
  /** `undefined` for a widget with no name or a very long one, and for a second one with a name. */
  name: string | undefined;
  /** The widget around it. The node of the body has none. */
  parent: WidgetNode | undefined;
  /** The position among the widgets of the parent. */
  position: number;
  /** The number of the widgets with no name among the ones before it in the parent. */
  unnamedBefore: number;
  /** The children of a layout, or the row template of a repeater. */
  inside: WidgetNode[];
  /** The number of the widgets with no name in `inside`. */
  unnamedCount: number;
};

/** The widgets of one body. */
type WidgetsOfBody = {
  body: WidgetNode;
  /** The widgets with a name, in the order of the document. */
  named: Map<string, WidgetNode>;
};

/** What the comparison of two bodies knows until now. */
type BodyComparison = {
  before: WidgetsOfBody;
  after: WidgetsOfBody;
  /** The old widget of each new one. */
  oldNodes: Map<WidgetNode, WidgetNode>;
  /** The new nodes whose own content is different. The node of the body has no name. */
  changedNodes: Set<WidgetNode>;
  /** The new widgets with a name that kept their parent and their place among the siblings. */
  unmovedNodes: Set<WidgetNode>;
};

/** Runs a walk. It gives `undefined` for a value that is too large or too deep for a document. */
function withinLimits<Result>(run: () => Result): Result | undefined {
  try {
    return run();
  } catch (error) {
    if (error instanceof OperationFault) {
      return undefined;
    }
    throw error;
  }
}

/** Says if two values are equal, with their keys in one order. */
function isSameValue(before: unknown, after: unknown): boolean {
  // The new document is valid, so an old value above the limits is another value.
  return (
    withinLimits(() => differenceOf(newBatchWork(), after, before, 'compared') === undefined) ===
    true
  );
}

function changeOf({ before, after }: Pair): AppPartChange['change'] {
  if (before === undefined) {
    return 'added';
  }
  return after === undefined ? 'removed' : 'changed';
}

/** Compares two values that have one entry together, such as a handler. */
const compareValues: Comparison = (path, pair, changes) => {
  if (!isSameValue(pair.before, pair.after)) {
    changes.push({ path, change: changeOf(pair) });
  }
};

/** Says if the keys that two objects have in common stand in another order. */
function hasOtherOrder(before: PlainObject, after: PlainObject): boolean {
  const newKeys = new Set(keysWithValue(after));
  const commonKeys = keysWithValue(before).filter((key) => newKeys.has(key));
  const oldKeys = new Set(commonKeys);
  let index = 0;
  for (const key of newKeys) {
    if (oldKeys.has(key)) {
      if (key !== commonKeys[index]) {
        return true;
      }
      index += 1;
    }
  }
  return false;
}

/**
 * Compares two objects key by key: the keys of the new one in their order, and then the ones that
 * only the old one has. The object itself has an entry when its keys have another order, when it is
 * an empty object that was added or removed, and when the old value is no object.
 */
function compareKeys(
  path: string,
  pair: Pair,
  changes: AppChange[],
  comparisonOf: (key: string) => Comparison,
): void {
  if (pair.before === pair.after) {
    return;
  }
  const before = isPlainObject(pair.before) ? pair.before : {};
  const after = isPlainObject(pair.after) ? pair.after : {};
  const isWrongObject = pair.before !== undefined && !isPlainObject(pair.before);
  const isAddedOrRemoved = pair.before === undefined || pair.after === undefined;
  const hasNoKey = keysWithValue(before).length + keysWithValue(after).length === 0;
  if (isWrongObject || (isAddedOrRemoved && hasNoKey) || hasOtherOrder(before, after)) {
    changes.push({ path, change: changeOf(pair) });
  }
  // A `Map` and not an object: a key such as `toString` names no member of it.
  const pairs = new Map<string, Pair>();
  for (const key of keysWithValue(after)) {
    pairs.set(key, { before: undefined, after: after[key] });
  }
  for (const key of keysWithValue(before)) {
    pairs.set(key, { before: before[key], after: pairs.get(key)?.after });
  }
  for (const [key, pairOfKey] of pairs) {
    if (pairOfKey.before !== pairOfKey.after) {
      comparisonOf(key)(childPointer(path, key), pairOfKey, changes);
    }
  }
}

/** Reads the widgets of a body. A value that is no list has none. */
function widgetsOfBody(value: unknown): WidgetsOfBody {
  const newNode = (nodeValue: unknown, name?: string, parent?: WidgetNode): WidgetNode => ({
    value: nodeValue,
    name,
    parent,
    position: parent?.inside.length ?? 0,
    unnamedBefore: parent?.unnamedCount ?? 0,
    inside: [],
    unnamedCount: 0,
  });
  const body = newNode(value);
  const named = new Map<string, WidgetNode>();
  const visit = (widget: unknown, parent: WidgetNode): WidgetNode => {
    const writtenName = isPlainObject(widget) ? nameOfWidget(widget) : undefined;
    const hasOwnEntry =
      writtenName !== undefined &&
      writtenName.length <= MOST_NAME_LENGTH &&
      !named.has(writtenName);
    const name = hasOwnEntry ? writtenName : undefined;
    const node = newNode(widget, name, parent);
    parent.inside.push(node);
    if (name === undefined) {
      parent.unnamedCount += 1;
    } else {
      named.set(name, node);
    }
    return node;
  };
  walkWidgets(newBatchWork(), Array.isArray(value) ? value : [], body, visit, []);
  return { body, named };
}

/** Says if two objects have the same keys in one order, and the same value at each key. */
function hasSameEntries(
  before: PlainObject,
  after: PlainObject,
  isSameKey: (key: string) => boolean = (key) => isSameValue(before[key], after[key]),
): boolean {
  const oldKeys = keysWithValue(before);
  const newKeys = keysWithValue(after);
  return (
    oldKeys.length === newKeys.length &&
    newKeys.every((key, index) => key === oldKeys[index] && isSameKey(key))
  );
}

/** Compares two widgets without the widgets inside them, which have their own nodes. */
function isSameWidget(before: unknown, after: unknown): boolean {
  if (before === after || !isPlainObject(before) || !isPlainObject(after)) {
    return before === after;
  }
  const haveRowTemplates =
    rowTemplateOf(before) !== undefined && rowTemplateOf(after) !== undefined;
  return hasSameEntries(before, after, (key) => {
    const [oldValue, newValue] = [before[key], after[key]];
    if (key === 'children' && Array.isArray(oldValue) && Array.isArray(newValue)) {
      return true;
    }
    if (key === 'props' && haveRowTemplates) {
      const [oldProps, newProps] = [oldValue as PlainObject, newValue as PlainObject];
      return hasSameEntries(
        oldProps,
        newProps,
        (prop) => prop === ROW_TEMPLATE_PROP || isSameValue(oldProps[prop], newProps[prop]),
      );
    }
    return isSameValue(oldValue, newValue);
  });
}

/**
 * Finds the old widget of each child of a new parent. A widget with a name is known by its name. A
 * widget with no name is known by its parent and by its position among the siblings with no name.
 */
function findOldChildren(
  parent: WidgetNode,
  oldParent: WidgetNode | undefined,
  { before, oldNodes }: BodyComparison,
): void {
  const oldUnnamed = (oldParent?.inside ?? []).filter(({ name }) => name === undefined);
  for (const child of parent.inside) {
    const oldChild =
      child.name === undefined ? oldUnnamed[child.unnamedBefore] : before.named.get(child.name);
    if (oldChild !== undefined) {
      oldNodes.set(child, oldChild);
    }
  }
}

/**
 * Finds the children with a name that kept their parent and their place among the siblings. No
 * operation moves a widget with no name, so a widget that is on another side of one moved itself.
 */
function findUnmovedChildren(
  parent: WidgetNode,
  oldParent: WidgetNode,
  { oldNodes, unmovedNodes }: BodyComparison,
): void {
  // With another number of widgets with no name, nobody knows which one is new or gone.
  const isKnownSide = parent.unnamedCount === oldParent.unnamedCount;
  const childrenByOldPosition = new Map<number, WidgetNode>();
  for (const child of parent.inside) {
    const oldChild = child.name === undefined ? undefined : oldNodes.get(child);
    const isOnOtherSide = isKnownSide && oldChild?.unnamedBefore !== child.unnamedBefore;
    if (oldChild?.parent === oldParent && !isOnOtherSide) {
      childrenByOldPosition.set(oldChild.position, child);
    }
  }
  for (const position of longestGrowingList([...childrenByOldPosition.keys()])) {
    unmovedNodes.add(childrenByOldPosition.get(position) as WidgetNode);
  }
}

/** Compares the widgets of a new parent with the old ones, at every level. */
function compareChildren(parent: WidgetNode, comparison: BodyComparison): void {
  const { oldNodes, changedNodes } = comparison;
  const oldParent = oldNodes.get(parent);
  findOldChildren(parent, oldParent, comparison);
  if (oldParent !== undefined) {
    findUnmovedChildren(parent, oldParent, comparison);
    // A widget with no name has no entry of its own, so its parent has it.
    if (parent.unnamedCount !== oldParent.unnamedCount) {
      changedNodes.add(parent);
    }
  }
  for (const child of parent.inside) {
    const oldChild = oldNodes.get(child);
    if (oldChild !== undefined && !isSameWidget(oldChild.value, child.value)) {
      changedNodes.add(child);
    }
    compareChildren(child, comparison);
  }
}

/** Gives the closest widget with a name: the node itself or one around it. It can be the body. */
function closestNamed(node: WidgetNode): WidgetNode {
  let closest = node;
  while (closest.name === undefined && closest.parent !== undefined) {
    closest = closest.parent;
  }
  return closest;
}

function compareBodies(
  path: string,
  { before, after }: Pair,
  surface: SurfaceOfWidget,
  changes: AppChange[],
): void {
  const newWidgets = widgetsOfBody(after);
  const oldWidgets = withinLimits(() => widgetsOfBody(before));
  const comparison: BodyComparison = {
    before: oldWidgets ?? widgetsOfBody(undefined),
    after: newWidgets,
    oldNodes: new Map(),
    changedNodes: new Set(),
    unmovedNodes: new Set(),
  };
  comparison.oldNodes.set(newWidgets.body, comparison.before.body);
  compareChildren(newWidgets.body, comparison);

  const { oldNodes, unmovedNodes } = comparison;
  const changedNodes = new Set([...comparison.changedNodes].map(closestNamed));
  const isWrongBody = before !== undefined && (!Array.isArray(before) || oldWidgets === undefined);
  if (isWrongBody || before === undefined || changedNodes.has(newWidgets.body)) {
    changes.push({ path, change: changeOf({ before, after }) });
  }
  const push = (uid: string, change: AppWidgetChange['change']) => {
    changes.push({ ...surface, uid, change });
  };
  for (const [name, node] of newWidgets.named) {
    if (!oldNodes.has(node)) {
      push(name, 'added');
    } else if (changedNodes.has(node)) {
      push(name, 'changed');
    } else if (!unmovedNodes.has(node)) {
      push(name, 'moved');
    }
  }
  for (const name of comparison.before.named.keys()) {
    if (!newWidgets.named.has(name)) {
      push(name, 'removed');
    }
  }
}

/** Makes the comparison of a page or of a dialog. One with a very long id has one entry. */
function comparisonOfSurface(id: string, surface: SurfaceOfWidget): Comparison {
  if (id.length > MOST_NAME_LENGTH) {
    return compareValues;
  }
  return (path, pair, changes) => {
    if (!isPlainObject(pair.before) || !isPlainObject(pair.after)) {
      changes.push({ path, change: changeOf(pair) });
      const { before, after } = pair;
      const change = after === undefined ? 'removed' : 'added';
      const surfaceValue = isPlainObject(after) ? after : before;
      const body = isPlainObject(surfaceValue) ? surfaceValue['body'] : undefined;
      for (const uid of withinLimits(() => widgetsOfBody(body))?.named.keys() ?? []) {
        changes.push({ ...surface, uid, change });
      }
      return;
    }
    let bodies: Pair | undefined;
    compareKeys(path, pair, changes, (key) =>
      key === 'body'
        ? (_path, pairOfBodies) => {
            bodies = pairOfBodies;
          }
        : compareValues,
    );
    if (bodies !== undefined) {
      compareBodies(childPointer(path, 'body'), bodies, surface, changes);
    }
  };
}

/** The keys of a document whose entries are compared one by one. */
const COMPARISONS_OF_ENTRIES: ReadonlyMap<string, (id: string) => Comparison> = new Map([
  ['app', () => compareValues],
  ['sources', () => compareValues],
  ['handlers', () => compareValues],
  ['pages', (id: string) => comparisonOfSurface(id, { page: `pages.${id}` })],
  ['dialogs', (id: string) => comparisonOfSurface(id, { dialog: `dialogs.${id}` })],
]);

/**
 * Lists what is different between two documents. It reads the documents and not the operations, so
 * a change that a later operation reverses is not in the list.
 *
 * Its time grows with the size of the parts that the documents do not share, and with the number of
 * the widgets of each changed page. An object that both documents share needs no comparison, and
 * each value of the new document is compared one time at most.
 *
 * @param before - The old document, in any form.
 * @param after - The new document, which the validator accepted.
 * @returns One entry for each different part and for each different widget with a name. The list is
 * empty only when the documents are equal, with their keys in one order.
 */
export function listChanges(before: unknown, after: unknown): AppChange[] {
  const changes: AppChange[] = [];
  compareKeys('', { before, after }, changes, (key) => {
    const comparisonOf = COMPARISONS_OF_ENTRIES.get(key);
    return comparisonOf === undefined
      ? compareValues
      : (path, pair) => compareKeys(path, pair, changes, comparisonOf);
  });
  return changes;
}
