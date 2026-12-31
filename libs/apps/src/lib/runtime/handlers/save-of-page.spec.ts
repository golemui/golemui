import { describe, expect, it } from 'vitest';
import type { JsonObject } from '../../format/json-value.js';
import { isSaveOfPage, type RecordOfPage } from './save-of-page.js';

const DATA = {
  id: 'r_1',
  notes: 'typed',
  customer: { id: 'c_1', name: 'typed', address: { id: 'a_1', city: 'typed' } },
  lines: [
    { id: 1, price: '5' },
    { id: 2, price: 'typed' },
  ],
};
const PAGE: RecordOfPage = { args: { id: 'r_1' }, data: DATA, record: DATA, written: {} };

/** A page that shows this data. */
const pageWith = (data: JsonObject, args: JsonObject = {}) => ({ args, data, record: data });

/** The same data when the inputs for the ids are hidden. */
const WITH_HIDDEN_IDS = {
  notes: 'typed',
  customer: { name: 'typed' },
  lines: [{ price: '5' }, { price: 'typed' }],
};

describe('a request that sends the notes', () => {
  const isSave = (args: JsonObject, page: Partial<RecordOfPage> = {}) =>
    isSaveOfPage(args, ['notes'], { ...PAGE, ...page });

  it.each<[string, JsonObject, Partial<RecordOfPage>?]>([
    ['the same id', { id: 'r_1', order: {} }],
    ['the same id in the only arg', { order: DATA }],
    ['only the id of a part', { customer: { id: 'c_1' }, code: 'r_1', notes: 'a' }],
    ['the same id as a number', { id: 7 }, pageWith({ id: '7' })],
    ['the id of the data', { id: 7 }, pageWith({ id: 7 }, { id: 'my-post' })],
    ['the name in the source', { id: 'my-post' }, pageWith({ id: 7 }, { slug: 'my-post' })],
    [
      'the name in an object of the source',
      { id: 'my-post' },
      pageWith({ id: 7 }, { shop: 7, where: { slug: 'my-post' } }),
    ],
    ['the id of a new line and the `orderId` of the page', { id: 'l_9', orderId: 'r_1' }],
    ['the same in the only arg', { line: { id: 'l_9', order_id: 'r_1' } }],
    ['the same in an object', { id: 'l_9', line: { orderID: 'r_1' } }],
    ['the id of a new line and the page as `order`', { id: 'l_9', order: { id: 'r_1' } }],
    ['the id of a new line and the text id of the page as `order`', { id: 'l_9', order: 'r_1' }],
    [
      'the name in the source, and another arg of it has the number of the page',
      { id: 'first-order' },
      { ...pageWith({ id: 7 }), args: { shopId: 7, id: 'first-order' } },
    ],
    [
      'the id of a new line and the number of the source',
      { id: 'l_9', number: 1001 },
      { args: { number: '1001' } },
    ],
    [
      'the id of a new comment and the `slug` of the source',
      { id: 'c_5', slug: 'my-post' },
      { args: { slug: 'my-post' } },
    ],
    ['the same in an object of the line', { id: 'l_9', line: { name: 'a', order: { id: 'r_1' } } }],
    ['the name in the source as `userId`', { id: 'l_9', userId: 'me' }, { args: { id: 'me' } }],
    ['no id', { order: { notes: 'a' } }],
    ['another code', { code: 'B' }, pageWith({ id: 1, code: 'A' }, { code: 'A' })],
    ['an empty id', { id: '', order: {} }],
    ['`null` as the id', { id: null }],
    ['the sent object at the key of the id', { id: { name: 'a' } }],
    ['the first id', { id: 'r_9' }, pageWith({ id: null, notes: 'a' }, { id: 'new' })],
    ['the first id in place of 0', { id: 9 }, pageWith({ id: 0, notes: 'a' }, { id: 'new' })],
    [
      'the first id in place of zeros',
      { id: 'r_9' },
      pageWith({ id: '00000000-0000-0000-0000-000000000000' }),
    ],
    ['an id that the user typed', { id: 'R_9' }, { data: { ...DATA, id: 'r_9' } }],
    [
      'the first id that the user typed',
      { id: 'R_9' },
      { data: { id: 'r_9', notes: 'a' }, record: { id: null, notes: null } },
    ],
    ['an id that a step wrote', { id: 'R_9' }, { written: { id: { ...DATA, id: 'R_9' } } }],
    [
      'a new id after a step removed the one of before',
      { id: 'r_9' },
      { written: { id: { ...DATA, id: null } } },
    ],
  ])('and %s is a save', (_name, args, page) => {
    expect(isSave(args, page)).toBe(true);
  });

  it.each<[string, JsonObject, Partial<RecordOfPage>?]>([
    ['another id', { id: 'r_2', order: {} }],
    ['another id in the only arg', { order: { id: 'r_2' } }],
    ['another id and another `orderId`', { id: 'l_9', orderId: 'r_2' }],
    ['another id and the number of the page as `paid`', { id: 8, paid: 7 }, pageWith({ id: 7 })],
    ['the same with texts', { id: '8', paid: '7' }, pageWith({ id: '7' })],
    [
      'another id and an empty `parentId`',
      { id: 8, parentId: null },
      pageWith({ id: 7 }, { slug: 'my-post', version: null }),
    ],
    ['another id, and the input for the id is hidden', { id: 'r_2' }, { data: { notes: 'a' } }],
    ['another id, and the source has a name', { id: 8 }, pageWith({ id: 7 }, { id: 'my-post' })],
    // The order 1 of the shop 2.
    ['the id of another arg of the source', { id: 2 }, pageWith({ id: 1 }, { shop: 2, id: 1 })],
    [
      'another id in the same shop',
      { id: 'r_2', shopId: 's_1' },
      { args: { shopId: 's_1', orderId: 'r_1' } },
    ],
    ['the id of the customer', { id: 'c_1' }],
    [
      'another id and the page in a list',
      { id: 'l_9', orderIds: ['r_1'], orders: [{ id: 'r_1' }] },
    ],
    ['the id of a row', { id: 2 }],
    ['the id of a row that the user removed', { id: 2 }, { data: { ...DATA, lines: [] } }],
    ['the id of a row, and its input is hidden', { id: 2 }, { data: WITH_HIDDEN_IDS }],
  ])('and %s is no save', (_name, args, page) => {
    expect(isSave(args, page)).toBe(false);
  });
});

