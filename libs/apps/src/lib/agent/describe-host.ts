import type { AppRequestDeclaration } from '../format/request-declaration.js';
import type { DeclaredRequest } from '../validate/checked-options.js';
import { completeText, describeData, partsWithin } from './data-text.js';
import type { AppHostDeclarations, FormatOptions } from './format-options.js';
import { linesOfRules } from './rules/format-rule.js';
import {
  GESTURE,
  KEYS_OF_ANSWER,
  LOAD_AGAIN,
  SOURCE_WITH_MARKS,
  SOURCE_WITH_NO_MARKS,
} from './rules/host-rules.js';
import { argsText, MOST_LEVELS, schemaText } from './schema-text.js';
import { nameText } from './type-text.js';

/** The most characters of the line of one request or of one function. */
const LONGEST_LINE = 1_500;
const LONGEST_DESCRIPTION = 300;
/** The most characters of the name of a request, of a function or of an event. */
const LONGEST_HOST_NAME = 200;
/** The most characters of the names of the requests that load again after one request. */
const LONGEST_RELOAD_LIST = 400;
/** The most characters of the args of a function whose line is too long also with no types. */
const LONGEST_ARG_LIST = 700;

type DeclaredFunction = NonNullable<AppHostDeclarations['functions']>[string];
type HostEvent = NonNullable<AppHostDeclarations['hostEvents']>[string];
type HostValidator = NonNullable<AppHostDeclarations['validators']>[string];

/** One request that a document can name. */
type ListedRequest = {
  readonly id: string;
  readonly declaration: AppRequestDeclaration;
  readonly refusesSource: DeclaredRequest['refusesSource'];
  /** The ids of the requests whose sources load again after a success. */
  readonly loadAgain: readonly string[];
};

function nameOfHost(name: string, thing: string): string {
  return completeText(name, LONGEST_HOST_NAME, `The name of ${thing}`);
}

/** Writes one line of a list. The text after the name starts with a space, or is empty. */
function lineWithName(name: string, text: string): string {
  return text === '' ? `- ${name}` : `- ${name}:${text}`;
}

function dataOfDescription(description: string | undefined, thing: string, name: string): string {
  if (description === undefined) {
    return '';
  }
  const words = `The description of ${thing} ${name}`;
  return ` ${completeText(description, LONGEST_DESCRIPTION, words)}`;
}

/** Gives the requests that a page can start, because a document is for the pages of a user. */
function listedRequestsOf({ requests, declarations }: FormatOptions): ListedRequest[] {
  const isListed = (id: string) => requests?.[id].callers?.includes('user') ?? true;
  return Object.entries(declarations.requests ?? {})
    .filter(([id]) => isListed(id))
    .map(([id, declaration]) => ({
      id,
      declaration,
      refusesSource: requests?.[id].refusesSource,
      loadAgain: (declaration.invalidates ?? []).filter(isListed),
    }));
}

function nameOfRequest(id: string): string {
  return nameOfHost(`requests.${id}`, 'a request');
}

function marksOf(
  { declaration, refusesSource, loadAgain }: ListedRequest,
  marksEachRequest: boolean,
): string {
  const marks: string[] = [];
  if (refusesSource === 'readOnly' || refusesSource === 'invalidates') {
    marks.push('Changes data.');
  } else if (marksEachRequest) {
    marks.push('Read only.');
  }
  if (declaration.userGesture === true) {
    marks.push('Only after a click or a submit.');
  }
  if (loadAgain.length > 0) {
    const names = partsWithin(loadAgain.map(nameOfRequest), LONGEST_RELOAD_LIST);
    const moreCount = loadAgain.length - names.length;
    const more = moreCount === 0 ? [] : [`and ${moreCount} more`];
    marks.push(`Then these load again: ${[...names, ...more].join(', ')}.`);
  }
  return marks.map((mark) => ` ${mark}`).join('');
}

/**
 * Writes a line with fewer levels of its types until it is short enough. So no part of a type is
 * cut. With the level -1, each type is `any`.
 */
