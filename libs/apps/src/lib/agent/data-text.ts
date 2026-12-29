import { describeValue, isPlainObject } from '../decode/describe-value.js';
import { childPointer } from '../decode/json-pointer.js';

/** The end of a text that was cut. */
const END_OF_CUT_TEXT = '...';
/** Stands in a message in the place of the parts that were left out. */
const LEFT_OUT = ' [...] ';
/** The most characters of one word or of one quoted text in a message that is too long. */
const LONGEST_PART = 100;
/** The most characters of a text that is too long, in the message about it. */
const LONGEST_QUOTED_START = 40;
/** The length of the two escapes of a character that has two halves. */
const LONGEST_ESCAPE = 12;
/**
 * The most characters of a message that the functions read. A regular expression fills the call
 * stack for a text with many millions of characters.
 */
const LONGEST_READ_MESSAGE = 20_000;

/** The most characters of the text that {@link describeData} gives. */
export const LONGEST_DATA_TEXT = 200_000;
/** The limit keeps the call stack small. `JSON.parse` reads a text with more levels. */
export const MOST_DATA_LEVELS = 1_000;

const OUTSIDE_VISIBLE_ASCII = /[^\x20-\x7E]/g;

/**
 * Each character with no visible form, and each space except the normal one. A reader does not see
 * them, or sees another text than the one that a language model gets. The last five are a Khitan
 * filler, an empty Braille pattern, an empty note and two blank hieroglyphs. The three properties do
 * not have them.
 */
const NOT_VISIBLE =
  /(?! )[\p{C}\p{Z}\p{Default_Ignorable_Code_Point}\u{16FE4}\u{2800}\u{1D159}\u{13441}\u{13442}]/gu;

/** One character of an escaped text. The two escapes of one character are one match. */
const ESCAPED_CHARACTER = /\\ud[89ab][0-9a-f]{2}\\ud[c-f][0-9a-f]{2}|\\u[0-9a-f]{4}|\\.|./gi;

/** A text in double quotes. The group is empty when the closing quote is missing. */
const QUOTED_TEXT = /"(?:[^"\\]|\\.)*("?)/g;

/** The parts of a message that a cut keeps complete: a quoted text, a word or one space. */
const PART_OF_MESSAGE = /"(?:[^"\\]|\\.)*"|[^" ]+| /g;

/** Writes each half of a character as an escape of JSON. */
function escapeOf(character: string): string {
  return Array.from({ length: character.length }, (_unused, index) => {
    const code = character.charCodeAt(index).toString(16).padStart(4, '0');
    return `\\u${code}`;
  }).join('');
}

/**
 * Says if a reader sees each character of a text. A line break has no visible form, so the
 * function gives `false` for a text of two lines.
 *
 * @param text - The text.
 * @returns `false` for a text with a line break, or with another character that is not visible.
 * @example
 * hasOnlyVisibleCharacters('Orders'); // true
 */
export function hasOnlyVisibleCharacters(text: string): boolean {
  return text.search(NOT_VISIBLE) === -1;
}

/**
 * Gives the first parts that have at most `limit` characters together.
 *
 * @param parts - The parts of a text.
 * @param limit - The most characters.
 * @returns The first parts, and no part after the first one that has no place.
 */
export function partsWithin(parts: readonly string[], limit: number): string[] {
  let length = 0;
  return parts.filter((part) => {
    length += part.length;
    return length <= limit;
  });
}

/** Cuts an escaped text after a complete character. */
function cutText(escapedText: string, limit: number): string {
  // The slice has the complete escape of each character that starts before the limit.
  const start = escapedText.slice(0, limit + LONGEST_ESCAPE);
  const characters = start.match(ESCAPED_CHARACTER) ?? [];
  return `${partsWithin(characters, limit).join('')}${END_OF_CUT_TEXT}`;
}

/** Closes a quoted text whose end was cut away. It drops an escape that can be incomplete. */
function closedText(openText: string): string {
  const text = openText.slice(1);
  return `"${cutText(text, Math.min(LONGEST_PART, text.length - LONGEST_ESCAPE))}"`;
}

/** Shortens a word or a quoted text. A quoted text keeps both quotes. */
function shortPart(part: string): string {
  const isQuoted = part.startsWith('"');
  const text = isQuoted ? part.slice(1, -1) : part;
  if (text.length <= LONGEST_PART) {
    return part;
  }
  const shortText = cutText(text, LONGEST_PART);
  return isQuoted ? `"${shortText}"` : shortText;
}

