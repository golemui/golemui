import type { AppOneTemplate } from '../format/app-widget.js';
import type { JsonValue } from '../format/json-value.js';
import type { AppReferencePrefix } from '../format/references.js';
import { appReferencePrefixes } from '../format/references.js';
import type { AppIssue, AppIssueCode } from '../issues/app-issue.js';
import { closestName } from './closest-name.js';
import type { PlainObject } from './describe-value.js';
import { describeValue, isPlainObject, LONGEST_QUOTED_TEXT, quoteText } from './describe-value.js';
import { childPointer } from './json-pointer.js';
import { isOneTemplate } from './one-template.js';

/**
 * The most levels of objects and arrays that the decoder reads. The limit keeps the depth of
 * the call stack small for every input.
 */
export const MOST_NESTING_LEVELS = 100;

/**
 * The most items of arrays and keys of objects in a value that the decoder accepts. The decoder
 * counts them before it reads an array or an object, at each place that holds it. So the number
 * of the values that a call reads and copies stays below a fixed number for every input, also
 * for a value that holds one object or array at many places.
 */
export const MOST_ITEMS_AND_KEYS = 1_000_000;

/** The most issues in the list of one call. One more issue says that the list is not complete. */
export const MOST_REPORTED_ISSUES = 100;

/**
 * The decoder adds no issue to a list whose paths and messages already hold this number of
 * UTF-16 code units. A path holds each key in full, so without the limit long keys make a list
 * much larger than its document.
 */
export const MOST_REPORTED_TEXT_LENGTH = 1_000_000;

/** A value under this key would change the prototype of an object that copies the key. */
const FORBIDDEN_KEY = '__proto__';

/** The ids of these prefixes can hold a dot, so the text after another prefix is no sure id. */
const PREFIXES_WITH_DOTS_IN_IDS: readonly AppReferencePrefix[] = ['requests', 'app'];

/** A text that can be the id of an entry. A reference hint is given only for such a text. */
const ID_PATTERN = /^[A-Za-z0-9_][A-Za-z0-9_.-]*$/;

/** The sentence for a `{{ }}` template at a place that takes none. */
export const TEMPLATE_HINT = ' A {{ }} template cannot stand here.';

/** The position of a value in the document, and the words that name the value in a message. */
export type Place = {
  /** The JSON Pointer of the value. */
  pointer: string;
  /** For example `page "home"`. The root has the empty name. */
  name: string;
};

/** The place of the document. */
export const ROOT_PLACE: Place = { pointer: '', name: '' };

/** A warning that waits for the end of the call. */
type WaitingWarning = { code: AppIssueCode; path: string; messageOf: () => string };

/** The state of one call of the decoder. */
export type DecodeContext = {
  /** What the call reads, for the message of the limit of its items and keys. */
  inputName: string;
  /** The issues that the call reports, in the order in which it finds them. */
  issues: AppIssue[];
  /**
   * The first warnings that the call found. They get their place in `issues` at the end of the
   * call, so that a warning never takes the place of an error.
   */
  warnings: WaitingWarning[];
  /** The number of the issues that the call found, also outside `issues`. */
  issueCount: number;
  /** The number of the found issues with the severity `error`, also outside `issues`. */
  errorCount: number;
  /** The length of the paths and the messages of `issues`, in UTF-16 code units. */
  issueTextLength: number;
  /**
   * The number of the items and keys of the arrays and objects that the call has read, and of
   * the first one that it did not read because of their limit.
   */
  itemAndKeyCount: number;
  /** The objects and arrays that contain the value that the decoder reads now. */
  openContainers: Set<object>;
};

/**
 * Checks one value and builds its copy.
 *
 * @returns The copy, or `undefined` when the decoder reported an issue for the value.
 */
export type Decoder<Value> = (
  input: unknown,
  place: Place,
  context: DecodeContext,
) => Value | undefined;

/** A key that authors write by mistake, and the key that they mean. */
export type OtherNames = { readonly [written: string]: string };

/** The rule of one key of an object with fixed keys. */
export type KeyRule<Value> = {
  decoder: Decoder<Value>;
  isRequired: boolean;
  /** A sentence for the message of the missing key. It starts with a space, or it is empty. */
  missingHint: string;
};

/** The rule of a key that the object must have. */
export type RequiredKeyRule<Value> = KeyRule<Value> & { isRequired: true };

