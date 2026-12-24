import { describe, expect, it, vi } from 'vitest';
import { validateAppDocument } from '../validate/validate-app-document';
import { nameWidgets } from './name-widgets';
import type { Json } from './operations.spec.utils';
import { deepFreeze, newDocument, OPTIONS, valueAtPointer } from './operations.spec.utils';

const heading = (keys: Json = {}): Json => ({ kind: 'display', type: 'heading', ...keys });
const button = (keys: Json = {}): Json => ({ kind: 'action', type: 'button', ...keys });
const input = (path: string, keys: Json = {}): Json => ({
  kind: 'input',
  type: 'textinput',
  path,
  ...keys,
});
const grid = (children: Json[], keys: Json = {}): Json => ({
  kind: 'layout',
  type: 'grid',
  ...keys,
  children,
});
const repeater = (path: string, template: Json): Json => ({
  kind: 'input',
  type: 'repeater',
  path,
  props: { template },
});

/** A document with one page. */
function documentOf(body: Json): Json {
  return { formatVersion: 1, start: 'pages.home', pages: { home: { path: '/', body } } };
}

/** Gives the body of the one page with the new names. */
function namedBody(body: Json): Json {
  return (nameWidgets(deepFreeze(documentOf(body))) as Json).pages.home.body;
}

describe('nameWidgets', () => {
  it('gives a uid to each display, action and layout widget with no name', () => {
    expect(namedBody([heading({ props: { text: 'A' } }), button(), heading(), grid([])])).toEqual([
      heading({ props: { text: 'A' }, uid: 'heading_1' }),
      button({ uid: 'button_1' }),
      heading({ uid: 'heading_2' }),
      grid([], { uid: 'grid_1' }),
    ]);
  });

  it('gives a uid to the children of a layout and to a row template', () => {
    expect(
      namedBody([
        grid([heading(), grid([button()])], { uid: 'box' }),
        repeater('lines', grid([heading(), repeater('lines.items.more', grid([]))])),
      ]),
    ).toEqual([
      grid(
        [heading({ uid: 'heading_1' }), grid([button({ uid: 'button_1' })], { uid: 'grid_1' })],
        {
          uid: 'box',
        },
      ),
      repeater(
        'lines',
        grid(
          [
            heading({ uid: 'heading_2' }),
            repeater('lines.items.more', grid([], { uid: 'grid_3' })),
          ],
          { uid: 'grid_2' },
        ),
      ),
    ]);
  });

  it('gives no uid to an input, because its path is its name', () => {
    const document = deepFreeze(documentOf([input('email'), input('phone', { uid: '' })]));

    expect(nameWidgets(document)).toBe(document);
  });

  it('reads an empty uid as no uid', () => {
    expect(namedBody([heading({ uid: '' })])).toEqual([heading({ uid: 'heading_1' })]);
  });

  it('gives no name that another widget has, also when that widget comes later', () => {
    expect(
      namedBody([
        heading(),
        heading(),
        input('heading_1'),
        grid([button({ uid: 'heading_3' })], { uid: 'box' }),
      ]).slice(0, 2),
    ).toEqual([heading({ uid: 'heading_2' }), heading({ uid: 'heading_4' })]);
  });

  it('gives no name that is the path of an input with a uid', () => {
    expect(namedBody([heading(), input('heading_1', { uid: 'title' })])[0].uid).toBe('heading_2');
  });

  it.each([
    ['a type with a space', 'my heading'],
    ['a type with a digit first', '1st'],
    ['a type with a dot', 'my.heading'],
    ['an empty type', ''],
    ['a type that is no text', 7],
    ['no type', undefined],
  ])('starts the name with "widget" for %s', (_name, type) => {
    expect(namedBody([heading({ type })])[0].uid).toBe('widget_1');
  });

  it('gives no name that a step of a handler writes a prop of, also inside `onError`', () => {
    const step = (uid: string) => ({ effect: 'formProp', uid, prop: 'text', value: 'x' });
    const document = {
      ...documentOf([heading(), heading(), heading()]),
      handlers: {
        mark: [step('heading_1'), { effect: 'validate', onError: [step('heading_3')] }],
        close: [{ effect: 'closeDialog', uid: 'heading_2' }],
      },
    };
    const named = nameWidgets(deepFreeze(document) as Json) as Json;

    expect(named.pages.home.body.map(({ uid }: Json) => uid)).toEqual([
      'heading_2',
      'heading_4',
      'heading_5',
    ]);
  });

  it('gives no name to a value in the prop `template` of a widget that is no repeater', () => {
    const chart = { ...heading({ uid: 'chart' }), props: { template: heading() } };
    const document = documentOf([chart]);

    expect(nameWidgets(document as Json)).toBe(document);
  });

  it('reads the names of the steps one time for all pages', () => {
    const count = 300;
    const numbers = Array.from({ length: count }, (_, index) => index + 1);
    const document = {
      ...documentOf([]),
      pages: Object.fromEntries(
        numbers.map((number) => [`page_${number}`, { path: `/${number}`, body: [heading()] }]),
      ),
      handlers: {
        mark: numbers.map((number) => ({ effect: 'formProp', uid: `heading_${number}` })),
      },
    };
    const spies = [vi.spyOn(Set.prototype, 'add'), vi.spyOn(Set.prototype, 'has')];
    const named = nameWidgets(document as Json) as Json;
    const callCount = spies.reduce((sum, spy) => sum + spy.mock.calls.length, 0);
    spies.forEach((spy) => spy.mockRestore());

    expect(named.pages.page_300.body[0].uid).toBe('heading_301');
    // With one search for each page, it is more than 90,000.
    expect(callCount).toBeLessThan(count * 20);
  });

  it('goes on after a number of a step and after a number of the page', () => {
    const step = (uid: string) => ({ effect: 'formProp', uid, prop: 'text', value: 'x' });
    const names = ['heading_1', 'heading_4'];
    const document = {
      ...documentOf([heading(), ...names.map((uid) => heading({ uid })), heading(), heading()]),
      handlers: { mark: ['heading_2', 'heading_3', 'heading_5'].map(step) },
    };
    const named = nameWidgets(document as Json) as Json;

    expect(named.pages.home.body.map(({ uid }: Json) => uid)).toEqual([
      'heading_6',
      'heading_1',
      'heading_4',
      'heading_7',
      'heading_8',
    ]);
  });

  it('gives the names also when nobody can read the handlers', () => {
    const itself: Json = { effect: 'formProp', uid: 'heading_1' };
    itself.value = itself;
    const document = { ...documentOf([heading()]), handlers: { mark: [itself] } };

    const named = nameWidgets(document as Json) as Json;
    expect(named.pages.home.body[0].uid).toBe('heading_2');
  });

  it('counts the names of each page and of each dialog from 1', () => {
    const document = {
      ...documentOf([heading()]),
      dialogs: { ask: { body: [heading()] }, tell: { body: [heading()] } },
    };
    const named = nameWidgets(deepFreeze(document)) as Json;

    for (const surface of [named.pages.home, named.dialogs.ask, named.dialogs.tell]) {
      expect(surface.body).toEqual([heading({ uid: 'heading_1' })]);
    }
  });

  it('gives a document that the validator accepts, with only the names as the difference', () => {
    const document = deepFreeze(newDocument());
    const textBefore = JSON.stringify(document);
    const named = nameWidgets(document);
    const expected = newDocument();
    valueAtPointer(expected, '/pages/customer/body/1/children/0').uid = 'heading_1';

    expect(named).toEqual(expected);
    expect(validateAppDocument(named, OPTIONS)).toMatchObject({ ok: true, issues: [] });
    expect(JSON.stringify(document)).toBe(textBefore);
  });

  it('gives the same names for the same document, and the argument when each widget has a name', () => {
    const named = nameWidgets(newDocument());

    expect(nameWidgets(newDocument())).toEqual(named);
    expect(nameWidgets(deepFreeze(named))).toBe(named);
  });

  it('shares each part that has no new name', () => {
    const document = deepFreeze(newDocument());
    const named = nameWidgets(document);

    expect(named.pages['customers']).toBe(document.pages.customers);
    expect(named.dialogs).toBe(document.dialogs);
    expect(named.sources).toBe(document.sources);
    expect(named.pages['customer'].body[0]).toBe(document.pages.customer.body[0]);
    expect(named.pages['customer'].body[2]).toBe(document.pages.customer.body[2]);
    expect(valueAtPointer(named, '/pages/customer/body/1/children/1')).toBe(
      document.pages.customer.body[1].children[1],
    );
  });

  it('uses no name two times in a page with many widgets', () => {
    const widgets = Array.from({ length: 3_000 }, (_item, index) =>
      index % 3 === 0 ? input(`heading_${index}`) : grid([heading(), heading()]),
    );
    const named = namedBody(widgets);
    const names = named.flatMap(({ path, uid, children }: Json) => [
      path ?? uid,
      ...(children ?? []).map((child: Json) => child.uid),
    ]);

    expect(names).toHaveLength(1_000 + 2_000 * 3);
    expect(new Set(names).size).toBe(names.length);
  });
});

