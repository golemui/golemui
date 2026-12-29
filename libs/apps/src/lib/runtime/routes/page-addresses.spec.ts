import { describe, expect, it, vi } from 'vitest';
import type { AppDocument } from '../../format/app-document.js';
import {
  addressOfPage,
  createPageAddresses,
  isSamePage,
  isSameRoute,
  pathsThatWinAgainst,
} from './page-addresses.js';

/** A document with one page for each path. The id of the page is the name in the object. */
function documentWith(paths: { [id: string]: string }, start = Object.keys(paths)[0]): AppDocument {
  const pages = Object.fromEntries(
    Object.entries(paths).map(([id, path]) => [id, { path, body: [] }]),
  );
  return { formatVersion: 1, start: `pages.${start}`, pages };
}

/** Reads the address with the pages in both orders. The order never counts. */
function find(paths: { [id: string]: string }, address: string, start?: string) {
  const document = documentWith(paths, start ?? Object.keys(paths)[0]);
  const reversed = {
    ...document,
    pages: Object.fromEntries(Object.entries(document.pages).reverse()),
  };
  const found = createPageAddresses().find(document, address);
  expect(createPageAddresses().find(reversed, address)).toEqual(found);
  return found;
}

const CUSTOMERS = {
  customers: '/customers',
  customer: '/customers/:id',
  newCustomer: '/customers/new',
  orders: '/customers/:id/orders/:order',
};

