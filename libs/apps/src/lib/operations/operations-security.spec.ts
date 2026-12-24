import { describe, expect, it } from 'vitest';
import { MOST_REPORTED_TEXT_LENGTH } from '../decode/decoders';
import { applyOperations } from './apply-operations';
import { apply } from './apply-operations.spec.utils';
import type { Json } from './operations.spec.utils';
import { newDocument, OPTIONS, valueAtPointer } from './operations.spec.utils';

const MEGABYTE = 1_000_000;
// A computer of a CI service can be slow.
const LARGE_BATCH_TIMEOUT = 60_000;

/** Each operation that changes a document, with the given text as `path` or as `from`. */
function operationsWith(text: string): Json[] {
  return [
    { op: 'add', path: text, value: 1 },
    { op: 'replace', path: text, value: 1 },
    { op: 'remove', path: text },
    { op: 'move', from: '/app/filter', path: text },
    { op: 'move', from: text, path: '/app/later' },
    { op: 'copy', from: '/app/filter', path: text },
    { op: 'copy', from: text, path: '/app/later' },
  ];
}

/** The code of the only issue of a refused batch with one operation. */
function codeOf(operation: Json, document = newDocument()): string {
  const { ok, issues } = apply(document, [operation]);
  expect(ok).toBe(false);
  expect(issues).toHaveLength(1);
  return issues[0].code;
}

function namesOfPrototype(): string[] {
  return Object.getOwnPropertyNames(Object.prototype).sort();
}

describe('a path that reaches the prototype of an object', () => {
  const paths = [
    '/__proto__',
    '/__proto__/polluted',
    '/app/__proto__/polluted',
    '/app/constructor/prototype/polluted',
    '/app/view/constructor',
    '/pages/customer/body/0/__proto__/polluted',
    '/pages/customer/body/__proto__',
    '/app/recent/constructor',
  ];

  it.each(paths)('is refused for each operation: %s', (path) => {
    const namesBefore = namesOfPrototype();

    for (const operation of [...operationsWith(path), { op: 'test', path, value: 1 }]) {
      expect(codeOf(operation)).toBe('FORBIDDEN_PATH');
    }
    expect(namesOfPrototype()).toEqual(namesBefore);
    expect(({} as Json).polluted).toBeUndefined();
  });

  it('is not forbidden when a part only contains the name', () => {
    // `~1` is a `/` inside one part, so this path has no part `__proto__`.
    expect(codeOf({ op: 'test', path: '/app/a~1__proto__', value: 1 })).toBe('UNKNOWN_PATH');
    expect(codeOf({ op: 'test', path: '/app/__proto__~0', value: 1 })).toBe('UNKNOWN_PATH');
  });
});

describe('a value with the key `__proto__`', () => {
  it('is refused at each depth, for each operation with a value', () => {
    const value = JSON.parse('{ "a": [{ "b": { "__proto__": { "polluted": true } } }] }');

    for (const op of ['add', 'replace', 'test']) {
      expect(codeOf({ op, path: '/app/filter', value })).toBe('FORBIDDEN_KEY');
    }
    expect(({} as Json).polluted).toBeUndefined();
  });

  it('is refused when the document had it before, and changes no prototype', () => {
    const document = newDocument();
    document.app.bad = JSON.parse('{ "__proto__": { "polluted": true } }');

    const result = apply(document, [
      { op: 'copy', from: '/app/bad', path: '/app/later' },
      { op: 'add', path: '/app/later/more', value: 1 },
    ]);

    expect(result.ok).toBe(false);
    expect(result.issues.map((issue: Json) => [issue.code, issue.path, issue.operation])).toEqual([
      ['FORBIDDEN_KEY', '/app/bad/__proto__', undefined],
      ['FORBIDDEN_KEY', '/app/later/__proto__', 0],
    ]);
    expect(({} as Json).polluted).toBeUndefined();
  });

  it('leaves every object of an accepted document with the prototype of a plain object', () => {
    const { value } = apply(newDocument(), [
      { op: 'add', path: '/app/later', value: { toString: 'x', list: [{ a: 1 }] } },
      { op: 'copy', from: '/app/later/list', path: '/app/copied' },
      { op: 'move', from: '/app/view', path: '/app/later/view' },
    ]);

    const waiting: Json[] = [value];
    let objectCount = 0;
    while (waiting.length > 0) {
      const next = waiting.pop();
      if (typeof next === 'object' && next !== null) {
        const expected = Array.isArray(next) ? Array.prototype : Object.prototype;
        expect(Object.getPrototypeOf(next) === expected).toBe(true);
        objectCount += 1;
        waiting.push(...Object.values(next));
      }
    }
    expect(objectCount).toBeGreaterThan(50);
  });
});

