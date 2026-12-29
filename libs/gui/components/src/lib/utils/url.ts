// An allowlist of the protocols a link may navigate to, read by the URL parser: the parser strips
// the tabs, newlines and leading control characters that hide `javascript:` from a string match.
const SAFE_PROTOCOLS = new Set(['http:', 'https:', 'mailto:', 'tel:']);

// A fixed base, not `document.baseURI`, so the check runs on the server too. A relative path, a
// `?query`, a `#fragment` or a `//host` resolves against it and passes.
const BASE = 'https://golemui.invalid/';

/** The href if its protocol is safe to navigate to, otherwise undefined. */
export function safeHref(value: string | undefined): string | undefined {
  if (!value) return undefined;
  try {
    // An expression can give an object whose text is another one at each read. So the text is read
    // one time, and the checked text is the one that the link gets.
    const href = String(value);
    return SAFE_PROTOCOLS.has(new URL(href, BASE).protocol) ? href : undefined;
  } catch {
    return undefined;
  }
}