describe('a request with the id of a part', () => {
  it.each<[string | number, string, Partial<RecordOfPage>?]>([
    ['c_1', 'customer'],
    ['c_1', 'customer.name'],
    ['c_1', 'customer.name', { data: WITH_HIDDEN_IDS }],
    ['c_1', 'customer.address.city'],
    // The args read each value in the object or in the page.
    ['a_1', 'customer'],
    ['c_1', ''],
    [2, 'lines'],
    ['2', 'lines.1.price'],
    // The user can have removed a row above it, and the record still has this row.
    [2, 'lines.0.price', { data: WITH_HIDDEN_IDS }],
  ])('%j is a save when it sends the value at "%s"', (id, path, page) => {
    expect(isSaveOfPage({ id }, [path], { ...PAGE, ...page })).toBe(true);
  });

  it('is a save when the part has an inner row with the same number', () => {
    const line = { id: 2, price: 'typed', options: [{ id: 1 }, { id: 2 }] };
    const page = pageWith({ ...DATA, lines: [DATA.lines[0], line] });

    expect(isSaveOfPage({ line }, ['lines.1'], { ...PAGE, ...page })).toBe(true);
  });

  it('is a save when the part has a row that is equal to an inner row of another line', () => {
    const options = [{ id: 2, name: 'Red' }];
    const line = { id: 2, price: 'typed', options };
    const page = pageWith({ ...DATA, lines: [{ id: 1, price: 5, options }, line] });

    expect(isSaveOfPage({ line }, ['lines.1'], { ...PAGE, ...page })).toBe(true);
  });

  it('is a save when the part is in an object of the args', () => {
    const customer = { id: 5, name: 'typed' };
    const page = pageWith({ ...DATA, customer });
    const args = { id: 5, input: { customer } };

    expect(isSaveOfPage(args, ['customer'], { ...PAGE, ...page })).toBe(true);
  });

  it('is a save when it sends all rows with the text id of one row', () => {
    const lines = [
      { id: 'l_1', price: 5 },
      { id: 'l_2', price: 'typed' },
    ];
    const page = pageWith({ ...DATA, lines });

    expect(isSaveOfPage({ id: 'l_2', lines }, ['lines'], { ...PAGE, ...page })).toBe(true);
  });

  it('is a save when a step wrote the id of the part before', () => {
    const data = { ...DATA, customer: { name: 'typed' } };
    const written = { 'customer.id': { ...DATA, customer: { id: 'c_9', name: 'typed' } } };
    const page = { ...PAGE, data, written };

    expect(isSaveOfPage({ id: 'c_9', name: 'typed' }, ['customer.name'], page)).toBe(true);
  });

  it('is a save when a step wrote the complete part before', () => {
    const data = { ...DATA, customer: { id: 'c_1' } };
    const page = { ...PAGE, data, written: { customer: DATA } };

    expect(isSaveOfPage({ id: 'c_1', name: 'Ada' }, [], page)).toBe(true);
  });

  it('is a save when it sends the only row in a list', () => {
    const page = pageWith({ ...DATA, lines: [DATA.lines[1]] });
    const args = { id: 2, lines: [DATA.lines[1]] };

    expect(isSaveOfPage(args, ['lines.0'], { ...PAGE, ...page })).toBe(true);
  });

  it('is no save when it sends all rows, and the input for the id of a row is hidden', () => {
    const lines = [{ price: 5 }, { price: 6 }];
    const page = { ...PAGE, data: { ...DATA, lines } };

    expect(isSaveOfPage({ id: 2, lines }, ['lines'], page)).toBe(false);
  });

  it('is no save when it sends only the id of a part whose other inputs are hidden', () => {
    const page = { ...PAGE, data: { ...DATA, customer: { id: 'c_1' } } };

    expect(isSaveOfPage({ id: 'c_1', name: 'typed' }, ['notes', 'customer'], page)).toBe(false);
  });

  // For example `{ id: '{{ $event.data.customer.id }}', name: '{{ $event.data.notes }}' }`.
  it.each<[string | number, string]>([
    ['c_1', 'customer.id'],
    [2, 'lines.1.id'],
    ['r_0', 'previous'],
  ])('%j is no save when it sends the notes and only the id at "%s"', (id, path) => {
    const page = pageWith({ ...DATA, previous: { id: 'r_0' } });

    expect(isSaveOfPage({ id, name: 'typed' }, ['notes', path], { ...PAGE, ...page })).toBe(false);
  });

  it('does not look into an object that is no JSON, such as a file', () => {
    class Model {
      readonly self = this;
    }
    const args = { id: 2, price: 'typed', model: new Model() } as unknown as JsonObject;

    expect(isSaveOfPage(args, ['lines.1.price'], PAGE)).toBe(true);
  });

  it('is a save when a step wrote the value of the part before', () => {
    const written = { 'lines.1.price': DATA };

    expect(isSaveOfPage({ id: 2, price: 5 }, [], { ...PAGE, written })).toBe(true);
  });

  it('is a save when it sends the complete part', () => {
    const args = { id: 'c_1', customer: DATA.customer };

    expect(isSaveOfPage(args, ['customer'], PAGE)).toBe(true);
  });

  it.each<[string, JsonObject, string[]]>([
    ['the complete form', { id: 2, order: DATA }, ['']],
    ['all rows', { id: 2, lines: DATA.lines }, ['lines']],
    ['all rows in an object', { id: 2, order: { notes: 'a', lines: DATA.lines } }, ['lines']],
    ['all rows in the only arg', { order: { id: 2, lines: DATA.lines } }, ['lines']],
  ])('is no save when it sends %s to a record with the same number', (_name, args, paths) => {
    const written = { 'lines.1.price': DATA };

    expect(isSaveOfPage(args, paths, { ...PAGE, written })).toBe(false);
  });
});