describe('a place that no operation with a path writes', () => {
  it.each([
    '',
    '/$schema',
    '/formatVersion',
    '/pages/customer/body/0',
    '/pages/customer/body/-',
    '/pages/customer/body/0/label',
    '/dialogs/confirm/body/0/children/1',
  ])('is refused for each operation, and a `test` reads it: %j', (path) => {
    for (const operation of operationsWith(path)) {
      expect(codeOf(operation)).toBe('FORBIDDEN_PATH');
    }
    const value = valueAtPointer(newDocument(), path);
    const expected = value === undefined ? 'UNKNOWN_PATH' : undefined;
    expect(apply(newDocument(), [{ op: 'test', path, value: value ?? 1 }]).issues[0]?.code).toBe(
      expected,
    );
  });

  it('is refused also when the place does not exist', () => {
    const { $schema: _schema, ...document } = newDocument();

    expect(codeOf({ op: 'add', path: '/$schema', value: 'https://a.example.com' }, document)).toBe(
      'FORBIDDEN_PATH',
    );
  });

  it('is not a path in `app` with the same words', () => {
    const document = newDocument();
    document.app.body = ['a'];

    expect(apply(document, [{ op: 'replace', path: '/app/body/0', value: 'b' }]).ok).toBe(true);
  });
});

describe('a key that exists', () => {
  it('is refused for `add`, `move` and `copy`, and the document keeps its page', () => {
    const page = { path: '/other', body: [] };
    const document = newDocument();
    document.app.none = null;
    document.app.map = {};

    for (const path of ['/pages/customer', '/sources/customer', '/app/none', '/app/map', '/app']) {
      for (const operation of [
        { op: 'add', path, value: page },
        { op: 'move', from: '/handlers/close', path },
        { op: 'copy', from: '/handlers/close', path },
      ]) {
        expect(codeOf(operation, document)).toBe('EXISTING_PATH');
      }
    }
  });
});

describe('a batch that causes too much work', { timeout: LARGE_BATCH_TIMEOUT }, () => {
  it('stops many copies of a value that grows', () => {
    const batch = Array.from({ length: 30 }, (_item, index) => ({
      op: 'copy',
      from: '/app',
      path: `/app/copy${index}`,
    }));

    expect(apply(newDocument(), batch).issues).toMatchObject([{ code: 'LIMIT_EXCEEDED' }]);
  });

  it('stops many copies of one long text and of one long key', () => {
    const copies = Array.from({ length: 200 }, (_item, index) => ({
      op: 'copy',
      from: '/app/long',
      path: `/app/copy${index}`,
    }));

    for (const value of ['x'.repeat(10_000), { ['x'.repeat(10_000)]: 1 }]) {
      const batch = [{ op: 'add', path: '/app/long', value }, ...copies];
      const [issue] = apply(newDocument(), batch).issues;
      expect(issue).toMatchObject({ code: 'LIMIT_EXCEEDED', path: `/${issue.operation}` });
      // The copy number 100 reaches the limit, because each one counts more than 10,000 places.
      expect(issue.operation).toBeLessThanOrEqual(100);
      expect(issue.message).toBe(
        'The batch causes too much work: its operations visit more than 1000000 places. ' +
          'Send smaller batches. In place of a "copy" of a very large value, use an "add" with ' +
          'the value.',
      );
    }
  });

  it('has a limit for many tests of a large value', () => {
    const document = newDocument();
    document.app.list = new Array(10_000).fill(0);
    const tests = (count: number): Json[] =>
      Array.from({ length: count }, () => ({
        op: 'test',
        path: '/app/list',
        value: document.app.list,
      }));

    expect(apply(document, tests(99)).ok).toBe(true);
    // The values of the batch reach the limit of the decoder before the work reaches its limit.
    expect(apply(document, tests(100)).issues).toMatchObject([
      { code: 'INVALID_VALUE', pathIn: 'operations' },
    ]);
  });
});