/**
 * Writes a text of a document or of a person as data: a JSON text on one line. It has only the
 * characters U+0020 to U+007E, so it cannot start a line and cannot hide a character.
 *
 * @param text - The text.
 * @param limit - The most characters between the quotes, counted after the escapes.
 * @returns The text in double quotes. A text that was cut ends with `...` before the quote.
 * @example
 * quotedText('pages.home', 40); // '"pages.home"'
 */
export function quotedText(text: string, limit: number): string {
  // An escape never makes a text shorter, so the text after the limit needs no work.
  const json = JSON.stringify(text.slice(0, limit + 1)).replace(OUTSIDE_VISIBLE_ASCII, escapeOf);
  const escapedText = json.slice(1, -1);
  return escapedText.length <= limit ? json : `"${cutText(escapedText, limit)}"`;
}

/**
 * Writes a complete text as a JSON text on one line. The letters of every language stay as they
 * are, and a character with no visible form is an escape.
 *
 * @param text - The text.
 * @returns The text in double quotes. `JSON.parse` of it gives the text again.
 * @example
 * jsonOfText('Größe\n'); // '"Größe\\n"'
 */
export function jsonOfText(text: string): string {
  return JSON.stringify(text).replace(NOT_VISIBLE, escapeOf);
}

/**
 * Writes a complete text of the host as data, with a limit for its length.
 *
 * @param text - The text.
 * @param limit - The most characters between the quotes, counted after the escapes.
 * @param words - The words for the text in a message, such as `The description of a request`.
 * @returns The text in double quotes.
 * @throws A `RangeError` for a longer text. A cut text can have the opposite meaning.
 * @example
 * completeText('Lists the orders.', 300, 'The description'); // '"Lists the orders."'
 */
export function completeText(text: string, limit: number, words: string): string {
  const json = text.length > limit ? '' : jsonOfText(text);
  if (json === '' || json.length - 2 > limit) {
    const start = quotedText(text, LONGEST_QUOTED_START);
    throw new RangeError(`${words} has more than ${limit} characters: ${start}.`);
  }
  return json;
}

/**
 * Writes the message of an issue on one line, with only the characters U+0020 to U+007E.
 *
 * @param message - The message. The texts of the document in it stand in double quotes.
 * @param limit - The most characters of the result, counted after the escapes.
 * @returns A message above the limit keeps its start and its end, because the end has the advice.
 * The mark ` [...] ` stands between them, and never inside a quoted text. Each double quote of the
 * result has its partner. The function reads only the first 20,000 characters of the message.
 * @example
 * messageText('Unknown page "home".', 500); // 'Unknown page "home".'
 */
export function messageText(message: string, limit: number): string {
  const isCut = message.length > LONGEST_READ_MESSAGE;
  const text = message
    .slice(0, LONGEST_READ_MESSAGE)
    .replace(OUTSIDE_VISIBLE_ASCII, escapeOf)
    .replace(QUOTED_TEXT, (part, closingQuote: string) => {
      if (closingQuote !== '') {
        return part;
      }
      // A quote with no partner would put the text after it outside of its quotes.
      return isCut ? closedText(part) : part.replaceAll('"', escapeOf);
    });
  if (text.length <= limit) {
    return text;
  }
  const parts = (text.match(PART_OF_MESSAGE) ?? []).map(shortPart);
  const shortText = parts.join('');
  if (shortText.length <= limit) {
    return shortText;
  }
  const endLimit = Math.floor(limit / 3);
  const lastParts = partsWithin([...parts].reverse(), endLimit).reverse();
  const firstParts = partsWithin(parts, limit - LEFT_OUT.length - endLimit);
  return `${firstParts.join('').trimEnd()}${LEFT_OUT}${lastParts.join('').trimStart()}`;
}

/**
 * Gives one text for a list of texts, to find equal lists. Two different lists never give the same
 * text. The result is no text for a reader.
 *
 * @param texts - The texts.
 * @returns The key.
 * @example
 * keyOfTexts(['a', 'b']) === keyOfTexts(['a', 'b']); // true
 */
export function keyOfTexts(texts: readonly string[]): string {
  return JSON.stringify(texts);
}

