import { describe, expect, it } from 'vitest';
import { readValidDocuments, readWrongDocuments } from '../fixtures/fixtures.spec.utils';
import type { AppDocument } from '../format/app-document';
import type { AppIssue, AppIssueCode } from '../issues/app-issue';
import { decoderIssueCodes } from '../issues/app-issue';
import { decodeAppDocument } from './decode-app-document';

const validDocuments = readValidDocuments();
const wrongDocuments = readWrongDocuments();

type OpenObject = { [key: string]: unknown };

/** A document with the required keys only. Each call gives new objects. */
function minimalDocument(): OpenObject {
  return { formatVersion: 1, start: 'pages.home', pages: { home: { path: '/', body: [] } } };
}

/**
 * A minimal document with the given keys at the root. A given key replaces the key of the same
 * name.
 */
function documentWith(extraKeys: OpenObject): OpenObject {
  return { ...minimalDocument(), ...extraKeys };
}

/** A minimal document with these widgets as the body of its page. */
function documentWithBody(...widgets: unknown[]): OpenObject {
  return { formatVersion: 1, start: 'pages.home', pages: { home: { path: '/', body: widgets } } };
}

/** A minimal document with one handler that has this step. */
function documentWithStep(step: OpenObject): OpenObject {
  return documentWith({ handlers: { open: [step] } });
}

function error(code: AppIssueCode, path: string, message: string): AppIssue {
  return { code, severity: 'error', message, path };
}

/** The document of a result that must be ok. */
function decoded(json: unknown): AppDocument {
  const result = decodeAppDocument(json);
  if (!result.ok) {
    throw new Error(`The decoder gave issues: ${JSON.stringify(result.issues)}`);
  }
  return result.value;
}

/** Every object and array inside a value, the value included. */
function containersOf(value: unknown, found = new Set<object>()): Set<object> {
  if (typeof value === 'object' && value !== null) {
    found.add(value);
    for (const child of Object.values(value)) {
      containersOf(child, found);
    }
  }
  return found;
}

function freezeDeep(value: unknown): void {
  if (typeof value === 'object' && value !== null) {
    Object.freeze(value);
    Object.values(value).forEach(freezeDeep);
  }
}

/** `levels` arrays, each one the only item of the one around it. */
function nestedArrays(levels: number): unknown[] {
  let value: unknown[] = [];
  for (let level = 1; level < levels; level += 1) {
    value = [value];
  }
  return value;
}

/** `count` layout widgets, each one the only child of the one around it. */
function nestedLayouts(count: number): OpenObject {
  let layout: OpenObject = { kind: 'layout', type: 'grid', children: [] };
  for (let index = 1; index < count; index += 1) {
    layout = { kind: 'layout', type: 'grid', children: [layout] };
  }
  return layout;
}

