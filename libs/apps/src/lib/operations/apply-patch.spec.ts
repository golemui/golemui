import { describe, expect, it } from 'vitest';
import type { AppPatchOperation } from './app-operation';
import { applyPatchOperation } from './apply-patch';
import { OperationFault } from './operation-fault';
import type { Json } from './operations.spec.utils';
import { deepFreeze } from './operations.spec.utils';
import { newWorkingCopy } from './working-copy';

/** Applies operations to a JSON value of any form. It gives the new value, or the first fault. */
function patch(document: Json, operations: AppPatchOperation[]): Json {
  const copy = newWorkingCopy(deepFreeze(document));
  try {
    for (const operation of operations) {
      applyPatchOperation(copy, operation);
    }
  } catch (error) {
    if (error instanceof OperationFault) {
      return { code: error.code, key: error.key, message: error.message };
    }
    throw error;
  }
  return copy.root.document;
}

describe('applyPatchOperation with the examples of Appendix A of RFC 6902', () => {
  it.each<[string, Json, AppPatchOperation[], Json]>([
    [
      'A.1 adds a member of an object',
      { foo: 'bar' },
      [{ op: 'add', path: '/baz', value: 'qux' }],
      { baz: 'qux', foo: 'bar' },
    ],
    [
      'A.2 adds an item of a list',
      { foo: ['bar', 'baz'] },
      [{ op: 'add', path: '/foo/1', value: 'qux' }],
      { foo: ['bar', 'qux', 'baz'] },
    ],
    [
      'A.3 removes a member of an object',
      { baz: 'qux', foo: 'bar' },
      [{ op: 'remove', path: '/baz' }],
      { foo: 'bar' },
    ],
    [
      'A.4 removes an item of a list',
      { foo: ['bar', 'qux', 'baz'] },
      [{ op: 'remove', path: '/foo/1' }],
      { foo: ['bar', 'baz'] },
    ],
    [
      'A.5 replaces a value',
      { baz: 'qux', foo: 'bar' },
      [{ op: 'replace', path: '/baz', value: 'boo' }],
      { baz: 'boo', foo: 'bar' },
    ],
    [
      'A.6 moves a value',
      { foo: { bar: 'baz', waldo: 'fred' }, qux: { corge: 'grault' } },
      [{ op: 'move', from: '/foo/waldo', path: '/qux/thud' }],
      { foo: { bar: 'baz' }, qux: { corge: 'grault', thud: 'fred' } },
    ],
    [
      'A.7 moves an item of a list',
      { foo: ['all', 'grass', 'cows', 'eat'] },
      [{ op: 'move', from: '/foo/1', path: '/foo/3' }],
      { foo: ['all', 'cows', 'eat', 'grass'] },
    ],
    [
      'A.8 tests two values with success',
      { baz: 'qux', foo: ['a', 2, 'c'] },
      [
        { op: 'test', path: '/baz', value: 'qux' },
        { op: 'test', path: '/foo/1', value: 2 },
      ],
      { baz: 'qux', foo: ['a', 2, 'c'] },
    ],
    [
      'A.10 adds a member that is an object',
      { foo: 'bar' },
      [{ op: 'add', path: '/child', value: { grandchild: {} } }],
      { foo: 'bar', child: { grandchild: {} } },
    ],
    [
      'A.14 reads the escapes `~0` and `~1` in their order',
      { '/': 9, '~1': 10 },
      [{ op: 'test', path: '/~01', value: 10 }],
      { '/': 9, '~1': 10 },
    ],
    [
      'A.16 adds a list to the end of a list',
      { foo: ['bar'] },
      [{ op: 'add', path: '/foo/-', value: ['abc', 'def'] }],
      { foo: ['bar', ['abc', 'def']] },
    ],
  ])('%s', (_name, document, operations, expected) => {
    expect(patch(document, operations)).toEqual(expected);
  });

  it.each<[string, Json, AppPatchOperation[], Json]>([
    [
      'A.9 a test with another value',
      { baz: 'qux' },
      [{ op: 'test', path: '/baz', value: 'bar' }],
      { code: 'TEST_FAILED', key: 'value' },
    ],
    [
      'A.12 an add to a parent that does not exist',
      { foo: 'bar' },
      [{ op: 'add', path: '/baz/bat', value: 'qux' }],
      { code: 'UNKNOWN_PATH', key: 'path' },
    ],
    [
      'A.15 a test of a number with a text',
      { '/': 9, '~1': 10 },
      [{ op: 'test', path: '/~01', value: '10' }],
      { code: 'TEST_FAILED', key: 'value' },
    ],
  ])('refuses %s', (_name, document, operations, fault) => {
    expect(patch(document, operations)).toMatchObject(fault);
  });

  // The other examples are about the form of an operation, which `decodeOperations` checks: A.11
  // has a key that RFC 6902 ignores and this package refuses, and A.13 has the key `op` two times,
  // which `JSON.parse` does not keep.
});

