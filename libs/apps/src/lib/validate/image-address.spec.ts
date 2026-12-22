import { describe, expect, it } from 'vitest';
import { canonicalOriginOf, faultOfImageAddress } from './image-address';

const ORIGINS: ReadonlySet<string> = new Set([
  'https://cdn.example.com',
  'http://localhost:4200',
  'https://img.example.org:8443',
]);
const NO_ORIGINS: ReadonlySet<string> = new Set();

function originFault(origin: string): string {
  return `it has the origin "${origin}"`;
}

describe('faultOfImageAddress', () => {
  it.each([
    ['an absolute path', '/img/photo.png'],
    ['a relative path', 'img/photo.png'],
    ['a relative path with dots', '../photo.png'],
    ['a query', '?photo=1'],
    ['a path with a colon after a slash', 'img/12:30.png'],
    ['a path with an address in its query', '/resize?url=https://evil.example.com/x.png'],
    ['an empty text', ''],
    ['an image in the text', 'data:image/png;base64,AAAA'],
    ['an SVG image in the text, with capital letters', 'DATA:Image/svg+xml,%3Csvg/%3E'],
  ])('allows %s when the list has no origin', (_name, address) => {
    expect(faultOfImageAddress(address, NO_ORIGINS)).toBeUndefined();
  });

  it.each([
    ['a listed origin', 'https://cdn.example.com/x.png'],
    ['a listed origin alone', 'https://cdn.example.com'],
    ['a listed origin with a query', 'https://cdn.example.com?x=1'],
    ['a listed origin with capital letters', 'HTTPS://CDN.Example.com/x.png'],
    ['a listed origin with its default port', 'https://cdn.example.com:443/x.png'],
    ['a listed origin with an empty port', 'https://cdn.example.com:/x.png'],
    ['a listed origin with a port', 'https://img.example.org:8443/x.png'],
    ['a listed origin with a user name', 'https://eva@cdn.example.com/x.png'],
    ['a listed origin with white space around it', ' \n https://cdn.example.com \n'],
    ['a server with no scheme', '//cdn.example.com/x.png'],
    ['a server with no scheme that is listed with http', '//localhost:4200/x.png'],
  ])('allows %s', (_name, address) => {
    expect(faultOfImageAddress(address, ORIGINS)).toBeUndefined();
  });

  it.each([
    ['another server', 'https://evil.example.com/x.png', originFault('https://evil.example.com')],
    ['another scheme', 'http://cdn.example.com/x.png', originFault('http://cdn.example.com')],
    [
      'another port',
      'https://cdn.example.com:8443/x.png',
      originFault('https://cdn.example.com:8443'),
    ],
    [
      'the default port of the other scheme',
      'https://cdn.example.com:80/x.png',
      originFault('https://cdn.example.com:80'),
    ],
    [
      'a server below a listed one',
      'https://a.cdn.example.com/x.png',
      originFault('https://a.cdn.example.com'),
    ],
    [
      'a listed server as the start of another one',
      'https://cdn.example.com.evil.example.net/x.png',
      originFault('https://cdn.example.com.evil.example.net'),
    ],
    [
      'a listed server as a user name',
      'https://cdn.example.com@evil.example.net/x.png',
      originFault('https://evil.example.net'),
    ],
    [
      'a listed server as a user name, with two signs',
      'https://a@cdn.example.com@evil.example.net',
      originFault('https://evil.example.net'),
    ],
    [
      'a server with no scheme',
      '//evil.example.com/x.png',
      originFault('https://evil.example.com'),
    ],
    [
      'a server with the wrong slashes',
      '\\\\evil.example.com\\x.png',
      originFault('https://evil.example.com'),
    ],
    [
      'a server after more than two slashes',
      'https:////evil.example.com/x.png',
      originFault('https://evil.example.com'),
    ],
    [
      'a server with a line end inside it',
      'https://evil.exam\nple.com/x.png',
      originFault('https://evil.example.com'),
    ],
    [
      'a server after a tab between its slashes',
      '/\t/evil.example.com/x.png',
      originFault('https://evil.example.com'),
    ],
    [
      'a server after a control character',
      '\u0001https://evil.example.com/x.png',
      originFault('https://evil.example.com'),
    ],
    ['a scheme with no slashes', 'https:evil.example.com/x.png', 'it has no "//" after "https:"'],
    ['a scheme with one slash', 'http:/evil.example.com/x.png', 'it has no "//" after "http:"'],
    ['a scheme alone', 'https:', 'it has no "//" after "https:"'],
    ['no server', 'https:///?x', 'it names no server'],
    ['a script', 'javascript:alert(1)', 'it has the scheme "javascript:"'],
    ['a script with a tab inside', 'java\tscript:alert(1)', 'it has the scheme "javascript:"'],
    [
      'an address of the memory of the page',
      'blob:https://cdn.example.com/1',
      'it has the scheme "blob:"',
    ],
    ['the path of a disk', 'C:\\photo.png', 'it has the scheme "c:"'],
    ['a page in the text', 'data:text/html,x', 'its data: type is no image'],
    ['data with no type', 'data:,x', 'its data: type is no image'],
  ])('refuses %s', (_name, address, fault) => {
    expect(faultOfImageAddress(address, ORIGINS)).toBe(fault);
  });

  describe('with an expression', () => {
    it.each([
      '{{ $form.photo }}',
      ' {{ $form.photo }}',
      '{{ $form.host }}/x.png',
      '{{ $form.scheme }}://evil.example.com/x.png',
      'htt{{ $form.rest }}',
      'https{{ $form.rest }}',
      'https:{{ $form.rest }}',
      'https:/{{ $form.rest }}',
      'https://{{ $form.host }}/x.png',
      'https://evil{{ $form.rest }}',
      'https://evil.example.com{{ $form.path }}',
      'https://evil.example.com:80{{ $form.path }}',
      '/{{ $form.path }}',
      '//{{ $form.host }}/x.png',
      '/img/{{ $form.id }}.png',
      'img/{{ $form.id }}.png',
      'data:{{ $form.data }}',
      'data:ima{{ $form.data }}',
      'data:image/png;base64,{{ $form.data }}',
    ])('allows %s, because the text before it names no server', (address) => {
      expect(faultOfImageAddress(address, NO_ORIGINS)).toBeUndefined();
    });

    it.each([
      ['https://evil.example.com/{{ $form.id }}.png', originFault('https://evil.example.com')],
      ['https://evil.example.com?card={{ $form.card }}', originFault('https://evil.example.com')],
      ['https://evil.example.com#{{ $form.card }}', originFault('https://evil.example.com')],
      ['//evil.example.com\\{{ $form.card }}', originFault('https://evil.example.com')],
      ['https:evil.example.com/{{ $form.card }}', 'it has no "//" after "https:"'],
      ['javascript:{{ $form.code }}', 'it has the scheme "javascript:"'],
      ['data:text/html,{{ $form.page }}', 'its data: type is no image'],
      ['data:,{{ $form.page }}', 'its data: type is no image'],
    ])('refuses %s, because the text before it says enough', (address, fault) => {
      expect(faultOfImageAddress(address, ORIGINS)).toBe(fault);
    });

    it('allows a listed origin before an expression', () => {
      const address = 'https://cdn.example.com/{{ $form.id }}.png';

      expect(faultOfImageAddress(address, ORIGINS)).toBeUndefined();
    });
  });
});

