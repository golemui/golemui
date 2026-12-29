import { describe, expect, it, vi } from 'vitest';
import type { AppDocument } from '../../format/app-document.js';
import { nameWidgets } from '../../operations/name-widgets.js';
import { listChanges } from '../../operations/list-changes.js';
import { isSameJson } from '../handlers/same-json.js';
import { handlerIdOf } from '../state/app-scope.js';
import { keysReadIn } from '../state/keys-read.js';
import { CATALOG } from '../testing/spec-catalog.js';
import { button, input, type Json, repeater, text } from '../testing/widgets.js';
import { reasonsOfDocuments } from './compare-documents.js';
import { decidingPartsOf } from './deciding-parts.js';
import { createDocumentReader, type ProtectionRules } from './document-reader.js';
import { reasonsOfLiveValues } from './reasons-of-values.js';

/** Counts the calls. The code of the modules is the real one. */
vi.mock('../state/keys-read.js', { spy: true });
vi.mock('../state/app-scope.js', { spy: true });
vi.mock('../handlers/same-json.js', { spy: true });

const rules: ProtectionRules = {
  requests: new Map([
    ['save', { callers: new Set(['user']), userGesture: false, invalidates: [] }],
  ]),
  catalog: CATALOG,
};

/** Each page sends the key `shared`, and a handler of each page writes it. */
function documentWith(pageCount: number, label: string): AppDocument {
  const ids = Array.from({ length: pageCount }, (_item, index) => `p${index}`);
  const handlers = ids.flatMap((id): [string, Json][] => [
    [
      `save_${id}`,
      [{ effect: 'request', request: 'requests.save', args: { a: '{{ $app.shared }}' } }],
    ],
    [`set_${id}`, [{ effect: 'set', path: 'app.shared', value: '{{ $event.data.name }}' }]],
  ]);
  const pages = ids.map((id): [string, Json] => [
    id,
    {
      path: `/${id}`,
      body: [
        input('name', { label }),
        button('save', { on: { click: `handlers.save_${id}` } }),
        button('set', { on: { click: `handlers.set_${id}` } }),
      ],
    },
  ]);
  return nameWidgets({
    formatVersion: 1,
    start: 'pages.p0',
    app: { shared: '', other: '' },
    handlers: Object.fromEntries(handlers),
    pages: Object.fromEntries(pages),
  } as AppDocument);
}

/** Gives how often the comparison searches a value, searches an event and compares two values. */
function workFor(pageCount: number, change: 'label' | 'title'): number[] {
  const labels = change === 'label' ? ['Name', 'Your name'] : ['Name', 'Name'];
  const [before, after] = labels.map((label) => documentWith(pageCount, label));
  if (change === 'title') {
    after.pages['p0'].title = 'New';
  }
  const work = [vi.mocked(keysReadIn), vi.mocked(handlerIdOf), vi.mocked(isSameJson)];
  work.forEach((spy) => spy.mockClear());
  const readers = [before, after].map((document) => createDocumentReader(document, rules));
  const reasons = reasonsOfDocuments({
    before: readers[0],
    after: readers[1],
    changes: listChanges(before, after),
  });
  expect(reasons).toHaveLength(change === 'label' ? pageCount : 0);
  expect(
    reasonsOfLiveValues({ after: readers[1] }, [{ path: 'app.other', before: '', value: 'x' }]),
  ).toEqual([]);
  expect(
    reasonsOfLiveValues({ after: readers[1] }, [{ path: 'app.shared', before: '', value: 'x' }]),
  ).toMatchObject([{ kind: 'appValue', requests: ['save'] }]);
  return work.map((spy) => spy.mock.calls.length);
}