describe('decodeAppDocument, for a document that the format allows', () => {
  it('reads the fixture files', () => {
    const names = validDocuments.map((fixture) => fixture.name);

    expect(names).toContain('minimal');
    expect(names).toContain('every-key');
    expect(names.filter((name) => name.startsWith('example-'))).toHaveLength(5);
  });

  it.each(validDocuments)('gives a document equal to the fixture $name', ({ document }) => {
    expect(decodeAppDocument(document)).toEqual({ ok: true, value: document, issues: [] });
    // A JSON text has every key of each object, in the order of the object. The strict matcher
    // cannot compare these documents, because one fixture has `constructor` as an own key.
    expect(JSON.stringify(decoded(document))).toBe(JSON.stringify(document));
  });

  it.each(validDocuments)('gives a new object at every level of $name', ({ document }) => {
    const inputContainers = containersOf(document);

    const sharedContainers = [...containersOf(decoded(document))].filter((container) =>
      inputContainers.has(container),
    );

    expect(inputContainers.size).toBeGreaterThan(3);
    expect(sharedContainers).toEqual([]);
  });

  it('adds no key and no default value', () => {
    const document = decoded(minimalDocument());

    expect(Object.keys(document)).toEqual(['formatVersion', 'start', 'pages']);
    expect(Object.keys(document.pages['home'])).toEqual(['path', 'body']);
  });

  it('keeps the keys in the order of the input', () => {
    const input = {
      pages: {
        second: { body: [], path: '/second' },
        first: {
          states: { b: 'true', a: 'false' },
          body: [{ props: { z: 1, a: 2 }, type: 'text', 'size.b': 6, size: 12, kind: 'display' }],
          path: '/',
        },
      },
      handlers: { open: [{ text: 'Saved', level: 'info', id: 'a', effect: 'toast' }] },
      app: { z: 1, a: { y: 1, b: 2 } },
      start: 'pages.first',
      formatVersion: 1,
      $schema: 'https://golemui.com/schemas/app.schema.json',
    };

    // A JSON text has the keys of each object in their order.
    expect(JSON.stringify(decoded(input))).toBe(JSON.stringify(input));
  });

  it('accepts a document that is written with the type', () => {
    const document: AppDocument = {
      formatVersion: 1,
      start: 'pages.home',
      pages: {
        home: {
          path: '/',
          body: [{ kind: 'display', type: 'text', props: { text: 'Hello' } }],
        },
      },
    };

    expect(decodeAppDocument(document)).toStrictEqual({ ok: true, value: document, issues: [] });
  });

  it('accepts an object with no prototype', () => {
    const document: unknown = Object.assign(Object.create(null), minimalDocument());

    expect(decodeAppDocument(document)).toStrictEqual({
      ok: true,
      value: minimalDocument(),
      issues: [],
    });
  });

  it('gives two copies for an object that the document holds two times', () => {
    const filters = { open: true };

    const document = decoded(documentWith({ app: { first: filters, second: filters } }));

    expect(document.app).toStrictEqual({ first: { open: true }, second: { open: true } });
    expect(document.app?.['first']).not.toBe(document.app?.['second']);
  });

  it('counts an optional key with the value undefined as absent', () => {
    const document = documentWith({ $schema: undefined, dialogs: undefined, app: undefined });

    expect(decodeAppDocument(document)).toStrictEqual({
      ok: true,
      value: minimalDocument(),
      issues: [],
    });
  });

  it.each([
    { name: 'draft', page: { draft: undefined, data: { name: 'Ada' } } },
    { name: 'data', page: { draft: { from: 'sources.customer' }, data: undefined } },
  ])('accepts a page with `draft` and `data` when `$name` is undefined', ({ page }) => {
    const document = documentWith({ pages: { home: { path: '/', body: [], ...page } } });

    expect(decodeAppDocument(document)).toMatchObject({ ok: true, issues: [] });
  });
});

describe('decodeAppDocument, for a document that the format does not allow', () => {
  it.each(wrongDocuments)('gives every issue of $name', ({ document, issues }) => {
    expect(decodeAppDocument(document)).toStrictEqual({ ok: false, issues });
  });

  it('has a fixture for each code of the decoder, except the code of a list that is not complete', () => {
    const codesOfFixtures = new Set(
      wrongDocuments.flatMap((fixture) => fixture.issues.map((issue) => issue.code)),
    );
    // A fixture lists every issue, and this code needs a document with more than 100 issues.
    const codesOfOneValue = decoderIssueCodes.filter((code) => code !== 'TOO_MANY_ISSUES');

    expect([...codesOfFixtures].sort()).toEqual([...codesOfOneValue].sort());
  });

  it('has a fixture with the forbidden key as an own key of its object', () => {
    const documentsWithTheKey = wrongDocuments.filter((fixture) =>
      [...containersOf(fixture.document)].some((container) =>
        Object.hasOwn(container, '__proto__'),
      ),
    );

    expect(documentsWithTheKey.length).toBeGreaterThan(0);
  });

  it('counts a required key with the value undefined as missing', () => {
    const document = {
      formatVersion: 1,
      start: undefined,
      pages: { home: { path: '/', body: [] } },
    };

    expect(decodeAppDocument(document)).toStrictEqual({
      ok: false,
      issues: [error('MISSING_KEY', '/start', 'Missing required key "start" on the app document.')],
    });
  });

  it('counts an effect with the value undefined as missing', () => {
    const document = documentWith({ handlers: { open: [{ effect: undefined }] } });

    expect(decodeAppDocument(document).issues.map((issue) => [issue.code, issue.path])).toEqual([
      ['MISSING_KEY', '/handlers/open/0/effect'],
    ]);
  });
});

