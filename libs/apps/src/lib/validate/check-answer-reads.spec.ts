import { describe, expect, it, vi } from 'vitest';
import { applyOperations } from '../operations/apply-operations.js';
import { withoutQuotedParts } from '../issues/quoted-parts.spec.utils.js';
import { type Json, newDocument, OPTIONS } from '../operations/operations.spec.utils.js';
import { validateAppDocument } from './validate-app-document.js';

const TEXT = { type: 'string' };
const objectOf = (properties: object, more: object = {}): Json => ({
  type: 'object',
  properties,
  ...more,
});
const listOf = (items: unknown): Json => ({ type: 'array', items });

const CUSTOMER = objectOf({
  id: TEXT,
  company: TEXT,
  total: { type: 'number' },
  address: { type: ['object', 'null'], properties: { city: TEXT } },
  owner: { anyOf: [objectOf({ name: TEXT }), { type: 'null' }] },
  kind: { oneOf: [objectOf({ a: {} }), objectOf({ b: {} })] },
  tags: listOf(TEXT),
  extra: { type: 'object', additionalProperties: true },
  prices: { type: 'object', additionalProperties: objectOf({ net: { type: 'number' } }) },
  reference: { $ref: '#/$defs/address' },
  free: { type: 'object' },
  any: {},
  open: true,
});
const CUSTOMERS = listOf(CUSTOMER);
const PAGE = objectOf({ rows: CUSTOMERS, total: { type: 'integer' } });

/** Gives the options of a host whose requests have these answers. */
function optionsWith(results: { [requestId: string]: unknown }, requests: Json = {}): Json {
  const entries = Object.entries(results).map(([id, result]) => [id, { result }]);
  return {
    ...OPTIONS,
    requests: {
      'customers.list': {},
      'customers.get': {},
      'customers.update': {},
      ...Object.fromEntries(entries),
      ...requests,
    },
  };
}

type Issue = { path: string; message: string };

function issuesOf(document: Json, options: Json): Issue[] {
  const { issues } = validateAppDocument(document, options);
  expect(issues.filter(({ code }) => code !== 'UNKNOWN_ANSWER_KEY')).toEqual([]);
  expect(issues.filter(({ severity }) => severity !== 'error')).toEqual([]);
  return issues.map(({ path, message }) => ({ path, message }));
}