describe('the changes of a reason', () => {
  const pay = button('pay', { on: { click: 'handlers.pay' } });
  const layout = (more: Json = {}): Json => ({
    kind: 'layout',
    type: 'stack',
    uid: 'part',
    ...more,
    children: [pay],
  });
  const rows = (more: Json) =>
    repeater('lines', [input('lines.items.name', { uid: 'line', ...more }), text('mark', 'One')]);
  const documentOf = (body: Json[]) =>
    nameWidgets({
      formatVersion: 1,
      start: 'pages.home',
      handlers: { pay: [{ effect: 'request', request: 'requests.save' }] },
      pages: { home: { path: '/', body } },
    } as AppDocument);
  const changesFor = (bodies: readonly [Json[], Json[]]) => {
    const [before, after] = bodies.map(documentOf);
    const [reason] = reasonsOfDocuments({
      before: createDocumentReader(before, rules),
      after: createDocumentReader(after, rules),
      changes: listChanges(before, after),
    });
    return reason.changes.map((change) => ('uid' in change ? change.uid : change.path));
  };

  it.each<[string, Json[], Json[], string[]]>([
    [
      'a layout whose condition goes away',
      [layout({ include: { when: '1 === 2' } })],
      [layout()],
      ['note', 'part'],
    ],
    ['an input in a row', [rows({}), pay], [rows({ label: 'Name' }), pay], ['line', 'note']],
    [
      'a button in a layout, and no text there,',
      [{ ...layout(), children: [text('hint', 'One'), pay] }],
      [{ ...layout(), children: [text('hint', 'Two'), { ...pay, label: 'Pay' }] }],
      ['note', 'pay'],
    ],
    [
      'no text that the user only reads',
      [text('hint', 'One'), pay],
      [text('hint', 'Two'), pay],
      ['note'],
    ],
  ])('name %s beside another change of the page', (_what, before, after, names) => {
    const changes = changesFor([
      [input('note'), ...before],
      [input('note', { label: 'Note' }), ...after],
    ]);

    expect(changes.sort()).toEqual(names);
  });
});

