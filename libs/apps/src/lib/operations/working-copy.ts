import type { PlainObject } from '../decode/describe-value.js';
import { hasKey } from '../decode/describe-value.js';
import type { BatchWork, Container } from './walk-value.js';
import {
  copyOfValue,
  countPlaces,
  isContainer,
  newBatchWork,
  positionOfPart,
  setValue,
  shallowCopyOf,
  valueOfPart,
} from './walk-value.js';

/** The index of an operation in its batch. */
type OperationIndex = number;

/** The writer of a place that no operation wrote, although one wrote the value around the place. */
const NO_OPERATION = 'none';

/** So many earlier removals of a key cost as much time as one place. */
const REMOVALS_OF_ONE_PLACE = 16;

/** Which operations wrote a list. */
type WritersOfList = {
  /** The last operation that added or removed an item. */
  ofList: OperationIndex | undefined;
  /** The operation that wrote each item. It has one entry for each item of the list. */
  ofItems: (OperationIndex | undefined)[];
};

/**
 * Where an object or a list comes from. It belongs to the value and not to its place, so it stays
 * right when an operation moves the value.
 */
type OriginOfValue = {
  /**
   * The operation that an issue inside the value names. `undefined` when it is the one that wrote
   * the place of the value.
   */
  writer: OperationIndex | typeof NO_OPERATION | undefined;
  /** `false` for an old page, an old body and the values inside them, and for their copies. */
  isNew: boolean;
};

/**
 * The document that a batch changes, with everything that the batch knows about it. The document of
 * the caller never changes: the first write into an object or a list copies that one container and
 * the ones around it. So each part that no operation wrote stays the same object.
 *
 * The maps and the set hold the objects and not their paths. After a `move`, the path of an own
 * container can hold an object of the caller.
 */
export type WorkingCopy = {
  /** It holds the document under a key, so that the document has a parent as each other value. */
  readonly root: { document: unknown };
  readonly work: BatchWork;
  /** The operation that runs now. */
  operation: OperationIndex;
  /** The objects and lists that a write changes in place. It first copies each other one. */
  readonly ownContainers: Set<Container>;
  /** For each own object, the operation that wrote or removed a key. */
  readonly writersOfKeys: Map<PlainObject, Map<string, OperationIndex>>;
  readonly writersOfLists: Map<unknown[], WritersOfList>;
  /** For each own object, the number of the removals of a key. */
  readonly removalsOfKeys: Map<PlainObject, Map<string, number>>;
  /** For each object and list that an operation put, moved, copied or kept as one value. */
  readonly origins: Map<Container, OriginOfValue>;
};

/** The container that holds a place, and the last part of the path. */
type PlaceInContainer = { container: Container; key: string };

/**
 * Starts the working copy of one batch.
 *
 * @param document - The document of the caller, in any form.
 * @returns A working copy that shares everything with the document.
 */
export function newWorkingCopy(document: unknown): WorkingCopy {
  const root = { document };
  return {
    root,
    work: newBatchWork(),
    operation: 0,
    ownContainers: new Set([root]),
    writersOfKeys: new Map(),
    writersOfLists: new Map(),
    removalsOfKeys: new Map(),
    origins: new Map(),
  };
}

/** Gives the container at a key, as one that the batch can write into. */
function ownContainerOf(copy: WorkingCopy, parent: Container, key: string): Container {
  const container = valueOfPart(parent, key) as Container;
  if (copy.ownContainers.has(container)) {
    return container;
  }
  // The count leaves this copy out. JSON holds each container at one place, so a batch copies it
  // one time at most.
  const ownContainer = shallowCopyOf(container);
  setValue(parent, key, ownContainer);
  copy.ownContainers.add(ownContainer);
  const origin = copy.origins.get(container);
  if (origin !== undefined) {
    copy.origins.set(ownContainer, origin);
  }
  return ownContainer;
}