describe('decodeAppDocument and its input', () => {
  it.each([...validDocuments, ...wrongDocuments])('does not change $name', ({ document }) => {
    const textBefore = JSON.stringify(document);
    freezeDeep(document);

    decodeAppDocument(document);

    expect(JSON.stringify(document)).toBe(textBefore);
  });
});

describe('decodeAppDocument, for a value that a JSON text cannot hold', () => {
  class Point {
    x = 1;
  }

  it.each([
    { title: 'a function', value: () => 1, got: 'a function' },
    { title: 'a date', value: new Date(0), got: 'an object of the class "Date"' },
    { title: 'an object of a class', value: new Point(), got: 'an object of the class "Point"' },
    { title: 'a map', value: new Map(), got: 'an object of the class "Map"' },
    { title: 'NaN', value: Number.NaN, got: 'the number NaN' },
    { title: 'Infinity', value: Number.POSITIVE_INFINITY, got: 'the number Infinity' },
    { title: 'a bigint', value: BigInt(10), got: 'a bigint' },
    { title: 'a symbol', value: Symbol('a'), got: 'a symbol' },
    { title: 'undefined', value: undefined, got: 'nothing' },
  ])('rejects $title as a value of the app state', ({ value, got }) => {
    expect(decodeAppDocument(documentWith({ app: { count: value } }))).toStrictEqual({
      ok: false,
      issues: [
        error(
          'INVALID_TYPE',
          '/app/count',
          `Invalid app value "count": expected a JSON value, got ${got}.`,
        ),
      ],
    });
  });

  it('rejects an array with an empty position', () => {
    const tags: unknown[] = [];
    tags[0] = 'a';
    tags[2] = 'c';

    expect(decodeAppDocument(documentWith({ app: { tags } }))).toStrictEqual({
      ok: false,
      issues: [
        error(
          'INVALID_TYPE',
          '/app/tags/1',
          'Invalid item at index 1: expected a JSON value, got nothing.',
        ),
      ],
    });
  });

  it('rejects such a value deep inside a prop of a widget', () => {
    const widget = {
      kind: 'display',
      type: 'table',
      props: { columns: [{ key: 'id', width: Number.NaN }] },
    };

    expect(decodeAppDocument(documentWithBody(widget))).toStrictEqual({
      ok: false,
      issues: [
        error(
          'INVALID_TYPE',
          '/pages/home/body/0/props/columns/0/width',
          'Invalid value "width": expected a JSON value, got the number NaN.',
        ),
      ],
    });
  });

  it.each([
    {
      place: 'a param of a translation',
      document: documentWithBody({
        kind: 'input',
        type: 'textinput',
        path: 'name',
        label: { key: 'name.label', params: { count: () => 1 } },
      }),
      path: '/pages/home/body/0/label/params/count',
      name: 'param "count"',
    },
    {
      place: 'a rule of a validator',
      document: documentWithBody({
        kind: 'input',
        type: 'textinput',
        path: 'name',
        validator: { type: 'string', check: () => 1 },
      }),
      path: '/pages/home/body/0/validator/check',
      name: 'rule "check"',
    },
    {
      place: 'a prop of a widget',
      document: documentWithBody({ kind: 'display', type: 'text', props: { format: () => 1 } }),
      path: '/pages/home/body/0/props/format',
      name: 'prop "format"',
    },
    {
      place: 'a param of a navigate step',
      document: documentWithStep({
        effect: 'navigate',
        page: 'pages.home',
        params: { id: () => 1 },
      }),
      path: '/handlers/open/0/params/id',
      name: 'param "id"',
    },
    {
      place: 'a query value of a navigate step',
      document: documentWithStep({
        effect: 'navigate',
        page: 'pages.home',
        query: { sort: () => 1 },
      }),
      path: '/handlers/open/0/query/sort',
      name: 'query value "sort"',
    },
    {
      place: 'an arg of a request step',
      document: documentWithStep({
        effect: 'request',
        request: 'requests.save',
        args: { id: () => 1 },
      }),
      path: '/handlers/open/0/args/id',
      name: 'arg "id"',
    },
    {
      place: 'a context value of an openDialog step',
      document: documentWithStep({
        effect: 'openDialog',
        dialog: 'dialogs.confirm',
        context: { id: () => 1 },
      }),
      path: '/handlers/open/0/context/id',
      name: 'context value "id"',
    },
    {
      place: 'a data value of an openDialog step',
      document: documentWithStep({
        effect: 'openDialog',
        dialog: 'dialogs.confirm',
        data: { id: () => 1 },
      }),
      path: '/handlers/open/0/data/id',
      name: 'data value "id"',
    },
    {
      place: 'a context value of an emit step',
      document: documentWithStep({ effect: 'emit', name: 'saved', context: { id: () => 1 } }),
      path: '/handlers/open/0/context/id',
      name: 'context value "id"',
    },
    {
      place: 'an arg of a source',
      document: documentWith({
        sources: { customers: { request: 'requests.list', args: { id: () => 1 } } },
      }),
      path: '/sources/customers/args/id',
      name: 'arg "id"',
    },
  ])('names $place in the message', ({ document, path, name }) => {
    expect(decodeAppDocument(document)).toStrictEqual({
      ok: false,
      issues: [
        error('INVALID_TYPE', path, `Invalid ${name}: expected a JSON value, got a function.`),
      ],
    });
  });

  it('rejects an object of a class at a key that takes an object', () => {
    const document = { formatVersion: 1, start: 'pages.home', pages: new Map() };

    expect(decodeAppDocument(document)).toStrictEqual({
      ok: false,
      issues: [
        error(
          'INVALID_TYPE',
          '/pages',
          'Invalid value of "pages" on the app document: expected an object, got an object of the class "Map".',
        ),
      ],
    });
  });

  it('rejects an object of a class as a page and as a widget', () => {
    const document = {
      formatVersion: 1,
      start: 'pages.home',
      pages: { home: new Date(0), other: { path: '/other', body: [new Point()] } },
    };

    expect(decodeAppDocument(document)).toStrictEqual({
      ok: false,
      issues: [
        error(
          'INVALID_TYPE',
          '/pages/home',
          'Invalid page "home": expected a page object, got an object of the class "Date".',
        ),
        error(
          'INVALID_TYPE',
          '/pages/other/body/0',
          'Invalid widget at index 0: expected a widget object, got an object of the class "Point".',
        ),
      ],
    });
  });

  it('rejects a size and a format version that are no finite number', () => {
    const document = {
      ...documentWithBody({ kind: 'display', type: 'text', size: Number.NaN }),
      formatVersion: Number.POSITIVE_INFINITY,
    };

    expect(decodeAppDocument(document)).toStrictEqual({
      ok: false,
      issues: [
        error(
          'INVALID_TYPE',
          '/formatVersion',
          'Invalid value of "formatVersion" on the app document: expected the number 1, got the number Infinity.',
        ),
        error(
          'INVALID_TYPE',
          '/pages/home/body/0/size',
          'Invalid value of "size" on a widget: expected a number from 1 to 12, got the number NaN.',
        ),
      ],
    });
  });

  it('rejects a root that is no object', () => {
    expect(decodeAppDocument(undefined)).toStrictEqual({
      ok: false,
      issues: [error('INVALID_TYPE', '', 'Expected an app document object, got nothing.')],
    });
    expect(decodeAppDocument(new Point())).toStrictEqual({
      ok: false,
      issues: [
        error(
          'INVALID_TYPE',
          '',
          'Expected an app document object, got an object of the class "Point".',
        ),
      ],
    });
  });
});