describe('nameWidgets with a document that the validator refuses', () => {
  const itself = grid([]);
  itself.children.push(itself);
  const doubled = Array.from({ length: 60 }).reduce<Json>(
    (inner) => grid([inner, inner]),
    grid([]),
  );
  const deep = Array.from({ length: 200_000 }).reduce<Json>((inner) => grid([inner]), grid([]));

  it.each<[string, Json]>([
    ['`null`', null],
    ['a text', 'pages'],
    ['a list', []],
    ['no pages', {}],
    ['pages that are a text', { pages: 'x' }],
    ['a page that is `null`', { pages: { home: null }, dialogs: null }],
    ['a page with no body', { pages: { home: { path: '/' } } }],
    ['a body that is a text', documentOf('x')],
    ['a layout that contains itself', documentOf([itself])],
    ['one layout at very many places', documentOf([doubled])],
    ['a layout with very many levels', documentOf([deep])],
  ])('gives the argument for %s', (_name, document) => {
    expect(nameWidgets(document) === document).toBe(true);
  });

  it('gives a name to each widget that it can read', () => {
    expect(
      namedBody([
        null,
        'text',
        heading({ uid: 7 }),
        grid('x' as Json),
        repeater('lines', 'x'),
        { kind: 'input', type: 'repeater', path: 'more', props: 'x' },
        { kind: 'other', type: 'heading' },
        heading(),
      ]),
    ).toEqual([
      null,
      'text',
      heading({ uid: 7 }),
      grid('x' as Json, { uid: 'grid_1' }),
      repeater('lines', 'x'),
      { kind: 'input', type: 'repeater', path: 'more', props: 'x' },
      { kind: 'other', type: 'heading' },
      heading({ uid: 'heading_1' }),
    ]);
  });

  it('keeps an own key `__proto__` as an own key, so that the validator can refuse it', () => {
    const [widget] = namedBody([JSON.parse('{ "kind": "display", "__proto__": { "x": 1 } }')]);

    expect(Object.keys(widget)).toEqual(['kind', '__proto__', 'uid']);
    expect('x' in widget).toBe(false);
  });
});
