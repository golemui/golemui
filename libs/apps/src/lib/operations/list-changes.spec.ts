import { describe, expect, it } from 'vitest';
import { apply } from './apply-operations.spec.utils';
import { listChanges } from './list-changes';
import type { Json } from './operations.spec.utils';
import { deepFreeze, newDocument } from './operations.spec.utils';

const PAGE = { page: 'pages.customer' };

const heading = (uid?: string, text = 'x'): Json => ({
  kind: 'display',
  type: 'heading',
  ...(uid === undefined ? {} : { uid }),
  props: { text },
});
const grid = (uid: string | undefined, children: Json[]): Json => ({
  kind: 'layout',
  type: 'grid',
  ...(uid === undefined ? {} : { uid }),
  children,
});
const repeater = (template: Json, props: Json = {}): Json => ({
  kind: 'input',
  type: 'repeater',
  path: 'list',
  props: { ...props, template },
});

const withBody = (body: Json): Json => ({ pages: { customer: { path: '/', body } } });

/** The changes between two bodies, each as its name and what happened to it. */
function changesOfBody(before: Json, after: Json): string[] {
  const oldDocument = deepFreeze(withBody(before));
  const newOne = deepFreeze(withBody(structuredClone(after)));
  return listChanges(oldDocument, newOne).map((change: Json) => {
    if (change.uid !== undefined) {
      expect(change.page).toBe('pages.customer');
    }
    return `${change.uid ?? change.path} ${change.change}`;
  });
}

/** Changes a copy of the document, and lists the changes. */
function changesAfter(change: (document: Json) => void): Json[] {
  const document = newDocument();
  change(document);
  return listChanges(deepFreeze(newDocument()), deepFreeze(document));
}

describe('listChanges for the widgets of a body', () => {
  const [a, b, c, x] = ['a', 'b', 'c', 'x'].map((uid) => heading(uid));

  it('lists a new widget, a changed one and a removed one', () => {
    expect(changesOfBody([a, b], [a, heading('b', 'y'), c])).toEqual(['b changed', 'c added']);
    expect(changesOfBody([a, b, c], [b])).toEqual(['a removed', 'c removed']);
  });

  it('lists only the widget that moved, and not the ones that it passed', () => {
    expect(changesOfBody([a, b, c, x], [x, a, b, c])).toEqual(['x moved']);
    expect(changesOfBody([x, a, b, c], [a, b, c, x])).toEqual(['x moved']);
    expect(changesOfBody([a, b, c, x], [a, x, b, c])).toEqual(['x moved']);
  });

  it('lists one of two widgets that change places: the one that stood after the other', () => {
    expect(changesOfBody([a, b], [b, a])).toEqual(['b moved']);
  });

  it('lists no move for a widget whose position changed only because another widget moved', () => {
    expect(changesOfBody([a, b], [x, a, b])).toEqual(['x added']);
    expect(changesOfBody([x, a, b], [a, b])).toEqual(['x removed']);
  });

  it('lists a widget with another parent as moved, and not its parents', () => {
    expect(changesOfBody([a, grid('box', [b])], [grid('box', [b, a])])).toEqual(['a moved']);
    expect(changesOfBody([grid('box', [a, b])], [a, grid('box', [b])])).toEqual(['a moved']);
  });

  it('lists a layout that moved, and not the widgets inside it', () => {
    expect(changesOfBody([a, b, grid('box', [c])], [grid('box', [c]), a, b])).toEqual([
      'box moved',
    ]);
  });

  it('lists a widget that moved and changed as changed', () => {
    expect(changesOfBody([a, b, c], [heading('c', 'y'), a, b])).toEqual(['c changed']);
  });

  it('lists each widget inside a new layout and inside a removed one', () => {
    const box = grid('box', [a, grid('inner', [b])]);

    expect(changesOfBody([c], [c, box])).toEqual([
      'box added',
      'a added',
      'inner added',
      'b added',
    ]);
    expect(changesOfBody([c, box], [c])).toEqual([
      'box removed',
      'a removed',
      'inner removed',
      'b removed',
    ]);
  });

  it('lists a widget that left a removed layout as moved', () => {
    expect(changesOfBody([grid('box', [a, b])], [a])).toEqual([
      'a moved',
      'box removed',
      'b removed',
    ]);
  });

  it('compares a repeater without its row template, and the template as a widget', () => {
    const before = [repeater(grid('row', [a]))];

    expect(changesOfBody(before, [repeater(grid('row', [heading('a', 'y')]))])).toEqual([
      'a changed',
    ]);
    expect(changesOfBody(before, [repeater(grid('row', [a]), { min: 1 })])).toEqual([
      'list changed',
    ]);
    expect(changesOfBody(before, [repeater(grid('line', [a]))])).toEqual([
      'line added',
      'a moved',
      'row removed',
    ]);
  });

  it('lists a repeater with another key than its props', () => {
    const list = repeater(grid('row', []));

    expect(changesOfBody([{ ...list, disabled: true }], [{ ...list, disabled: false }])).toEqual([
      'list changed',
    ]);
  });

  it('lists a widget with its keys in another order, at each depth', () => {
    const { kind, type, uid, props } = heading('a');
    expect(changesOfBody([a], [{ type, kind, uid, props }])).toEqual(['a changed']);

    const withProps = (value: Json): Json => ({ ...a, props: { value } });
    expect(changesOfBody([withProps({ one: 1, two: 2 })], [withProps({ two: 2, one: 1 })])).toEqual(
      ['a changed'],
    );

    const { children, ...box } = grid('box', [b]);
    expect(changesOfBody([grid('box', [b])], [{ children, ...box }])).toEqual(['box changed']);
  });

  it('lists a new key and a removed key of a widget', () => {
    expect(changesOfBody([a], [{ ...a, include: { when: '$form.a' } }])).toEqual(['a changed']);
    expect(changesOfBody([{ ...a, label: 'A' }], [a])).toEqual(['a changed']);
  });

  it('lists an old widget that gets a name as added', () => {
    expect(changesOfBody([heading()], [heading('a')])).toEqual([
      '/pages/customer/body changed',
      'a added',
    ]);
  });
});