/** An object that inherits the first keys and owns the second ones. JSON cannot hold it. */
function inheriting(inheritedKeys: OpenObject, ownKeys: OpenObject = {}): OpenObject {
  const prototype: OpenObject = Object.assign(Object.create(null), inheritedKeys);
  return Object.assign(Object.create(prototype), ownKeys);
}

/** An object with the first keys as own keys that are not enumerable. JSON cannot hold it. */
function hiding(hiddenKeys: OpenObject, listedKeys: OpenObject = {}): OpenObject {
  const object: OpenObject = { ...listedKeys };
  for (const [key, value] of Object.entries(hiddenKeys)) {
    Object.defineProperty(object, key, { value, enumerable: false });
  }
  return object;
}

describe.each([
  { keyKind: 'a key that an object inherits', withAbsentKeys: inheriting },
  { keyKind: 'an own key that is not enumerable', withAbsentKeys: hiding },
])('decodeAppDocument, for $keyKind', ({ withAbsentKeys }) => {
  const page = { path: '/', body: [] };
  const rowLayout = { kind: 'layout', type: 'grid', children: [] };

  it.each([
    {
      key: 'the `start` of the document',
      document: withAbsentKeys(
        { start: 'pages.home' },
        { formatVersion: 1, pages: { home: page } },
      ),
      issue: ['MISSING_KEY', '/start'],
    },
    {
      key: 'the `body` of a page',
      document: documentWith({ pages: { home: withAbsentKeys({ body: [] }, { path: '/' }) } }),
      issue: ['MISSING_KEY', '/pages/home/body'],
    },
    {
      key: 'the `in` of an include rule',
      document: documentWithBody({
        kind: 'display',
        type: 'text',
        include: withAbsentKeys({ in: ['business'] }),
      }),
      issue: ['MISSING_KEY', '/pages/home/body/0/include'],
    },
    {
      key: 'the `when` of an exclude rule',
      document: documentWithBody({
        kind: 'display',
        type: 'text',
        exclude: withAbsentKeys({ when: '$form.hidden' }),
      }),
      issue: ['MISSING_KEY', '/pages/home/body/0/exclude'],
    },
    {
      key: 'the `type` of a validator',
      document: documentWithBody({
        kind: 'input',
        type: 'textinput',
        path: 'name',
        validator: withAbsentKeys({ type: 'string' }, { required: true }),
      }),
      issue: ['MISSING_KEY', '/pages/home/body/0/validator/type'],
    },
    {
      key: 'the row template of a repeater',
      document: documentWithBody({
        kind: 'input',
        type: 'repeater',
        path: 'lines',
        props: withAbsentKeys({ template: rowLayout }, { addLabel: 'Add' }),
      }),
      issue: ['MISSING_KEY', '/pages/home/body/0/props/template'],
    },
    {
      key: 'the `effect` of a step',
      document: documentWithStep(withAbsentKeys({ effect: 'validate' })),
      issue: ['MISSING_KEY', '/handlers/open/0/effect'],
    },
    {
      key: 'the `kind` of a widget, which then takes the keys of every kind',
      document: documentWithBody(
        withAbsentKeys({ kind: 'display' }, { type: 'text', children: [] }),
      ),
      issue: ['MISSING_KEY', '/pages/home/body/0/kind'],
    },
    {
      key: 'the `type` of a widget, which then has no rule of a repeater',
      document: documentWithBody(
        withAbsentKeys({ type: 'repeater' }, { kind: 'input', path: 'lines' }),
      ),
      issue: ['MISSING_KEY', '/pages/home/body/0/type'],
    },
  ])('counts $key as absent', ({ document, issue }) => {
    const result = decodeAppDocument(document);

    expect(result.ok).toBe(false);
    expect(result.issues.map(({ code, path }) => [code, path])).toEqual([issue]);
  });

  it('does not name a widget by such a `uid` or such a `path`', () => {
    const action = withAbsentKeys({ uid: 'save' }, { kind: 'action', type: 'button', extra: 1 });
    const input = withAbsentKeys({ path: 'name' }, { kind: 'input', type: 'textinput' });

    const messages = decodeAppDocument(documentWithBody(action, input)).issues.map(
      (issue) => issue.message,
    );

    expect(messages).toHaveLength(2);
    expect(messages[0]).toContain('Unknown key "extra" on a widget.');
    expect(messages[1]).toBe('Missing required key "path" on a widget.');
  });
});