function lineWithinLimit(lineWith: (levels: number) => string, mostLevels: number): string {
  let levels = mostLevels;
  let line = lineWith(levels);
  while (line.length > LONGEST_LINE && levels >= 0) {
    levels -= 1;
    line = lineWith(levels);
  }
  return line;
}

function lineOfRequest(request: ListedRequest, marksEachRequest: boolean): string {
  const name = nameOfRequest(request.id);
  const { description, args, result } = request.declaration;
  const start = dataOfDescription(description, 'the request', name);
  const marks = marksOf(request, marksEachRequest);
  return lineWithinLimit((levels) => {
    const place = { levels, mostSchemas: LONGEST_LINE };
    const textOfArgs = args === undefined ? '' : ` Args ${argsText(args, place)}.`;
    const textOfAnswer =
      result === undefined ? '' : ` Answer ${schemaText(result, { ...place, isArg: false })}.`;
    return lineWithName(name, `${start}${textOfArgs}${textOfAnswer}${marks}`);
  }, MOST_LEVELS);
}

function linesOfRequests(options: FormatOptions): string[] {
  if (options.requests === undefined) {
    return [];
  }
  const requests = listedRequestsOf(options);
  if (requests.length === 0) {
    return ['The host has no requests.'];
  }
  const { marksEachRequest } = options;
  const has = (key: keyof AppRequestDeclaration) =>
    requests.some(({ declaration }) => declaration[key] !== undefined);
  const rules = [
    marksEachRequest ? SOURCE_WITH_MARKS : SOURCE_WITH_NO_MARKS,
    ...(has('result') ? [KEYS_OF_ANSWER] : []),
    ...(requests.some(({ declaration }) => declaration.userGesture === true) ? [GESTURE] : []),
    ...(requests.some(({ loadAgain }) => loadAgain.length > 0) ? [LOAD_AGAIN] : []),
  ];
  return [
    'The requests of the host:',
    ...linesOfRules(rules, 'app'),
    ...requests.map((request) => lineOfRequest(request, marksEachRequest)),
  ];
}

function textOfArg(
  { name, schema, optional }: NonNullable<DeclaredFunction['args']>[number],
  levels: number,
): string {
  const mark = optional === true ? '?' : '';
  const place = { isArg: true, levels, mostSchemas: LONGEST_LINE };
  return `${nameText(name)}${mark}: ${schemaText(schema, place)}`;
}

function lineOfFunction([functionName, { args, description }]: [string, DeclaredFunction]): string {
  const name = nameOfHost(functionName, 'a function');
  const start = dataOfDescription(description, 'the function', name);
  return lineWithinLimit((levels) => {
    if (args === undefined) {
      return lineWithName(name, start);
    }
    const texts = args.map((arg) => textOfArg(arg, levels));
    const listed = levels < 0 ? partsWithin(texts, LONGEST_ARG_LIST) : texts;
    const moreCount = texts.length - listed.length;
    const more = moreCount === 0 ? [] : [`+${moreCount} args`];
    return lineWithName(name, `${start} Args (${[...listed, ...more].join(', ')}).`);
  }, 1);
}

function lineOfEvent([eventName, { events, description }]: [string, HostEvent]): string {
  const name = nameOfHost(eventName, 'an event');
  const names = (events ?? []).map(nameText).join(', ');
  const eventsText = events === undefined ? '' : ` \`on\` can name it for: ${names}.`;
  const noEvents = ' `on` cannot name it.';
  const start = dataOfDescription(description, 'the event', name);
  return lineWithName(name, `${start}${events?.length === 0 ? noEvents : eventsText}`);
}

function lineOfValidator([type, validator]: [string, HostValidator]): string {
  const { rules, regularExpressions = [] } = validator;
  const name = nameOfHost(type, 'a validator type');
  const namesOf = (list: readonly string[]) =>
    list.map((rule) => nameOfHost(rule, 'a rule')).join(', ');
  const noRules = ' No rules.';
  const rulesText = rules === undefined ? '' : ` Rules: ${namesOf(rules)}.`;
  const expressionsText =
    regularExpressions.length === 0
      ? ''
      : ` JavaScript regular expressions: ${namesOf(regularExpressions)}.`;
  return lineWithName(name, `${rules?.length === 0 ? noRules : rulesText}${expressionsText}`);
}

