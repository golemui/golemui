import { describe, expect, it } from 'vitest';
import { newDecodeContext } from '../decode/decoders';
import { apply } from './apply-operations.spec.utils';
import { checkNewNames } from './check-new-names';
import type { Json } from './operations.spec.utils';
import { newDocument } from './operations.spec.utils';
import { newWorkingCopy } from './working-copy';

const PAGE = { page: 'pages.customer' };
const NO_NAME = { kind: 'display', type: 'heading' };
const grid = (children: Json[], uid?: string): Json => ({
  kind: 'layout',
  type: 'grid',
  ...(uid === undefined ? {} : { uid }),
  children,
});
const repeater = (template: Json): Json => ({
  kind: 'input',
  type: 'repeater',
  path: 'list',
  props: { template },
});

/** The code, the path and the operation of each issue. */
const placesOf = (operations: Json[], document = newDocument()): Json[] =>
  apply(document, operations).issues.map(({ code, path, operation }: Json) => [
    code,
    path,
    operation,
  ]);

describe('a widget with no name that a batch brings', () => {
  const page = { path: '/new', body: [grid([NO_NAME], 'box')] };
  const start = '/pages/customer/body';

  it.each<[string, Json[], string]>([
    ['an `upsertWidget`', [{ op: 'upsertWidget', ...PAGE, widget: NO_NAME }], `${start}/3/uid`],
    [
      'a child in an `upsertWidget`',
      [{ op: 'upsertWidget', ...PAGE, widget: grid([NO_NAME], 'box') }],
      `${start}/3/children/0/uid`,
    ],
    [
      'the row template in an `upsertWidget`',
      [{ op: 'upsertWidget', ...PAGE, widget: repeater(grid([])) }],
      `${start}/3/props/template/uid`,
    ],
    [
      'a row template in a `setProps`',
      [{ op: 'setProps', ...PAGE, uid: 'phones', props: { template: grid([]) } }],
      `${start}/2/props/template/uid`,
    ],
    [
      'a page in an `add`',
      [{ op: 'add', path: '/pages/more', value: page }],
      '/pages/more/body/0/children/0/uid',
    ],
    [
      'a page in a `replace`',
      [{ op: 'replace', path: '/pages/customer', value: { path: '/a', body: [NO_NAME] } }],
      `${start}/0/uid`,
    ],
    ['a body in a `replace`', [{ op: 'replace', path: start, value: [NO_NAME] }], `${start}/0/uid`],
    [
      'a dialog in an `add`',
      [{ op: 'add', path: '/dialogs/more', value: { title: 'A', body: [NO_NAME] } }],
      '/dialogs/more/body/0/uid',
    ],
    [
      'the map of all pages in a `replace`',
      [
        { op: 'replace', path: '/start', value: 'pages.a' },
        { op: 'replace', path: '/pages', value: { a: { path: '/a', body: [NO_NAME] } } },
      ],
      '/pages/a/body/0/uid',
    ],
  ])('is an error in %s', (_name, operations, path) => {
    expect(placesOf(operations)).toEqual([['MISSING_KEY', path, operations.length - 1]]);
  });

  it.each(['move', 'copy'])('is an error when it comes into a body through `app` with %s', (op) => {
    const value = grid([NO_NAME], 'box');

    expect(
      placesOf([
        { op: 'add', path: '/app/later', value: [value] },
        { op: 'remove', path: '/pages/customer/body' },
        { op, from: '/app/later', path: '/pages/customer/body' },
      ]).map(([code, path]) => [code, path]),
    ).toEqual([['MISSING_KEY', `${start}/0/children/0/uid`]]);
  });

  it.each<[string, string, (document: Json) => void, Json[]]>([
    ['list of `app`', '/app/later', (document) => (document.app.later = [NO_NAME]), []],
    [
      'key of its page',
      '/pages/customers/on',
      (document) => (document.pages.customers.on = {}),
      [
        { op: 'add', path: '/pages/customers/on/kind', value: 'display' },
        { op: 'add', path: '/pages/customers/on/type', value: 'heading' },
        { op: 'add', path: '/app/list', value: [] },
        { op: 'move', from: '/pages/customers/on', path: '/app/list/0' },
        { op: 'move', from: '/app/list', path: '/pages/customers/on' },
      ],
    ],
    [
      'list of steps that the batch changes into a widget',
      '/handlers/close',
      () => undefined,
      [
        { op: 'remove', path: '/handlers/close/0/effect' },
        { op: 'add', path: '/handlers/close/0/kind', value: 'display' },
        { op: 'add', path: '/handlers/close/0/type', value: 'heading' },
      ],
    ],
  ])('is an error when it comes from an old %s', (_name, from, change, operations) => {
    const document = newDocument();
    change(document);

    for (const op of ['move', 'copy']) {
      const places = placesOf(
        [
          ...operations,
          { op: 'remove', path: '/pages/customer/body' },
          { op, from, path: '/pages/customer/body' },
        ],
        document,
      );
      expect(places.map(([code, path]) => [code, path])).toContainEqual([
        'MISSING_KEY',
        `${start}/0/uid`,
      ]);
    }
  });

  it('says which widget needs a name, and why', () => {
    const { issues } = apply(newDocument(), [{ op: 'upsertWidget', ...PAGE, widget: NO_NAME }]);

    expect(issues).toEqual([
      {
        code: 'MISSING_KEY',
        severity: 'error',
        message:
          'Missing required key "uid" on a new display widget. Each display, action and layout ' +
          'widget that an operation brings needs a "uid", so that a later operation can name it.',
        path: `${start}/3/uid`,
        pathIn: 'document',
        operation: 0,
        page: 'pages.customer',
      },
    ]);
  });

  it('is an error with an empty uid, which is no name', () => {
    expect(
      placesOf([{ op: 'upsertWidget', ...PAGE, widget: { ...NO_NAME, uid: '' } }]),
    ).toContainEqual(['MISSING_KEY', `${start}/3/uid`, 0]);
  });

  it('is in one list with the errors of the validator', () => {
    const wrong = { ...NO_NAME, props: { txt: 'x' } };

    expect(placesOf([{ op: 'upsertWidget', ...PAGE, widget: wrong }])).toEqual([
      ['UNKNOWN_KEY', `${start}/3/props/txt`, 0],
      ['MISSING_KEY', `${start}/3/uid`, 0],
    ]);
    // The form of the document is wrong here, so the validator does not check the names.
    expect(
      placesOf([
        { op: 'upsertWidget', ...PAGE, widget: NO_NAME },
        { op: 'replace', path: '/pages/customers/title', value: 7 },
      ]),
    ).toEqual([
      ['INVALID_TYPE', '/pages/customers/title', 1],
      ['MISSING_KEY', `${start}/3/uid`, 0],
    ]);
  });

  it('counts into the limit of 100 issues', () => {
    const value = Array.from({ length: 150 }, () => NO_NAME);
    const issues = placesOf([{ op: 'replace', path: start, value }]);

    expect(issues).toHaveLength(101);
    expect(issues.at(-1)?.[0]).toBe('TOO_MANY_ISSUES');
  });

  it('is no error for an input, which its path names', () => {
    const input = { kind: 'input', type: 'textinput', path: 'email' };

    expect(placesOf([{ op: 'upsertWidget', ...PAGE, widget: input }])).toEqual([]);
  });
});