describe('decodeAppDocument, for a value that contains itself', () => {
  it('rejects an object that is its own value', () => {
    const app: OpenObject = { count: 1 };
    app['self'] = app;

    expect(decodeAppDocument(documentWith({ app }))).toStrictEqual({
      ok: false,
      issues: [
        error(
          'INVALID_TYPE',
          '/app/self',
          'Invalid app value "self": expected a JSON value, got an object that contains itself.',
        ),
      ],
    });
  });

  it('rejects an array that is its own item', () => {
    const tags: unknown[] = ['a'];
    tags.push(tags);

    expect(decodeAppDocument(documentWith({ app: { tags } }))).toStrictEqual({
      ok: false,
      issues: [
        error(
          'INVALID_TYPE',
          '/app/tags/1',
          'Invalid item at index 1: expected a JSON value, got an array that contains itself.',
        ),
      ],
    });
  });

  it('rejects a layout that is its own child', () => {
    const children: unknown[] = [];
    const layout = { kind: 'layout', type: 'grid', uid: 'main', children };
    children.push(layout);

    expect(decodeAppDocument(documentWithBody(layout))).toStrictEqual({
      ok: false,
      issues: [
        error(
          'INVALID_TYPE',
          '/pages/home/body/0/children/0',
          'Invalid widget at index 0: expected a JSON value, got an object that contains itself.',
        ),
      ],
    });
  });

  it('rejects a page that holds the document', () => {
    const document = minimalDocument();
    document['pages'] = { home: { path: '/', body: [], states: document } };

    expect(decodeAppDocument(document)).toStrictEqual({
      ok: false,
      issues: [
        error(
          'INVALID_TYPE',
          '/pages/home/states',
          'Invalid value of "states" on page "home": expected a JSON value, got an object that contains itself.',
        ),
      ],
    });
  });
});