describe('listChanges for a widget with no name', () => {
  const [a, b] = ['a', 'b'].map((uid) => heading(uid));

  it('counts its change for the closest widget around it that has a name', () => {
    const before = [grid('box', [a, grid(undefined, [heading()])])];

    expect(changesOfBody(before, [grid('box', [a, grid(undefined, [heading(undefined, 'y')])])]))
      // The heading and the layout around it have no name.
      .toEqual(['box changed']);
  });

  it('counts its change for the body when no widget around it has a name', () => {
    expect(changesOfBody([a, heading()], [a, heading(undefined, 'y')])).toEqual([
      '/pages/customer/body changed',
    ]);
    expect(changesOfBody([a, heading()], [a])).toEqual(['/pages/customer/body changed']);
    expect(changesOfBody([a], [a, grid(undefined, [])])).toEqual(['/pages/customer/body changed']);
    expect(changesOfBody([grid('box', [heading(), a, b])], [grid('box', [a, b])])).toEqual([
      'box changed',
    ]);
  });

  it('does not move: a widget with a name that passes it is the one that moved', () => {
    expect(changesOfBody([a, heading()], [heading(), a])).toEqual(['a moved']);
    expect(changesOfBody([a, heading(), b], [heading(), b, a])).toEqual(['a moved']);
    expect(
      changesOfBody([grid('box', [heading(), a, b])], [grid('box', [a, heading(), b])]),
    ).toEqual(['a moved']);
  });

  it('is not changed when a widget with a name beside it is added, removed or moved', () => {
    const d = heading('d');
    const before = [a, heading(), b, d];

    expect(changesOfBody(before, [a, heading('c'), heading(), b, d])).toEqual(['c added']);
    expect(changesOfBody(before, [heading(), b, d])).toEqual(['a removed']);
    expect(changesOfBody(before, [heading(), b, d, a])).toEqual(['a moved']);
  });

  it('is compared with the old one at the same place among the widgets with no name', () => {
    const [first, second] = [heading(undefined, 'first'), heading(undefined, 'second')];
    const before = [first, heading('a'), second];

    expect(changesOfBody(before, [first, heading('a', 'y'), second])).toEqual(['a changed']);
    expect(changesOfBody(before, [first, heading('a'), heading(undefined, 'third')])).toEqual([
      '/pages/customer/body changed',
    ]);
  });

  it('is known by its place, so the widgets with a name inside it keep their parent', () => {
    const before = [grid(undefined, [a, b])];

    expect(changesOfBody(before, [heading('c'), grid(undefined, [a, b])])).toEqual(['c added']);
    expect(changesOfBody(before, [grid(undefined, [b, a])])).toEqual(['b moved']);
    expect(changesOfBody(before, [grid(undefined, [a, heading('b', 'y')])])).toEqual(['b changed']);
  });
});