describe('a widget with no name that stood in the document', () => {
  it.each<[string, Json[]]>([
    [
      'another widget of the page changes',
      [{ op: 'setProps', ...PAGE, uid: 'name', props: { hint: 'x' } }],
    ],
    [
      'its layout changes and keeps its children',
      [{ op: 'upsertWidget', ...PAGE, widget: { kind: 'layout', type: 'grid', uid: 'buttons' } }],
    ],
    [
      'its layout moves',
      [
        {
          op: 'upsertWidget',
          ...PAGE,
          widget: { kind: 'layout', type: 'grid', uid: 'buttons' },
          after: 'phones',
        },
      ],
    ],
    [
      'a widget beside it is new',
      [{ op: 'upsertWidget', ...PAGE, widget: { ...NO_NAME, uid: 'a' }, parent: 'buttons' }],
    ],
    ['a widget beside it is removed', [{ op: 'removeWidget', ...PAGE, uid: 'save' }]],
    [
      'another key of its page changes',
      [{ op: 'replace', path: '/pages/customer/title', value: 'x' }],
    ],
    ['its page moves', [{ op: 'move', from: '/pages/customer', path: '/pages/client' }]],
    [
      'its page and its body move through `app`',
      [
        { op: 'move', from: '/pages/customer', path: '/app/page' },
        { op: 'move', from: '/app/page/body', path: '/app/body' },
        { op: 'move', from: '/app/body', path: '/app/page/body' },
        { op: 'move', from: '/app/page', path: '/pages/customer' },
      ],
    ],
    [
      'the map of all pages moves through `app`',
      [
        { op: 'move', from: '/pages', path: '/app/pages' },
        { op: 'move', from: '/app/pages', path: '/pages' },
      ],
    ],
    [
      'its page is copied',
      [
        { op: 'copy', from: '/pages/customer', path: '/pages/client' },
        { op: 'replace', path: '/pages/client/path', value: '/client/:id' },
      ],
    ],
    [
      'its page is copied and the copy changes',
      [
        { op: 'copy', from: '/pages/customer', path: '/pages/client' },
        { op: 'replace', path: '/pages/client/path', value: '/client/:id' },
        { op: 'setProps', page: 'pages.client', uid: 'name', props: { hint: 'x' } },
        { op: 'setProps', page: 'pages.client', uid: 'save', props: { variant: 'x' } },
      ],
    ],
  ])('is no error when %s', (_name, operations) => {
    const { ok, issues } = apply(newDocument(), operations);

    expect(issues).toEqual([]);
    expect(ok).toBe(true);
  });

  it('is no error when its dialog moves', () => {
    const document = newDocument();
    document.dialogs.confirm.body.push(NO_NAME);

    const { issues } = apply(document, [
      { op: 'move', from: '/dialogs/confirm', path: '/dialogs/ask' },
    ]);
    expect(issues.filter(({ code }: Json) => code === 'MISSING_KEY')).toEqual([]);
  });

  it('is an error when an operation writes the same widget again as a new one', () => {
    const body = newDocument().pages.customer.body;
    body[0].label = 'Name';

    expect(placesOf([{ op: 'replace', path: '/pages/customer/body', value: body }])).toEqual([
      ['MISSING_KEY', '/pages/customer/body/1/children/0/uid', 0],
    ]);
  });
});

describe('checkNewNames', () => {
  it('has one limit for all pages, also when one object stands at many places of each page', () => {
    let readCount = 0;
    const widget = {
      ...NO_NAME,
      get children() {
        readCount += 1;
        return undefined;
      },
    };
    // Each page has the widget at 1,048,576 places, so the first page is above the limit already.
    const body = [Array.from({ length: 20 }).reduce<Json>((inner) => grid([inner, inner]), widget)];
    const [first, second, third, fourth] = Array.from({ length: 4 }, () => ({ path: '/', body }));
    const copy = newWorkingCopy({ pages: { first, second, third, fourth } });

    checkNewNames(copy, newDecodeContext());
    // One visit reads the key two times. With a limit for each page, the count is 4 times as large.
    expect(readCount).toBeGreaterThan(100_000);
    expect(readCount).toBeLessThan(2_000_000);
  }, 60_000);
});