describe('decodeAppDocument, for a deep document', () => {
  // The document is level 1 and the object of `app` is level 2.
  it('accepts 100 levels of objects and arrays', () => {
    const document = documentWith({ app: { deep: nestedArrays(98) } });

    expect(decodeAppDocument(document)).toStrictEqual({ ok: true, value: document, issues: [] });
  });

  it('rejects the value at level 101, with one issue', () => {
    const document = documentWith({ app: { deep: nestedArrays(99) } });

    expect(decodeAppDocument(document)).toStrictEqual({
      ok: false,
      issues: [
        error(
          'INVALID_VALUE',
          `/app/deep${'/0'.repeat(98)}`,
          'Invalid item at index 0: expected at most 100 levels of nesting, got a value at level 101.',
        ),
      ],
    });
  });

  // A layout is two levels: the widget and its `children`. The first layout is level 5.
  it('accepts 48 layouts, each inside the one before', () => {
    const document = documentWithBody(nestedLayouts(48));

    expect(decodeAppDocument(document)).toStrictEqual({ ok: true, value: document, issues: [] });
  });

  it('rejects layout 49, with one issue', () => {
    const document = documentWithBody(nestedLayouts(49));

    expect(decodeAppDocument(document)).toStrictEqual({
      ok: false,
      issues: [
        error(
          'INVALID_VALUE',
          `/pages/home/body/0${'/children/0'.repeat(48)}`,
          'Invalid widget at index 0: expected at most 100 levels of nesting, got a value at level 101.',
        ),
      ],
    });
  });

  it('gives the same issue, and no stack error, for 100,000 levels', () => {
    const document = documentWith({ app: { deep: nestedArrays(100_000) } });

    const result = decodeAppDocument(document);

    expect(result.issues).toHaveLength(1);
    expect(result.issues[0].path).toBe(`/app/deep${'/0'.repeat(98)}`);
  });
});

/** `count` values that JSON cannot hold. Each one gives one issue. */
function valuesWithIssue(count: number): number[] {
  return Array.from({ length: count }, () => Number.NaN);
}

/**
 * A key of `app` for a list of `valuesWithIssue`. The path of each issue of the list holds the
 * key. With this key, the path and the message of each of the first ten issues have `length`
 * characters together.
 */
function keyForIssuesOf(length: number): string {
  const [issue] = decodeAppDocument(documentWith({ app: { k: valuesWithIssue(1) } })).issues;
  const lengthWithKeyOfOneCharacter = issue.path.length + issue.message.length;
  return 'k'.repeat(length - lengthWithKeyOfOneCharacter + 1);
}

