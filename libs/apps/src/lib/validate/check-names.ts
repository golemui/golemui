import { widgetOwner } from '../decode/decode-widget.js';
import { reportIssue, reportWrongValue } from '../decode/decoders.js';
import { describeValue, quoteText } from '../decode/describe-value.js';
import { childPointer } from '../decode/json-pointer.js';
import type { AppStates } from '../format/app-document.js';
import type { AppWidget } from '../format/app-widget.js';
import type { PlacedWidget } from './page-body.js';
import type { Validation } from './validation.js';

const NAME_PATTERN = /^[A-Za-z][A-Za-z0-9_-]*$/;

/**
 * The names of the members of every JavaScript object. Code that reads a widget or a state by
 * its name from a plain object finds such a member in place of "no value".
 */
const MEMBER_NAMES: ReadonlySet<string> = new Set([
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

const SEGMENT_SEPARATOR = ':';
const UID_CHARACTERS = 'letters, digits, "_" and "-" with a letter first';
const UID_NO_MEMBER = 'a name that is not a member of every JavaScript object';
const STATE_CHARACTERS = `names of ${UID_CHARACTERS}, joined by ":"`;
const STATE_NO_MEMBER = 'no name that is a member of every JavaScript object';
const UNIQUE_NAME = 'A name is unique in a page.';

/** The place of the first widget that has a name, and where the name comes from. */
type NamedWidget = {
  pointer: string;
  /** `true` for an input with no uid, whose name is its path. */
  isPathName: boolean;
};

/** The names of the widgets that the walk has seen. */
export type WidgetNames = Map<string, NamedWidget>;

/**
 * Checks the name of each state: one or more segments joined by `:`, each with the characters of
 * a uid.
 *
 * @param states - The states of the page body.
 * @param validation - The state of the call.
 */
export function checkStateNames(states: AppStates | undefined, validation: Validation): void {
  const statesPointer = childPointer('', 'states');
  for (const name of Object.keys(states ?? {})) {
    const segments = name.split(SEGMENT_SEPARATOR);
    const place = { pointer: childPointer(statesPointer, name), name: 'name of a state' };
    if (!segments.every((segment) => NAME_PATTERN.test(segment))) {
      const got = describeValue(name);
      reportWrongValue(validation.context, 'INVALID_VALUE', place, STATE_CHARACTERS, got);
    } else if (segments.some((segment) => MEMBER_NAMES.has(segment))) {
      const got = describeValue(name);
      reportWrongValue(validation.context, 'INVALID_VALUE', place, STATE_NO_MEMBER, got);
    }
  }
}

function checkUid(uid: string, placed: PlacedWidget, validation: Validation): void {
  const isMemberName = MEMBER_NAMES.has(uid);
  if (NAME_PATTERN.test(uid) && !isMemberName) {
    return;
  }
  const owner = widgetOwner(placed.widget, placed.widget.kind);
  const place = {
    pointer: childPointer(placed.pointer, 'uid'),
    name: `value of "uid" on ${owner}`,
  };
  const expected = isMemberName ? UID_NO_MEMBER : UID_CHARACTERS;
  reportWrongValue(validation.context, 'INVALID_VALUE', place, expected, describeValue(uid));
}

function writtenUidOf(widget: AppWidget): string | undefined {
  // The empty text means "no uid", as in a form.
  return widget.uid === undefined || widget.uid === '' ? undefined : widget.uid;
}

function duplicateMessage(name: string, isPathName: boolean, first: NamedWidget): string {
  const start = `Duplicate name ${quoteText(name)}:`;
  const firstPointer = `"${first.pointer}"`;
  if (isPathName && first.isPathName) {
    return (
      `${start} the input at ${firstPointer} has the same path, and both inputs have no uid. ` +
      `The path is the name of an input with no uid. ${UNIQUE_NAME} Write a "uid" on one of them.`
    );
  }
  if (isPathName) {
    return (
      `${start} this input has no uid, so its path is its name, and the widget at ` +
      `${firstPointer} has the same text as uid. ${UNIQUE_NAME} Write a "uid" on this input, ` +
      'or change that uid.'
    );
  }
  if (first.isPathName) {
    return (
      `${start} the input at ${firstPointer} has no uid, so its path is its name, and that ` +
      `path is the same text. ${UNIQUE_NAME} Change this uid, or write a "uid" on that input.`
    );
  }
  return `${start} the widget at ${firstPointer} has the same uid. ${UNIQUE_NAME} Change one of the two uids.`;
}

/**
 * Checks the uid of a widget, and that no widget before it has the same name. The name of a
 * widget is its uid. The name of an input with no uid is its path.
 *
 * @param placed - The widget and its place.
 * @param validation - The state of the call.
 * @param names - The names of the widgets before this one. The function adds a new name.
 */
export function checkNameOfWidget(
  placed: PlacedWidget,
  validation: Validation,
  names: WidgetNames,
): void {
  const { widget, pointer } = placed;
  const uid = writtenUidOf(widget);
  if (uid !== undefined) {
    checkUid(uid, placed, validation);
  }
  const pathName = widget.kind === 'input' && widget.path !== '' ? widget.path : undefined;
  const name = uid ?? pathName;
  if (name === undefined) {
    return;
  }
  const isPathName = uid === undefined;
  const first = names.get(name);
  if (first === undefined) {
    names.set(name, { pointer, isPathName });
    return;
  }
  const namePointer = childPointer(pointer, isPathName ? 'path' : 'uid');
  const message = duplicateMessage(name, isPathName, first);
  reportIssue(validation.context, 'DUPLICATE_NAME', namePointer, message);
}