describe('listChanges for the other parts of a document', () => {
  it('gives an empty list for equal documents', () => {
    const document = newDocument();

    expect(listChanges(document, document)).toEqual([]);
    expect(changesAfter(() => undefined)).toEqual([]);
  });

  it.each<[string, (document: Json) => void, Json[]]>([
    [
      'the start page',
      (document) => {
        document.start = 'pages.customer';
      },
      [{ path: '/start', change: 'changed' }],
    ],
    [
      'the keys of `app`',
      (document) => {
        document.app.view.size = 'large';
        delete document.app.filter;
        document.app.role = 'admin';
      },
      [
        { path: '/app/view', change: 'changed' },
        { path: '/app/role', change: 'added' },
        { path: '/app/filter', change: 'removed' },
      ],
    ],
    [
      'a source and a handler',
      (document) => {
        delete document.sources.customers.auto;
        document.handlers.save.pop();
        document.handlers['a/b'] = [];
      },
      [
        { path: '/sources/customers', change: 'changed' },
        { path: '/handlers/save', change: 'changed' },
        { path: '/handlers/a~1b', change: 'added' },
      ],
    ],
    [
      'the keys of a page and of a dialog',
      (document) => {
        document.pages.customer.path = '/client/:id';
        delete document.pages.customer.on;
        document.dialogs.confirm.uses = ['sources.customers'];
      },
      [
        { path: '/pages/customer/path', change: 'changed' },
        { path: '/pages/customer/on', change: 'removed' },
        { path: '/dialogs/confirm/uses', change: 'added' },
      ],
    ],
  ])('lists %s', (_name, change, expected) => {
    expect(changesAfter(change)).toEqual(expected);
  });

  it('lists a whole page or dialog, and the names of its widgets', () => {
    expect(
      changesAfter((document) => {
        delete document.pages.customers;
        delete document.dialogs.confirm;
        document.pages.more = { path: '/more', body: [grid('box', [heading('a'), heading()])] };
      }),
    ).toEqual([
      { path: '/pages/more', change: 'added' },
      { page: 'pages.more', uid: 'box', change: 'added' },
      { page: 'pages.more', uid: 'a', change: 'added' },
      { path: '/pages/customers', change: 'removed' },
      { page: 'pages.customers', uid: 'title', change: 'removed' },
      { page: 'pages.customers', uid: 'search', change: 'removed' },
      { path: '/dialogs/confirm', change: 'removed' },
      { dialog: 'dialogs.confirm', uid: 'answers', change: 'removed' },
      { dialog: 'dialogs.confirm', uid: 'yes', change: 'removed' },
      { dialog: 'dialogs.confirm', uid: 'no', change: 'removed' },
    ]);
  });

  it('lists the keys of a map that is added or removed one by one, and an empty map itself', () => {
    expect(
      changesAfter((document) => {
        delete document.sources;
        delete document.app;
      }),
    ).toEqual([
      { path: '/app/filter', change: 'removed' },
      { path: '/app/recent', change: 'removed' },
      { path: '/app/view', change: 'removed' },
      { path: '/sources/customers', change: 'removed' },
      { path: '/sources/customer', change: 'removed' },
    ]);
    expect(listChanges({}, { app: {} })).toEqual([{ path: '/app', change: 'added' }]);
    expect(listChanges({ dialogs: {} }, {})).toEqual([{ path: '/dialogs', change: 'removed' }]);
  });

  it('lists an object whose keys have another order', () => {
    expect(
      changesAfter((document) => {
        const { customers, customer } = document.sources;
        document.sources = { customer, customers };
        const { path, ...page } = document.pages.customer;
        document.pages.customer = { ...page, path };
      }),
    ).toEqual([
      { path: '/sources', change: 'changed' },
      { path: '/pages/customer', change: 'changed' },
    ]);
    const { start, ...rest } = newDocument();
    expect(listChanges(newDocument(), { ...rest, start })).toEqual([
      { path: '', change: 'changed' },
    ]);
  });

  it('lists no other order for a key that is new or gone', () => {
    expect(listChanges({ app: { a: 1, c: 1 } }, { app: { a: 1, b: 1, c: 1 } })).toEqual([
      { path: '/app/b', change: 'added' },
    ]);
    expect(listChanges({ app: { a: 1, b: 1, c: 1 } }, { app: { a: 1, c: 1 } })).toEqual([
      { path: '/app/b', change: 'removed' },
    ]);
  });

  it('counts a key with the value `undefined` as a missing key', () => {
    expect(listChanges({ app: { a: undefined, b: 1 } }, { app: { b: 1 } })).toEqual([]);
    expect(listChanges({ app: { a: undefined } }, { app: { a: 1 } })).toEqual([
      { path: '/app/a', change: 'added' },
    ]);
  });

  it('knows a key that has the name of a member of every object', () => {
    expect(listChanges({ app: {} }, { app: { toString: 1, valueOf: 2 } })).toEqual([
      { path: '/app/toString', change: 'added' },
      { path: '/app/valueOf', change: 'added' },
    ]);
    expect(
      listChanges(withBody([]), withBody([heading('toString'), heading('valueOf')])),
    ).toHaveLength(2);
  });
});