describe('add', () => {
  it('refuses a key that exists, also with the value `null` and with an empty map', () => {
    for (const path of ['/text', '/none', '/map']) {
      expect(
        patch({ text: 'a', none: null, map: {} }, [{ op: 'add', path, value: 1 }]),
      ).toMatchObject({
        code: 'EXISTING_PATH',
        key: 'path',
        message: `"${path}" exists already. Use the operation "replace" to change it.`,
      });
    }
  });

  it('writes a key that has the value `undefined`, because JSON has no such value', () => {
    expect(patch({ a: undefined }, [{ op: 'add', path: '/a', value: 1 }])).toEqual({ a: 1 });
  });

  it('replaces a page with an empty body', () => {
    const page = { path: '/', title: 'Home', body: [{ kind: 'display' }] };

    expect(
      patch({ pages: { home: { path: '/', uses: ['sources.a'], body: [] } } }, [
        { op: 'add', path: '/pages/home', value: page },
      ]),
    ).toEqual({ pages: { home: page } });
  });

  it('writes nothing for an empty page that is equal to the old one', () => {
    const document = { pages: { home: { path: '/', body: [] }, copy: { path: '/', body: [] } } };

    const operations: AppPatchOperation[] = [
      { op: 'add', path: '/pages/home', value: { path: '/', body: [] } },
      { op: 'copy', from: '/pages/copy', path: '/pages/home' },
    ];

    for (const operation of operations) {
      expect(patch(document, [operation])).toBe(document);
    }
  });

  it('refuses a page with one widget, a page with no body and a dialog with an empty body', () => {
    const document = {
      pages: { full: { body: [{}] }, wrong: { path: '/' } },
      dialogs: { ask: { body: [] } },
    };

    for (const path of ['/pages/full', '/pages/wrong', '/dialogs/ask']) {
      expect(patch(document, [{ op: 'add', path, value: { body: [] } }])).toMatchObject({
        code: 'EXISTING_PATH',
      });
    }
  });

  it('reads the body of the page as an earlier operation of the batch left it', () => {
    const add: AppPatchOperation = { op: 'add', path: '/pages/home', value: { body: [{ b: 1 }] } };

    expect(
      patch({ pages: { home: { body: [{ a: 1 }] } } }, [
        { op: 'replace', path: '/pages/home/body', value: [] },
        add,
      ]),
    ).toEqual({ pages: { home: { body: [{ b: 1 }] } } });
    expect(patch({ pages: { home: { body: [] } } }, [add, add])).toMatchObject({
      code: 'EXISTING_PATH',
    });
  });

  it('says to add the first parent that is missing', () => {
    expect(
      patch({ app: {} }, [{ op: 'add', path: '/dialogs/confirm/title', value: 'x' }]),
    ).toMatchObject({
      code: 'UNKNOWN_PATH',
      message: 'The document has no key "dialogs". Add this key first.',
    });
    expect(patch({ app: {} }, [{ op: 'add', path: '/app/a/b/c', value: 1 }])).toMatchObject({
      message: '"/app" has no key "a". Add this key first.',
    });
  });

  it('says to add a key only when an operation can write it and the format has it', () => {
    const document = {
      app: { view: {} },
      dialogs: { ask: { body: [] } },
      pages: { a: { path: '/a', body: [], on: {} }, b: { path: '/b', body: [], data: { a: {} } } },
      sources: { a: {} },
      handlers: { save: [{ effect: 'toast' }] },
    };

    for (const [path, message] of [
      ['/$schema/a', 'The document has no key "$schema".'],
      ['//a', 'The document has no key "".'],
      ['/sources/a/params/id', '"/sources/a" has no key "params".'],
      ['/sources/a/args/id', '"/sources/a" has no key "args". Add this key first.'],
      ['/pages/a/uses/-', '"/pages/a" has no key "uses". Add this key first.'],
      ['/pages/a/draft/from', '"/pages/a" has no key "draft". Add this key first.'],
      ['/pages/a/data/name', '"/pages/a" has no key "data". Add this key first.'],
      ['/pages/b/data/address/city', '"/pages/b/data" has no key "address". Add this key first.'],
      ['/pages/b/data/a/b/c', '"/pages/b/data/a" has no key "b". Add this key first.'],
      ['/dialogs/ask/draft/from', '"/dialogs/ask" has no key "draft".'],
      ['/dialogs/ask/data/name', '"/dialogs/ask" has no key "data".'],
      ['/dialogs/ask/states/busy', '"/dialogs/ask" has no key "states". Add this key first.'],
      ['/dialogs/ask/state/busy', '"/dialogs/ask" has no key "state". Did you mean "states"?'],
      ['/app/view/a/b', '"/app/view" has no key "a". Add this key first.'],
      ['/app/params/id', '"/app" has no key "params". Add this key first.'],
      ['/handlers/save/0/params/id', '"/handlers/save/0" has no key "params".'],
      ['/pages/a/on/change/0', '"/pages/a/on" has no key "change".'],
      // The page has a text at `path`, and nothing can be below it.
      ['/pages/a/paths/0', '"/pages/a" has no key "paths".'],
      ['/handlers/open/0', '"/handlers" has no key "open". Add this key first.'],
      ['/pages/a/state/busy', '"/pages/a" has no key "state". Did you mean "states"?'],
    ]) {
      expect(patch(document, [{ op: 'add', path, value: 1 }])).toMatchObject({ message });
    }
  });

  it('suggests a key of the format that the document does not have yet', () => {
    expect(patch({ app: {} }, [{ op: 'add', path: '/dialog/ask', value: 1 }])).toMatchObject({
      message: 'The document has no key "dialog". Did you mean "dialogs"?',
    });
    expect(patch({ app: {} }, [{ op: 'remove', path: '/dialog/ask' }])).toMatchObject({
      message: 'The document has no key "dialog".',
    });
  });

  it('suggests no key of an object with more than 500 keys', () => {
    const mapWith = (count: number) =>
      Object.fromEntries(Array.from({ length: count }, (_item, index) => [`key${index}`, 0]));

    expect(patch({ map: mapWith(500) }, [{ op: 'remove', path: '/map/key' }]).message).toContain(
      'Did you mean',
    );
    expect(patch({ map: mapWith(501) }, [{ op: 'remove', path: '/map/key' }])).toMatchObject({
      message: '"/map" has no key "key".',
    });
  });

  it('names both ways for a new key that is similar to another one', () => {
    const document = { app: { 'a/b': {} }, handlers: { save: [] }, pages: { page1: {} } };

    for (const [path, message] of [
      [
        '/app/a~1c/x',
        '"/app" has no key "a~1c". Did you mean "a~1b"? If "a~1c" is new, add it first.',
      ],
      [
        '/pages/page2/title',
        '"/pages" has no key "page2". Did you mean "page1"? If "page2" is new, add it first.',
      ],
      [
        '/handlers/save2/-',
        '"/handlers" has no key "save2". Did you mean "save"? If "save2" is new, add it first.',
      ],
    ]) {
      expect(patch(document, [{ op: 'add', path, value: 1 }])).toMatchObject({ message });
    }
    expect(patch(document, [{ op: 'remove', path: '/handlers/save2' }])).toMatchObject({
      message: '"/handlers" has no key "save2". Did you mean "save"?',
    });
  });

  it('suggests the right key for a wrong one that authors often write', () => {
    const document = { start: 'pages.a', app: {}, pages: { a: { body: [], order: 1 } } };

    for (const [path, message] of [
      ['/state/filter', 'The document has no key "state". Did you mean "app"?'],
      ['/app/form/0', '"/app" has no key "form". Add this key first.'],
      ['/pages/form/title', '"/pages" has no key "form". Add this key first.'],
    ]) {
      expect(patch(document, [{ op: 'add', path, value: 1 }])).toMatchObject({ message });
    }
    expect(patch({ pages: {} }, [{ op: 'add', path: '/state/a', value: 1 }])).toMatchObject({
      message: 'The document has no key "state". Did you mean "app"?',
    });
    for (const path of ['/state', '/state/a']) {
      expect(patch({ start: 'pages.a', pages: {} }, [{ op: 'remove', path }])).toMatchObject({
        message: 'The document has no key "state".',
      });
    }
  });

  it('suggests no name that no path can have', () => {
    const document = JSON.parse('{ "app": { "__proto__": {} } }');

    expect(patch(document, [{ op: 'remove', path: '/app/__prot__' }])).toMatchObject({
      message: '"/app" has no key "__prot__".',
    });
  });

  it('says at once when no operation with a path can write the suggested place', () => {
    const document = { formatVersion: 1, pages: { a: { body: [{}] } } };

    expect(patch(document, [{ op: 'replace', path: '/version', value: 2 }])).toMatchObject({
      message:
        'The document has no key "version". Did you mean "formatVersion"? No operation writes, ' +
        'moves or copies "/formatVersion", because it says how to read the document. Leave out ' +
        'this operation.',
    });
    expect(patch(document, [{ op: 'test', path: '/version', value: 1 }])).toMatchObject({
      message: 'The document has no key "version". Did you mean "formatVersion"?',
    });
    expect(patch(document, [{ op: 'add', path: '/pages/a/form/-', value: 1 }])).toMatchObject({
      message:
        '"/pages/a" has no key "form". Did you mean "body"? No operation with a path writes, moves ' +
        'or copies a part of a "body", because a wrong position names another widget. Use ' +
        '"upsertWidget", "removeWidget" or "setProps" with the name of the widget, or the whole ' +
        '"body" of the page "a".',
    });
    expect(
      patch({ dialogs: { ask: { body: [] } } }, [
        { op: 'add', path: '/dialogs/ask/form/-', value: 1 },
      ]).message,
    ).toContain('"/dialogs/ask" has no key "form". Did you mean "body"? No operation with a path');
  });

  it('suggests a key as a path needs it, and no key with the value `undefined`', () => {
    const document = { map: { 'read/write': {}, 'a~b~c': {}, columns: undefined } };

    for (const [path, message] of [
      ['/map/read~1writ', '"/map" has no key "read~1writ". Did you mean "read~1write"?'],
      ['/map/a~0b~0d', '"/map" has no key "a~0b~0d". Did you mean "a~0b~0c"?'],
      ['/map/column', '"/map" has no key "column".'],
    ]) {
      expect(patch(document, [{ op: 'remove', path }])).toMatchObject({ message });
    }
  });

  it('suggests no text and no number for a path that goes on', () => {
    const document = { app: { filter: 'all' } };

    expect(patch(document, [{ op: 'add', path: '/app/filters/size', value: 1 }])).toMatchObject({
      message: '"/app" has no key "filters". Add this key first.',
    });
    expect(patch(document, [{ op: 'remove', path: '/app/filters' }])).toMatchObject({
      message: '"/app" has no key "filters". Did you mean "filter"?',
    });
  });

  it('does not say to add the place of a `remove`, a `replace` or a `test`', () => {
    for (const operation of [
      { op: 'remove', path: '/app/x' },
      { op: 'replace', path: '/app/x', value: 1 },
      { op: 'test', path: '/app/x', value: 1 },
    ] as const) {
      expect(patch({ app: {} }, [operation])).toMatchObject({
        code: 'UNKNOWN_PATH',
        message: '"/app" has no key "x".',
      });
    }
  });

  it('refuses a place below a text, a number and `null`', () => {
    for (const [value, words] of [
      ['text', 'the string "text"'],
      [7, 'the number 7'],
      [null, 'null'],
    ]) {
      expect(patch({ a: value }, [{ op: 'add', path: '/a/0', value: 1 }])).toMatchObject({
        code: 'UNKNOWN_PATH',
        message: `"/a" is ${words}, so nothing can be below it.`,
      });
    }
  });
});