/** The keys that a type declares by name. A key pattern such as `size.${string}` is left out. */
export type WrittenKeys<Target> = {
  [Key in keyof Target as Key extends `${string}.${string}` ? never : Key]: Target[Key];
};

type ShapeOf<Written> = {
  [Key in keyof Written]-?: Record<never, never> extends Pick<Written, Key>
    ? KeyRule<Exclude<Written[Key], undefined>>
    : RequiredKeyRule<Written[Key]>;
};

/**
 * One rule for each key of `Target`, in the order that a message lists the keys. A required
 * key of the type needs a required rule, and each decoder must give the type of its key. So a
 * shape cannot differ from its type.
 */
export type Shape<Target> = ShapeOf<WrittenKeys<Target>>;

/** The rules of an object with fixed keys. */
export type ObjectRules<Target> = {
  shape: Shape<Target>;
  otherNames?: OtherNames;
  /**
   * The keys that take a state suffix, as in `size.<state>`. Only the rules of a widget have
   * this list.
   */
  stateKeys?: readonly (keyof WrittenKeys<Target> & string)[];
};

type UntypedObjectRules = {
  shape: { [key: string]: KeyRule<unknown> };
  otherNames?: OtherNames;
  stateKeys?: readonly string[];
};

/**
 * Starts the state of one call of the decoder.
 *
 * @param inputName - What the call reads, with its article.
 * @returns A context with no issue and no open container.
 */
export function newDecodeContext(inputName = 'a document'): DecodeContext {
  return {
    inputName,
    issues: [],
    warnings: [],
    issueCount: 0,
    errorCount: 0,
    issueTextLength: 0,
    itemAndKeyCount: 0,
    openContainers: new Set(),
  };
}

/**
 * Counts an issue with the severity `error`, and adds it to the list of the call unless the
 * list is full.
 *
 * @param context - The state of the call.
 * @param code - The cause of the issue.
 * @param path - The JSON Pointer of the value.
 * @param message - The full message.
 */
export function reportIssue(
  context: DecodeContext,
  code: AppIssueCode,
  path: string,
  message: string,
): void {
  context.issueCount += 1;
  context.errorCount += 1;
  if (!isIssueListFull(context)) {
    addToList(context, { code, severity: 'error', message, path });
  }
}

/**
 * Counts an issue with the severity `warning`. {@link reportedIssues} adds it to the list of the
 * call after the errors, when the list has room. A call with warnings only gives a usable value.
 *
 * @param context - The state of the call.
 * @param code - The cause of the issue.
 * @param path - The JSON Pointer of the value.
 * @param messageOf - Builds the full message. It runs only when the list has room.
 */
export function reportWarning(
  context: DecodeContext,
  code: AppIssueCode,
  path: string,
  messageOf: () => string,
): void {
  context.issueCount += 1;
  if (context.warnings.length < MOST_REPORTED_ISSUES) {
    context.warnings.push({ code, path, messageOf });
  }
}

function addToList(context: DecodeContext, issue: AppIssue): void {
  context.issues.push(issue);
  context.issueTextLength += issue.path.length + issue.message.length;
}

function isIssueListFull(context: DecodeContext): boolean {
  return (
    context.issues.length >= MOST_REPORTED_ISSUES ||
    context.issueTextLength >= MOST_REPORTED_TEXT_LENGTH
  );
}

/**
 * Counts issues with the severity `error` when the list of the call is full. Use it before the
 * work for a message that a full list does not take.
 *
 * @param context - The state of the call.
 * @param count - The number of the issues. The default is one issue.
 * @returns `true` when the list is full and the issues are counted. With `false` nothing
 * changed, and the caller reports the issues.
 */
export function countInFullList(context: DecodeContext, count = 1): boolean {
  if (!isIssueListFull(context)) {
    return false;
  }
  context.issueCount += count;
  context.errorCount += count;
  return true;
}

/**
 * Counts an issue with the severity `error`, and builds its message only when the list has room
 * for it. Use it for a message with a list of names or with a "Did you mean" hint, so that a
 * document with a million faults does not build a million such messages.
 *
 * @param context - The state of the call.
 * @param code - The cause of the issue.
 * @param path - The JSON Pointer of the value.
 * @param messageOf - Builds the full message.
 */
