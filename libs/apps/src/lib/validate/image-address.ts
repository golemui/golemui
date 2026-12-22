import { quoteText } from '../decode/describe-value.js';

/** A browser skips white space and control characters at the start of an address. */
const SKIPPED_START = /^[\p{Cc}\s]+/u;
/** A browser removes each tab and each line end, also inside the name of a server. */
const REMOVED_CHARACTERS = /[\t\n\r]/g;
const SCHEME = /^([a-z][a-z0-9+.-]*):/i;
/** Two or more slashes, the server, and the character after the server. */
const SERVER = /^[/\\]{2,}([^/\\?#]*)([/\\?#])?/;
const IMAGE_TYPE = /^image\//i;
/** Each of these characters ends the type of a `data:` address. */
const END_OF_DATA_TYPE = /[,;]/;
/**
 * An origin that the list can have: a name or an IPv6 address in brackets, and then a port. `*` is
 * no wildcard for the rule, so no name has it.
 */
const ORIGIN = /^https?:\/\/(?:\[[\da-f:.]+\]|[^\s*%'"<>|^`{}[\]:@\p{Cc}]+)(?::\d+)?$/u;
/** A server with no scheme and no slashes before it. It can have a port and a path. */
const SERVER_ALONE = /^[^/\\:?#]+(?::\d+)?(?:[/\\?#]|$)/;
const TEMPLATE_START = '{{';

/**
 * Gives the origin in the form that the rule compares: in lower case, with no user name and with
 * no default port. A server with another spelling, such as one with a `%`, is equal to no origin
 * of the list, so the rule refuses it.
 */
function originOf(scheme: string, server: string): string {
  const host = server.slice(server.lastIndexOf('@') + 1).trimEnd();
  const defaultPort = scheme === 'https' ? /:(?:443)?$/ : /:(?:80)?$/;
  return `${scheme}://${host.toLowerCase().replace(defaultPort, '')}`;
}

function faultOfData(dataAddress: string, isWhole: boolean): string | undefined {
  // An expression can still change a type that has no end.
  const isKnown = isWhole || END_OF_DATA_TYPE.test(dataAddress);
  return IMAGE_TYPE.test(dataAddress) || !isKnown ? undefined : 'its data: type is no image';
}

/**
 * Says why the host does not allow the address of an image.
 *
 * An address of the page itself, such as `/photo.png`, is allowed, and so is a `data:` address of
 * an image. An address with a server is allowed when the list has its origin. An address with no
 * scheme, such as `//cdn.example.com/x.png`, is allowed when the list has its server with `https`
 * or with `http`, because the page decides its scheme.
 *
 * For an address with a `{{ }}`, the function reads the text before the first `{{`. It gives a
 * fault only when no result of the expression can change that fault.
 *
 * The package runs where no global `URL` exists, so the function reads the address with a few
 * rules of its own. In doubt it gives a fault: a browser repairs `https:/a.example.com`, and the
 * function does not.
 *
 * @param address - The address, as the document writes it.
 * @param allowedOrigins - The origins, each one in the form of {@link canonicalOriginOf}.
 * @returns The words for the fault, such as `it has the scheme "blob:"`. `undefined` for an
 * allowed address, and for one that depends on an expression.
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
  const written = (isWhole ? address : address.slice(0, templateStart))
    .replace(SKIPPED_START, '')
    .replace(REMOVED_CHARACTERS, '');
  const scheme = SCHEME.exec(written)?.[1].toLowerCase();
  const afterScheme = scheme === undefined ? written : written.slice(scheme.length + 1);
  if (scheme === 'data') {
    return faultOfData(afterScheme, isWhole);
  }
  if (scheme !== undefined && scheme !== 'https' && scheme !== 'http') {
    return `it has the scheme ${quoteText(`${scheme}:`)}`;
  }
  const serverMatch = SERVER.exec(afterScheme);
  if (serverMatch === null) {
    // With at most one slash after the scheme, an expression can still write the server.
    const isOpen = !isWhole && /^[/\\]?$/.test(afterScheme);
    return scheme === undefined || isOpen ? undefined : `it has no "//" after "${scheme}:"`;
  }
  const [, server, characterAfterServer] = serverMatch;
  if (!isWhole && characterAfterServer === undefined) {
    return undefined;
  }
  if (server === '') {
    return 'it names no server';
  }
  const schemes = scheme === undefined ? ['https', 'http'] : [scheme];
  const origins = schemes.map((possibleScheme) => originOf(possibleScheme, server));
  return origins.some((origin) => allowedOrigins.has(origin))
    ? undefined
    : `it has the origin ${quoteText(origins[0])}`;
}

/**
 * Gives the origin that a text names, in the form that {@link faultOfImageAddress} compares.
 *
 * @param text - An origin, an address of that origin, or a server with no scheme.
 * @returns For example `https://cdn.example.com`. `undefined` for a text that names no server of
 * the schemes `https` and `http`, and for one with a wildcard.
 */
export function canonicalOriginOf(text: string): string | undefined {
  const written = SERVER_ALONE.test(text) ? `https://${text}` : text;
  const scheme = SCHEME.exec(written)?.[1].toLowerCase() ?? 'https';
  const server = SERVER.exec(written.replace(SCHEME, ''))?.[1] ?? '';
  const origin = originOf(scheme, server);
  return ORIGIN.test(origin) ? origin : undefined;
}