describe('the page of an address', () => {
  it.each([
    ['/customers', 'customers', {}],
    ['/customers/', 'customers', {}],
    ['/customers/42', 'customer', { id: '42' }],
    ['/customers/42/', 'customer', { id: '42' }],
    ['/customers/new', 'newCustomer', {}],
    ['/customers/n%65w', 'newCustomer', {}],
    ['/customers/New', 'customer', { id: 'New' }],
    ['/customers/__proto__', 'customer', { id: '__proto__' }],
    ['/customers/a%2Fb%20c', 'customer', { id: 'a/b c' }],
    ['/customers/42/orders/7', 'orders', { id: '42', order: '7' }],
  ])('of %s is the page %s', (address, page, params) => {
    expect(find(CUSTOMERS, address)).toEqual({ route: { page, params, query: {} } });
  });

  it.each([
    '/nothing',
    '/customers/42/orders',
    '/customers//',
    '//customers',
    '/customers/.',
    '/customers/..',
    '/customers/%2e%2E',
    '/',
    '',
    'customers',
    'app/customers',
    'https://example.com/customers',
    '/\\customers',
    '/cust\tomers',
    '/cust\nomers',
    '/cust\romers',
  ])('of %j is the page start, because no page has it', (address) => {
    expect(find({ home: '/home', all: '/:kind/:id', ...CUSTOMERS }, address)).toEqual({
      route: { page: 'home', params: {}, query: {} },
      fault: 'noPage',
    });
  });

  it.each([
    ['/customers/42#notes', {}],
    ['/customers/42?tab=a#notes?tab=b', { tab: 'a' }],
    ['/customers/42/#', {}],
  ])('of %s does not have the part after `#`', (address, query) => {
    expect(find(CUSTOMERS, address)).toEqual({
      route: { page: 'customer', params: { id: '42' }, query },
    });
  });

  it('is the page with the path `/` for the root', () => {
    expect(find({ orders: '/orders', home: '/' }, '/?tab=1').route).toEqual({
      page: 'home',
      params: {},
      query: { tab: '1' },
    });
  });

  it.each(['//', '//?tab=1', '///'])(
    'of %s is no page, because a browser looks for another server there',
    (address) => {
      expect(find({ orders: '/orders', home: '/' }, address)).toMatchObject({
        route: { page: 'orders' },
        fault: 'noPage',
      });
    },
  );

  it.each(['/customers/%E0%A4%A', '/%', '/customers/%zz/orders/7'])(
    'of %s is the page start, because the address cannot be decoded',
    (address) => {
      expect(find(CUSTOMERS, address)).toEqual({
        route: { page: 'customers', params: {}, query: {} },
        fault: 'notDecodable',
      });
    },
  );

  it.each([
    ['fewer params', { a: '/:kind/:id', b: '/orders/:id' }, '/orders/new', 'b'],
    ['fewer params, before the first fixed part', { a: '/x/:b/:c', b: '/:a/b/c' }, '/x/b/c', 'b'],
    ['no param', { a: '/orders/:id', b: '/:kind/new', c: '/orders/new' }, '/orders/new', 'c'],
    ['the first fixed part', { a: '/:kind/new', b: '/orders/:id' }, '/orders/new', 'b'],
    ['fixed part 2 of 3', { a: '/x/:b/c/:d', b: '/x/b/:c/:d' }, '/x/b/c/d', 'b'],
    ['a later fixed part', { a: '/:a/b/:c/d', b: '/:a/b/c/:d' }, '/a/b/c/d', 'b'],
  ])('is the page with %s when two pages have the address', (_rule, paths, address, page) => {
    expect(find(paths, address).route.page).toBe(page);
  });

  it('compares each letter in its composed form, and gives a param as it is written', () => {
    const composed = '\u00e9';
    const decomposed = 'e\u0301';
    const paths = { list: `/caf${composed}`, one: `/caf${decomposed}/:id` };

    expect(find(paths, `/caf${encodeURIComponent(decomposed)}`).route.page).toBe('list');
    expect(find(paths, `/caf${composed}/${decomposed}`).route).toEqual({
      page: 'one',
      params: { id: decomposed },
      query: {},
    });
  });

  it('composes the letters of an address one time, and not for each page', () => {
    const paths = Array.from({ length: 50 }, (_, index) => [`p${index}`, `/page${index}`]);
    const document = documentWith(Object.fromEntries(paths));
    const addresses = createPageAddresses();
    addresses.find(document, '/page49');
    const normalize = vi.spyOn(String.prototype, 'normalize');

    addresses.find(document, '/nothing');

    expect(normalize).toHaveBeenCalledTimes(1);
    normalize.mockRestore();
  });

  it('is the same page in both orders for two paths that differ only in one letter form', () => {
    const { route } = find({ start: '/', a: '/caf\u00e9', b: '/cafe\u0301' }, '/caf%C3%A9');

    expect(route.page).toBe('b');
  });

  it('reads each value of the query, also the names of members of an object', () => {
    const query = '?__proto__=1&constructor=2&a=b=c?d&a+b=%26&empty&twice=1&twice=2&wrong=%E0%A4%A';

    const { route } = find(CUSTOMERS, `/customers${query}`);

    expect(Object.entries(route.query)).toEqual([
      ['__proto__', '1'],
      ['constructor', '2'],
      ['a', 'b=c?d'],
      ['a b', '&'],
      ['empty', ''],
      ['twice', '2'],
      ['wrong', '\uFFFD%A'],
    ]);
    expect(Object.getPrototypeOf(route.query)).toBe(Object.prototype);
  });

  it('keeps the query for the page start', () => {
    expect(find(CUSTOMERS, '/nothing?tab=1').route).toEqual({
      page: 'customers',
      params: {},
      query: { tab: '1' },
    });
  });

  it('follows a document with other pages', () => {
    const addresses = createPageAddresses();
    addresses.find(documentWith({ home: '/' }), '/orders');

    const later = addresses.find(documentWith({ home: '/', orders: '/orders' }), '/orders');

    expect(later.route.page).toBe('orders');
  });
});

