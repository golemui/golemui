import { widgetOwner } from '../decode/decode-widget.js';
import { reportIssue, reportWrongValue } from '../decode/decoders.js';
import type { PlainObject } from '../decode/describe-value.js';
import { describeValue, quoteText, valueOfKey } from '../decode/describe-value.js';
import { childPointer } from '../decode/json-pointer.js';
import type { AppStates } from '../format/app-document.js';
import type { AppWidget } from '../format/app-widget.js';
import { MEMBER_NAMES, NO_MEMBER_NAME } from './member-names.js';
import type { PlacedWidget } from './page-body.js';
import type { Surface, Validation } from './validation.js';

/** The characters of a uid. A uid is also not the name of a member that every object has. */
export const NAME_PATTERN = /^[A-Za-z][A-Za-z0-9_-]*$/;

const SEGMENT_SEPARATOR = ':';
const UID_CHARACTERS = 'the characters A-Z, a-z, 0-9, "_" and "-" with a letter first';
const STATE_CHARACTERS = `names of ${UID_CHARACTERS}, joined by ":"`;
const STATE_NO_MEMBER = 'no name that is a member of every JavaScript object';

/** The place of the first widget that has a name, and where the name comes from. */
type NamedWidget = {
  pointer: string;
  /** `true` for an input with no uid, whose name is its path. */
  isPathName: boolean;
  /** `false` when another issue refuses the name. Then no hint gives it. */
  isRight: boolean;
  /** The type of the widget. A step that sets a prop of the widget needs it. */
  type: string;
};

/** The names of the widgets that the walk has seen. */
export type WidgetNames = Map<string, NamedWidget>;

/** Gives the words for what the format allows, or `undefined` for a name with no fault. */
function faultOfStateName(name: string): string | undefined {
  const segments = name.split(SEGMENT_SEPARATOR);
  if (!segments.every((segment) => NAME_PATTERN.test(segment))) {
    return STATE_CHARACTERS;
  }
  return segments.some((segment) => MEMBER_NAMES.has(segment)) ? STATE_NO_MEMBER : undefined;
}

/**
 * Says if a text can be the name of a state.
 *
 * @param name - The text.
 * @returns `true` for a name that gets no issue from {@link checkStateNames}.
 */
export function isStateName(name: string): boolean {
  return faultOfStateName(name) === undefined;
}

/**
 * Checks the name of each state: one or more segments joined by `:`, each with the characters of
 * a uid.
 *
 * @param states - The states of the page body.
 * @param validation - The state of the call.
 */
export function checkStateNames(states: AppStates | undefined, validation: Validation): void {
  const statesPointer = childPointer(validation.surface.pointer, 'states');
  for (const name of Object.keys(states ?? {})) {
    const expected = faultOfStateName(name);
    if (expected !== undefined) {
      const place = { pointer: childPointer(statesPointer, name), name: 'name of a state' };
      const got = describeValue(name);
      reportWrongValue(validation.context, 'INVALID_VALUE', place, expected, got);
    }
  }
}

/** Checks the characters of a uid. It returns `false` for a uid that got an issue. */
function checkUid(uid: string, placed: PlacedWidget, validation: Validation): boolean {
  const isMemberName = MEMBER_NAMES.has(uid);
  if (NAME_PATTERN.test(uid) && !isMemberName) {
    return true;
  }
  const owner = widgetOwner(placed.widget, placed.widget.kind);
  const place = {
    pointer: childPointer(placed.pointer, 'uid'),
    name: `value of "uid" on ${owner}`,
  };
  const expected = isMemberName ? NO_MEMBER_NAME : UID_CHARACTERS;
  reportWrongValue(validation.context, 'INVALID_VALUE', place, expected, describeValue(uid));
  return false;
}

function writtenUidOf(widget: AppWidget): string | undefined {
  // The empty text means "no uid", as in a form.
  return widget.uid === undefined || widget.uid === '' ? undefined : widget.uid;
}

/**
 * Gives the name of a widget: its uid, or the path of an input with no uid.
 *
 * @param widget - A widget. The keys can have wrong values, because nobody checked them.
 * @returns `undefined` for a widget with no name.
 */
export function nameOfWidget(widget: PlainObject): string | undefined {
  const uid = valueOfKey(widget, 'uid');
  if (uid !== undefined && uid !== '') {
    return typeof uid === 'string' ? uid : undefined;
  }
  const path = valueOfKey(widget, 'kind') === 'input' ? valueOfKey(widget, 'path') : undefined;
  return typeof path === 'string' && path !== '' ? path : undefined;
}

function duplicateMessage(
  name: string,
  isPathName: boolean,
  first: NamedWidget,
  surface: Surface,
): string {
  const start = `Duplicate name ${quoteText(name)}:`;
  const uniqueName = `A name is unique in a ${surface.kind === 'dialog' ? 'dialog' : 'page'}.`;
  // A pointer holds the id of the page as the author wrote it, also with a double quote.
  const firstPointer = JSON.stringify(first.pointer);
  if (isPathName && first.isPathName) {
    return (
      `${start} the input at ${firstPointer} has the same path, and both inputs have no uid. ` +
      `The path is the name of an input with no uid. ${uniqueName} Write a "uid" on one of them.`
    );
  }
  if (isPathName) {
    return (
      `${start} this input has no uid, so its path is its name, and the widget at ` +
      `${firstPointer} has the same text as uid. ${uniqueName} Write a "uid" on this input, ` +
      'or change that uid.'
    );
  }
  if (first.isPathName) {
    return (
      `${start} the input at ${firstPointer} has no uid, so its path is its name, and that ` +
      `path is the same text. ${uniqueName} Change this uid, or write a "uid" on that input.`
    );
  }
  return `${start} the widget at ${firstPointer} has the same uid. ${uniqueName} Change one of the two uids.`;
}

/**
 * Checks the uid of a widget, and that no widget before it has the same name. The name of a
 * widget is its uid. The name of an input with no uid is its path.
 *
 * @param placed - The widget and its place.
 * @param hasRightPath - `false` for an input whose path got an issue.
 * @param validation - The state of the call.
 * @param names - The names of the widgets before this one. The function adds a new name.
 */
export function checkNameOfWidget(
  placed: PlacedWidget,
  hasRightPath: boolean,
  validation: Validation,
  names: WidgetNames,
): void {
  const { widget, pointer } = placed;
  const uid = writtenUidOf(widget);
  const isRight = uid === undefined ? hasRightPath : checkUid(uid, placed, validation);
  const name = nameOfWidget(widget);
  if (name === undefined) {
    return;
  }
  const isPathName = uid === undefined;
  const first = names.get(name);
  if (first === undefined) {
    names.set(name, { pointer, isPathName, isRight, type: widget.type });
    return;
  }
  const namePointer = childPointer(pointer, isPathName ? 'path' : 'uid');
  const message = duplicateMessage(name, isPathName, first, validation.surface);
  reportIssue(validation.context, 'DUPLICATE_NAME', namePointer, message);
}