describe('the reasons for two complete documents', () => {
  const pay = (more: Json = {}) => button('pay', { on: { click: 'handlers.pay' }, ...more });
  const documentOf = ({ handlers = {}, ...more }: Json = {}): AppDocument =>
    nameWidgets({
      formatVersion: 1,
      start: 'pages.home',
      handlers: {
        pay: [{ effect: 'request', request: 'requests.save', args: { a: 'one' } }],
        ...handlers,
      },
      pages: { home: { path: '/', body: [] } },
      ...more,
    } as AppDocument);
  /** Gives each reason as its page or dialog with the names of its changes. */
  const reasonsFor = (before: AppDocument, after: AppDocument) =>
    reasonsOfDocuments({
      before: createDocumentReader(before, rules),
      after: createDocumentReader(after, rules),
      changes: listChanges(before, after),
    }).map(({ page, dialog, changes }) => [
      page ?? dialog,
      ...changes.map((change) => ('uid' in change ? change.uid : change.path)).sort(),
    ]);
  const order = (more: Json = {}): Json => ({ path: '/orders/:id', body: [pay()], ...more });
  const home = { path: '/', body: [] };

  it('names a key of the page and the handler, and not the title that the user only reads', () => {
    const before = documentOf({ pages: { order: order({ title: 'Order' }) } });
    const after = documentOf({
      handlers: { pay: [{ effect: 'request', request: 'requests.save', args: { a: 'two' } }] },
      pages: { order: order({ title: 'Your order', path: '/order/:id' }) },
    });

    expect(reasonsFor(before, after)).toEqual([
      ['pages.order', '/handlers/pay', '/pages/order/path'],
    ]);
  });

  it('names a page that exchanges its path and its position with another page', () => {
    const free = { body: [] };
    const paid = { body: [pay()] };
    const before = documentOf({
      pages: { home, order: { path: '/a', ...paid }, help: { path: '/b', ...free } },
    });
    const after = documentOf({
      pages: { home, help: { path: '/a', ...free }, order: { path: '/b', ...paid } },
    });

    expect(reasonsFor(before, after)).toEqual([['pages.order', '/pages', '/pages/order/path']]);
  });

  it('names the title of a dialog', () => {
    const withDialog = (title: string, label: string) =>
      documentOf({ dialogs: { ask: { title, body: [pay({ label })] } } });

    expect(reasonsFor(withDialog('Pay?', 'Yes'), withDialog('Close?', 'No'))).toEqual([
      ['dialogs.ask', '/dialogs/ask/title', 'pay'],
    ]);
  });

  it('names the key `start` for the page that opens now, and for the one that did', () => {
    const withStart = (start: 'pages.home' | 'pages.order') =>
      documentOf({ start, pages: { home, order: order({ path: '/order' }) } });

    for (const [before, after] of [
      ['pages.home', 'pages.order'],
      ['pages.order', 'pages.home'],
    ] as const) {
      expect(reasonsFor(withStart(before), withStart(after))).toEqual([['pages.order', '/start']]);
    }
  });

  it('names the handler and an input in a row whose data the button sends', () => {
    const withLabel = (label: string, request: string) =>
      documentOf({
        handlers: {
          pay: [{ effect: 'request', request, args: { rows: '{{ $event.data.rows }}' } }],
        },
        pages: {
          order: order({ body: [repeater('rows', [input('rows.items.name', { label })]), pay()] }),
        },
      });
    const before = withLabel('Name', 'requests.save');
    const after = withLabel('Your name', 'requests.send');

    expect(reasonsFor(before, after)).toEqual([
      ['pages.order', '/handlers/pay', 'rows.items.name'],
    ]);
  });

  it('names the title and a button inside a layout of a dialog', () => {
    const withDialog = (title: string, label: string) => {
      const row = { kind: 'layout', type: 'stack', uid: 'row', children: [pay({ label })] };
      return documentOf({ dialogs: { ask: { title, body: [row] } } });
    };

    expect(reasonsFor(withDialog('Pay?', 'Yes'), withDialog('Close?', 'No'))).toEqual([
      ['dialogs.ask', '/dialogs/ask/title', 'pay'],
    ]);
  });

  it('names a text that becomes a button, and a button that becomes a text', () => {
    const withWidgets = (...widgets: Json[]) =>
      documentOf({ pages: { order: order({ body: [pay(), ...widgets] }) } });
    const [first, second] = ['first', 'second'].map((uid) => ({
      button: button(uid, { on: { click: 'handlers.pay' } }),
      text: text(uid, 'One'),
    }));

    expect(
      reasonsFor(withWidgets(first.text, second.button), withWidgets(first.button, second.text)),
    ).toEqual([['pages.order', 'first', 'second']]);
  });

  it('names an outer layout with a new condition, and gives no reason for its look', () => {
    const inner = { kind: 'layout', type: 'stack', uid: 'inner', children: [pay()] };
    const withOuter = (more: Json) =>
      documentOf({
        pages: { order: order({ body: [{ ...inner, uid: 'outer', children: [inner], ...more }] }) },
      });

    expect(reasonsFor(withOuter({}), withOuter({ include: { when: '1 === 2' } }))).toEqual([
      ['pages.order', 'outer'],
    ]);
    for (const look of [{ type: 'card' }, { size: 6 }, { props: { gap: 2 } }, { uid: 'other' }]) {
      expect(reasonsFor(withOuter({}), withOuter(look))).toEqual([]);
    }
    expect(reasonsFor(withOuter({}), documentOf({ pages: { order: order() } }))).toEqual([]);
  });

  it.each<[string, Json[], Json[], string[]]>([
    [
      'two buttons',
      [button('a'), text('hint', 'One'), button('b')],
      [button('b'), text('hint', 'One'), button('a')],
      ['pages.order'],
    ],
    [
      'a button and a text that the user presses',
      [button('a'), text('hint', 'One', { on: { click: 'events.help' } })],
      [text('hint', 'One', { on: { click: 'events.help' } }), button('a')],
      ['pages.order'],
    ],
    ['a button and a text', [button('a'), text('hint', '')], [text('hint', ''), button('a')], []],
    [
      'a button and an input with an event',
      [button('a'), input('name', { on: { change: 'events.name' } })],
      [input('name', { on: { change: 'events.name' } }), button('a')],
      [],
    ],
  ])('compares the order of %s', (_what, before, after, pages) => {
    const [first, second] = [before, after].map((body) =>
      documentOf({ pages: { order: order({ body: [pay(), ...body] }) } }),
    );

    expect(reasonsFor(first, second).map(([page]) => page)).toEqual(pages);
  });

  it('compares the order of the states of a page', () => {
    const [busy, late] = [{ busy: '$form.a === 1' }, { late: '$form.b === 1' }];
    const withStates = (states: Json) => documentOf({ pages: { order: order({ states }) } });

    expect(
      reasonsFor(withStates({ ...busy, ...late }), withStates({ ...late, ...busy })),
    ).toHaveLength(1);
  });

  it('counts the text in a layout when one of its events can send something', () => {
    const withText = (on: Json, value: string) =>
      documentOf({
        pages: {
          order: order({
            body: [
              pay(),
              { kind: 'layout', type: 'card', uid: 'card', on, children: [text('hint', value)] },
            ],
          }),
        },
      });
    const reasonsWith = (on: Json) => reasonsFor(withText(on, 'One'), withText(on, 'Two'));

    expect(reasonsWith({ click: 'events.help', 'click.late': 'handlers.pay' })).toHaveLength(1);
    expect(reasonsWith({ change: 'handlers.pay' })).toEqual([]);
  });

  it('names a widget in a layout of a dialog', () => {
    const withLabel = (label: string) =>
      documentOf({
        dialogs: {
          ask: {
            title: 'Pay?',
            body: [{ kind: 'layout', type: 'stack', uid: 'part', children: [pay({ label })] }],
          },
        },
      });

    expect(reasonsFor(withLabel('Yes'), withLabel('No'))).toEqual([['dialogs.ask', 'pay']]);
  });

  it('names a page that is new and one that is gone', () => {
    const [one, two] = ['one', 'two'].map((id) => ({ [id]: order({ path: `/${id}/:id` }) }));
    const reasons = reasonsFor(
      documentOf({ pages: { home, ...one } }),
      documentOf({ pages: { home, ...two } }),
    );

    expect(reasons.map(([place]) => place)).toEqual(['pages.one', 'pages.two']);
  });

  it('names a page whose address another page takes with a new path', () => {
    const withPath = (path: string) =>
      documentOf({ pages: { home, order: order(), help: { path, body: [] } } });

    expect(reasonsFor(withPath('/help'), withPath('/orders/new'))).toEqual([
      ['pages.order', '/pages/help/path'],
    ]);
    expect(reasonsFor(withPath('/help'), withPath('/questions'))).toEqual([]);
  });

  it('names the args of a source that only the user can load, also when nothing reads it', () => {
    const withArgs = (id: number) =>
      documentOf({
        sources: { visits: { request: 'requests.save', args: { id } } },
        pages: { home: { ...home, uses: ['sources.visits'] } },
      });

    expect(reasonsFor(withArgs(1), withArgs(2))).toEqual([['pages.home', '/sources/visits']]);
  });

  it('names each protected page for a key of the document that nobody knows', () => {
    const withKey = (value: string) =>
      ({ ...documentOf({ pages: { home, order: order() } }), later: value }) as AppDocument;

    expect(reasonsFor(withKey('one'), withKey('two'))).toEqual([['pages.order', '/later']]);
  });
});