/** Finds the place that a path names. Every container above the place exists already. */
function ownPlaceOf(copy: WorkingCopy, parts: readonly string[]): PlaceInContainer {
  let container: Container = copy.root;
  let key = 'document';
  for (const part of parts) {
    container = ownContainerOf(copy, container, key);
    key = part;
  }
  return { container, key };
}

function writersOfListOf(copy: WorkingCopy, list: unknown[]): WritersOfList {
  let writers = copy.writersOfLists.get(list);
  if (writers === undefined) {
    writers = { ofList: undefined, ofItems: new Array(list.length).fill(undefined) };
    copy.writersOfLists.set(list, writers);
  }
  return writers;
}

/** Notes the present operation as the writer of a key or of an item. */
function noteWriter(copy: WorkingCopy, { container, key }: PlaceInContainer): void {
  if (Array.isArray(container)) {
    writersOfListOf(copy, container).ofItems[Number(key)] = copy.operation;
    return;
  }
  const writers = copy.writersOfKeys.get(container);
  if (writers === undefined) {
    copy.writersOfKeys.set(container, new Map([[key, copy.operation]]));
  } else {
    writers.set(key, copy.operation);
  }
}

/**
 * Notes that the present operation adds a value. An issue inside the value then names this
 * operation, also after a `move` of the value.
 *
 * @param copy - The working copy.
 * @param value - A value that only the batch holds, so the batch can write into it.
 */
export function noteBroughtValue(copy: WorkingCopy, value: unknown): void {
  if (isContainer(value)) {
    copy.ownContainers.add(value);
    copy.origins.set(value, { writer: copy.operation, isNew: true });
  }
}

function writerOfPart(
  copy: WorkingCopy,
  container: Container,
  part: string,
): OperationIndex | undefined {
  if (!Array.isArray(container)) {
    return copy.writersOfKeys.get(container)?.get(part);
  }
  const position = positionOfPart(part);
  return position === undefined ? undefined : copy.writersOfLists.get(container)?.ofItems[position];
}

/**
 * Says if a path names a part of the document that has widgets: every page, one page, its body, or
 * a place in the body. The same holds for the dialogs.
 */
function hasWidgets([collection, , keyOfSurface]: readonly string[]): boolean {
  const isInSurfaces = collection === 'pages' || collection === 'dialogs';
  return isInSurfaces && (keyOfSurface === undefined || keyOfSurface === 'body');
}

/** Finds the value of a path, and where it comes from: from itself or from a value around it. */
function originOfPart(
  copy: WorkingCopy,
  parts: readonly string[],
): { value: unknown; origin: OriginOfValue } {
  let value = copy.root.document;
  // An old list of `app` can come into a body. Its items were no widgets before, so they are new.
  let origin: OriginOfValue = { writer: undefined, isNew: !hasWidgets(parts) };
  for (const part of parts) {
    const container = value as Container;
    if (writerOfPart(copy, container, part) !== undefined) {
      // A later operation wrote this value, so the larger one did not have it.
      origin = { ...origin, writer: undefined };
    }
    value = valueOfPart(container, part);
    const ownOrigin = isContainer(value) ? copy.origins.get(value) : undefined;
    if (ownOrigin !== undefined) {
      origin = { writer: ownOrigin.writer ?? origin.writer, isNew: ownOrigin.isNew };
    }
  }
  return { value, origin };
}

/**
 * Notes where a value comes from that a `move` takes out of a larger one. An issue inside the value
 * then still names the operation that added the larger value.
 *
 * @param copy - The working copy, before the `move` changes it.
 * @param parts - The path of the value. The value exists.
 */
export function noteBringerOfPart(copy: WorkingCopy, parts: readonly string[]): void {
  const { value, origin } = originOfPart(copy, parts);
  if (isContainer(value)) {
    copy.origins.set(value, origin);
  }
}