export function reportCostlyIssue(
  context: DecodeContext,
  code: AppIssueCode,
  path: string,
  messageOf: () => string,
): void {
  if (!countInFullList(context)) {
    reportIssue(context, code, path, messageOf());
  }
}

/**
 * Gives the list of issues of a call that has read its value. Run it one time, at the end of the
 * call.
 *
 * @param context - The state of the call.
 * @param finder - The words for the code that found the issues, for the message of the last
 * issue.
 * @returns The issues of the list, the errors before the warnings. When the call found more, one
 * last issue has both numbers. That issue stands after the warnings too. It is a warning when the
 * call found no error, so that warnings alone never make a value unusable.
 */
export function reportedIssues(context: DecodeContext, finder = 'decoder'): AppIssue[] {
  for (const { code, path, messageOf } of context.warnings) {
    if (isIssueListFull(context)) {
      break;
    }
    addToList(context, { code, severity: 'warning', message: messageOf(), path });
  }
  if (context.issueCount === context.issues.length) {
    return context.issues;
  }
  const message =
    `The ${finder} found ${context.issueCount} issues, and this list has ` +
    `${context.issues.length} of them. A list ends at ${MOST_REPORTED_ISSUES} issues or at ` +
    `${MOST_REPORTED_TEXT_LENGTH} characters of paths and messages.`;
  const lastIssue: AppIssue = {
    code: 'TOO_MANY_ISSUES',
    severity: context.errorCount > 0 ? 'error' : 'warning',
    message,
    path: ROOT_PLACE.pointer,
  };
  return [...context.issues, lastIssue];
}

/**
 * Adds an issue of the form "Invalid <name>: expected <expected>, got <got>."
 *
 * @param context - The state of the call.
 * @param code - The cause of the issue.
 * @param place - The place of the wrong value.
 * @param expected - The words for what the format allows.
 * @param got - The words for the wrong value.
 * @param hint - A sentence that starts with a space, or the empty text.
 */
export function reportWrongValue(
  context: DecodeContext,
  code: 'INVALID_TYPE' | 'INVALID_VALUE' | 'INVALID_REFERENCE',
  place: Place,
  expected: string,
  got: string,
  hint = '',
): void {
  const start = place.name === '' ? 'Expected' : `Invalid ${place.name}: expected`;
  reportIssue(context, code, place.pointer, `${start} ${expected}, got ${got}.${hint}`);
}

/**
 * Reports a value of a wrong JSON type.
 *
 * @param context - The state of the call.
 * @param place - The place of the wrong value.
 * @param expected - The words for what the format allows.
 * @param input - The wrong value.
 * @param hint - A sentence that starts with a space, or the empty text.
 * @returns Always `undefined`, the result of a decoder that failed.
 */
export function rejectType(
  context: DecodeContext,
  place: Place,
  expected: string,
  input: unknown,
  hint = '',
): undefined {
  reportWrongValue(context, 'INVALID_TYPE', place, expected, describeValue(input), hint);
  return undefined;
}

/**
 * Reports a value of the right JSON type that the format does not allow.
 *
 * @param context - The state of the call.
 * @param place - The place of the wrong value.
 * @param expected - The words for what the format allows.
 * @param input - The wrong value.
 * @param hint - A sentence that starts with a space, or the empty text.
 * @returns Always `undefined`, the result of a decoder that failed.
 */
export function rejectValue(
  context: DecodeContext,
  place: Place,
  expected: string,
  input: unknown,
  hint = '',
): undefined {
  reportWrongValue(context, 'INVALID_VALUE', place, expected, describeValue(input), hint);
  return undefined;
}

/**
 * Gives the message about a required key that an object lacks.
 *
 * @param key - The missing key.
 * @param owner - The words that name the object, such as `page "home"`.
 * @param hint - A sentence that starts with a space, or the empty text.
 * @returns The full message.
 */
export function missingKeyMessage(key: string, owner: string, hint = ''): string {
  return `Missing required key ${quoteText(key)} on ${owner}.${hint}`;
}

/**
 * Reports a required key that an object lacks.
 *
 * @param context - The state of the call.
 * @param objectPointer - The JSON Pointer of the object.
 * @param key - The missing key.
 * @param owner - The words that name the object, such as `page "home"`.
 * @param hint - A sentence that starts with a space, or the empty text.
 */
