import type { Json } from './operations.spec.utils.js';

/** What a plain comparison knows about one widget. */
type PlainWidget = {
  uid: string | undefined;
  /** The identity of the closest widget around it that has a name, or the empty text. */
  named: string;
  parent: string;
  /** The widget as a text, without the widgets inside it. */
  text: string;
};

/** The widgets of a body by their identity, and the identities of the widgets inside each one. */
type PlainBody = { widgets: Map<string, PlainWidget>; inside: Map<string, string[]> };

const ENTRY_KEYS = ['app', 'sources', 'handlers', 'pages', 'dialogs'];

/**
 * Finds the longest list of numbers that grows by a trial of every part of the numbers.
 *
 * @param numbers - Different numbers.
 * @param isPossible - Says if a list can be the result.
 * @returns The list. Of several ones, it has the smaller number at the first difference.
 */
export function growingListByTrial(
  numbers: number[],
  isPossible: (list: number[]) => boolean = () => true,
): number[] {
  let best: number[] = [];
  for (let mask = 0; mask < 2 ** numbers.length; mask += 1) {
    const list = numbers.filter((_number, index) => (mask & (1 << index)) !== 0);
    const grows = list.every((number, index) => index === 0 || number > list[index - 1]);
    const firstDifference = list.findIndex((number, index) => number !== best[index]);
    const isSmaller = list.length === best.length && list[firstDifference] < best[firstDifference];
    if (grows && (list.length > best.length || isSmaller) && isPossible(list)) {
      best = list;
    }
  }
  return best;
}

/**
 * Reads a body. A widget with no name has the identity of its parent and its position among the
 * widgets with no name.
 */
function plainBodyOf(body: Json[]): PlainBody {
  const widgets = new Map<string, PlainWidget>();
  const inside = new Map<string, string[]>([['', []]]);
  const read = (widget: Json, parent: string, named: string): void => {
    const siblings = inside.get(parent) as string[];
    const uid = widget.uid ?? (widget.kind === 'input' ? widget.path : undefined);
    const unnamedCount = siblings.filter((sibling) => widgets.get(sibling)?.uid === undefined);
    const id = uid === undefined ? `${parent}/#${unnamedCount.length}` : `${uid}`;
    siblings.push(id);
    inside.set(id, []);
    const { template } = widget.props ?? {};
    const text = JSON.stringify(widget, (key, value) =>
      (key === 'children' && value === widget.children) ||
      (key === 'template' && value === template)
        ? 'widgets'
        : value,
    );
    widgets.set(id, { uid, named: uid ?? named, parent, text });
    const isRepeater = widget.type === 'repeater' && template !== undefined;
    for (const child of widget.children ?? (isRepeater ? [template] : [])) {
      read(child, id, uid ?? named);
    }
  };
  body.forEach((widget) => read(widget, '', ''));
  return { widgets, inside };
}

function plainChangesOfBody(path: string, surface: Json, before: Json[], after: Json[]): Json[] {
  const [old, present] = [plainBodyOf(before), plainBodyOf(after)];
  const changed = new Set<string>();
  const moved = new Set<string>();
  for (const [id, widget] of present.widgets) {
    if (old.widgets.has(id) && old.widgets.get(id)?.text !== widget.text) {
      changed.add(widget.named);
    }
  }
  for (const [parent, children] of present.inside) {
    const oldChildren = old.inside.get(parent) ?? [];
    const isNamed = (id: string) => (present.widgets.get(id) ?? old.widgets.get(id))?.uid;
    const positions = children
      .filter((id) => isNamed(id) !== undefined && oldChildren.includes(id))
      .map((id) => oldChildren.indexOf(id));
    const idsOf = (list: number[]) => list.map((position) => oldChildren[position]);
    /** The names of the widgets that did not move, with a dash for each widget with no name. */
    const rowOf = (ids: string[], kept: string[]) =>
      ids
        .filter((id) => isNamed(id) === undefined || kept.includes(id))
        .map((id) => isNamed(id) ?? '-')
        .join(' ');
    const hasSameUnnamed = rowOf(children, []) === rowOf(oldChildren, []);
    const unmoved = idsOf(
      growingListByTrial(positions, (list) => {
        const kept = idsOf(list);
        return !hasSameUnnamed || rowOf(children, kept) === rowOf(oldChildren, kept);
      }),
    );
    for (const id of children) {
      if (isNamed(id) !== undefined && old.widgets.has(id) && !unmoved.includes(id)) {
        moved.add(id);
      }
    }
    const isOldParent = parent === '' || old.widgets.has(parent);
    if (isOldParent && !hasSameUnnamed) {
      changed.add(present.widgets.get(parent)?.named ?? '');
    }
  }
  const changes: Json[] = changed.has('') ? [{ path, change: 'changed' }] : [];
  for (const { uid } of present.widgets.values()) {
    if (uid !== undefined) {
      const isOld = old.widgets.has(uid);
      const change = changed.has(uid) ? 'changed' : moved.has(uid) ? 'moved' : undefined;
      if (!isOld || change !== undefined) {
        changes.push({ ...surface, uid, change: isOld ? change : 'added' });
      }
    }
  }
  for (const { uid } of old.widgets.values()) {
    if (uid !== undefined && !present.widgets.has(uid)) {
      changes.push({ ...surface, uid, change: 'removed' });
    }
  }
  return changes;
}