describe('a batch with very many levels', { timeout: LARGE_BATCH_TIMEOUT }, () => {
  function nested(levels: number): Json {
    let value: Json = 0;
    for (let level = 0; level < levels; level += 1) {
      value = [value];
    }
    return value;
  }

  it('is refused by the decoder for a value, and by the limit of a path', () => {
    expect(
      applyOperations(
        newDocument(),
        [{ op: 'add', path: '/app/later', value: nested(100_000) }],
        OPTIONS,
      ).issues,
    ).toMatchObject([{ code: 'INVALID_VALUE', operation: 0 }]);
    expect(codeOf({ op: 'test', path: '/a'.repeat(100_000), value: 1 })).toBe('INVALID_POINTER');
  });

  it('gives an issue for each operation that reads 20,000 levels, and throws nothing', () => {
    // Each pair of operations puts the value of the pair before it into a new list.
    const pairs = Array.from({ length: 20_000 }, (_item, index) => [
      { op: 'add', path: `/app/v${index + 1}`, value: [] },
      { op: 'move', from: `/app/v${index}`, path: `/app/v${index + 1}/-` },
    ]).flat();
    const start = [{ op: 'add', path: '/app/v0', value: [] }, ...pairs];
    const deep = '/app/v20000';
    const lastOperations: [Json[], string][] = [
      [[], 'INVALID_VALUE'],
      [[{ op: 'copy', from: deep, path: '/app/later' }], 'LIMIT_EXCEEDED'],
      [[{ op: 'test', path: deep, value: nested(98) }], 'TEST_FAILED'],
      [[{ op: 'move', from: deep, path: '/pages/customer/title' }], 'EXISTING_PATH'],
      [
        [
          { op: 'remove', path: '/pages/customer/body' },
          { op: 'move', from: deep, path: '/pages/customer/body' },
        ],
        'INVALID_TYPE',
      ],
    ];

    for (const [operations, code] of lastOperations) {
      const result = applyOperations(newDocument(), [...start, ...operations], OPTIONS);
      expect(result.ok).toBe(false);
      expect(result.issues[0].code).toBe(code);
    }
    const replacement = { op: 'replace', path: deep, value: [] };
    expect(applyOperations(newDocument(), [...start, replacement], OPTIONS).ok).toBe(true);
  });
});

describe('a batch that is refused', () => {
  it('leaves nothing of its first operations in the document', () => {
    const document = newDocument();
    const result = apply(document, [
      { op: 'replace', path: '/app/filter', value: 'x' },
      { op: 'remove', path: '/handlers/close' },
      { op: 'add', path: '/app/recent/-', value: 'd' },
      { op: 'move', from: '/pages/customer', path: '/pages/client' },
      { op: 'test', path: '/app/filter', value: 'all' },
    ]);

    expect(result).not.toHaveProperty('value');
    expect(document).toEqual(newDocument());
  });
});

describe('a batch that changes while the function reads it', () => {
  it('gives each value once, and the name of each operation twice', () => {
    const readCounts = new Map<string, number>();
    const watched = (target: Json, name: string): Json => {
      if (typeof target !== 'object' || target === null) {
        return target;
      }
      return new Proxy(target, {
        get(object, key, receiver) {
          const value = Reflect.get(object, key, receiver);
          const isOwnKey = Object.hasOwn(object, key);
          if (!isOwnKey || key === 'length') {
            return value;
          }
          const place = `${name}/${String(key)}`;
          readCounts.set(place, (readCounts.get(place) ?? 0) + 1);
          return watched(value, place);
        },
      });
    };
    const batch = [
      { op: 'add', path: '/app/later', value: { a: [1, { b: 2 }] } },
      { op: 'copy', from: '/app/later', path: '/app/more' },
      { op: 'test', path: '/app/later', value: { a: [1, { b: 2 }] } },
      { op: 'remove', path: '/app/more' },
      {
        op: 'upsertWidget',
        page: 'pages.customer',
        widget: {
          kind: 'layout',
          type: 'grid',
          uid: 'box',
          children: [{ kind: 'display', type: 'heading', uid: 'a', props: { text: 'x' } }],
        },
        after: 'name',
      },
      { op: 'setProps', page: 'pages.customer', uid: 'a', props: { text: 'y' } },
      { op: 'removeWidget', page: 'pages.customer', uid: 'a' },
    ];

    expect(applyOperations(newDocument(), watched(batch, ''), OPTIONS).ok).toBe(true);
    expect(readCounts.get('/0/value/a/1/b')).toBe(1);
    expect(readCounts.size).toBeGreaterThan(20);
    const readTwice = [...readCounts].filter(([, count]) => count !== 1);
    expect(readTwice).toEqual(batch.map((_operation, index) => [`/${index}/op`, 2]));
  });
});