describe('listChanges for a very long name', () => {
  const longName = (length: number): string => 'n'.repeat(length);

  it('repeats the id of a page in the entries of its widgets up to 200 characters', () => {
    const body = [heading('a'), heading('b')];
    const [id, tooLong] = [longName(200), longName(201)];

    expect(listChanges({ pages: {} }, { pages: { [id]: { body } } })).toEqual([
      { path: `/pages/${id}`, change: 'added' },
      { page: `pages.${id}`, uid: 'a', change: 'added' },
      { page: `pages.${id}`, uid: 'b', change: 'added' },
    ]);
    expect(listChanges({ pages: {} }, { pages: { [tooLong]: { body } } })).toEqual([
      { path: `/pages/${tooLong}`, change: 'added' },
    ]);
    expect(
      listChanges({ dialogs: { [tooLong]: { body } } }, { dialogs: { [tooLong]: { body: [] } } }),
    ).toEqual([{ path: `/dialogs/${tooLong}`, change: 'changed' }]);
  });

  it('counts a widget with a longer name as a widget with no name', () => {
    const [name, tooLong] = [longName(200), longName(201)];

    expect(changesOfBody([heading(name)], [heading(name, 'y')])).toEqual([`${name} changed`]);
    expect(changesOfBody([heading(tooLong)], [heading(tooLong, 'y')])).toEqual([
      '/pages/customer/body changed',
    ]);
    expect(
      changesOfBody([grid('box', [heading(tooLong)])], [grid('box', [heading(tooLong, 'y')])]),
    ).toEqual(['box changed']);
  });
});

describe('listChanges for an old document that nobody checked', () => {
  it.each<[string, Json, Json[]]>([
    ['no object', 'none', [{ path: '', change: 'changed' }]],
    ['`null`', null, [{ path: '', change: 'changed' }]],
    ['a map that is a text', { pages: 'none' }, [{ path: '/pages', change: 'changed' }]],
  ])('lists every part for %s', (_name, before, start) => {
    const changes = listChanges(before, withBody([heading('a')]));

    expect(changes).toEqual([
      ...start,
      { path: '/pages/customer', change: 'added' },
      { ...PAGE, uid: 'a', change: 'added' },
    ]);
  });

  it('lists a page that was no object as changed or as removed', () => {
    expect(listChanges({ pages: { customer: 7 } }, withBody([heading('a')]))).toEqual([
      { path: '/pages/customer', change: 'changed' },
      { ...PAGE, uid: 'a', change: 'added' },
    ]);
    expect(listChanges({ pages: { customer: null } }, { pages: {} })).toEqual([
      { path: '/pages/customer', change: 'removed' },
    ]);
  });

  it('lists a body that was no list, and one that was missing', () => {
    expect(changesOfBody('none', [heading('a')])).toEqual([
      '/pages/customer/body changed',
      'a added',
    ]);
    expect(changesOfBody(undefined, [heading('a')])).toEqual([
      '/pages/customer/body added',
      'a added',
    ]);
  });

  it('counts the second widget with a name as a widget with no name', () => {
    const [a, b] = [heading('a'), heading('b')];

    expect(changesOfBody([a, a, b], [a, b])).toEqual(['/pages/customer/body changed']);
    expect(changesOfBody([a, b, heading('a', 'y')], [a, b])).toEqual([
      '/pages/customer/body changed',
    ]);
  });

  it('lists a value that is no widget as a widget with no name', () => {
    expect(changesOfBody([null, 7, heading('a')], [heading('a')])).toEqual([
      '/pages/customer/body changed',
    ]);
    expect(changesOfBody([null, 7], [heading(), heading()])).toEqual([
      '/pages/customer/body changed',
    ]);
  });

  it('lists a layout whose `children` were no list as changed', () => {
    const wrongLayout = { ...grid('box', []), children: 'none' };

    expect(changesOfBody([wrongLayout], [grid('box', [])])).toEqual(['box changed']);
  });

  it('throws nothing for a body with too many levels and for one that contains itself', () => {
    let deep: Json = heading('deep');
    for (let level = 0; level < 5_000; level += 1) {
      deep = grid(`box${level}`, [deep]);
    }
    const endless: Json = grid('endless', []);
    endless.children.push(endless);

    for (const widget of [deep, endless]) {
      expect(changesOfBody([widget], [heading('a')])).toEqual([
        '/pages/customer/body changed',
        'a added',
      ]);
      expect(listChanges(withBody([widget]), {})).toEqual([
        { path: '/pages/customer', change: 'removed' },
      ]);
    }
  });

  it('lists a value with too many levels as changed', () => {
    let deep: Json = 1;
    for (let level = 0; level < 5_000; level += 1) {
      deep = [deep];
    }

    expect(listChanges({ app: { a: deep } }, { app: { a: [1] } })).toEqual([
      { path: '/app/a', change: 'changed' },
    ]);
  });
});