describe('the address of a page', () => {
  const address = (params: any, query?: any, path = '/customers/:id') =>
    addressOfPage('customer', { path }, params, query);

  it.each([
    [{ id: 42 }, '/customers/42'],
    [{ id: '0' }, '/customers/0'],
    [{ id: 0 }, '/customers/0'],
    [{ id: 'a/b?c#d e' }, '/customers/a%2Fb%3Fc%23d%20e'],
    [{ id: '%41' }, '/customers/%2541'],
    [{ id: '...' }, '/customers/...'],
    [{ id: '__proto__', other: 1 }, '/customers/__proto__'],
  ])('has the params %j', (params, expected) => {
    expect(address(params)).toBe(expected);
  });

  it.each([
    ['nothing', {}],
    ['only a name that each object has', Object.create({ id: 1 })],
    ['null', { id: null }],
    ['an empty text', { id: '' }],
    ['.', { id: '.' }],
    ['..', { id: '..' }],
    ['a boolean', { id: true }],
    ['a list', { id: ['secret'] }],
    ['an object', { id: { secret: 1 } }],
    ['no number', { id: NaN }],
    ['an endless number', { id: Infinity }],
    ['half of a character', { id: 'secret\uD800' }],
  ])('is a failure of the step for %s', (_name, params) => {
    const call = () => address(params);

    expect(call).toThrow(
      expect.objectContaining({
        kind: 'stepFailure',
        code: 'STEP_FAILED',
        error: {
          message:
            'The param "id" of the page "customer" needs a text or a number. It cannot be empty, "." ' +
            'or "..", and no character of it can be cut.',
        },
      }),
    );
  });

  it('has the query, and leaves out a key with null', () => {
    const query = { sort: 'name & age', page: 2, open: false, empty: '', none: null };

    expect(address({ id: 1 }, query)).toBe(
      '/customers/1?sort=name+%26+age&page=2&open=false&empty=',
    );
    expect(address({ id: 1 }, { none: null, other: undefined })).toBe('/customers/1');
  });

  it.each([[['secret']], [{ secret: 1 }], [NaN]])(
    'is a failure of the step for the value %j in the query',
    (value) => {
      expect(() => address({ id: 1 }, { sort: value })).toThrow(
        expect.objectContaining({
          code: 'STEP_FAILED',
          error: { message: 'The value "sort" of the query needs a text, a number or a boolean.' },
        }),
      );
    },
  );

  it('encodes the letters of the path, and has no part for the root', () => {
    expect(address({}, undefined, '/caf\u00e9/~a')).toBe('/caf%C3%A9/~a');
    expect(address({}, { a: 1 }, '/')).toBe('/?a=1');
  });
});

describe('two routes', () => {
  const route = { page: 'a', params: { id: '1' }, query: { x: '1', y: '2' } };

  it('are the same with the query in another order', () => {
    expect(isSameRoute(route, { ...route, query: { y: '2', x: '1' } })).toBe(true);
  });

  it.each([
    ['another value', { x: '1', y: '3' }],
    ['one key less', { x: '1' }],
    ['one key more', { x: '1', y: '2', z: '3' }],
    ['another key', { x: '1', z: '2' }],
  ])('are different with %s in the query, and they are the same page', (_name, query) => {
    expect(isSameRoute(route, { ...route, query })).toBe(false);
    expect(isSamePage(route, { ...route, query })).toBe(true);
  });

  it('are other pages with another page or another param', () => {
    expect(isSamePage(route, { ...route, page: 'b' })).toBe(false);
    expect(isSamePage(route, { ...route, params: { id: '2' } })).toBe(false);
  });

  it('reads no member of an object as a param', () => {
    const inherited = { page: 'a', params: { toString: '1' }, query: {} };

    expect(isSamePage(inherited, { ...inherited, params: { constructor: '1' } })).toBe(false);
  });
});

describe('the pages that open for an address of another page', () => {
  const winnersOf = (path: string, others: { [id: string]: string }) => {
    const pages = Object.fromEntries(
      Object.entries({ page: path, ...others }).map(([id, other]) => [
        id,
        { path: other, body: [] },
      ]),
    );
    const winners = pathsThatWinAgainst(pages, 'page');
    expect(winners).toEqual(winners.map(({ id }) => ({ id, path: others[id] })));
    return winners.map(({ id }) => id);
  };

  it.each<[string, { [id: string]: string }, string[]]>([
    ['/orders/:id', { fixed: '/orders/new', other: '/customers/new' }, ['fixed']],
    ['/orders/:id', { longer: '/orders/new/lines', root: '/' }, []],
    ['/orders/new', { param: '/orders/:id' }, []],
    ['/:a/:b', { first: '/orders/:id', second: '/:list/new' }, ['first', 'second']],
  ])('are found for %s among %j', (path, others, winners) => {
    expect(winnersOf(path, others).sort()).toEqual(winners);
  });
});