describe('a position in a list', () => {
  const POSITION_FAULTS = [
    '01',
    '-1',
    '1e0',
    '1.0',
    '+1',
    ' 1',
    '',
    'length',
    'one',
    '9'.repeat(400),
  ];

  it.each(POSITION_FAULTS)('names nothing when it is %j', (part) => {
    const path = `/list/${part}`;
    const operations: AppPatchOperation[] = [
      { op: 'add', path, value: 1 },
      { op: 'replace', path, value: 1 },
      { op: 'remove', path },
      { op: 'test', path, value: 1 },
      { op: 'move', from: path, path: '/b' },
      { op: 'copy', from: path, path: '/b' },
      { op: 'move', from: '/a', path },
      { op: 'copy', from: '/a', path },
    ];

    for (const operation of operations) {
      expect(patch({ a: 1, list: ['x', 'y'] }, [operation])).toMatchObject({
        code: 'UNKNOWN_PATH',
      });
    }
  });

  it('can be the end of the list only for a value that the operation adds', () => {
    const document = { a: 1, list: ['x', 'y'] };

    for (const position of ['2', '-']) {
      const path = `/list/${position}`;
      expect(patch(document, [{ op: 'add', path, value: 1 }])).toEqual({
        a: 1,
        list: ['x', 'y', 1],
      });
      expect(patch(document, [{ op: 'copy', from: '/a', path }])).toEqual({
        a: 1,
        list: ['x', 'y', 1],
      });
      expect(patch(document, [{ op: 'move', from: '/a', path }])).toEqual({ list: ['x', 'y', 1] });
      for (const operation of [
        { op: 'replace', path, value: 1 },
        { op: 'remove', path },
        { op: 'test', path, value: 1 },
        { op: 'copy', from: path, path: '/b' },
      ] as AppPatchOperation[]) {
        expect(patch(document, [operation])).toMatchObject({ code: 'UNKNOWN_PATH' });
      }
    }
    expect(patch(document, [{ op: 'add', path: '/list/3', value: 1 }])).toMatchObject({
      code: 'UNKNOWN_PATH',
      message:
        '"/list" is a list of 2 items, and it has no position "3". Use a position from 0 to 2, ' +
        'or "-" for the end.',
    });
  });

  it('says which positions an operation can name', () => {
    expect(patch({ list: ['x', 'y'] }, [{ op: 'remove', path: '/list/2' }])).toMatchObject({
      message:
        '"/list" is a list of 2 items, and it has no position "2". Use a position from 0 to 1.',
    });
    expect(patch({ list: ['x'] }, [{ op: 'remove', path: '/list/-' }])).toMatchObject({
      message: '"/list" is a list of 1 item, and it has no position "-". Use the position 0.',
    });
    expect(patch({ list: [] }, [{ op: 'remove', path: '/list/0' }])).toMatchObject({
      message: '"/list" is an empty list, so it has no position "0".',
    });
    expect(patch({ list: [] }, [{ op: 'add', path: '/list/a~1b', value: 1 }])).toMatchObject({
      message:
        '"/list" is a list of 0 items, and it has no position "a~1b". Use the position 0, or ' +
        '"-" for the end.',
    });
  });

  it('is a key in an object', () => {
    expect(patch({ map: {} }, [{ op: 'add', path: '/map/-', value: 1 }])).toEqual({
      map: { '-': 1 },
    });
    expect(patch({ map: { 0: 'a' } }, [{ op: 'replace', path: '/map/0', value: 'b' }])).toEqual({
      map: { 0: 'b' },
    });
  });
});