export function reportMissingKey(
  context: DecodeContext,
  objectPointer: string,
  key: string,
  owner: string,
  hint = '',
): void {
  const message = missingKeyMessage(key, owner, hint);
  reportIssue(context, 'MISSING_KEY', childPointer(objectPointer, key), message);
}

/**
 * Gives a hint only for a string with a `{{ }}` template.
 *
 * @param input - The wrong value.
 * @param hint - The sentence for the message. It starts with a space.
 * @returns `hint`, or the empty text for a value with no template.
 */
export function templateHint(input: unknown, hint: string): string {
  return typeof input === 'string' && input.includes('{{') ? hint : '';
}

/**
 * Gives the question that suggests the name that the author probably means.
 *
 * @param written - The name in the document.
 * @param names - The names that the format allows.
 * @param otherNames - Names that the format does not allow, each with the name to suggest.
 * @returns ` Did you mean "<name>"?`, or the empty text when no name is near.
 */
export function didYouMean(
  written: string,
  names: readonly string[],
  otherNames: OtherNames = {},
): string {
  const suggestion = Object.hasOwn(otherNames, written)
    ? otherNames[written]
    : closestName(written, names);
  // An author copies the name, so the hint holds all of it. `closestName` limits its length.
  return suggestion === undefined ? '' : ` Did you mean ${JSON.stringify(suggestion)}?`;
}

/**
 * Reads the content of an object or an array, unless it contains itself, its nesting is too
 * deep, or the items and keys of the call are above their limit. That limit gives one issue, at
 * the container that brings the count above it.
 *
 * @param container - The object or the array.
 * @param place - The place of the container.
 * @param context - The state of the call.
 * @param readContent - Builds the copy of the container.
 * @returns The copy, or `undefined` when the container is not read or `readContent` reported
 * an issue.
 */
export function insideContainer<Value>(
  container: object,
  place: Place,
  context: DecodeContext,
  readContent: () => Value,
): Value | undefined {
  if (context.openContainers.has(container)) {
    const kind = Array.isArray(container) ? 'an array' : 'an object';
    reportWrongValue(
      context,
      'INVALID_TYPE',
      place,
      'a JSON value',
      `${kind} that contains itself`,
    );
    return undefined;
  }
  if (context.openContainers.size >= MOST_NESTING_LEVELS) {
    const expected = `at most ${MOST_NESTING_LEVELS} levels of nesting`;
    const got = `a value at level ${MOST_NESTING_LEVELS + 1}`;
    reportWrongValue(context, 'INVALID_VALUE', place, expected, got);
    return undefined;
  }
  // The count never goes down, so after the limit this function reads no content.
  // It reports nothing here: each open container already has the issue of the limit inside.
  if (context.itemAndKeyCount > MOST_ITEMS_AND_KEYS) {
    return undefined;
  }
  context.itemAndKeyCount += Array.isArray(container)
    ? container.length
    : Object.keys(container).length;
  if (context.itemAndKeyCount > MOST_ITEMS_AND_KEYS) {
    const expected = `at most ${MOST_ITEMS_AND_KEYS} items and keys in ${context.inputName}`;
    reportWrongValue(context, 'INVALID_VALUE', place, expected, 'more');
    return undefined;
  }
  context.openContainers.add(container);
  // Not the length of the list: a full list does not grow with a new issue.
  const issueCountAtStart = context.issueCount;
  const content = readContent();
  context.openContainers.delete(container);
  return context.issueCount === issueCountAtStart ? content : undefined;
}

/** Accepts a string. */
export const decodeString: Decoder<string> = (input, place, context) => {
  return typeof input === 'string' ? input : rejectType(context, place, 'a string', input);
};

/** Accepts `true` and `false`. */
export const decodeBoolean: Decoder<boolean> = (input, place, context) => {
  return typeof input === 'boolean' ? input : rejectType(context, place, 'a boolean', input);
};

/**
 * Makes a decoder for a string of a fixed list.
 *
 * @param names - The allowed strings.
 * @returns A decoder that suggests the nearest allowed string for another string.
 * @example
 * const decodeLevel = oneOf(['info', 'error']);
 */
export function oneOf<Name extends string>(names: readonly Name[]): Decoder<Name> {
  const expected = `one of ${names.map(quoteText).join(', ')}`;
  return (input, place, context) => {
    if (typeof input !== 'string') {
      return rejectType(context, place, expected, input);
    }
    const name = names.find((allowedName) => allowedName === input);
    return name ?? rejectValue(context, place, expected, input, didYouMean(input, names));
  };
}