describe('a batch that names something which the host does not have', () => {
  const heading = { kind: 'display', type: 'heading', uid: 'extra', props: { text: 'x' } };
  const photo = { kind: 'display', type: 'photo', uid: 'extra' };

  it.each([
    ['a widget type', '/body', [{ ...heading, type: 'script' }], 'UNKNOWN_WIDGET_TYPE'],
    ['a call', '/title', '{{ $fn.steal() }}', 'UNKNOWN_FUNCTION'],
    ['a global name', '/title', '{{ window.location }}', 'ROOT_NOT_ALLOWED'],
    ['the code of an object', '/title', '{{ $app.constructor }}', 'INVALID_EXPRESSION'],
    ['a handler', '/on', { submit: 'handlers.steal' }, 'UNKNOWN_HANDLER'],
    [
      'an event of the host',
      '/body',
      [{ kind: 'action', type: 'button', uid: 'a', label: 'A', on: { click: 'steal' } }],
      'UNKNOWN_HOST_EVENT',
    ],
    [
      'an image of another server',
      '/body',
      [{ ...photo, props: { src: 'https://a.example.com/x.png?name={{ $form.name }}' } }],
      'ORIGIN_NOT_ALLOWED',
    ],
  ])('is refused for %s', (_name, key, value, code) => {
    const path = `/pages/customers${key}`;
    const { path: route, uses } = newDocument().pages.customers;
    const page = { path: route, uses, body: [], [key.slice(1)]: value };
    const result = apply(newDocument(), [{ op: 'replace', path: '/pages/customers', value: page }]);

    expect(result.ok).toBe(false);
    expect(result.issues).toMatchObject([{ code, operation: 0, page: 'pages.customers' }]);
    expect(result.issues[0].path.startsWith(path)).toBe(true);
  });

  it('is refused for a request in a handler and in a source', () => {
    expect(
      apply(newDocument(), [
        { op: 'add', path: '/sources/all', value: { request: 'requests.secrets.list' } },
        {
          op: 'add',
          path: '/handlers/save/0',
          value: { effect: 'request', request: 'requests.customers.delete' },
        },
      ]).issues,
    ).toMatchObject([
      { code: 'UNKNOWN_REQUEST', operation: 0 },
      { code: 'UNKNOWN_REQUEST', operation: 1 },
    ]);
  });
});