describe('a key that each object inherits', () => {
  it.each(['toString', 'hasOwnProperty', 'valueOf', '__defineGetter__'])(
    'names nothing before an operation writes it: %s',
    (key) => {
      const path = `/app/${key}`;

      for (const operation of [
        { op: 'replace', path, value: 1 },
        { op: 'remove', path },
        { op: 'test', path, value: 1 },
        { op: 'move', from: path, path: '/app/b' },
        { op: 'copy', from: path, path: '/app/b' },
        { op: 'add', path: `${path}/name`, value: 1 },
      ] as AppPatchOperation[]) {
        expect(patch({ app: {} }, [operation])).toMatchObject({ code: 'UNKNOWN_PATH' });
      }
      const result = patch({ app: {} }, [{ op: 'add', path, value: 1 }]);
      expect(Object.keys(result.app)).toEqual([key]);
    },
  );
});

describe('move', () => {
  it('refuses a place inside the moved value', () => {
    const document = { a: { b: { c: 1 } }, list: [[1], [2]] };

    for (const [from, path] of [
      ['/a', '/a/b/d'],
      ['/a', '/a/new'],
      ['/list/0', '/list/0/0'],
    ]) {
      expect(patch(document, [{ op: 'move', from, path }])).toMatchObject({
        code: 'INVALID_VALUE',
        key: 'path',
      });
    }
  });

  it('accepts a place whose name only starts with the name of the moved value', () => {
    expect(patch({ a: 1 }, [{ op: 'move', from: '/a', path: '/ab' }])).toEqual({ ab: 1 });
  });

  it('changes nothing for its own place, and still needs that place', () => {
    const document = { a: { b: 1 }, list: ['x', 'y'], 'a/b': 1 };

    for (const [from, path] of [
      ['/a', '/a'],
      ['/a/b', '/a/b'],
      ['/list/0', '/list/0'],
      ['/list/1', '/list/1'],
      ['/list/1', '/list/-'],
      ['/a~1b', '/a~1b'],
    ]) {
      expect(patch(document, [{ op: 'move', from, path }])).toBe(document);
    }
    expect(patch(document, [{ op: 'move', from: '/c', path: '/c' }])).toMatchObject({
      code: 'UNKNOWN_PATH',
      key: 'from',
    });
  });

  it('moves the last item of a list to the end of another list', () => {
    const document = { a: ['x', 'y'], b: ['z', 'w'], c: { a: ['v'] }, d: { a: ['u'] } };

    expect(patch(document, [{ op: 'move', from: '/a/1', path: '/b/-' }])).toMatchObject({
      a: ['x'],
      b: ['z', 'w', 'y'],
    });
    expect(patch(document, [{ op: 'move', from: '/c/a/0', path: '/d/a/-' }])).toMatchObject({
      c: { a: [] },
      d: { a: ['u', 'v'] },
    });
    expect(patch(document, [{ op: 'move', from: '/c/a/0', path: '/a/-' }])).toMatchObject({
      a: ['x', 'y', 'v'],
      c: { a: [] },
    });
  });

  it('moves a value to the key `-` of an object, also beside a key `length`', () => {
    const document = { map: { 2: 'x', length: 3 } };

    expect(patch(document, [{ op: 'move', from: '/map/2', path: '/map/-' }])).toEqual({
      map: { '-': 'x', length: 3 },
    });
  });

  it('reads the target after it took the value out', () => {
    expect(
      patch({ list: ['x', 'y', 'z'] }, [{ op: 'move', from: '/list/0', path: '/list/-' }]),
    ).toEqual({ list: ['y', 'z', 'x'] });
    expect(
      patch({ list: ['x', 'y'] }, [{ op: 'move', from: '/list/0', path: '/list/2' }]),
    ).toMatchObject({
      code: 'UNKNOWN_PATH',
      key: 'path',
      message:
        '"/list" is a list of 1 item, and it has no position "2". Use a position from 0 to 1, or ' +
        '"-" for the end. The "move" first takes its value out of a list, so the positions change. ' +
        'Use a "copy" and then a "remove" to name the old positions.',
    });
    expect(
      patch({ list: ['x'], other: ['y'] }, [{ op: 'move', from: '/list/0', path: '/other/2' }]),
    ).toMatchObject({
      message:
        '"/other" is a list of 1 item, and it has no position "2". Use a position from 0 to 1, ' +
        'or "-" for the end.',
    });
    expect(
      patch({ list: ['x', { in: 1 }, { in: 2 }] }, [
        { op: 'move', from: '/list/0', path: '/list/1/new' },
      ]),
    ).toEqual({ list: [{ in: 1 }, { in: 2, new: 'x' }] });
  });

  it('says that the positions changed also for a place below the list', () => {
    const words =
      ' The "move" first takes its value out of a list, so the positions change. Use a "copy" and ' +
      'then a "remove" to name the old positions.';
    const list = ['x', { in: {} }, 'z'];

    for (const [from, path, message] of [
      [
        '/list/0',
        '/list/1/new',
        `"/list/1" is the string "z", so nothing can be below it.${words}`,
      ],
      // An item before the moved one keeps its position.
      ['/list/2', '/list/1/im/new', '"/list/1" has no key "im". Did you mean "in"?'],
      ['/other/list', '/list/1/im/new', '"/list/1" has no key "im". Did you mean "in"?'],
    ]) {
      const document = { list, other: { list: 1 } };
      expect(patch(document, [{ op: 'move', from, path }]).message).toContain(message);
    }
    expect(
      patch({ list: ['x', { in: {} }, {}] }, [
        { op: 'move', from: '/list/0', path: '/list/1/in/a' },
      ]),
    ).toMatchObject({ message: `"/list/1" has no key "in".${words}` });
    expect(
      patch({ list: ['x', {}, { a: 1 }] }, [{ op: 'move', from: '/list/0', path: '/list/1/a' }]),
    ).toMatchObject({ code: 'EXISTING_PATH', message: `"/list/1/a" exists already.${words}` });
    // A path that did not fit before gets no other key, which can be a key of another item.
    const shifted = 'The "move" first takes its value out of a list, so the positions change.';
    for (const [path, message] of [
      ['/list/1/filtr/base', `"/list/1" has no key "filtr". ${shifted}`],
      [
        '/list/3/a/b',
        `"/list" is a list of 2 items, and it has no position "3". Use a position from 0 to 1. ${shifted}`,
      ],
      ['/list/1/both', `"/list/1/both" exists already. ${shifted}`],
    ]) {
      expect(
        patch({ list: ['x', { filters: {}, both: 1 }, { filter: {}, both: 2 }] }, [
          { op: 'move', from: '/list/0', path },
        ]),
      ).toMatchObject({ message });
    }
    // A `move` out of an object changes no position.
    expect(
      patch({ map: { 0: 'x' } }, [{ op: 'move', from: '/map/0', path: '/map/1/a' }]),
    ).toMatchObject({ message: '"/map" has no key "1". Add this key first.' });
    // The same operations as a "copy" and a "remove" apply.
    expect(
      patch({ list }, [
        { op: 'copy', from: '/list/0', path: '/list/1/in/a' },
        { op: 'remove', path: '/list/0' },
      ]),
    ).toEqual({ list: [{ in: { a: 'x' } }, 'z'] });
  });

  it('names no old position for a place that the list never had', () => {
    for (const path of ['/list/9', '/list/last', '/list/-/a', '/list/1/a/b', '/list/1/c']) {
      const document = { list: ['x', { c: 1 }, { c: 2 }] };
      const { message } = patch(document, [{ op: 'move', from: '/list/0', path }]);
      expect(message).toMatch(/so the positions change\.$/);
    }
    expect(
      patch({ list: ['x', 'y', 'z'] }, [{ op: 'move', from: '/list/0', path: '/list/1/a' }]),
    ).toMatchObject({
      message:
        '"/list/1" is the string "z", so nothing can be below it. The "move" first takes its ' +
        'value out of a list, so the positions change.',
    });
  });

  it('refuses a target that exists, unless it is a page with an empty body', () => {
    const page = { path: '/b', body: [{}] };

    expect(patch({ a: 1, b: 2 }, [{ op: 'move', from: '/a', path: '/b' }])).toMatchObject({
      code: 'EXISTING_PATH',
      message: '"/b" exists already. Remove it first, or use another path.',
    });
    expect(
      patch({ pages: { a: { path: '/a', body: [] }, b: page } }, [
        { op: 'move', from: '/pages/b', path: '/pages/a' },
      ]),
    ).toEqual({ pages: { a: page } });
  });

  it('refuses a `move` of a value to its own parent', () => {
    expect(patch({ a: { b: 1 } }, [{ op: 'move', from: '/a/b', path: '/a' }])).toMatchObject({
      code: 'EXISTING_PATH',
    });
  });
});