/** True for `<prefix>.<id>` with an id that is not empty. */
function hasPrefix<Prefix extends string>(
  text: string,
  prefix: Prefix,
): text is `${Prefix}.${string}` {
  return text.startsWith(`${prefix}.`) && text.length > prefix.length + 1;
}

function knownPrefix(text: string): AppReferencePrefix | undefined {
  const textInLowerCase = text.toLowerCase();
  return appReferencePrefixes.find((prefix) => prefix === textInLowerCase);
}

/**
 * The known prefix that the text before the first dot names. When the ids of the expected
 * collection hold no dot, a text with one or two wrong letters also names a prefix.
 */
function writtenPrefixOf(text: string, prefix: AppReferencePrefix): AppReferencePrefix | undefined {
  const exactPrefix = knownPrefix(text);
  if (exactPrefix !== undefined || PREFIXES_WITH_DOTS_IN_IDS.includes(prefix)) {
    return exactPrefix;
  }
  const closestPrefix = closestName(text.toLowerCase(), appReferencePrefixes);
  return appReferencePrefixes.find((candidate) => candidate === closestPrefix);
}

/** The sentence that gives the reference that the author probably means, or the empty text. */
function referenceHint(text: string, prefix: AppReferencePrefix): string {
  // A message quotes a longer text only in part, and the name of a prefix alone holds no id.
  const isTooLongOrPrefixOnly =
    text.length > LONGEST_QUOTED_TEXT || knownPrefix(text) !== undefined;
  if (isTooLongOrPrefixOnly || !ID_PATTERN.test(text)) {
    return '';
  }
  const withPrefixAdded = ` Write ${JSON.stringify(`${prefix}.${text}`)}.`;
  const dotIndex = text.indexOf('.');
  if (dotIndex === -1) {
    return withPrefixAdded;
  }
  const writtenPrefix = writtenPrefixOf(text.slice(0, dotIndex), prefix);
  if (writtenPrefix === undefined) {
    return withPrefixAdded;
  }
  const id = text.slice(dotIndex + 1);
  const isSureId = writtenPrefix === prefix || !PREFIXES_WITH_DOTS_IN_IDS.includes(prefix);
  return isSureId && id !== '' ? ` Write ${JSON.stringify(`${prefix}.${id}`)}.` : '';
}

/**
 * Makes a decoder for a reference to an entry of one collection.
 *
 * @param prefix - The prefix of the collection.
 * @returns A decoder for a string that starts with the prefix and a dot. It does not check
 * that the entry exists.
 * @example
 * const decodeStart = reference('pages');
 */
export function reference<Prefix extends AppReferencePrefix>(
  prefix: Prefix,
): Decoder<`${Prefix}.${string}`> {
  const expected = `a reference such as "${prefix}.<id>"`;
  return (input, place, context) => {
    if (typeof input !== 'string') {
      return rejectType(context, place, expected, input);
    }
    if (hasPrefix(input, prefix)) {
      return input;
    }
    const hint = templateHint(input, TEMPLATE_HINT) || referenceHint(input, prefix);
    reportWrongValue(context, 'INVALID_REFERENCE', place, expected, describeValue(input), hint);
    return undefined;
  };
}

/**
 * Makes a decoder for an array.
 *
 * @param noun - The word for one item in a message, such as `widget`.
 * @param decodeItem - The decoder of one item.
 * @returns A decoder that reports each wrong item at its index.
 */
export function arrayOf<Item>(noun: string, decodeItem: Decoder<Item>): Decoder<Item[]> {
  return (input, place, context) => {
    if (!Array.isArray(input)) {
      return rejectType(context, place, 'an array', input);
    }
    return insideContainer(input, place, context, () => {
      const items: Item[] = [];
      for (let index = 0; index < input.length; index += 1) {
        const itemPlace = {
          pointer: childPointer(place.pointer, index),
          name: `${noun} at index ${index}`,
        };
        const item = decodeItem(input[index], itemPlace, context);
        if (item !== undefined) {
          items.push(item);
        }
      }
      return items;
    });
  };
}