/** The state of one call of {@link describeData}. */
type DataWork = {
  /** The keys and the positions from the value of the call to the value of now. */
  readonly path: (string | number)[];
  /** The lists and objects around the value of now. */
  readonly open: Set<object>;
  /** The number of characters that the text can still get. */
  charactersLeft: number;
};

function noJson(found: string, { path }: DataWork): TypeError {
  const place =
    path.length === 0 ? '' : ` at ${quotedText(path.reduce(childPointer, ''), LONGEST_PART)}`;
  return new TypeError(`describeData takes a JSON value, and it got ${found}${place}.`);
}

function checkSpace(length: number, { charactersLeft }: DataWork): void {
  if (length > charactersLeft) {
    throw new RangeError(
      `The text of the value has more than ${LONGEST_DATA_TEXT} characters. describeData cuts no ` +
        'value, so give it a smaller part of the data.',
    );
  }
}

function countedText(text: string, work: DataWork): string {
  checkSpace(text.length, work);
  work.charactersLeft -= text.length;
  return text;
}

function dataOfText(text: string, work: DataWork): string {
  // The JSON text is never shorter than the text. So a very long text is refused before the work.
  checkSpace(text.length, work);
  return countedText(jsonOfText(text), work);
}

function dataOfItem(key: string | number, value: unknown, work: DataWork): string {
  work.path.push(key);
  const text = dataOf(value, work);
  work.path.pop();
  return text;
}

function dataOfList(list: readonly unknown[], work: DataWork): string {
  const items: string[] = [];
  // Not `map`: it leaves out an empty place of the list, which is no JSON.
  for (let index = 0; index < list.length; index += 1) {
    const separator = index === 0 ? '' : countedText(',', work);
    items.push(`${separator}${dataOfItem(index, list[index], work)}`);
  }
  return items.join('');
}

function dataOfEntries(object: { [key: string]: unknown }, work: DataWork): string {
  const entries: string[] = [];
  for (const key of Object.keys(object)) {
    const value = object[key];
    if (value !== undefined) {
      const separator = entries.length === 0 ? '' : countedText(',', work);
      const start = `${separator}${dataOfText(key, work)}${countedText(':', work)}`;
      entries.push(`${start}${dataOfItem(key, value, work)}`);
    }
  }
  return entries.join('');
}

function dataOf(value: unknown, work: DataWork): string {
  if (typeof value === 'string') {
    return dataOfText(value, work);
  }
  if (value === null || typeof value === 'boolean' || Number.isFinite(value)) {
    return countedText(String(value), work);
  }
  const isList = Array.isArray(value);
  if (!isList && !isPlainObject(value)) {
    throw noJson(describeValue(value), work);
  }
  if (work.open.has(value)) {
    throw noJson(isList ? 'a list that contains itself' : 'an object that contains itself', work);
  }
  if (work.open.size === MOST_DATA_LEVELS) {
    throw new RangeError(`The value has more than ${MOST_DATA_LEVELS} levels of nesting.`);
  }
  work.open.add(value);
  const text = isList
    ? `${countedText('[', work)}${dataOfList(value, work)}${countedText(']', work)}`
    : `${countedText('{', work)}${dataOfEntries(value, work)}${countedText('}', work)}`;
  work.open.delete(value);
  return text;
}

/**
 * Writes a JSON value as text for a language model, such as a document, the rows of a request or
 * the error text of a server. The text is JSON on one line, and `JSON.parse` of it gives the value
 * again. A character with no visible form is an escape such as `\u200b`, so a person who reads the
 * text sees everything that the model gets. The letters of every language stay as they are.
 *
 * The text does not say that it is data. Put it after a sentence of your own, such as
 * `The rows of the request, as data:`. A model can still follow an instruction inside the data, so
 * check what it sends back.
 *
 * @param value - A JSON value. An object with a key whose value is `undefined` has the text of an
 * object with no such key.
 * @returns The text, with at most 200,000 characters.
 * @throws A `TypeError` for a value that JSON does not have: `undefined`, a function, a symbol, a
 * `bigint`, a number that is not finite, an object of a class such as `Date`, and a value that
 * contains itself.
 * @throws A `RangeError` for a value with a longer text or with more than 1,000 levels of nesting.
 * The function cuts no value, because a part of a document is a wrong document.
 * @example
 * const text = `The rows of the request, as data:\n${describeData(rows)}`;
 */
export function describeData(value: unknown): string {
  return dataOf(value, { path: [], open: new Set(), charactersLeft: LONGEST_DATA_TEXT });
}