/** The keys of the new object, and then the ones that only the old object has. */
const keysOfBoth = (before: Json, after: Json): string[] => [
  ...new Set([...Object.keys(after ?? {}), ...Object.keys(before ?? {})]),
];

function plainChangeOfOrder(path: string, before: Json, after: Json): Json[] {
  const oldKeys = Object.keys(before ?? {}).filter((key) => Object.hasOwn(after ?? {}, key));
  const newKeys = Object.keys(after ?? {}).filter((key) => Object.hasOwn(before ?? {}, key));
  return oldKeys.join('\n') === newKeys.join('\n') ? [] : [{ path, change: 'changed' }];
}

function plainChangeOfValue(path: string, before: Json, after: Json): Json[] {
  if (JSON.stringify(before) === JSON.stringify(after)) {
    return [];
  }
  const change = before === undefined ? 'added' : after === undefined ? 'removed' : 'changed';
  return [{ path, change }];
}

function plainChangesOfSurface(collection: string, id: string, before: Json, after: Json): Json[] {
  const path = `/${collection}/${id}`;
  const surface = { [collection.slice(0, -1)]: `${collection}.${id}` };
  const bodyChanges = plainChangesOfBody(
    `${path}/body`,
    surface,
    before?.body ?? [],
    after?.body ?? [],
  );
  if (before === undefined || after === undefined) {
    const namedChanges = bodyChanges.filter(({ uid }) => uid !== undefined);
    return [...plainChangeOfValue(path, before, after), ...namedChanges];
  }
  return [
    ...plainChangeOfOrder(path, before, after),
    ...keysOfBoth(before, after)
      .filter((key) => key !== 'body')
      .flatMap((key) => plainChangeOfValue(`${path}/${key}`, before[key], after[key])),
    ...bodyChanges,
  ];
}

/**
 * Compares two documents in the most simple way: as texts, and with a trial of every list that
 * grows. The keys of the documents need no escape in a path.
 *
 * @param before - A document that the validator accepts.
 * @param after - Another one. No collection of it is new, gone or empty.
 * @returns The list of changes that `applyOperations` must give.
 */
export function plainChangesOf(before: Json, after: Json): Json[] {
  return [
    ...plainChangeOfOrder('', before, after),
    ...keysOfBoth(before, after).flatMap((key) => {
      if (!ENTRY_KEYS.includes(key)) {
        return plainChangeOfValue(`/${key}`, before[key], after[key]);
      }
      const [oldEntries, newEntries] = [before[key] ?? {}, after[key] ?? {}];
      return [
        ...plainChangeOfOrder(`/${key}`, oldEntries, newEntries),
        ...keysOfBoth(oldEntries, newEntries).flatMap((id) =>
          key === 'pages' || key === 'dialogs'
            ? plainChangesOfSurface(key, id, oldEntries[id], newEntries[id])
            : plainChangeOfValue(`/${key}/${id}`, oldEntries[id], newEntries[id]),
        ),
      ];
    }),
  ];
}