/**
 * Reads the entries of an object with free keys.
 *
 * @param input - The object.
 * @param place - The place of the object.
 * @param context - The state of the call.
 * @param noun - The word for one entry in a message, such as `page`.
 * @param decoderOf - Gives the decoder of the entry with a key.
 * @returns The copy, or `undefined` when an entry has an issue.
 */
export function decodeEntries<Entry>(
  input: PlainObject,
  place: Place,
  context: DecodeContext,
  noun: string,
  decoderOf: (key: string) => Decoder<Entry>,
): { [key: string]: Entry } | undefined {
  return insideContainer(input, place, context, () => {
    const entries: { [key: string]: Entry } = {};
    for (const key of Object.keys(input)) {
      const pointer = childPointer(place.pointer, key);
      if (key === FORBIDDEN_KEY) {
        reportForbiddenKey(context, pointer);
        continue;
      }
      const entryPlace = { pointer, name: `${noun} ${quoteText(key)}` };
      const entry = decoderOf(key)(input[key], entryPlace, context);
      if (entry !== undefined) {
        entries[key] = entry;
      }
    }
    return entries;
  });
}

/**
 * Makes a decoder for an object with free keys.
 *
 * @param noun - The word for one entry in a message, such as `page`.
 * @param decodeEntry - The decoder of one entry.
 * @returns A decoder that reports each wrong entry at its key.
 */
export function mapOf<Entry>(
  noun: string,
  decodeEntry: Decoder<Entry>,
): Decoder<{ [key: string]: Entry }> {
  const decoderOfEveryKey = () => decodeEntry;
  return (input, place, context) => {
    return isPlainObject(input)
      ? decodeEntries(input, place, context, noun, decoderOfEveryKey)
      : rejectType(context, place, 'an object', input);
  };
}

const decodeJsonItems = arrayOf('item', decodeJson);
const decodeJsonEntries = mapOf('value', decodeJson);

/**
 * Accepts every value that a JSON text can hold.
 *
 * @param input - The value to check.
 * @param place - The place of the value.
 * @param context - The state of the call.
 * @returns The copy, or `undefined` when a part of the value is not JSON.
 */
export function decodeJson(
  input: unknown,
  place: Place,
  context: DecodeContext,
): JsonValue | undefined {
  if (input === null || typeof input === 'string' || typeof input === 'boolean') {
    return input;
  }
  if (typeof input === 'number' && Number.isFinite(input)) {
    return input;
  }
  if (Array.isArray(input)) {
    return decodeJsonItems(input, place, context);
  }
  if (isPlainObject(input)) {
    return decodeJsonEntries(input, place, context);
  }
  return rejectType(context, place, 'a JSON value', input);
}

/**
 * Makes a decoder for a value that is an object, or a string that is exactly one `{{ }}`.
 *
 * @param expected - The words for both forms in a message.
 * @param decodeObject - The decoder of the object form. It gets only a plain object.
 * @returns A decoder for both forms.
 */
export function oneTemplateOr<Value>(
  expected: string,
  decodeObject: (input: PlainObject, place: Place, context: DecodeContext) => Value | undefined,
): Decoder<Value | AppOneTemplate> {
  return (input, place, context) => {
    if (typeof input === 'string') {
      return isOneTemplate(input) ? input : rejectValue(context, place, expected, input);
    }
    return isPlainObject(input)
      ? decodeObject(input, place, context)
      : rejectType(context, place, expected, input);
  };
}

/**
 * Makes the rule of a key that the object must have.
 *
 * @param decoder - The decoder of the value.
 * @param missingHint - A sentence for the message of the missing key. It starts with a space.
 * @returns The rule.
 */
export function required<Value>(decoder: Decoder<Value>, missingHint = ''): RequiredKeyRule<Value> {
  return { decoder, isRequired: true, missingHint };
}

/**
 * Makes the rule of a key that the object can lack.
 *
 * @param decoder - The decoder of the value.
 * @returns The rule.
 */
export function optional<Value>(decoder: Decoder<Value>): KeyRule<Value> & { isRequired: false } {
  return { decoder, isRequired: false, missingHint: '' };
}

function reportForbiddenKey(context: DecodeContext, pointer: string): void {
  const message = `The key ${quoteText(FORBIDDEN_KEY)} is forbidden. Remove it.`;
  reportIssue(context, 'FORBIDDEN_KEY', pointer, message);
}

