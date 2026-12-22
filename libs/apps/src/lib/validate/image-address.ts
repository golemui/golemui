import { quoteText } from '../decode/describe-value.js';

/** A browser skips each character up to this one at the start and at the end of an address. */
const LAST_SKIPPED_CODE = ' '.charCodeAt(0);
/** A browser removes each tab and each line end, also inside the name of a server. */
const REMOVED_CHARACTERS = /[\t\n\r]/g;
const SCHEME = /^([a-z][a-z0-9+.-]*):/i;
/** Two or more slashes, the server, and the character after the server. */
const SERVER = /^[/\\]{2,}([^/\\?#]*)([/\\?#])?/;
const IMAGE_TYPE = /^image\//i;
/** Each of these characters ends the type of a `data:` address. */
const END_OF_DATA_TYPE = /[,;]/;
/**
 * An origin that the list can have: a name or an IPv6 address in brackets, and then a port. A name
 * has no capital letter, because the rule compares only A to Z without their case.
 */
const ORIGIN =
  /^https?:\/\/(?:\[[\da-f:.]+\]|[\p{Ll}\p{Lm}\p{Lo}\p{M}\p{Nd}._-]+)(?::([1-9]\d*))?$/u;
const LARGEST_PORT = 65_535;
/** The length of an origin with the longest server name, 253 characters, and a port. */
const LONGEST_ORIGIN = 267;
/** A server with no scheme and no slashes before it. It can have a port and a path. */
const SERVER_ALONE = /^[^/\\:?#]+(?::\d+)?(?:[/\\?#]|$)/;
const TEMPLATE_START = '{{';

function withoutSkippedStart(text: string): string {
  let start = 0;
  while (start < text.length && text.charCodeAt(start) <= LAST_SKIPPED_CODE) {
    start += 1;
  }
  return text.slice(start);
}

function withoutSkippedEnd(text: string): string {
  let end = text.length;
  while (end > 0 && text.charCodeAt(end - 1) <= LAST_SKIPPED_CODE) {
    end -= 1;
  }
  return text.slice(0, end);
}

/**
 * Gives the origin in the form that the rule compares: the letters A to Z in lower case, no user
 * name and no default port. A server with another spelling, such as one with a `%`, is equal to no
 * origin of the list, so the rule refuses it.
 */
function originOf(scheme: string, server: string): string {
  // `toLowerCase` alone can give two different servers one name: it changes a capital sigma at the
  // end of a word into another letter than a browser does.
  const host = server
    .slice(server.lastIndexOf('@') + 1)
    .replace(/[A-Z]+/g, (letters) => letters.toLowerCase());
  const defaultPort = scheme === 'https' ? /:(?:443)?$/ : /:(?:80)?$/;
  return `${scheme}://${host.replace(defaultPort, '')}`;
}

/** The end of a server name decides who gets the request, so a message has the whole name. */
function quoteOrigin(origin: string): string {
  return origin.length <= LONGEST_ORIGIN ? JSON.stringify(origin) : quoteText(origin);
}

function hasOriginWithScheme(origins: ReadonlySet<string>, schemes: readonly string[]): boolean {
  return [...origins].some((origin) => {
    return schemes.some((scheme) => origin.startsWith(`${scheme}:`));
  });
}

function faultOfData(dataAddress: string, isWhole: boolean): string | undefined {
  // An expression can still change a type that has no end.
  const isKnown = isWhole || END_OF_DATA_TYPE.test(dataAddress);
  return IMAGE_TYPE.test(dataAddress) || !isKnown ? undefined : 'its data: type is no image';
}

/**
 * Says why the host does not allow the address of an image.
 *
 * An address with a `{{ }}` gets a fault only when no result of the expression can make it right.
 * An address with no scheme, such as `//cdn.example.com/x.png`, needs its server with `https` or
 * with `http`, because the page decides its scheme.
 *
 * The package runs where no global `URL` exists, so the function has rules of its own. In doubt it
 * gives a fault: a browser repairs `https:/a.example.com`, and the function does not.
 *
 * @param address - The address, as the document writes it.
 * @param allowedOrigins - The origins, each one in the form of {@link canonicalOriginOf}.
 * @returns The words for the fault, such as `it has the scheme "blob:"`. `undefined` for an
 * allowed address, and for one that an expression can make right.
 * @example
 * const origins = new Set(['https://cdn.example.com']);
 * faultOfImageAddress('https://cdn.example.com/x.png', origins); // undefined
 * faultOfImageAddress('https://a.example.com/{{ $form.id }}', origins);
 * // 'it has the origin "https://a.example.com"'
 */
export function faultOfImageAddress(
  address: string,
  allowedOrigins: ReadonlySet<string>,
): string | undefined {
  const templateStart = address.indexOf(TEMPLATE_START);
  const isWhole = templateStart === -1;
  const start = isWhole ? withoutSkippedEnd(address) : address.slice(0, templateStart);
  const written = withoutSkippedStart(start).replace(REMOVED_CHARACTERS, '');
  const scheme = SCHEME.exec(written)?.[1].toLowerCase();
  const afterScheme = scheme === undefined ? written : written.slice(scheme.length + 1);
  if (scheme === 'data') {
    return faultOfData(afterScheme, isWhole);
  }
  if (scheme !== undefined && scheme !== 'https' && scheme !== 'http') {
    return `it has the scheme ${quoteText(`${scheme}:`)}`;
  }
  const serverMatch = SERVER.exec(afterScheme);
  if (scheme === undefined && serverMatch === null) {
    return undefined;
  }
  const schemes = scheme === undefined ? ['https', 'http'] : [scheme];
  // With at most one slash, an expression can still write the server.
  const hasOpenServer =
    serverMatch === null ? /^[/\\]?$/.test(afterScheme) : serverMatch[2] === undefined;
  if (!isWhole && hasOpenServer) {
    return hasOriginWithScheme(allowedOrigins, schemes)
      ? undefined
      : `it starts with "${scheme === undefined ? '//' : `${scheme}:`}"`;
  }
  if (serverMatch === null) {
    return `it has no "//" after "${scheme}:"`;
  }
  const server = serverMatch[1];
  if (server === '') {
    return 'it names no server';
  }
  const origins = schemes.map((possibleScheme) => originOf(possibleScheme, server));
  return origins.some((origin) => allowedOrigins.has(origin))
    ? undefined
    : `it has the origin ${quoteOrigin(origins[0])}`;
}

/**
 * Gives the origin that a text names, in the form that {@link faultOfImageAddress} compares.
 *
 * @param text - An origin, an address of that origin, or a server with no scheme.
 * @returns For example `https://cdn.example.com`. A server with no scheme gets `https`. `undefined`
 * for a text that names no server of the schemes `https` and `http`, and for one with a wildcard.
 */
export function canonicalOriginOf(text: string): string | undefined {
  const trimmedText = withoutSkippedStart(withoutSkippedEnd(text));
  const written = SERVER_ALONE.test(trimmedText) ? `https://${trimmedText}` : trimmedText;
  const scheme = SCHEME.exec(written)?.[1].toLowerCase() ?? 'https';
  const server = SERVER.exec(written.replace(SCHEME, ''))?.[1] ?? '';
  const origin = originOf(scheme, server);
  const originMatch = ORIGIN.exec(origin);
  const isRight = originMatch !== null && Number(originMatch[1] ?? 0) <= LARGEST_PORT;
  return isRight ? origin : undefined;
}
