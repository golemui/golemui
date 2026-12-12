// The uid rule of a form. This module imports nothing, so a tool that checks form definitions can
// use the same rule without loading the form decoders.

/** The position uid of the root layout that holds the widgets of a form. */
export const ROOT_POSITION_UID = '#0';

/**
 * The position uid of a child of a layout.
 *
 * @param parentPositionUid - The position uid of the layout.
 * @param childIndex - The index of the child in the `children` of the layout.
 * @returns The position uid of the child, for example `#0.2` for the third widget of the form.
 */
export function childPositionUid(parentPositionUid: string, childIndex: number): string {
  return `${parentPositionUid}.${childIndex}`;
}

/**
 * The position uid of the template of a repeater.
 *
 * @param repeaterPositionUid - The position uid of the repeater.
 * @returns The position uid of the template, for example `#0.1.t`.
 */
export function templatePositionUid(repeaterPositionUid: string): string {
  return `${repeaterPositionUid}.t`;
}

/**
 * The uid of an input without a uid. It does not depend on the position, so two inputs with the
 * same `path` and `type` get the same uid.
 *
 * @param path - The `path` of the input.
 * @param type - The `type` of the input.
 * @returns The uid, for example `email-textinput`.
 */
export function derivedInputUid(path: string, type: string): string {
  return `${path}-${type}`;
}

// The own names of `Object.prototype`. The form keeps the state of a widget in plain objects keyed
// by its uid, so a read of such a key finds the member, and a write of `__proto__` changes the
// prototype of the object.
const OBJECT_MEMBER_NAMES: ReadonlySet<string> = new Set([
  'constructor',
  'hasOwnProperty',
  'isPrototypeOf',
  'propertyIsEnumerable',
  'toLocaleString',
  'toString',
  'valueOf',
  '__proto__',
  '__defineGetter__',
  '__defineSetter__',
  '__lookupGetter__',
  '__lookupSetter__',
]);

// The form adds `[<row index>]` to the uid of each widget of a repeater row, and the layouts of the
// widget set read their row indexes from the end of their uid.
const INDEX_AT_END = /\[\d+\]$/;

/**
 * Checks a uid that a form author wrote. A uid cannot be the name of a member of every JavaScript
 * object, such as `toString`, and it cannot end with an index in brackets, such as `[0]`.
 *
 * @param uid - The written uid. An empty text is no uid, so it breaks no rule.
 * @returns The message of the rule that the uid breaks, or `undefined` when it breaks none.
 *
 * @example
 * writtenUidIssue('phone');    // undefined
 * writtenUidIssue('toString'); // 'Uid "toString" is a name that every JavaScript object has. ...'
 * writtenUidIssue('phone[0]'); // 'Uid "phone[0]" ends with an index in brackets. ...'
 */
export function writtenUidIssue(uid: string): string | undefined {
  if (OBJECT_MEMBER_NAMES.has(uid)) {
    const names = [...OBJECT_MEMBER_NAMES];
    return `Uid "${uid}" is a name that every JavaScript object has. A uid cannot be ${names.slice(0, -1).join(', ')} or ${names[names.length - 1]}.`;
  }
  if (INDEX_AT_END.test(uid)) {
    return `Uid "${uid}" ends with an index in brackets. The form adds the row indexes to the uids of the widgets of a repeater row, so a written uid cannot end with one.`;
  }
  return undefined;
}

/**
 * Where the uid of a widget comes from. `formRoot` is the root layout that the form creates
 * around the `form` array of a JSON definition.
 */
export type WidgetUidOrigin = 'written' | 'derived' | 'position' | 'formRoot';

/** The uid that the form gives one widget of a JSON form definition. */
export type WidgetUidEntry = {
  uid: string;
  /**
   * 0 outside repeater templates, 1 in the template of a repeater of depth 0, 2 in the template
   * of a repeater of depth 1, and so on. In the state of the form, a widget has the key `uid` at
   * depth 0, `uid[row]` at depth 1, `uid[row][row]` at depth 2, and so on.
   */
  repeaterDepth: number;
  /** The JSON Pointer of the widget, for example `/form/0/props/template/children/1`. */
  pointer: string;
  origin: WidgetUidOrigin;
};

/**
 * Registers definition uids in document order. A row instance appends one array index for
 * each enclosing repeater. Two distinct base uids therefore overlap only when the longer
 * already ends in some of the indexes the shorter one would append.
 */