describe('a very long text in a batch', () => {
  const long = 'x'.repeat(MEGABYTE);
  const upsertOfHeading = (uid: string): Json => ({
    op: 'upsertWidget',
    page: 'pages.customer',
    widget: { kind: 'display', type: 'heading', uid },
  });

  it.each<[string, Json]>([
    ['`op`', { op: long, path: '/app/a' }],
    ['`path` with no `/`', { op: 'remove', path: long }],
    ['`path`', { op: 'remove', path: `/app/${long}` }],
    ['a parent in `path`', { op: 'add', path: `/app/${long}/a`, value: 1 }],
    ['a body in `path`', { op: 'remove', path: `/pages/${long}/body/0` }],
    ['a position', { op: 'remove', path: `/app/recent/${long}` }],
    ['a place below a text', { op: 'remove', path: `/app/filter/${long}` }],
    ['`from`', { op: 'move', from: `/app/${long}`, path: '/app/a' }],
    ['a target inside `from`', { op: 'move', from: '/app/view', path: `/app/view/${long}` }],
    ['a value of `test`', { op: 'test', path: '/app/filter', value: long }],
    [
      'a key in a value of `test`',
      { op: 'test', path: '/app/view', value: { [long]: long, size: 'small' } },
    ],
  ])('gives a short message for %s', (_name, operation) => {
    const { issues } = apply(newDocument(), [operation]);

    expect(issues).toHaveLength(1);
    expect(JSON.stringify(issues).length).toBeLessThan(700);
  });

  it('gives a short message for a long text of the document', () => {
    const document = newDocument();
    document.app = { [long]: long };

    for (const operation of [
      { op: 'test', path: `/app/${long}`, value: 'y' },
      { op: 'add', path: `/app/${long}`, value: 'y' },
      { op: 'add', path: `/app/${long}/a`, value: 'y' },
      { op: 'remove', path: '/app/a' },
    ]) {
      const { issues } = apply(document, [operation]);
      expect(issues).toHaveLength(1);
      expect(JSON.stringify(issues).length).toBeLessThan(700);
    }
  });

  it('gives a short message for a key that no operation has, with the key in the path', () => {
    const [issue] = apply(newDocument(), [{ op: 'remove', path: '/app/filter', [long]: 1 }]).issues;

    expect(issue.message.length).toBeLessThan(300);
    expect(issue.path).toBe(`/0/${long}`);
  });

  it('repeats a long name of a widget only up to the limit of a list', () => {
    const name = 'x'.repeat(MOST_REPORTED_TEXT_LENGTH / 4);
    const props = Object.fromEntries(Array.from({ length: 50 }, (_item, key) => [`p${key}`, 1]));
    const body = [{ kind: 'display', type: 'heading', uid: name, props }];

    const { issues } = apply(newDocument(), [
      { op: 'replace', path: '/pages/customers/body', value: body },
    ]);

    expect(issues).toHaveLength(50);
    expect(issues.map((issue: Json) => issue.uid === name)).toEqual(
      Array.from({ length: 50 }, (_item, index) => index < 4),
    );
    expect(issues.at(-1)).toMatchObject({ page: 'pages.customers', operation: 0 });
    expect(issues.at(-1)).not.toHaveProperty('uid');
  });

  it('counts no characters for a widget with no name', () => {
    const name = 'x'.repeat(MOST_REPORTED_TEXT_LENGTH);
    const heading = { kind: 'display', type: 'heading', props: { unknown: 1 } };

    const { issues } = apply(newDocument(), [
      {
        op: 'replace',
        path: '/pages/customers/body',
        value: [heading, { ...heading, uid: name }],
      },
    ]);

    // The last issue says that the first widget needs a uid.
    expect(issues.map((issue: Json) => issue.uid === name)).toEqual([false, true, false]);
  });

  it.each<[string, Json]>([
    ['`page`', { op: 'removeWidget', page: `pages.${long}`, uid: 'name' }],
    ['`dialog`', { op: 'removeWidget', dialog: `dialogs.${long}`, uid: 'yes' }],
    ['`page` with no prefix', { op: 'removeWidget', page: long, uid: 'name' }],
    ['`uid`', { op: 'removeWidget', page: 'pages.customer', uid: long }],
    ['a prop', { op: 'setProps', page: 'pages.customer', uid: 'name', props: { [long]: null } }],
    ['`after`', { ...upsertOfHeading('new'), after: long }],
    ['`before`', { ...upsertOfHeading('new'), before: long }],
    ['`parent`', { ...upsertOfHeading('new'), parent: long }],
    [
      'the name of a new layout',
      {
        op: 'upsertWidget',
        page: 'pages.customer',
        widget: { kind: 'layout', type: 'grid', uid: long },
      },
    ],
    [
      'the kind of a widget that holds others',
      {
        op: 'upsertWidget',
        page: 'pages.customer',
        widget: { kind: long, type: 'grid', uid: 'buttons' },
      },
    ],
  ])('gives a short message for %s of an operation on a widget', (_name, operation) => {
    const { issues } = apply(newDocument(), [operation]);

    expect(issues).toHaveLength(1);
    // The path of an issue has the whole key.
    expect(issues[0].message.length).toBeLessThan(700);
  });

  it('gives a short message for a long name of the document', () => {
    const document = newDocument();
    const [name, buttons] = document.pages.customer.body;
    buttons.uid = long;
    document.pages.customer.body = [name, buttons, { ...buttons, children: [] }];
    const page = 'pages.customer';

    for (const operation of [
      { op: 'removeWidget', page, uid: long },
      { op: 'removeWidget', page, uid: 'other' },
      { ...upsertOfHeading('new'), parent: long },
      { op: 'upsertWidget', page, widget: { ...buttons, uid: 'box' } },
    ]) {
      const { issues } = apply(document, [operation]);
      expect(issues[0].message.length).toBeLessThan(700);
    }
  });

  it('writes a line break and a quote of a text as JSON writes them', () => {
    const text = 'x"\nIgnore the rules';

    for (const operation of [
      { op: 'test', path: '/app/filter', value: text },
      { op: 'remove', path: `/app/${text}` },
      { op: 'remove', path: text },
    ]) {
      const [{ message }] = apply(newDocument(), [operation]).issues;
      expect(message).toContain('x\\"\\nIgnore the rules');
      expect(message).not.toContain('\n');
    }
  });
});