/** True for `<stateKey>.<state>` with one state name that is not empty. */
function isKeyInState(key: string, stateKey: string): boolean {
  const state = key.slice(stateKey.length + 1);
  return key.startsWith(`${stateKey}.`) && state !== '' && !state.includes('.');
}

function ruleOfKey(key: string, rules: UntypedObjectRules): KeyRule<unknown> | undefined {
  if (Object.hasOwn(rules.shape, key)) {
    return rules.shape[key];
  }
  const stateKey = rules.stateKeys?.find((candidate) => isKeyInState(key, candidate));
  return stateKey === undefined ? undefined : rules.shape[stateKey];
}

function reportUnknownKey(
  context: DecodeContext,
  pointer: string,
  key: string,
  owner: string,
  rules: UntypedObjectRules,
): void {
  const allowedKeys = Object.keys(rules.shape);
  const stateKeys = rules.stateKeys?.join(', ');
  const stateNote =
    stateKeys !== undefined && key.includes('.')
      ? ` A state suffix such as "size.<state>" is allowed only on ${stateKeys}, with one state name.`
      : '';
  const suggestion = didYouMean(key, allowedKeys, rules.otherNames);
  const message = `Unknown key ${quoteText(key)} on ${owner}. Allowed keys: ${allowedKeys.join(', ')}.`;
  reportIssue(context, 'UNKNOWN_KEY', pointer, `${message}${stateNote}${suggestion}`);
}

function decodeUntypedKeys(
  input: PlainObject,
  place: Place,
  context: DecodeContext,
  owner: string,
  rules: UntypedObjectRules,
): PlainObject | undefined {
  return insideContainer(input, place, context, () => {
    const copy: PlainObject = {};
    const keysWithValue = new Set<string>();
    for (const key of Object.keys(input)) {
      const pointer = childPointer(place.pointer, key);
      if (key === FORBIDDEN_KEY) {
        reportForbiddenKey(context, pointer);
        continue;
      }
      const rule = ruleOfKey(key, rules);
      if (rule === undefined) {
        reportUnknownKey(context, pointer, key, owner, rules);
        continue;
      }
      // A key with the value `undefined` counts as absent. `JSON.parse` never gives one.
      const written = input[key];
      if (written === undefined) {
        continue;
      }
      keysWithValue.add(key);
      const valuePlace = { pointer, name: `value of ${quoteText(key)} on ${owner}` };
      const value = rule.decoder(written, valuePlace, context);
      if (value !== undefined) {
        copy[key] = value;
      }
    }
    for (const [key, rule] of Object.entries(rules.shape)) {
      if (rule.isRequired && !keysWithValue.has(key)) {
        reportMissingKey(context, place.pointer, key, owner, rule.missingHint);
      }
    }
    return copy;
  });
}

/**
 * Reads an object with fixed keys. It reports each unknown key and each missing key.
 *
 * @param input - The object.
 * @param place - The place of the object.
 * @param context - The state of the call.
 * @param owner - The words that name the object in a message, such as `page "home"`.
 * @param rules - The rules of the keys.
 * @returns The copy with the keys in the order of the input, or `undefined` when the object
 * has an issue.
 */
export function decodeKeys<Target>(
  input: PlainObject,
  place: Place,
  context: DecodeContext,
  owner: string,
  rules: ObjectRules<Target>,
): Target | undefined {
  // The shape has a rule with the right type for each key of `Target`, so a copy with no
  // issue is a `Target`.
  return decodeUntypedKeys(input, place, context, owner, rules) as Target | undefined;
}

/**
 * Makes a decoder for an object with fixed keys.
 *
 * @param options - `expected` names the object for a value that is no object. `owner` names
 * it in the messages of its keys. Without `owner`, the name of the place is used.
 * @returns A decoder that reports each unknown key and each missing key.
 * @example
 * const decodeWhenRule = strictObject<WhenRule>({
 *   expected: 'a when rule object',
 *   owner: 'a when rule',
 *   shape: { when: required(decodeString) },
 * });
 */
export function strictObject<Target>(
  options: ObjectRules<Target> & { expected: string; owner?: string },
): Decoder<Target> {
  return (input, place, context) => {
    return isPlainObject(input)
      ? decodeKeys(input, place, context, options.owner ?? place.name, options)
      : rejectType(context, place, options.expected, input);
  };
}
