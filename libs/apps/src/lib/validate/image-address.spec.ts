import { describe, expect, it } from 'vitest';
import { canonicalOriginOf, faultOfImageAddress } from './image-address';

const ORIGINS: ReadonlySet<string> = new Set([
  'https://cdn.example.com',
  'http://localhost:4200',
  'https://img.example.org:8443',
]);
const NO_ORIGINS: ReadonlySet<string> = new Set();
const ONLY_HTTPS: ReadonlySet<string> = new Set(['https://cdn.example.com']);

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
    // A browser skips only the characters up to the space, so this is a path of the page.
    ['a path that starts with a no-break space', '\u00a0//evil.example.com/x.png'],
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
    ['a listed origin with control characters around it', '\u0001https://cdn.example.com\u0001'],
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
      'a server after two tabs between its slashes',
      '/\t\t/evil.example.com/x.png',
      originFault('https://evil.example.com'),
    ],
    [
      'a server after a control character',
      '\u0001https://evil.example.com/x.png',
      originFault('https://evil.example.com'),
    ],
    [
      'a listed server with a no-break space at its end',
      'https://cdn.example.com\u00a0/x.png',
      originFault('https://cdn.example.com\u00a0'),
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

  it('compares only the letters A to Z without their case, as a browser does', () => {
    // The small letter of a sigma at the end of a word has another form, and it is another server.
    const written = 'https://\u03bf\u03b4\u03bf\u03a3-shop.example.com';
    const origins = new Set(['https://\u03bf\u03b4\u03bf\u03c2-shop.example.com']);

    expect(faultOfImageAddress(`${written}/x.png`, origins)).toBe(originFault(written));
  });

  it('writes the origin of a long server name in full, and only the start of a longer text', () => {
    const name = `${'a'.repeat(60)}.`.repeat(4);
    // 253 characters are the limit for the name of a server.
    const longestOrigin = `https://${`${'a'.repeat(63)}.`.repeat(3)}${'a'.repeat(61)}:65535`;
    const longText = 'a'.repeat(1_000);

    expect(faultOfImageAddress(`https://${name}example.com/x.png`, ORIGINS)).toBe(
      originFault(`https://${name}example.com`),
    );
    expect(faultOfImageAddress(`${longestOrigin}/x.png`, ORIGINS)).toBe(originFault(longestOrigin));
    expect(faultOfImageAddress(`https://${longText}/x.png`, ORIGINS)).toBe(
      originFault(`https://${'a'.repeat(32)}...`),
    );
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
    ])('allows %s, because a result of the expression can make the address right', (address) => {
      expect(faultOfImageAddress(address, ORIGINS)).toBeUndefined();
    });

    it.each([
      '{{ $form.photo }}',
      '{{ $form.scheme }}://evil.example.com/x.png',
      'https{{ $form.rest }}',
      '/{{ $form.path }}',
      'img/{{ $form.id }}.png',
      'data:{{ $form.data }}',
      'data:image/png;base64,{{ $form.data }}',
    ])('allows %s when the list has no origin', (address) => {
      expect(faultOfImageAddress(address, NO_ORIGINS)).toBeUndefined();
    });

    it.each([
      ['https:{{ $form.rest }}', 'it starts with "https:"'],
      ['https:/{{ $form.rest }}', 'it starts with "https:"'],
      ['https://{{ $form.host }}/x.png', 'it starts with "https:"'],
      ['https://evil{{ $form.rest }}', 'it starts with "https:"'],
      ['HTTPS://evil.example.com{{ $form.path }}', 'it starts with "https:"'],
      ['http://evil.example.com{{ $form.path }}', 'it starts with "http:"'],
      ['//{{ $form.host }}/x.png', 'it starts with "//"'],
      ['//evil.example.com{{ $form.path }}', 'it starts with "//"'],
    ])('refuses %s when the list has no origin', (address, fault) => {
      expect(faultOfImageAddress(address, NO_ORIGINS)).toBe(fault);
    });

    it('compares the scheme with the schemes of the list', () => {
      const addressWith = (start: string) => `${start}cdn.example.com{{ $form.path }}`;

      expect(faultOfImageAddress(addressWith('http://'), ONLY_HTTPS)).toBe(
        'it starts with "http:"',
      );
      expect(faultOfImageAddress(addressWith('https://'), ONLY_HTTPS)).toBeUndefined();
      expect(faultOfImageAddress(addressWith('//'), ONLY_HTTPS)).toBeUndefined();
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

  /**
   * A generator of numbers from 0 to 1 that gives the same numbers in each run. `Math.imul` keeps
   * the product exact, so the numbers do not repeat after a short time.
   */
  function randomOf(seed: number): () => number {
    let state = seed;
    return () => {
      state = (Math.imul(state, 1_103_515_245) + 12_345) & 0x7fffffff;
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
    const allowedAddresses = new Set<string>();
    for (let index = 0; index < 20_000; index += 1) {
      const address = randomText(random, 6);
      if (faultOfImageAddress(address, ORIGINS) === undefined) {
        allowedAddresses.add(address);
        const wrongPages = PAGES.filter((page) => !isRightInBrowser(address, page));
        expect({ address, wrongPages }).toEqual({ address, wrongPages: [] });
      }
    }
    expect(allowedAddresses.size).toBeGreaterThan(3_000);
  });

  it.each([
    ['two schemes', ORIGINS],
    ['one scheme', ONLY_HTTPS],
    ['no origin', NO_ORIGINS],
  ])(
    'refuses an address with an expression only when no result of it is right, for a list with %s',
    (_name, origins) => {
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
      const refusedStarts = new Set<string>();
      for (let index = 0; index < 10_000; index += 1) {
        const start = randomText(random, 4);
        if (faultOfImageAddress(`${start}{{ $form.a }}`, origins) !== undefined) {
          refusedStarts.add(start);
          // The rule also refuses an address with a wrong form, which a browser can repair.
          const rightResults = results.filter((result) => {
            return faultOfImageAddress(`${start}${result}`, origins) === undefined;
          });
          expect({ start, rightResults }).toEqual({ start, rightResults: [] });
        }
      }
      expect(refusedStarts.size).toBeGreaterThan(1_000);
    },
  );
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
    [' https://cdn.example.com ', 'https://cdn.example.com'],
    ['https://cdn.example.com:65535', 'https://cdn.example.com:65535'],
    ['https://my_cdn-1.example.com', 'https://my_cdn-1.example.com'],
    ['https://b\u00fccher.example.com', 'https://b\u00fccher.example.com'],
    ['https://\u4f8b.example.com', 'https://\u4f8b.example.com'],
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
    'https://a.example.com,https://b.example.com',
    'https://a.example.com;',
    'https://cdn\u200b.example.com',
    'https://cdn.example.com:0443',
    'https://cdn.example.com:0',
    'https://cdn.example.com:65536',
    'https://cdn.example.com:443000',
    // A list with a capital letter outside A to Z would be equal to no address.
    'https://B\u00dcCHER.example.com',
  ])('gives no origin for %j', (text) => {
    expect(canonicalOriginOf(text)).toBeUndefined();
  });
});