/**
 * Notes where a value comes from that stays when an operation replaces the widget around it. An old
 * issue inside the value then does not name this operation.
 *
 * @param copy - The working copy, before the operation replaces the widget.
 * @param parts - The path of the value.
 */
export function noteKeptPart(copy: WorkingCopy, parts: readonly string[]): void {
  const { value, origin } = originOfPart(copy, parts);
  if (isContainer(value)) {
    copy.origins.set(value, { ...origin, writer: origin.writer ?? NO_OPERATION });
  }
}

/**
 * Notes where a value comes from that moves together with the widget around it. An issue inside an
 * old value then names this operation, because the new place can be the cause. An issue inside a
 * value of the batch still names the operation that brought it.
 *
 * @param copy - The working copy, before the operation moves the widget.
 * @param parts - The path of the value.
 */
export function noteMovedPart(copy: WorkingCopy, parts: readonly string[]): void {
  const { value, origin } = originOfPart(copy, parts);
  if (isContainer(value)) {
    copy.origins.set(value, { ...origin, writer: origin.isNew ? origin.writer : copy.operation });
  }
}

/**
 * Copies the value at a path for a `copy`. An issue inside the copy names the present operation. A
 * widget of the old document stays an old widget in the copy.
 *
 * @param copy - The working copy.
 * @param parts - The path of the value. The value exists.
 * @returns A value that shares no object and no list with the original.
 * @throws An `OperationFault` for a value above a limit.
 */
export function copyOfPart(copy: WorkingCopy, parts: readonly string[]): unknown {
  const { value, origin } = originOfPart(copy, parts);
  const newValue = copyOfValue(copy.work, value, (container, itsCopy) => {
    const originInside = copy.origins.get(container);
    if (originInside !== undefined) {
      copy.origins.set(itsCopy, { writer: undefined, isNew: originInside.isNew });
    }
  });
  if (isContainer(newValue)) {
    copy.ownContainers.add(newValue);
    copy.origins.set(newValue, { writer: copy.operation, isNew: origin.isNew });
  }
  return newValue;
}

/**
 * Says if the batch has a value, or if it comes from the old document.
 *
 * @param copy - The working copy.
 * @param value - A value of the new document.
 * @param isNewAround - The answer for the value around it.
 * @returns `true` for a value of the batch, also after a `move` and after a `copy` of it. It is
 * `true` too for an old value that an operation took from a place that has no widgets.
 */
export function isNewValue(copy: WorkingCopy, value: unknown, isNewAround: boolean): boolean {
  return (isContainer(value) ? copy.origins.get(value)?.isNew : undefined) ?? isNewAround;
}

/**
 * Counts a new key that has the form of a position, such as `17`. V8 stores these keys of an object
 * in a list, and one new key can make it build this list again with every key.
 */
function countNewPosition(copy: WorkingCopy, { container, key }: PlaceInContainer): void {
  if (Array.isArray(container) || positionOfPart(key) === undefined || hasKey(container, key)) {
    return;
  }
  countPlaces(copy.work, Object.keys(container).length);
}

/**
 * Writes a key of an object, or replaces an item of a list.
 *
 * @param copy - The working copy.
 * @param parts - The path. Its parent exists.
 * @param value - The new value.
 * @throws An `OperationFault` for a batch above its limit.
 */
export function writeValue(copy: WorkingCopy, parts: readonly string[], value: unknown): void {
  const place = ownPlaceOf(copy, parts);
  countNewPosition(copy, place);
  setValue(place.container, place.key, value);
  noteWriter(copy, place);
}

/**
 * Puts an item into a list. The items from the position on move one position up, and so do the
 * notes about them.
 *
 * @param copy - The working copy.
 * @param listParts - The path of the list.
 * @param position - A position from 0 to the length of the list.
 * @param value - The new item.
 * @throws An `OperationFault` for a batch above its limit.
 */