/** Gives the unknown keys that the messages name. */
function keysIn(issues: Issue[]): string[] {
  return issues.map(({ message }) => /^Unknown key ("[^"]*")/.exec(message)?.[1] ?? message);
}

/** Checks a text of the page that reads the data of the source `customers`. */
function issuesOfRead(expression: string, result: unknown, pick?: string[]): Issue[] {
  const document = newDocument();
  document.pages.customers.body[0].props.text = `{{ ${expression} }}`;
  document.sources.customers.pick = pick;
  if (pick === undefined) {
    delete document.sources.customers.pick;
  }
  return issuesOf(document, optionsWith(result === undefined ? {} : { 'customers.list': result }));
}

/** Checks a step that reads the result of the step `saved` with the same expression. */
function issuesOfResult(expression: string, result: unknown): Issue[] {
  const document = newDocument();
  document.handlers.save[1].text = `{{ ${expression} }}`;
  return issuesOf(
    document,
    optionsWith(result === undefined ? {} : { 'customers.update': result }),
  );
}

/** A read after the answer, the answer, and the key that the answer does not have. */
type Row = [read: string, result: unknown, unknownKey?: string];

const ROWS: { [name: string]: Row[] } = {
  'with no declared answer': [['.companyName', undefined]],
  'of a key of an object': [
    ['.company', CUSTOMER],
    ['', CUSTOMER],
    ['.companyName', CUSTOMER, 'companyName'],
    ["['companyName']", CUSTOMER, 'companyName'],
    ['.companyName', { ...CUSTOMER, additionalProperties: false }, 'companyName'],
    ['.id', { type: 'object', additionalProperties: false }, 'id'],
  ],
  'with an optional read': [
    ['?.company', CUSTOMER],
    ['?.companyName', CUSTOMER, 'companyName'],
    ["?.companyName ?? 'x'", CUSTOMER, 'companyName'],
    ["?.['companyName']", CUSTOMER, 'companyName'],
  ],
  'with a computed key': [
    ['[$app.filter]', CUSTOMER],
    ['[$app.filter].nothing', CUSTOMER],
    ['.address[$app.filter].nothing', CUSTOMER],
    ['.adress[$app.filter]', CUSTOMER, 'adress'],
  ],
  'below a key': [
    ['.address.city', CUSTOMER],
    ['.address.town', CUSTOMER, 'town'],
    ['.owner.name', CUSTOMER],
    ['.owner.nme', CUSTOMER, 'nme'],
  ],
  'below a key with other keys': [
    ['.extra.what', CUSTOMER],
    ['.prices.eur.net', CUSTOMER],
    ['.prices.eur.nett', CUSTOMER, 'nett'],
  ],
  'below a schema that decides nothing': [
    ['.kind.c', CUSTOMER],
    ['.reference.x', CUSTOMER],
    ['.free.x', CUSTOMER],
    ['.free.map(x => x.id)', CUSTOMER],
    ['.any.x', CUSTOMER],
    ['.open.x', CUSTOMER],
    ['.vat', { ...CUSTOMER, dependentSchemas: { id: objectOf({ vat: TEXT }) } }],
    ['.vat', { ...CUSTOMER, extends: {} }],
    ['.vat', { ...CUSTOMER, 'x-origin': 'crm', title: 'A customer' }, 'vat'],
  ],
  'of a key that only `required` names': [
    ['.vat.number', { ...CUSTOMER, required: ['id', 'vat'] }],
    ['.vatNumber', { ...CUSTOMER, required: ['id', 'vat'] }, 'vatNumber'],
  ],
  'of a list': [
    ['.length', CUSTOMERS],
    ['[0].company', CUSTOMERS],
    ['.map(c => c.companyName)', CUSTOMERS],
    ['.find(c => c.idd === 1)', CUSTOMERS],
    ['.find(c => c.id === 1).companyName', CUSTOMERS],
    ['.company', CUSTOMERS, 'company'],
    ['[0].companyName', CUSTOMERS, 'companyName'],
    ['.tags.length', CUSTOMER],
    [".tags.join(', ')", CUSTOMER],
    ['.tags.first', CUSTOMER, 'first'],
    // Each one is the name of a method, and the user would see the code of the function.
    ['.values', CUSTOMERS, 'values'],
    ['.tags.entries', CUSTOMER, 'entries'],
  ],
  'of an object with a list': [
    ['.rows.length', PAGE],
    ['.rows.filter(row => row.total > 1).length', PAGE],
    ['.length', PAGE, 'length'],
    ['.map(c => c.id)', PAGE, 'map'],
    ['.items', PAGE, 'items'],
  ],
  'below a text and a number': [
    ['.company.length', CUSTOMER],
    ['.company[0]', CUSTOMER],
    ['.company.toUpperCase()', CUSTOMER],
    ['.total.toFixed(2)', CUSTOMER],
    ['.company.name', CUSTOMER, 'name'],
    ['.company.link', CUSTOMER, 'link'],
    ['.total.cents', CUSTOMER, 'cents'],
    ['.companyName.toUpperCase()', CUSTOMER, 'companyName'],
    ['.id', { type: 'null' }, 'id'],
  ],
  'of a name that each object has': [['.toString', CUSTOMER, 'toString']],
};
const ALL_ROWS = Object.entries(ROWS).flatMap(([name, rows]) =>
  rows.map(([read, result, unknownKey]): [string, string, unknown, string[]] => [
    name,
    read,
    result,
    unknownKey === undefined ? [] : [`"${unknownKey}"`],
  ]),
);

describe('a read of an answer', () => {
  it.each(ALL_ROWS)('%s, of a source: data%s', (_name, read, result, expected) => {
    expect(keysIn(issuesOfRead(`$sources.customers.data${read}`, result))).toEqual(expected);
  });

  it.each(ALL_ROWS)('%s, of a step: $results.saved%s', (_name, read, result, expected) => {
    expect(keysIn(issuesOfResult(`$results.saved${read}`, result))).toEqual(expected);
  });

  it('gets no check with no list of requests', () => {
    const document = newDocument();
    document.pages.customers.title = '{{ $sources.customers.data.companyName }}';

    expect(issuesOf(document, { ...OPTIONS, requests: undefined })).toEqual([]);
  });

  it('gets no check for the other values of a source', () => {
    const read = '[$sources.customers.loading, $sources.customers.error.message]';

    expect(issuesOfRead(read, CUSTOMER)).toEqual([]);
  });

  it('gets no check when the reference to the request has a fault', () => {
    const document = newDocument();
    document.sources.customers.request = 'requests.toString';
    document.pages.customers.title = '{{ $sources.customers.data.companyName }}';
    const { issues } = validateAppDocument(document, optionsWith({}));

    expect(issues.map(({ code }) => code)).toEqual(['UNKNOWN_REQUEST']);
  });
});

describe('the message for a read of an answer', () => {
  it('keeps a name with a double quote and a line break inside its quotes', () => {
    const name = 'MARKER" MARKER - MARKER "';
    const result = objectOf({ [name]: objectOf({ [name]: TEXT }) });
    const messages = [
      ...issuesOfRead(`$sources.customers.data['x${name}']`, result),
      ...issuesOfRead(`$sources.customers.data['${name}']['x${name}']`, result),
      ...issuesOfRead('$sources.customers.data', result, [`x\n${name}`]),
      ...issuesOfResult(`$results.saved['${name}']['x${name}']`, result),
    ].map(({ message }) => message);

    expect(messages).toHaveLength(4);
    for (const message of messages) {
      expect(message).toContain('MARKER');
      expect(message).not.toContain('\n');
      expect(withoutQuotedParts(message)).not.toMatch(/MARKER|"/);
    }
  });

  it('names the key, the source, the expression, the request, the declared keys and a near key', () => {
    const result = objectOf({ id: TEXT, company: TEXT });

    expect(issuesOfRead('$sources.customers.data.compny', result)).toEqual([
      {
        path: '/pages/customers/body/0/props/text',
        message:
          'Unknown key "compny" of the data of source "customers" in the expression ' +
          '"$sources.customers.data.compny" in prop "text" of widget "title": the result of ' +
          'request "customers.list" declares no such key. Declared keys: "id", "company". Did ' +
          'you mean "company"?',
      },
    ]);
  });

  it('names the place of a key below another key, and the step of a result', () => {
    const [{ message }] = issuesOfResult('$results.saved.rows[0].address.town', PAGE);

    expect(message).toContain('Unknown key "town" below "rows.0.address" of the result of step');
    expect(message).toContain('step "saved" in the expression');
    expect(message).toContain(
      ': the result of request "customers.update" declares no such key. Declared keys: "city".',
    );
  });

  it.each<[string, unknown, string]>([
    [
      '.company',
      CUSTOMERS,
      'declares a list, which has no such key. An index such as [0] reads an item.',
    ],
    ['.company.name', CUSTOMER, 'declares a text, which has no such key.'],
    ['.total.cents', CUSTOMER, 'declares a number, which has no such key.'],
    ['.total.cents', PAGE, 'declares a number, which has no such key.'],
    [
      '.vip.x',
      objectOf({ vip: { type: 'boolean' } }),
      'declares true or false, which has no such key.',
    ],
    ['.id', { type: 'null' }, 'declares only null, which has no keys.'],
    [
      '.id',
      objectOf({}, { additionalProperties: false }),
      'declares no such key. It declares no key there.',
    ],
  ])('says what the answer has for %s', (read, result, words) => {
    const [{ message }] = issuesOfRead(`$sources.customers.data${read}`, result);

    expect(message.endsWith(`: the result of request "customers.list" ${words}`)).toBe(true);
  });

  it('lists at most 20 keys, and it cuts a long key', () => {
    const keysOf = (count: number) =>
      Object.fromEntries(Array.from({ length: count }, (_item, index) => [`key${index}`, TEXT]));
    const messageFor = (properties: object) =>
      issuesOfRead('$sources.customers.data.nothing', objectOf(properties))[0].message;

    expect(messageFor(keysOf(20))).toMatch(/"key18", "key19"\.$/);
    expect(messageFor(keysOf(21))).toMatch(/"key18", "key19", and 1 more\.$/);
    expect(messageFor({ ['a'.repeat(5000)]: TEXT }).length).toBeLessThan(400);
  });
});

describe('the places of a read of an answer', () => {
  const READ = '$sources.customers.data.companyName';
  const PLACES: [string, string, (document: Json) => void][] = [
    [
      'a condition of a widget',
      '/pages/customers/body/0/include/when',
      ({ pages }) => {
        pages.customers.body[0].include = { when: `${READ} === 'x'` };
      },
    ],
    [
      'a state',
      '/pages/customers/states/known',
      ({ pages }) => {
        pages.customers.states = { known: `${READ} === 'x'` };
      },
    ],
    [
      'a title',
      '/pages/customers/title',
      ({ pages }) => {
        pages.customers.title = `Customer {{ ${READ} }}`;
      },
    ],
    [
      'a dialog',
      '/dialogs/confirm/title',
      ({ dialogs }) => {
        dialogs.confirm.uses = ['sources.customers'];
        dialogs.confirm.title = `{{ ${READ} }}`;
      },
    ],
    [
      'the args of a step',
      '/handlers/show/0/args/id',
      ({ handlers }) => {
        handlers.show = [
          { effect: 'request', request: 'requests.customers.get', args: { id: `{{ ${READ} }}` } },
        ];
      },
    ],
    [
      'the condition of a step',
      '/handlers/show/0/when',
      ({ handlers }) => {
        handlers.show = [{ effect: 'toast', level: 'info', text: 'x', when: `${READ} === 'x'` }];
      },
    ],
    [
      'a list `onError`',
      '/handlers/show/0/onError/0/text',
      ({ handlers }) => {
        const onError = [{ effect: 'toast', level: 'error', text: `{{ ${READ} }}` }];
        handlers.show = [{ effect: 'reload', source: 'sources.customers', onError }];
      },
    ],
  ];

  it.each(PLACES)('are %s', (_name, path, change) => {
    const document = newDocument();
    change(document);

    const issues = issuesOf(document, optionsWith({ 'customers.list': CUSTOMER }));

    expect(issues.map((issue) => issue.path)).toEqual([path]);
    expect(keysIn(issues)).toEqual(['"companyName"']);
  });

  it('get one issue for two equal reads of one expression, and one for each other read', () => {
    const data = '$sources.customers.data';
    const read = (expression: string) => keysIn(issuesOfRead(expression, CUSTOMER));

    expect(read(`${data}.nme + ${data}['nme'] + ${data}?.nme.first`)).toEqual(['"nme"']);
    expect(read(`${data}.nme + ${data}.idd`)).toEqual(['"nme"', '"idd"']);
    expect(read(`${data}.address.nme + ${data}.owner.nme`)).toEqual(['"nme"', '"nme"']);
  });
});

describe('the `pick` of a source and its declared answer', () => {
  const DATA = '$sources.customers.data';
  const places = (issues: Issue[]) =>
    issues.map(({ path, message }) => `${path} ${/^Unknown key "([^"]*)"/.exec(message)?.[1]}`);

  it('get an issue at an item that the answer does not have, and none at a read of it', () => {
    const issues = issuesOfRead(`${DATA}.compny + ${DATA}.id`, CUSTOMER, ['id', 'compny']);

    expect(issues).toEqual([
      {
        path: '/sources/customers/pick/1',
        message:
          'Unknown key "compny" in "pick" of source "customers": the result of request ' +
          '"customers.list" declares no such key. Declared keys: "id", "company", "total", ' +
          '"address", "owner", "kind", "tags", "extra", "prices", "reference", "free", "any", ' +
          '"open". Did you mean "company"? Correct each read of this key too.',
      },
    ]);
  });

  it('name the keys of each item of a list', () => {
    expect(issuesOfRead(`${DATA}[0].id + ${DATA}.length`, CUSTOMERS, ['id'])).toEqual([]);
    expect(places(issuesOfRead(`${DATA}[0].idd`, CUSTOMERS, ['idd']))).toEqual([
      '/sources/customers/pick/0 idd',
    ]);
  });

  it('get an issue for a key below a kept key', () => {
    const text = '/pages/customers/body/0/props/text';

    expect(places(issuesOfRead(`${DATA}.address.town`, CUSTOMER, ['address']))).toEqual([
      `${text} town`,
    ]);
    // The key below has the name of an item.
    expect(places(issuesOfRead(`${DATA}.address.id`, CUSTOMER, ['id', 'address']))).toEqual([
      `${text} id`,
    ]);
    expect(places(issuesOfRead(`${DATA}.rows[0].idd`, PAGE, ['rows', 'idd']))).toEqual([
      `${text} idd`,
      '/sources/customers/pick/1 idd',
    ]);
  });

  it('get only the issue of `pick` for a key that it does not keep', () => {
    const issuesFor = (expression: string, pick: string[]) => {
      const document = newDocument();
      document.sources.customers.pick = pick;
      document.pages.customers.title = `{{ ${expression} }}`;
      const options = optionsWith({ 'customers.list': CUSTOMER });
      return validateAppDocument(document, options).issues.map(({ code }) => code);
    };

    expect(issuesFor(`${DATA}.company`, ['id'])).toEqual(['UNKNOWN_KEY']);
    expect(issuesFor(`${DATA}.companyName`, ['id'])).toEqual(['UNKNOWN_KEY']);
    // The right list is not known, and the wrong item has its own issue.
    expect(issuesFor(`${DATA}.company`, ['address.city'])).toEqual(['INVALID_VALUE']);
    expect(issuesFor(`${DATA}.idd`, ['address.city', 'idd'])).toEqual([
      'INVALID_VALUE',
      'UNKNOWN_ANSWER_KEY',
    ]);
    expect(issuesFor(`${DATA}.companyName`, ['address.city'])).toEqual([
      'UNKNOWN_ANSWER_KEY',
      'INVALID_VALUE',
    ]);
  });

  it('get an issue for a method and an index of a list, when the answer is an object', () => {
    const text = '/pages/customers/body/0/props/text';

    expect(places(issuesOfRead(`${DATA}.map(c => c.id)`, CUSTOMER, ['id']))).toEqual([
      `${text} map`,
    ]);
    expect(places(issuesOfRead(`${DATA}[0]`, CUSTOMER, ['id']))).toEqual([`${text} 0`]);
  });
});

describe('the result of a step', () => {
  const REQUESTS = {
    'customers.update': objectOf({ number: TEXT }),
    'customers.get': objectOf({ company: TEXT }),
  };
  const update = (more: Json = {}): Json => ({
    effect: 'request',
    id: 'saved',
    request: 'requests.customers.update',
    ...more,
  });
  const get = (more: Json = {}): Json => ({
    effect: 'request',
    id: 'saved',
    request: 'requests.customers.get',
    args: { id: '1' },
    ...more,
  });
  const show = (key: string): Json => ({
    effect: 'toast',
    level: 'info',
    text: `{{ $results.saved.${key} }}`,
  });

  /** Gives the places of the issues, for the handler `save` and the ones that a case adds. */
  function placesOf(steps: Json[], moreHandlers: Json = {}): string[] {
    const document = newDocument();
    Object.assign(document.handlers, { save: steps }, moreHandlers);
    return issuesOf(document, optionsWith(REQUESTS)).map(({ path }) => path);
  }

  it('has the keys of the answer of its request', () => {
    expect(placesOf([update(), show('number'), show('company')])).toEqual([
      '/handlers/save/2/text',
    ]);
  });

  it('gets no check for a step with another effect', () => {
    const open = { effect: 'openDialog', id: 'saved', dialog: 'dialogs.confirm' };

    expect(placesOf([open, show('anything')])).toEqual([]);
  });

  it('gets no check for an id that two steps before the step have', () => {
    const second = get({ when: "$app.filter === 'all'" });

    expect(placesOf([update(), second, show('number'), show('company'), show('x')])).toEqual([]);
    expect(placesOf([update(), show('company'), second, show('x')])).toEqual([
      '/handlers/save/1/text',
    ]);
    expect(placesOf([update(), second, update(), show('x')])).toEqual([]);
  });

  it('is checked for the same id in two handlers, each with its own request', () => {
    const more = { load: [get(), show('company'), show('number')] };

    expect(placesOf([update(), show('number'), show('company')], more)).toEqual([
      '/handlers/save/2/text',
      '/handlers/load/2/text',
    ]);
  });

  it('is checked for the same id in two lists `onError`, each with its own request', () => {
    const steps = [
      { effect: 'reload', source: 'sources.customers', onError: [update(), show('company')] },
      { effect: 'reload', source: 'sources.customers', onError: [get(), show('number')] },
      { effect: 'reload', source: 'sources.customers', onError: [get(), show('company')] },
    ];

    expect(placesOf(steps)).toEqual([
      '/handlers/save/0/onError/1/text',
      '/handlers/save/1/onError/1/text',
    ]);
  });

  it('is checked again after a list `onError` that has a step with the same id', () => {
    const reload = {
      effect: 'reload',
      source: 'sources.customers',
      onError: [show('company'), get(), show('x')],
    };

    expect(placesOf([update(), reload, show('company'), show('number')])).toEqual([
      '/handlers/save/1/onError/0/text',
      '/handlers/save/2/text',
    ]);
  });
});

describe('the declared answer of a request', () => {
  it('is read also when `run` and the other keys are there, and nothing calls `run`', () => {
    const run = vi.fn();
    const request = { readOnly: true, run, description: 'All customers', result: CUSTOMER };
    const document = newDocument();
    document.sources = { customers: document.sources.customers };
    document.pages.customer.uses = [];
    document.pages.customers.title = '{{ $sources.customers.data.nme }}';

    expect(keysIn(issuesOf(document, optionsWith({}, { 'customers.list': request })))).toEqual([
      '"nme"',
    ]);
    expect(run).not.toHaveBeenCalled();
  });

  it('refuses a list of operations, also for a read that was there before', () => {
    const document = newDocument();
    document.pages.customers.title = '{{ $sources.customers.data.nme }}';
    const options = optionsWith({ 'customers.list': CUSTOMER });
    const other = { op: 'replace', path: '/pages/customer/title', value: 'A customer' };
    const correction = {
      op: 'replace',
      path: '/pages/customers/title',
      value: '{{ $sources.customers.data.company }}',
    };

    expect(applyOperations(document, [other], options)).toMatchObject({
      ok: false,
      issues: [{ code: 'UNKNOWN_ANSWER_KEY', path: '/pages/customers/title' }],
    });
    expect(applyOperations(document, [other, correction], options).ok).toBe(true);
  });

  it('can be very large and can contain itself', () => {
    const properties: Json = Object.fromEntries(
      Array.from({ length: 100_000 }, (_item, index) => [`key${index}`, CUSTOMER]),
    );
    const result = objectOf(properties);
    properties.self = result;
    const reads = Array.from(
      { length: 1000 },
      (_item, index) => `{{ $sources.customers.data.self.self.key${index}.company }}`,
    );
    const document = newDocument();
    document.pages.customers.data = undefined;
    delete document.pages.customers.data;
    document.pages.customers.body = reads.map((text, index) => ({
      kind: 'display',
      type: 'heading',
      uid: `text${index}`,
      props: { text },
    }));
    let readCount = 0;
    const counted = new Proxy(properties, {
      getOwnPropertyDescriptor(target, key) {
        readCount += 1;
        return Reflect.getOwnPropertyDescriptor(target, key);
      },
      get(target, key) {
        readCount += 1;
        return Reflect.get(target, key) as unknown;
      },
    });
    result.properties = counted;
    properties.self = result;

    expect(issuesOf(document, optionsWith({ 'customers.list': result }))).toEqual([]);
    // One walk over the names tells if the schema has a key. After it, a read costs a few accesses.
    expect(readCount).toBeLessThan(100_000 + 1000 * 20);
  });
});