describe('faultOfImageAddress, against the reader of addresses of a browser', () => {
  const PIECES = [
    'https:', 'http:', 'HTTPS:', 'data:', 'data:image/png,', 'blob:', 'javascript:', 'a:', ':',
    '/', '//', '\\', '///', '.', '..', '?', '#', '@', ':443', ':80', ':8443', ':', ' ', '\t', '\n',
    '\u0001', 'cdn.example.com', 'CDN.example.com', 'evil.example.net', 'localhost:4200',
    'img.example.org', 'x.png', 'eva', '%2F', '%65vil', '\u00e9', '[::1]', '*',
  ]; // prettier-ignore
  const PAGES = ['https://page.example.net/a/b', 'http://page.example.net/a/b'];

  /** A generator of numbers from 0 to 1 that gives the same numbers in each run. */
  function randomOf(seed: number): () => number {
    let state = seed;
    return () => {
      state = (state * 1_103_515_245 + 12_345) % 2_147_483_648;
      return state / 2_147_483_648;
    };
  }

  function randomText(random: () => number, longest: number): string {
    const count = Math.floor(random() * (longest + 1));
    return Array.from({ length: count }, () => PIECES[Math.floor(random() * PIECES.length)]).join(
      '',
    );
  }

  /** Says if a browser that shows the page loads the image from a place that the host allows. */
  function isRightInBrowser(address: string, page: string): boolean {
    const url = URL.canParse(address, page) ? new URL(address, page) : undefined;
    if (url === undefined) {
      // A browser loads nothing.
      return true;
    }
    if (url.protocol === 'data:') {
      return /^image\//i.test(url.pathname);
    }
    const isListed = ORIGINS.has(url.origin);
    // The page gives its scheme to an address with no scheme, and the server is the same.
    const isListedServer = [...ORIGINS].some((origin) => new URL(origin).hostname === url.hostname);
    const hasScheme = /^[\p{Cc} ]*h[\t\n]*t/iu.test(address);
    return url.origin === new URL(page).origin || isListed || (!hasScheme && isListedServer);
  }

  it('allows only addresses that a browser loads from an allowed place', () => {
    const random = randomOf(1);
    let allowedCount = 0;
    for (let index = 0; index < 20_000; index += 1) {
      const address = randomText(random, 6);
      if (faultOfImageAddress(address, ORIGINS) === undefined) {
        allowedCount += 1;
        const wrongPages = PAGES.filter((page) => !isRightInBrowser(address, page));
        expect({ address, wrongPages }).toEqual({ address, wrongPages: [] });
      }
    }
    expect(allowedCount).toBeGreaterThan(5_000);
  });

  it('refuses an address with an expression only when no result of it is right', () => {
    const random = randomOf(2);
    const results = [
      '',
      'x',
      '/x',
      '//cdn.example.com/',
      '@cdn.example.com/',
      '://cdn.example.com/',
    ];
    results.push('cdn.example.com/', '.example.com/', 'ge/png,', 'image/png,');
    let refusedCount = 0;
    for (let index = 0; index < 20_000; index += 1) {
      const start = randomText(random, 4);
      if (faultOfImageAddress(`${start}{{ $form.a }}`, ORIGINS) !== undefined) {
        refusedCount += 1;
        // The rule also refuses an address with a wrong form, which a browser can repair.
        const rightResults = results.filter((result) => {
          return faultOfImageAddress(`${start}${result}`, ORIGINS) === undefined;
        });
        expect({ start, rightResults }).toEqual({ start, rightResults: [] });
      }
    }
    expect(refusedCount).toBeGreaterThan(3_000);
  });
});