describe('the changes of a batch', () => {
  const upsert = (widget: Json, position: Json = {}): Json => ({
    op: 'upsertWidget',
    ...PAGE,
    widget,
    ...position,
  });

  it('are not the operations: a change that a later operation reverses is not in the list', () => {
    const document = newDocument();
    const [name] = newDocument().pages.customer.body;

    const result = apply(document, [
      { op: 'setProps', ...PAGE, uid: 'name', props: { hint: 'x' } },
      { op: 'replace', path: '/app/filter', value: 'x' },
      upsert(name),
      { op: 'replace', path: '/app/filter', value: 'all' },
      { op: 'replace', path: '/pages/customer', value: newDocument().pages.customer },
    ]);

    expect(result.issues).toEqual([]);
    expect(result.changes).toEqual([]);
    expect(result.value).toEqual(document);
  });

  it('name each widget and each other part that a reader must see', () => {
    const { changes } = apply(newDocument(), [
      upsert({ kind: 'action', type: 'button', uid: 'save', label: 'Delete' }),
      upsert(heading('title')),
      upsert(
        { kind: 'input', type: 'textinput', path: 'name', props: { hint: 'Full name' } },
        {
          after: 'phones',
        },
      ),
      { op: 'removeWidget', ...PAGE, uid: 'phones.items.number' },
      { op: 'add', path: '/app/role', value: 'admin' },
      { op: 'remove', path: '/handlers/save/1' },
    ]);

    expect(changes).toEqual([
      { path: '/app/role', change: 'added' },
      { path: '/handlers/save', change: 'changed' },
      { ...PAGE, uid: 'save', change: 'changed' },
      { ...PAGE, uid: 'name', change: 'moved' },
      { ...PAGE, uid: 'title', change: 'added' },
      { ...PAGE, uid: 'phones.items.number', change: 'removed' },
    ]);
  });

  it('have an entry for a source that a batch removes and adds again at the end', () => {
    const { value, changes } = apply(newDocument(), [
      { op: 'remove', path: '/sources/customers' },
      { op: 'add', path: '/sources/customers', value: newDocument().sources.customers },
    ]);

    expect(value).toEqual(newDocument());
    expect(Object.keys(value.sources)).toEqual(['customer', 'customers']);
    expect(changes).toEqual([{ path: '/sources', change: 'changed' }]);
  });

  it('name a widget that `include` hid and that an operation shows', () => {
    const document = newDocument();
    document.pages.customer.body[0].include = { when: '$app.filter' };
    const { include: _include, ...name } = document.pages.customer.body[0];

    expect(apply(document, [upsert(name)]).changes).toEqual([
      { ...PAGE, uid: 'name', change: 'changed' },
    ]);
  });

  it('are not in the result of a refused batch', () => {
    expect(apply(newDocument(), [upsert({ ...heading('a'), type: 'headin' })])).not.toHaveProperty(
      'changes',
    );
  });
});