describe('copy', () => {
  it('gives a separate value', () => {
    const document = { a: { b: [1] } };
    const result = patch(document, [
      { op: 'copy', from: '/a', path: '/c' },
      { op: 'add', path: '/c/b/-', value: 2 },
    ]);

    expect(result).toEqual({ a: { b: [1] }, c: { b: [1, 2] } });
    expect(result.a).toBe(document.a);
  });

  it('can put a value into itself', () => {
    expect(patch({ a: { b: 1 } }, [{ op: 'copy', from: '/a', path: '/a/c' }])).toEqual({
      a: { b: 1, c: { b: 1 } },
    });
  });

  it('refuses its own place, and a target that exists and is no page with an empty body', () => {
    for (const path of ['/a', '/b']) {
      expect(patch({ a: 1, b: 2 }, [{ op: 'copy', from: '/a', path }])).toMatchObject({
        code: 'EXISTING_PATH',
        message: `"${path}" exists already. Remove it first, or use another path.`,
      });
    }
  });

  it('replaces a page with an empty body', () => {
    const page = { path: '/b', body: [{}] };

    expect(
      patch({ pages: { a: { body: [] }, b: page } }, [
        { op: 'copy', from: '/pages/b', path: '/pages/a' },
      ]),
    ).toEqual({ pages: { a: page, b: page } });
  });
});