describe('a page that needs the host', () => {
  const locked = { request: 'requests.save' };
  const free = { request: 'requests.list' };
  const withPage = (page: Json, title: string): AppDocument =>
    nameWidgets({
      formatVersion: 1,
      start: 'pages.home',
      sources: { locked, free },
      handlers: {
        hide: [
          { effect: 'toast', level: 'info', text: 'One' },
          {
            effect: 'reload',
            source: 'sources.free',
            onError: [
              { effect: 'formProp', uid: 'code', prop: 'autocomplete', value: 'one-time-code' },
              { effect: 'closeDialog' },
            ],
          },
        ],
      },
      pages: { home: { path: `/${title}`, body: [], ...page } },
    } as AppDocument);
  const catalog = { ...CATALOG, pin: { ...CATALOG['textinput'], sensitive: true } };
  const requests: ProtectionRules['requests'] = new Map([
    ...rules.requests,
    ['list', { callers: new Set(['user', 'agent']), userGesture: false, invalidates: [] }],
  ]);
  const code = input('code');

  it.each<[string, Json, string[]]>([
    ['loads a source that only the user can load', { uses: ['sources.locked'] }, ['request']],
    ['fills its draft from such a source', { draft: { from: 'sources.locked' } }, ['request']],
    [
      'uses such a source beside the one of its draft',
      { uses: ['sources.locked'], draft: { from: 'sources.free' } },
      ['request'],
    ],
    [
      'has an input that the catalog marks as secret',
      { body: [input('code', { type: 'pin' })] },
      ['sensitiveInput'],
    ],
    [
      'has a secret input in a row',
      { body: [repeater('rows', [input('rows.items.code', { type: 'pin' })])] },
      ['sensitiveInput'],
    ],
    [
      'makes an input secret in an `onError`',
      { body: [code, button('hide', { on: { click: 'handlers.hide' } })] },
      ['sensitiveInput'],
    ],
    ['has only free parts', { uses: ['sources.free'], body: [code] }, []],
  ])('is one that %s', (_what, page, kinds) => {
    const documents = [withPage(page, 'one'), withPage(page, 'two')];
    const [before, after] = documents.map((document) =>
      createDocumentReader(document, { requests, catalog }),
    );

    const reasons = reasonsOfDocuments({
      before,
      after,
      changes: listChanges(documents[0], documents[1]),
    });

    expect(reasons.map(({ kind }) => kind)).toEqual(kinds);
  });
});