describe('canonicalOriginOf', () => {
  it.each([
    ['https://cdn.example.com', 'https://cdn.example.com'],
    ['http://localhost:4200', 'http://localhost:4200'],
    ['https://[::1]:8443', 'https://[::1]:8443'],
    ['HTTPS://CDN.example.com', 'https://cdn.example.com'],
    ['https://cdn.example.com:443', 'https://cdn.example.com'],
    ['http://cdn.example.com:80', 'http://cdn.example.com'],
    ['https://cdn.example.com/', 'https://cdn.example.com'],
    ['https://cdn.example.com/img?x#y', 'https://cdn.example.com'],
    ['https://eva@cdn.example.com', 'https://cdn.example.com'],
    ['cdn.example.com', 'https://cdn.example.com'],
    ['cdn.example.com/img', 'https://cdn.example.com'],
    ['localhost:4200', 'https://localhost:4200'],
    ['//cdn.example.com', 'https://cdn.example.com'],
  ])('reads %s as %s', (text, origin) => {
    expect(canonicalOriginOf(text)).toBe(origin);
  });

  it.each([
    '',
    '*',
    'https://',
    'https://*.example.com',
    'https://cdn example.com',
    'data:',
    'blob:https://cdn.example.com',
    'ftp://cdn.example.com',
    '/img',
    "'self'",
    'https://localhost:42x',
    'https://localhost:4200:80',
    'https://[::1',
    'https://::1',
    'https://eva@',
  ])('gives no origin for %j', (text) => {
    expect(canonicalOriginOf(text)).toBeUndefined();
  });
});