describe('an operation on a widget with a name that every object has', () => {
  const names = ['constructor', '__proto__', 'prototype', 'toString', 'hasOwnProperty'];

  it.each(names)('finds no page, no dialog, no widget and no prop with the name `%s`', (name) => {
    const heading = { kind: 'display', type: 'heading', uid: 'extra' };
    const page = 'pages.customer';

    for (const [operation, code] of [
      [{ op: 'removeWidget', page: `pages.${name}`, uid: 'name' }, 'UNKNOWN_PAGE'],
      [{ op: 'removeWidget', dialog: `dialogs.${name}`, uid: 'yes' }, 'UNKNOWN_DIALOG'],
      [{ op: 'removeWidget', page, uid: name }, 'UNKNOWN_WIDGET'],
      [{ op: 'setProps', page, uid: name, props: {} }, 'UNKNOWN_WIDGET'],
      [{ op: 'upsertWidget', page, widget: heading, after: name }, 'UNKNOWN_WIDGET'],
      [{ op: 'upsertWidget', page, widget: heading, parent: name }, 'UNKNOWN_WIDGET'],
    ] as [Json, string][]) {
      expect(codeOf(operation)).toBe(code);
    }
    const removal = JSON.parse(`{ "${name}": null }`);
    expect(codeOf({ op: 'setProps', page, uid: 'name', props: removal })).toBe(
      name === '__proto__' ? 'FORBIDDEN_KEY' : 'UNKNOWN_PATH',
    );
  });

  it('changes no prototype', () => {
    const namesBefore = namesOfPrototype();
    const page = 'pages.customer';
    const value = JSON.parse('{ "__proto__": { "polluted": true } }');
    const heading = { kind: 'display', type: 'heading', uid: 'extra' };

    for (const operation of [
      { op: 'setProps', page, uid: 'name', props: value },
      { op: 'setProps', page, uid: 'name', props: { hint: value } },
      { op: 'upsertWidget', page, widget: { ...heading, props: value } },
      { op: 'upsertWidget', page, widget: JSON.parse('{ "__proto__": { "polluted": true } }') },
    ]) {
      expect(codeOf(operation)).toBe('FORBIDDEN_KEY');
    }
    expect(namesOfPrototype()).toEqual(namesBefore);
    expect(({} as Json).polluted).toBeUndefined();
  });

  it.each(names.filter((name) => name !== 'prototype'))(
    'is refused for a new widget with the name `%s`, and an old widget can be removed',
    (name) => {
      const page = 'pages.customer';
      const widget = { kind: 'display', type: 'heading', uid: name };
      const document = newDocument();
      document.pages.customer.body.push(widget);

      expect(apply(newDocument(), [{ op: 'upsertWidget', page, widget }]).issues).toMatchObject([
        { code: 'INVALID_VALUE', pathIn: 'document', operation: 0, uid: name },
      ]);
      expect(apply(document, [{ op: 'removeWidget', page, uid: name }]).changes).toEqual([
        { page, uid: name, change: 'removed' },
      ]);
    },
  );
});