describe('the changes on a page that sends nothing and decides a value', () => {
  /** The button `choose` of the page `home` writes the key that the page `order` sends. */
  const changesFor = (before: Json[], after: Json[], pages: Json = {}) => {
    const documents = [before, after].map((body) =>
      nameWidgets({
        formatVersion: 1,
        start: 'pages.home',
        app: { city: '' },
        handlers: {
          choose: [{ effect: 'set', path: 'app.city', value: '{{ $event.data.city }}' }],
          pay: [{ effect: 'request', request: 'requests.save', args: { a: '{{ $app.city }}' } }],
        },
        pages: {
          home: { path: '/', body },
          order: { path: '/order', body: [button('pay', { on: { click: 'handlers.pay' } })] },
          ...pages,
        },
      } as AppDocument),
    );
    const [first, second] = documents.map((document) => createDocumentReader(document, rules));
    const reasons = reasonsOfDocuments({
      before: first,
      after: second,
      changes: listChanges(documents[0], documents[1]),
    });
    return reasons.map(({ page, changes }) => [
      page,
      ...changes.map((change) => ('uid' in change ? change.uid : change.path)).sort(),
    ]);
  };
  const choose = (more: Json = {}) =>
    button('choose', { on: { click: 'handlers.choose' }, ...more });
  const layout = (uid: string, children: Json[], more: Json = {}): Json => ({
    kind: 'layout',
    type: 'stack',
    uid,
    children,
    ...more,
  });
  const HIDDEN = { include: { when: '1 === 2' } };
  const hint = text('hint', 'One');
  const strict = input('city', { uid: 'strict', validator: { type: 'string', minLength: 5 } });
  const loose = input('city', { uid: 'loose' });

  it.each<[string, Json[], Json[], string[]]>([
    [
      'the layouts around the button, and no other one',
      [layout('outer', [hint, layout('inner', [hint, choose()])]), layout('aside', [hint])],
      [
        layout('outer', [hint, layout('inner', [hint, choose()], HIDDEN)], HIDDEN),
        layout('aside', [hint], HIDDEN),
      ],
      ['inner', 'outer'],
    ],
    [
      'the button in a row',
      [repeater('rows', [choose()])],
      [repeater('rows', [choose({ label: 'Use it' })])],
      ['choose'],
    ],
    [
      'the input whose text the step writes',
      [input('city'), choose()],
      [input('city', { label: 'City' }), choose()],
      ['city'],
    ],
    [
      'an input with the same path',
      [strict, loose, choose()],
      [loose, strict, choose()],
      ['loose'],
    ],
  ])('name %s', (_what, before, after, names) => {
    expect(changesFor(before, after)).toEqual([['pages.order', ...names]]);
  });

  it('count on each page with a button for the step', () => {
    const other = { path: '/other', body: [choose()] };

    expect(changesFor([choose()], [choose({ label: 'Use it' })], { other })).toEqual([
      ['pages.order', 'choose'],
    ]);
  });

  it('need no answer for another order of inputs with other paths', () => {
    const [city, name] = [input('city'), input('name')];

    expect(changesFor([city, name, choose()], [name, city, choose()])).toEqual([]);
  });
});

describe('the work of the comparison', () => {
  it('searches each expression and each event one time, also when many pages share them', () => {
    const [reads, events] = workFor(20, 'label');
    const [readsOfMore, eventsOfMore] = workFor(80, 'label');

    expect(Math.min(reads, events)).toBeGreaterThan(20);
    expect(readsOfMore).toBeLessThan(reads * 5);
    expect(eventsOfMore).toBeLessThan(events * 5);
  });

  it('keeps the names that a value reads', () => {
    const reader = createDocumentReader(documentWith(1, 'Name'), rules);
    const steps = reader.handler('save_p0');
    const count = vi.mocked(keysReadIn).mock.calls.length;

    const keys = reader.keysIn(steps, '$app');

    expect(keys).toEqual(new Set(['shared']));
    expect(reader.keysIn(steps, '$app')).toBe(keys);
    expect(vi.mocked(keysReadIn).mock.calls.length).toBe(count + 1);
  });

  it('follows the steps of a long handler one after the other', () => {
    const document = documentWith(1, 'Name');
    const stepCount = 200;
    const steps = Array.from({ length: stepCount }, () => ({ effect: 'validate' }));
    (document.handlers as Json).set_p0.unshift(...steps);
    const parts = decidingPartsOf(createDocumentReader(document, rules));
    const visited = new Set([parts.appKey('shared')]);
    let linkCount = 0;
    for (const part of visited) {
      const reads = part.reads();
      linkCount += reads.length;
      reads.forEach((read) => visited.add(read));
    }

    expect(visited.size).toBeGreaterThan(stepCount);
    expect(linkCount).toBeLessThan(stepCount * 5);
  });

  it('compares each part one time when only the title of a page changed', () => {
    const [, , comparisons] = workFor(20, 'title');
    const [, , comparisonsOfMore] = workFor(80, 'title');

    expect(comparisons).toBeGreaterThan(20);
    expect(comparisonsOfMore).toBeLessThan(comparisons * 5);
  });
});