describe('test', () => {
  it('reads the whole document', () => {
    const document = { a: 1, b: { c: [] } };

    expect(patch(document, [{ op: 'test', path: '', value: { b: { c: [] }, a: 1 } }])).toBe(
      document,
    );
  });

  it('says where the two values differ', () => {
    expect(patch({ a: 'x' }, [{ op: 'test', path: '/a', value: 'y' }])).toMatchObject({
      message: 'The test failed: expected the string "y", got the string "x".',
    });
    expect(
      patch({ a: { b: [{ c: 'x' }] } }, [
        { op: 'test', path: '/a', value: { b: [{ c: 'x', d: 1 }] } },
      ]),
    ).toMatchObject({
      message: 'The test failed at "/b/0/d" in the value: expected the number 1, got nothing.',
    });
  });

  it('quotes at most 40 characters of each value and of the place', () => {
    const long = 'x'.repeat(10_000);
    const fault = patch({ a: { [long]: { [long]: `${long}a` } } }, [
      { op: 'test', path: '/a', value: { [long]: { [long]: `${long}b` } } },
    ]);

    expect(fault.code).toBe('TEST_FAILED');
    expect(fault.message.length).toBeLessThan(300);
  });

  it('quotes two long texts from their first difference on', () => {
    const start = 'x'.repeat(10_000);

    expect(
      patch({ a: `${start}old` }, [{ op: 'test', path: '/a', value: `${start}new` }]),
    ).toMatchObject({
      message: 'The test failed: after 10000 equal characters, expected "new", got "old".',
    });
    expect(patch({ a: start }, [{ op: 'test', path: '/a', value: `${start}new` }])).toMatchObject({
      message: 'The test failed: after 10000 equal characters, expected "new", got "".',
    });
  });

  it('ignores the order of the keys', () => {
    const document = { a: { b: 1, c: { d: 1, e: 2 } } };
    const value = { c: { e: 2, d: 1 }, b: 1 };

    expect(patch(document, [{ op: 'test', path: '/a', value }])).toBe(document);
  });
});