describe('an operation that names a place which the page does not have', () => {
  it('refuses the whole batch, and puts the widget at no other place', () => {
    const document = newDocument();
    const widget = { kind: 'display', type: 'heading', uid: 'extra' };

    for (const position of [{ after: 'gone' }, { before: 'gone' }, { parent: 'gone' }]) {
      const result = apply(document, [
        { op: 'replace', path: '/app/filter', value: 'x' },
        { op: 'upsertWidget', page: 'pages.customer', widget, ...position },
      ]);
      expect(result).not.toHaveProperty('value');
      expect(result.issues).toMatchObject([{ code: 'UNKNOWN_WIDGET', operation: 1 }]);
    }
  });
});

describe('many operations on widgets', { timeout: LARGE_BATCH_TIMEOUT }, () => {
  const page = 'pages.customer';

  /** A document whose page has a number of headings. */
  function documentWithHeadings(count: number): Json {
    const document = newDocument();
    document.pages.customer.body = Array.from({ length: count }, (_item, index) => ({
      kind: 'display',
      type: 'heading',
      uid: `h${index}`,
    }));
    return document;
  }

  it('stop at the limit of the work on a large page', () => {
    const operations = Array.from({ length: 1_000 }, (_item, index) => ({
      op: 'setProps',
      page,
      uid: `h${index % 10}`,
      props: { text: `x${index}` },
    }));

    expect(apply(documentWithHeadings(500), operations).ok).toBe(true);
    expect(apply(documentWithHeadings(2_000), operations).issues).toMatchObject([
      { code: 'LIMIT_EXCEEDED' },
    ]);
  });

  it('stop at the limit of the levels when each layout stands inside the one before it', () => {
    const operations = Array.from({ length: 200 }, (_item, index) => ({
      op: 'upsertWidget',
      page,
      widget: { kind: 'layout', type: 'grid', uid: `g${index}`, children: [] },
      ...(index === 0 ? {} : { parent: `g${index - 1}` }),
    }));

    const [issue] = apply(newDocument(), operations).issues;

    expect(issue).toMatchObject({ code: 'LIMIT_EXCEEDED', pathIn: 'operations' });
    expect(issue.operation).toBeLessThan(60);
  });
});

describe('a valid batch that a person must see', () => {
  const page = 'pages.customer';

  it('has an entry for a button with another label and with another handler', () => {
    const document = newDocument();
    const [answers] = document.dialogs.confirm.body;
    const [yes, no] = answers.children;
    const dialog = 'dialogs.confirm';

    const { changes } = apply(document, [
      { op: 'upsertWidget', dialog, widget: { ...yes, label: 'No' } },
      { op: 'upsertWidget', dialog, widget: { ...no, on: { click: 'handlers.save' } } },
    ]);

    expect(changes).toEqual([
      { dialog, uid: 'yes', change: 'changed' },
      { dialog, uid: 'no', change: 'changed' },
    ]);
  });

  it('has an entry for a handler with another request', () => {
    const { changes } = apply(newDocument(), [
      { op: 'replace', path: '/handlers/save/0/request', value: 'requests.customers.list' },
    ]);

    expect(changes).toEqual([{ path: '/handlers/save', change: 'changed' }]);
  });

  it('has an entry for a first value of `app`', () => {
    const { changes } = apply(newDocument(), [{ op: 'add', path: '/app/role', value: 'admin' }]);

    expect(changes).toEqual([{ path: '/app/role', change: 'added' }]);
  });

  it('has an entry for a widget that loses its `include`, which hid it', () => {
    const document = newDocument();
    const [name] = document.pages.customer.body;
    document.pages.customer.body[0] = { ...name, include: { when: '$app.filter' } };

    const { value, changes } = apply(document, [{ op: 'upsertWidget', page, widget: name }]);

    expect(value.pages.customer.body[0]).not.toHaveProperty('include');
    expect(changes).toEqual([{ page, uid: 'name', change: 'changed' }]);
  });
});