describe('decodeAppDocument, for a document with many issues', () => {
  it('gives every issue of a document with 100 issues', () => {
    const result = decodeAppDocument(documentWith({ app: { list: valuesWithIssue(100) } }));

    expect(result.ok).toBe(false);
    expect(result.issues.map((issue) => issue.path)).toStrictEqual(
      Array.from({ length: 100 }, (_, index) => `/app/list/${index}`),
    );
  });

  it('ends the list after 100 issues with one issue that has the two numbers', () => {
    const result = decodeAppDocument(documentWith({ app: { list: valuesWithIssue(101) } }));

    expect(result.ok).toBe(false);
    expect(result.issues.slice(0, 100).map((issue) => issue.path)).toStrictEqual(
      Array.from({ length: 100 }, (_, index) => `/app/list/${index}`),
    );
    expect(result.issues.slice(100)).toStrictEqual([
      error(
        'TOO_MANY_ISSUES',
        '',
        'The decoder found 101 issues, and this list has 100 of them. A list ends at 100 issues or at 1000000 characters of paths and messages.',
      ),
    ]);
  });

  it('counts each issue that is not in the list', () => {
    const result = decodeAppDocument(documentWith({ app: { list: valuesWithIssue(2_500) } }));

    expect(result.issues).toHaveLength(101);
    expect(result.issues[100].message).toContain(
      'The decoder found 2500 issues, and this list has 100 of them.',
    );
  });

  it('adds no issue to a list whose paths and messages hold 1,000,000 characters', () => {
    const key = keyForIssuesOf(100_000);

    const result = decodeAppDocument(documentWith({ app: { [key]: valuesWithIssue(11) } }));

    expect(result.issues).toHaveLength(11);
    expect(
      result.issues.slice(0, 10).map((issue) => issue.path.length + issue.message.length),
    ).toStrictEqual(Array.from({ length: 10 }, () => 100_000));
    expect(result.issues[10]).toStrictEqual(
      error(
        'TOO_MANY_ISSUES',
        '',
        'The decoder found 11 issues, and this list has 10 of them. A list ends at 100 issues or at 1000000 characters of paths and messages.',
      ),
    );
  });

  it('adds the issue that brings the paths and messages above 1,000,000 characters', () => {
    // Ten issues hold 999,990 characters, so the list is not full before the next one.
    const key = keyForIssuesOf(99_999);

    const result = decodeAppDocument(documentWith({ app: { [key]: valuesWithIssue(12) } }));

    expect(result.issues).toHaveLength(12);
    expect(result.issues[10].path).toBe(`/app/${key}/10`);
    expect(result.issues[11].message).toContain(
      'The decoder found 12 issues, and this list has 11 of them.',
    );
  });

  it('adds an issue to a list whose paths and messages hold 999,999 characters', () => {
    const key = keyForIssuesOf(999_999);

    const result = decodeAppDocument(documentWith({ app: { [key]: valuesWithIssue(2) } }));

    expect(result.issues[0].path.length + result.issues[0].message.length).toBe(999_999);
    expect(result.issues.map((issue) => issue.code)).toStrictEqual([
      'INVALID_TYPE',
      'INVALID_TYPE',
    ]);
  });
});

/** The number of the items and keys of every array and object of a tree. */
function itemsAndKeysOf(tree: unknown): number {
  let count = 0;
  for (const container of containersOf(tree)) {
    count += Array.isArray(container) ? container.length : Object.keys(container).length;
  }
  return count;
}

/**
 * A document with `count` items and keys. Its `app` holds a list of numbers, then the keys of
 * `laterKeys`.
 */
function documentWithItemsAndKeys(count: number, laterKeys: OpenObject = {}): OpenObject {
  const countOutsideTheList = itemsAndKeysOf(documentWith({ app: { list: [], ...laterKeys } }));
  const list = Array.from({ length: count - countOutsideTheList }, () => 1);
  return documentWith({ app: { list, ...laterKeys } });
}

/** The issue of an array or an object that the decoder does not read because of the count. */
function tooManyItemsAndKeys(key: string): AppIssue {
  return error(
    'INVALID_VALUE',
    `/app/${key}`,
    `Invalid app value "${key}": expected at most 1000000 items and keys in a document, got more.`,
  );
}