export function insertItem(
  copy: WorkingCopy,
  listParts: readonly string[],
  position: number,
  value: unknown,
): void {
  const place = ownPlaceOf(copy, listParts);
  const list = ownContainerOf(copy, place.container, place.key) as unknown[];
  countPlaces(copy.work, list.length - position);
  const writers = writersOfListOf(copy, list);
  writers.ofList = copy.operation;
  writers.ofItems.splice(position, 0, copy.operation);
  list.splice(position, 0, value);
}

/**
 * Counts the removal of a key. V8 leaves a mark in a large object for each removed key, and it reads
 * all marks of a key at the next access to this key. So each removal of one key costs more time
 * than the removal before it.
 */
function countRemovalOfKey(copy: WorkingCopy, object: PlainObject, key: string): void {
  const removals = copy.removalsOfKeys.get(object) ?? new Map<string, number>();
  const earlierRemovals = removals.get(key) ?? 0;
  countPlaces(copy.work, Math.floor(earlierRemovals / REMOVALS_OF_ONE_PLACE));
  removals.set(key, earlierRemovals + 1);
  copy.removalsOfKeys.set(object, removals);
}

/**
 * Removes a key of an object, or an item of a list. The items after it move one position down.
 *
 * @param copy - The working copy.
 * @param parts - The path of a value that exists.
 * @throws An `OperationFault` for a batch above its limit.
 */
export function removeValue(copy: WorkingCopy, parts: readonly string[]): void {
  const place = ownPlaceOf(copy, parts);
  const { container, key } = place;
  if (!Array.isArray(container)) {
    countRemovalOfKey(copy, container, key);
    delete container[key];
    // An issue about the missing key names this operation.
    noteWriter(copy, place);
    return;
  }
  const position = Number(key);
  countPlaces(copy.work, container.length - position - 1);
  const writers = writersOfListOf(copy, container);
  writers.ofList = copy.operation;
  writers.ofItems.splice(position, 1);
  container.splice(position, 1);
}

/**
 * Finds the operation that wrote a place of the new document: the last one that wrote the place
 * itself, or else the closest value around it. Inside a value that an operation added and a later
 * one moved, it is the operation that added the value.
 *
 * @param copy - The working copy after the last operation.
 * @param parts - The path of the place. Its last part can name a key that is missing.
 * @returns `undefined` when no operation wrote the place.
 */
export function writerOfPlace(
  copy: WorkingCopy,
  parts: readonly string[],
): OperationIndex | undefined {
  let value = copy.root.document;
  let writer: OperationIndex | undefined;
  // An old part that an operation kept is inside a new widget, which did not write the part.
  let writerOfOldContent: OperationIndex | undefined;
  let isInNewValue = false;
  for (const [index, part] of parts.entries()) {
    if (!isContainer(value)) {
      break;
    }
    const writerOfThisPart = writerOfPart(copy, value, part);
    // The operation that brought a layout and kept the list of its children.
    const writerOfContainer = copy.origins.get(value)?.writer;
    const bringerOfContainer = writerOfContainer === NO_OPERATION ? undefined : writerOfContainer;
    const writerAround = writer;
    writer = writerOfThisPart ?? writer;
    value = valueOfPart(value, part);
    if (!isContainer(value)) {
      continue;
    }
    if (index < parts.length - 1) {
      const origin = copy.origins.get(value);
      if (origin?.writer === NO_OPERATION) {
        writer = writerOfOldContent;
        isInNewValue = false;
        continue;
      }
      if (origin?.isNew === true && !isInNewValue) {
        writerOfOldContent = writerAround;
      }
      isInNewValue = origin?.isNew ?? isInNewValue;
      writer = origin?.writer ?? writer;
    } else if (Array.isArray(value)) {
      // An issue about the list itself, such as a wrong number of items.
      const writerOfItems = copy.writersOfLists.get(value)?.ofList;
      if (writerOfItems !== undefined) {
        writer = Math.max(writerOfItems, writerOfThisPart ?? 0, bringerOfContainer ?? 0);
      }
    }
  }
  return writer;
}