describe('replace', () => {
  it('writes a value that differs only in the order of its keys', () => {
    const page = { path: '/', states: { business: '$a', busy: '$b' } };
    const states = { busy: '$b', business: '$a' };

    for (const [path, value] of [
      ['/page/states', states],
      ['/page', { ...page, states }],
    ] as const) {
      const result = patch({ page }, [{ op: 'replace', path, value }]);
      expect(Object.keys(result.page.states)).toEqual(['busy', 'business']);
    }
  });
});

describe('the containers of a batch', () => {
  it('copies each container one time, and never the ones beside the path', () => {
    const document = { a: { list: [1] }, b: { c: {} } };
    const result = patch(document, [
      { op: 'add', path: '/a/list/-', value: 2 },
      { op: 'add', path: '/a/list/-', value: 3 },
    ]);

    expect(result).toEqual({ a: { list: [1, 2, 3] }, b: { c: {} } });
    expect(result.b).toBe(document.b);
    expect(document).toEqual({ a: { list: [1] }, b: { c: {} } });
  });

  it('does not change a container of the caller that a `move` put into an own container', () => {
    const document = { a: { deep: { n: 1 } }, b: {} };
    const result = patch(document, [
      { op: 'move', from: '/a/deep', path: '/b/deep' },
      { op: 'replace', path: '/b/deep/n', value: 2 },
      { op: 'add', path: '/b/deep/m', value: 3 },
    ]);

    expect(result).toEqual({ a: {}, b: { deep: { n: 2, m: 3 } } });
    expect(document).toEqual({ a: { deep: { n: 1 } }, b: {} });
  });

  it('gives back the document for a `replace` with an equal value', () => {
    const document = { a: { b: [1, { c: null }] }, list: [{ d: 1 }] };

    expect(
      patch(document, [
        { op: 'replace', path: '/a', value: { b: [1, { c: null }] } },
        { op: 'replace', path: '/list/0', value: { d: 1 } },
      ]),
    ).toBe(document);
  });
});