export function createUidCollisionChecker<T>() {
  const entries: { widget: T; uid: string; depth: number }[] = [];
  const literalOwners = new Map<string, number>();
  // By repeater depth: the first owner of each definition uid. One map for each depth means
  // that a definition load builds no key text for each widget.
  const ownersByDepth: Map<string, number>[] = [];
  // By repeater depth: each uid that remains when row indexes are removed from a longer uid.
  const shortenedOwnersByDepth: Map<string, number>[] = [];
  return (uid: string, depth: number, widget: T): { first: T; uid: string } | undefined => {
    const position = entries.length;
    entries.push({ uid, depth, widget });
    let first = literalOwners.get(uid);
    if (first === undefined) {
      first = position;
      literalOwners.set(uid, position);
    }
    first = Math.min(first, shortenedOwnersByDepth[depth]?.get(uid) ?? position);
    rememberFirstOwner(ownersByDepth, depth, uid, position);
    let base = uid;
    let indexes = depth;
    // Most uids do not end in "]", and this test costs less than the regular expression.
    while (base.endsWith(']')) {
      // Row indexes are canonical array indexes, from 0 through 2^32 - 2.
      const suffix = /\[(0|[1-9]\d{0,9})\]$/.exec(base);
      if (suffix === null || Number(suffix[1]) >= 0xffffffff) {
        break;
      }
      base = base.slice(0, suffix.index);
      indexes++;
      first = Math.min(first, ownersByDepth[indexes]?.get(base) ?? position);
      rememberFirstOwner(shortenedOwnersByDepth, indexes, base, position);
    }
    if (first === position) {
      return undefined;
    }
    const previous = entries[first];
    const longer = previous.uid.length > uid.length ? previous : entries[position];
    return {
      first: previous.widget,
      uid: previous.uid === uid ? uid : longer.uid + '[0]'.repeat(longer.depth),
    };
  };
}

/** Keeps the earliest position of `uid` in the map of `depth`. */
function rememberFirstOwner(
  ownersByDepth: Map<string, number>[],
  depth: number,
  uid: string,
  position: number,
): void {
  let owners = ownersByDepth[depth];
  if (owners === undefined) {
    owners = new Map();
    ownersByDepth[depth] = owners;
  }
  if (!owners.has(uid)) {
    owners.set(uid, position);
  }
}

/**
 * Lists the uid that the form gives each widget of a JSON form definition: the written `uid`,
 * else {@link derivedInputUid} for an input, else the position uid. It skips a chunk reference,
 * because its widgets are not in the definition, and `props["template.<state>"]`, because the
 * form gives its widgets no uid. It also skips a widget that the form cannot decode: a `uid` that
 * is not a string, or an input without a written uid whose `path` or `type` is not a string.
 *
 * @param formDefinition - A JSON form definition, `{ form: [...] }`.
 * @returns One entry for each widget, in the order of the definition, the root layout first.
 *
 * @example
 * collectWidgetUids({ form: [{ kind: 'input', type: 'textinput', path: 'email' }] });
 * // [
 * //   { uid: '#0', repeaterDepth: 0, pointer: '/form', origin: 'formRoot' },
 * //   { uid: 'email-textinput', repeaterDepth: 0, pointer: '/form/0', origin: 'derived' },
 * // ]
 */
export function collectWidgetUids(formDefinition: unknown): WidgetUidEntry[] {
  const entries: WidgetUidEntry[] = [];
  const form = isJsonObject(formDefinition) ? formDefinition['form'] : undefined;
  if (!Array.isArray(form)) {
    return entries;
  }
  entries.push({ uid: ROOT_POSITION_UID, repeaterDepth: 0, pointer: '/form', origin: 'formRoot' });
  form.forEach((widget, index) => {
    collectFromWidget(
      widget,
      `/form/${index}`,
      childPositionUid(ROOT_POSITION_UID, index),
      0,
      entries,
    );
  });
  return entries;
}

function collectFromWidget(
  widget: unknown,
  pointer: string,
  positionUid: string,
  repeaterDepth: number,
  entries: WidgetUidEntry[],
): void {
  if (!isJsonObject(widget) || '$ref' in widget) {
    return;
  }
  const uidAndOrigin = uidOf(widget, positionUid);
  if (uidAndOrigin !== undefined) {
    entries.push({ ...uidAndOrigin, repeaterDepth, pointer });
  }

  const children = widget['children'];
  if (widget['kind'] === 'layout' && Array.isArray(children)) {
    children.forEach((child, index) => {
      collectFromWidget(
        child,
        `${pointer}/children/${index}`,
        childPositionUid(positionUid, index),
        repeaterDepth,
        entries,
      );
    });
  }

  const props = widget['props'];
  if (widget['kind'] === 'input' && widget['type'] === 'repeater' && isJsonObject(props)) {
    collectFromWidget(
      props['template'],
      `${pointer}/props/template`,
      templatePositionUid(positionUid),
      repeaterDepth + 1,
      entries,
    );
  }
}

function uidOf(
  widget: Record<string, unknown>,
  positionUid: string,
): Pick<WidgetUidEntry, 'uid' | 'origin'> | undefined {
  const { uid, kind, path, type } = widget;
  if (typeof uid === 'string' && uid !== '') {
    return { uid, origin: 'written' };
  }
  if (uid !== undefined && uid !== '') {
    return undefined;
  }
  if (kind !== 'input') {
    return { uid: positionUid, origin: 'position' };
  }
  if (typeof path === 'string' && typeof type === 'string') {
    return { uid: derivedInputUid(path, type), origin: 'derived' };
  }
  return undefined;
}

// Not the `isPlainObject` of `./object`, because this module imports nothing. A JSON value needs
// no prototype check.
function isJsonObject(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}