/** Writes the list of one declaration. With no declaration, the text says nothing about it. */
function linesOfList<Entry>(
  declared: { readonly [name: string]: Entry } | undefined,
  texts: { readonly title: string; readonly empty: string },
  lineOf: (entry: [string, Entry]) => string,
): string[] {
  if (declared === undefined) {
    return [];
  }
  const lines = Object.entries(declared).map(lineOf);
  return lines.length === 0 ? [texts.empty] : [texts.title, ...lines];
}

function linesOfImages({ imageOrigins }: AppHostDeclarations): string[] {
  if (imageOrigins === undefined) {
    return [];
  }
  const origins = imageOrigins.map((origin) => nameOfHost(origin, 'an image origin'));
  return [
    origins.length === 0
      ? 'Give an image only an address with no server, such as `/photo.png`.'
      : `An image loads only from these servers: ${origins.join(', ')}. An address with no server, such as \`/photo.png\`, is also possible.`,
  ];
}

/** Writes the keys of `app` that an agent can change in the running app. */
function linesOfWritableKeys({ writableKeys }: FormatOptions): string[] {
  const [firstKey] = writableKeys;
  if (firstKey === undefined) {
    return [];
  }
  const keys = writableKeys.map((key) => `\`app.${key}\``).join(', ');
  const example = describeData({ op: 'setApp', path: `app.${firstKey}`, value: 'open' });
  return [
    `One more operation, \`setApp\` (\`path\`, \`value\`), changes a value of \`app\` in the running app, after the other operations of the list: \`${example}\`. You can change only: ${keys}. The running app also refuses a \`replace\` and a \`remove\` of each other key of \`app\`. An \`add\` of a new key is possible.`,
  ];
}

function linesOfScopeRoots({ scopeRoots }: FormatOptions): string[] {
  const names = scopeRoots.map((name) => `\`$${name}\``);
  return names.length === 0
    ? []
    : [`An expression also reads these names of the host: ${names.join(', ')}.`];
}

/**
 * Writes the part of the format text about the host: its requests, functions, events, validator
 * types and the servers of its images. It is the last part, because the parts before it are the
 * same for each host with the same widgets.
 *
 * Each name and each description of the host is data in double quotes. Only a name inside a type,
 * such as a key of an answer, has no quotes when it has only A-Z, a-z, 0-9, `_`, `$` and `-`. The
 * part never names `run` and `callers`, and it leaves out a request that only an agent can start.
 *
 * @param options - The checked options of the call.
 * @param isApp - `false` for one page body, where a widget names an event of the host.
 * @returns The lines. The list is empty when the host declares nothing.
 * @throws A `RangeError` for a description with more than 300 characters, because a cut one can
 * have the opposite meaning, and for a name with more than 200.
 */
export function linesOfHost(options: FormatOptions, isApp: boolean): string[] {
  const { declarations } = options;
  const { functions, hostEvents, validators } = declarations;
  const eventTitle = isApp
    ? 'The events of the host. A step `emit` sends one, and `on` of a widget can name one.'
    : 'The events of the host. `on` of a widget can name only these.';
  return [
    ...linesOfRequests(options),
    ...linesOfList(
      functions,
      {
        title: 'The functions of the host. An expression calls one: `$fn.<name>(...)`.',
        empty: 'The host has no functions.',
      },
      lineOfFunction,
    ),
    ...linesOfList(
      hostEvents,
      { title: eventTitle, empty: 'The host has no events.' },
      lineOfEvent,
    ),
    ...linesOfList(
      validators,
      {
        title:
          'Use only these types of a `validator`, also when the text above has other ones. A type with `Rules` here has only these rules.',
        empty: 'The host has no validators, so write no `validator`.',
      },
      lineOfValidator,
    ),
    ...linesOfImages(declarations),
    ...linesOfScopeRoots(options),
    ...linesOfWritableKeys(options),
  ];
}