describe('decodeAppDocument, for a document with many items and keys', () => {
  it('accepts 1,000,000 items and keys', () => {
    const result = decodeAppDocument(documentWithItemsAndKeys(1_000_000));

    expect(result.issues).toHaveLength(0);
    expect(result.ok).toBe(true);
  });

  it('rejects the array that brings the count to 1,000,001, with one issue', () => {
    const result = decodeAppDocument(documentWithItemsAndKeys(1_000_001));

    expect(result.ok).toBe(false);
    expect(result.issues).toHaveLength(1);
    expect(result.issues[0]).toStrictEqual(tooManyItemsAndKeys('list'));
  });

  it.each(validDocuments)('counts each array and object of $name one time', ({ document }) => {
    const { app, ...otherRootKeys } = document as OpenObject;
    // The list is the last value that the decoder reads, so every other value counts before it.
    const withListOf = (length: number): OpenObject => ({
      ...otherRootKeys,
      app: { ...(app as OpenObject | undefined), listOfTheSpec: Array.from({ length }, () => 1) },
    });
    const countOutsideTheList = itemsAndKeysOf(withListOf(0));

    const atTheLimit = decodeAppDocument(withListOf(1_000_000 - countOutsideTheList));
    const aboveTheLimit = decodeAppDocument(withListOf(1_000_001 - countOutsideTheList));

    expect(atTheLimit.issues).toHaveLength(0);
    expect(atTheLimit.ok).toBe(true);
    expect(aboveTheLimit.issues).toHaveLength(1);
    expect(aboveTheLimit.issues[0]).toStrictEqual(tooManyItemsAndKeys('listOfTheSpec'));
  });

  it('accepts an object whose keys bring the count to 1,000,000', () => {
    const document = documentWithItemsAndKeys(1_000_000, { map: { first: 1, second: 2 } });

    const result = decodeAppDocument(document);

    expect(result.issues).toHaveLength(0);
    expect(result.ok).toBe(true);
  });

  it('rejects the object whose keys bring the count to 1,000,001, with one issue', () => {
    const document = documentWithItemsAndKeys(1_000_001, { map: { first: 1, second: 2 } });

    const result = decodeAppDocument(document);

    expect(result.ok).toBe(false);
    expect(result.issues).toHaveLength(1);
    expect(result.issues[0]).toStrictEqual(tooManyItemsAndKeys('map'));
  });

  it('reads an array with no items that comes after 1,000,000 items and keys', () => {
    const document = decoded(documentWithItemsAndKeys(1_000_000, { after: [] }));

    expect(document.app?.['after']).toStrictEqual([]);
  });

  it('gives one issue of the limit, and reads no content of a later array or object', () => {
    const list = Array.from({ length: 1_000_001 }, () => 1);
    const app = { list, after: [Number.NaN], last: { key: Number.NaN }, empty: [] };
    // The required key `pages` comes after `app`, so the decoder does not read its object.
    const { pages, ...otherRootKeys } = minimalDocument();

    const result = decodeAppDocument({ ...otherRootKeys, app, pages });

    expect(result.ok).toBe(false);
    expect(result.issues).toHaveLength(1);
    expect(result.issues[0]).toStrictEqual(tooManyItemsAndKeys('list'));
  });

  it('counts an array at each place where the document holds it', () => {
    const shared = Array.from({ length: 600_000 }, () => 1);

    const result = decodeAppDocument(documentWith({ app: { first: shared, second: shared } }));

    expect(result.ok).toBe(false);
    expect(result.issues).toHaveLength(1);
    expect(result.issues[0]).toStrictEqual(tooManyItemsAndKeys('second'));
  });

  it('rejects 20 levels of arrays that each hold the level below two times', () => {
    let value: unknown = 1;
    for (let level = 0; level < 20; level += 1) {
      value = [value, value];
    }

    const result = decodeAppDocument(documentWith({ app: { value } }));

    expect(result.ok).toBe(false);
    expect(result.issues).toHaveLength(1);
    expect(result.issues[0].code).toBe('INVALID_VALUE');
    expect(result.issues[0].message).toContain(
      'expected at most 1000000 items and keys in a document, got more.',
    );
  });

  it('counts the length of an array that has no items', () => {
    const list = new Array(2_000_000);

    const result = decodeAppDocument(documentWith({ app: { list } }));

    expect(result.ok).toBe(false);
    expect(result.issues).toHaveLength(1);
    expect(result.issues[0]).toStrictEqual(tooManyItemsAndKeys('list'));
  });
});
