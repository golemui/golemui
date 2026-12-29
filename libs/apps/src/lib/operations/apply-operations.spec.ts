import { describe, expect, it } from 'vitest';
import { validateAppDocument } from '../validate/validate-app-document';
import { applyOperations } from './apply-operations';
import { apply } from './apply-operations.spec.utils';
import type { Json } from './operations.spec.utils';
import { deepFreeze, newDocument, OPTIONS, valueAtPointer } from './operations.spec.utils';

const NEW_TEXT = { kind: 'display', type: 'heading', uid: 'extra', props: { text: 'x' } };
const WRONG_TYPE = { kind: 'display', type: 'headin', uid: 'extra' };

/** The keys of each issue that say where it is, with no message. */
function placesOfIssues(result: Json): unknown[] {
  return result.issues.map(({ message: _message, severity: _severity, ...place }: Json) => place);
}

describe('applyOperations', () => {
  it('starts from a document that the validator accepts with no issue', () => {
    expect(validateAppDocument(newDocument(), OPTIONS)).toMatchObject({ ok: true, issues: [] });
  });

  it('gives the new document of a batch with several operations', () => {
    const expected = newDocument();
    expected.pages.customer.title = 'Customer {{ $route.params.id }}';
    expected.app.view.columns = [2, 3];
    expected.sources.orders = { request: 'requests.customers.list' };
    expected.pages.customer.uses.push('sources.orders');
    delete expected.app.recent;

    expect(
      apply(newDocument(), [
        { op: 'replace', path: '/pages/customer/title', value: 'Customer {{ $route.params.id }}' },
        { op: 'test', path: '/app/view/columns', value: [1, 2] },
        { op: 'remove', path: '/app/view/columns/0' },
        { op: 'add', path: '/app/view/columns/-', value: 3 },
        { op: 'copy', from: '/sources/customers', path: '/sources/orders' },
        { op: 'remove', path: '/sources/orders/auto' },
        { op: 'add', path: '/pages/customer/uses/-', value: 'sources.orders' },
        { op: 'remove', path: '/app/recent' },
      ]),
    ).toEqual({
      ok: true,
      value: expected,
      changes: [
        { path: '/app/view', change: 'changed' },
        { path: '/app/recent', change: 'removed' },
        { path: '/sources/orders', change: 'added' },
        { path: '/pages/customer/title', change: 'changed' },
        { path: '/pages/customer/uses', change: 'changed' },
      ],
      issues: [],
    });
  });

  it('changes the first values of a page as a whole and key by key', () => {
    const add = apply(newDocument(), [
      { op: 'add', path: '/pages/customer/data', value: { name: '{{ $app.filter }}' } },
      { op: 'add', path: '/pages/customers/data/size', value: 'small' },
      { op: 'replace', path: '/pages/customers/data/search', value: '{{ $route.query.search }}' },
    ]);

    expect(add.issues).toEqual([]);
    expect(add.value.pages.customer.data).toEqual({ name: '{{ $app.filter }}' });
    expect(add.value.pages.customers.data).toEqual({
      search: '{{ $route.query.search }}',
      size: 'small',
    });
    expect(add.changes).toEqual([
      { path: '/pages/customers/data', change: 'changed' },
      { path: '/pages/customer/data', change: 'added' },
    ]);

    const remove = apply(add.value, [
      { op: 'remove', path: '/pages/customer/data/name' },
      { op: 'remove', path: '/pages/customers/data' },
    ]);

    expect(remove.value.pages.customer.data).toEqual({});
    expect(remove.value.pages.customers).not.toHaveProperty('data');
    expect(remove.changes).toEqual([
      { path: '/pages/customers/data', change: 'removed' },
      { path: '/pages/customer/data', change: 'changed' },
    ]);
  });

  it('refuses first values for a page with a draft, and names the operation', () => {
    const document = newDocument();
    document.pages.customer.draft = { from: 'sources.customer' };

    const result = apply(document, [
      { op: 'test', path: '/pages/customer/title', value: 'Customer' },
      { op: 'add', path: '/pages/customer/data', value: { name: 'Ada' } },
    ]);

    expect(result.ok).toBe(false);
    expect(result.issues).toMatchObject([
      { code: 'INVALID_VALUE', path: '/pages/customer/data', operation: 1 },
    ]);
  });

  it('names no operation when a batch gives a draft to a page with first values', () => {
    const document = newDocument();
    document.pages.customer.data = { name: 'Ada' };
    delete document.pages.customer.draft;

    const { issues } = apply(document, [
      { op: 'add', path: '/pages/customer/draft', value: { from: 'sources.customer' } },
    ]);

    expect(issues).toMatchObject([{ code: 'INVALID_VALUE', path: '/pages/customer/data' }]);
    expect(issues[0]).not.toHaveProperty('operation');
  });

  it('gives no other key in the result', () => {
    expect(Object.keys(apply(newDocument(), []))).toEqual(['ok', 'value', 'changes', 'issues']);
    expect(Object.keys(apply(newDocument(), {}))).toEqual(['ok', 'issues']);
  });

  it('refuses the whole batch when one operation cannot apply, and names the operation', () => {
    const result = apply(newDocument(), [
      { op: 'replace', path: '/pages/customers/title', value: 'Clients' },
      { op: 'add', path: '/app/first', value: 1 },
      { op: 'remove', path: '/app/recent' },
      { op: 'replace', path: '/pages/customer/titel', value: 'Client' },
      { op: 'remove', path: '/app/notThere' },
    ]);

    expect(result).toEqual({
      ok: false,
      issues: [
        {
          code: 'UNKNOWN_PATH',
          severity: 'error',
          message: '"/pages/customer" has no key "titel". Did you mean "title"?',
          path: '/3/path',
          pathIn: 'operations',
          operation: 3,
        },
      ],
    });
  });

  it.each<[Json, string]>([
    [{ op: 'add', path: 'app', value: 1 }, 'path'],
    [{ op: 'add', path: '/app/filter/x', value: 1 }, 'path'],
    [{ op: 'replace', path: 'app', value: 1 }, 'path'],
    [{ op: 'replace', path: '/app/none', value: 1 }, 'path'],
    [{ op: 'remove', path: 'app' }, 'path'],
    [{ op: 'remove', path: '/app/none' }, 'path'],
    [{ op: 'move', from: 'app', path: '/app/x' }, 'from'],
    [{ op: 'move', from: '/app/none', path: '/app/x' }, 'from'],
    [{ op: 'move', from: '/app/filter', path: 'app' }, 'path'],
    [{ op: 'copy', from: 'app', path: '/app/x' }, 'from'],
    [{ op: 'copy', from: '/app/none', path: '/app/x' }, 'from'],
    [{ op: 'copy', from: '/app/filter', path: 'app' }, 'path'],
    [{ op: 'test', path: 'app', value: 1 }, 'path'],
    [{ op: 'test', path: '/app/none', value: 1 }, 'path'],
    [{ op: 'test', path: '/app/filter', value: 1 }, 'value'],
  ])('points at the wrong key of %j', (operation, key) => {
    expect(apply(newDocument(), [operation]).issues).toMatchObject([
      { path: `/0/${key}`, pathIn: 'operations', operation: 0 },
    ]);
  });

  it('refuses a batch that is `undefined`', () => {
    expect(apply(newDocument(), undefined).issues).toMatchObject([{ code: 'INVALID_TYPE' }]);
  });

  it('applies no operation when another one has a wrong form', () => {
    expect(
      placesOfIssues(
        apply(newDocument(), [
          { op: 'remove', path: '/app/notThere' },
          { op: 'remove' },
          { op: 'remove', path: '/app/filter', force: true },
        ]),
      ),
    ).toEqual([
      { code: 'MISSING_KEY', path: '/1/path', pathIn: 'operations', operation: 1 },
      { code: 'UNKNOWN_KEY', path: '/2/force', pathIn: 'operations', operation: 2 },
    ]);
  });

  it('accepts a batch that is invalid between two operations', () => {
    expect(
      apply(newDocument(), [
        { op: 'remove', path: '/start' },
        { op: 'add', path: '/pages/customers/body', value: 7 },
      ]).issues[0],
    ).toMatchObject({ code: 'EXISTING_PATH' });
    expect(
      apply(newDocument(), [
        { op: 'remove', path: '/start' },
        { op: 'remove', path: '/pages/customers/body' },
        { op: 'add', path: '/pages/customers/body', value: [NEW_TEXT] },
        { op: 'add', path: '/start', value: 'pages.customers' },
      ]).ok,
    ).toBe(true);
  });

  it('builds a page of a new app with one `add` for its empty start page', () => {
    const emptyApp = {
      formatVersion: 1,
      start: 'pages.home',
      pages: { home: { path: '/', body: [] } },
    };
    const page = { path: '/', title: 'Home', body: [NEW_TEXT] };
    const addPage = { op: 'add', path: '/pages/home', value: page };

    expect(apply(emptyApp, [addPage]).value).toEqual({ ...emptyApp, pages: { home: page } });
    expect(apply(emptyApp, [addPage, addPage]).issues).toMatchObject([
      { code: 'EXISTING_PATH', path: '/1/path', operation: 1 },
    ]);
  });
});

describe('applyOperations with an error of the validator', () => {
  it('has no key `operation` for a place that no operation wrote', () => {
    const document = newDocument();
    document.pages.customer.body[0].type = 'textinpt';

    expect(apply(document, []).issues[0]).not.toHaveProperty('operation');
  });

  it('names no operation for an error that the document had before the batch', () => {
    const document = newDocument();
    document.pages.customer.body[0].type = 'textinpt';

    expect(placesOfIssues(apply(document, []))).toEqual([
      {
        code: 'UNKNOWN_WIDGET_TYPE',
        path: '/pages/customer/body/0/type',
        pathIn: 'document',
        page: 'pages.customer',
        uid: 'name',
      },
    ]);
    expect(apply(document, [{ op: 'replace', path: '/pages/customer/title', value: 'x' }]).ok).toBe(
      false,
    );
  });

  it('names no operation for a reference to a source that the batch removed', () => {
    const result = apply(newDocument(), [{ op: 'remove', path: '/sources/customers' }]);

    expect(placesOfIssues(result)).toEqual([
      {
        code: 'UNKNOWN_SOURCE',
        path: '/pages/customers/uses/0',
        pathIn: 'document',
        page: 'pages.customers',
      },
    ]);
  });

  it('names the operation that added the wrong item of a list', () => {
    const wrongStep = { effect: 'toast', level: 'loud', text: 'x' };
    const step = { effect: 'toast', level: 'info', text: 'x' };

    expect(
      placesOfIssues(
        apply(newDocument(), [
          { op: 'add', path: '/handlers/save/0', value: wrongStep },
          { op: 'add', path: '/handlers/save/0', value: step },
        ]),
      ),
    ).toEqual([
      { code: 'INVALID_VALUE', path: '/handlers/save/1/level', pathIn: 'document', operation: 0 },
    ]);
  });

  it('names the operation that wrote inside the value of an earlier operation', () => {
    expect(
      placesOfIssues(
        apply(newDocument(), [
          { op: 'add', path: '/dialogs/more', value: { title: 'More', body: [] } },
          { op: 'replace', path: '/dialogs/more/title', value: 7 },
        ]),
      ),
    ).toEqual([
      {
        code: 'INVALID_TYPE',
        path: '/dialogs/more/title',
        pathIn: 'document',
        operation: 1,
        dialog: 'dialogs.more',
      },
    ]);
  });

  it('names the operation that removed a key which the format needs', () => {
    expect(
      placesOfIssues(
        apply(newDocument(), [
          { op: 'test', path: '/start', value: 'pages.customers' },
          { op: 'remove', path: '/pages/customers/path' },
        ]),
      ),
    ).toEqual([
      {
        code: 'MISSING_KEY',
        path: '/pages/customers/path',
        pathIn: 'document',
        operation: 1,
        page: 'pages.customers',
      },
    ]);
  });

  it('names the operation that added a wrong value, after a `move` of the value', () => {
    expect(
      placesOfIssues(
        apply(newDocument(), [
          { op: 'add', path: '/app/later', value: [WRONG_TYPE] },
          { op: 'remove', path: '/pages/customers/body' },
          { op: 'move', from: '/app/later', path: '/pages/customers/body' },
        ]),
      ),
    ).toEqual([
      {
        code: 'UNKNOWN_WIDGET_TYPE',
        path: '/pages/customers/body/0/type',
        pathIn: 'document',
        operation: 0,
        page: 'pages.customers',
        uid: 'extra',
      },
    ]);
  });

  it('names the widget in a layout, in the row of a repeater and with no name', () => {
    const body = newDocument().pages.customer.body;
    body[1].children[0].props.txt = 'x';
    body[1].children[1].props = { varant: 'x' };
    body[2].props.template.children[0].props = { hnt: 'x' };

    const result = apply(newDocument(), [
      { op: 'replace', path: '/pages/customer/body', value: body },
    ]);
    const start = '/pages/customer/body';
    const place = {
      code: 'UNKNOWN_KEY',
      pathIn: 'document',
      operation: 0,
      page: 'pages.customer',
    };

    expect(placesOfIssues(result)).toEqual([
      { ...place, path: `${start}/1/children/0/props/txt` },
      { ...place, path: `${start}/1/children/1/props/varant`, uid: 'save' },
      {
        ...place,
        path: `${start}/2/props/template/children/0/props/hnt`,
        uid: 'phones.items.number',
      },
      // The heading comes from the batch, so it needs a name.
      { ...place, code: 'MISSING_KEY', path: `${start}/1/children/0/uid` },
    ]);
  });

  it('puts the errors before the warnings', () => {
    const { on: _on, ...page } = newDocument().pages.customer;
    page.body[1].children[0].uid = 'noName';
    const result = apply(newDocument(), [
      { op: 'replace', path: '/pages/customer', value: page },
      { op: 'replace', path: '/pages/customers/uses/0', value: 'sources.customrs' },
    ]);

    expect(
      result.issues.map(({ severity, code, operation }: Json) => [severity, code, operation]),
    ).toEqual([
      ['error', 'UNKNOWN_SOURCE', 1],
      ['warning', 'SUBMIT_NOT_HANDLED', 0],
    ]);
  });

  it('accepts a batch with a warning, and lists the warning', () => {
    const result = apply(newDocument(), [{ op: 'remove', path: '/pages/customer/on' }]);

    expect(result.ok).toBe(true);
    expect(result.value.pages.customer).not.toHaveProperty('on');
    expect(result.issues).toMatchObject([{ severity: 'warning', page: 'pages.customer' }]);
  });
});

describe('applyOperations with wrong options', () => {
  it('throws an error with its own name, also for a wrong batch', () => {
    const options = { ...OPTIONS, request: {} } as typeof OPTIONS;

    for (const batch of [[], 'text']) {
      expect(() => applyOperations(newDocument(), batch, options)).toThrow(TypeError);
      expect(() => applyOperations(newDocument(), batch, options)).toThrow(/applyOperations/);
    }
    expect(() => applyOperations(newDocument(), [], { ...OPTIONS, requests: 7 } as never)).toThrow(
      /applyOperations/,
    );
  });
});

describe('the objects of the new document', () => {
  it('is the old document when the batch changed nothing', () => {
    const document = deepFreeze(newDocument());
    const batches = [
      [],
      [{ op: 'test', path: '/app/filter', value: 'all' }],
      [{ op: 'replace', path: '/pages/customer', value: newDocument().pages.customer }],
      [{ op: 'move', from: '/app/recent/2', path: '/app/recent/-' }],
    ];

    for (const batch of batches) {
      const result = apply(document, batch);
      expect(result.ok && result.value === document).toBe(true);
    }
  });

  it('shares each part that no operation wrote', () => {
    const document = newDocument();
    const { value } = apply(document, [
      { op: 'replace', path: '/pages/customer/title', value: 'x' },
      { op: 'add', path: '/pages/customer/uses/-', value: 'sources.customers' },
      { op: 'add', path: '/handlers/save/1', value: { effect: 'closeDialog' } },
    ]);

    for (const pointer of [
      '/app',
      '/sources',
      '/dialogs',
      '/pages/customers',
      '/pages/customer/body',
      '/pages/customer/on',
      '/handlers/close',
      '/handlers/save/0',
    ]) {
      expect(valueAtPointer(value, pointer) === valueAtPointer(document, pointer)).toBe(true);
    }
    expect(value.handlers.save[2] === document.handlers.save[1]).toBe(true);
  });

  it('does not change when the batch changes after the call', () => {
    const batch = [{ op: 'add', path: '/app/later', value: { list: [1] } }];
    const result = applyOperations(newDocument(), batch, OPTIONS);
    batch[0].value.list.push(2);

    expect(result.ok && result.value.app).toMatchObject({ later: { list: [1] } });
  });

  it('leaves the old document as it was after a `copy` and after a `move` of a page', () => {
    const document = newDocument();
    const { value } = apply(document, [
      { op: 'copy', from: '/pages/customers', path: '/pages/clients' },
      { op: 'replace', path: '/pages/clients/path', value: '/clients' },
      { op: 'move', from: '/pages/customer', path: '/pages/client' },
      { op: 'replace', path: '/pages/client/path', value: '/client/:id' },
      { op: 'replace', path: '/pages/client/title', value: 'Client' },
    ]);

    expect(value.pages.customers).toEqual(newDocument().pages.customers);
    expect(value.pages.clients.path).toBe('/clients');
    expect(value.pages.client).toEqual({
      ...newDocument().pages.customer,
      path: '/client/:id',
      title: 'Client',
    });
    expect(document).toEqual(newDocument());
  });
});

describe('applyOperations with a document that nobody checked', () => {
  it.each([[null], [undefined], ['text'], [7], [[]], [{}]])(
    'gives the errors of the validator for %j',
    (document) => {
      const result = apply(document, []);

      expect(result.ok).toBe(false);
      expect(result.issues.length).toBeGreaterThan(0);
      expect(apply(document, [{ op: 'add', path: '/app', value: {} }]).ok).toBe(false);
      expect(apply(document, [{ op: 'test', path: '', value: 1 }]).ok).toBe(false);
    },
  );

  it('throws the error of a document that throws when it is read', () => {
    const document = newDocument();
    Object.defineProperty(document, 'app', {
      enumerable: true,
      get() {
        throw new Error('no value');
      },
    });
    const batch = [{ op: 'test', path: '/app/filter', value: 'all' }];

    expect(() => applyOperations(document, batch, OPTIONS)).toThrow('no value');
  });

  it('reads a body that is no list, and a widget that is no object', () => {
    const document = newDocument();
    document.pages.customers.body = 'text';
    document.pages.customer.body = [7, { kind: 'layout', type: 'grid', children: 'text' }];

    expect(
      apply(document, [
        { op: 'test', path: '/pages/customer/body/0', value: 7 },
        { op: 'copy', from: '/pages/customer', path: '/app/page' },
      ]).issues.length,
    ).toBeGreaterThan(1);
    expect(
      apply(document, [{ op: 'test', path: '/pages/customers/body/0', value: 't' }]).issues,
    ).toMatchObject([{ code: 'UNKNOWN_PATH' }]);
  });

  it('ends for a document that contains itself', () => {
    const document = newDocument();
    document.app.itself = document;
    deepFreeze(document);
    const batches: [unknown[], string][] = [
      [[], 'INVALID_TYPE'],
      [[{ op: 'copy', from: '/app/itself', path: '/app/copy' }], 'LIMIT_EXCEEDED'],
      [[{ op: 'test', path: '/app/itself/app/itself/start', value: 'x' }], 'TEST_FAILED'],
      [[{ op: 'replace', path: '/app/itself/app/itself/start', value: 'x' }], 'INVALID_TYPE'],
    ];

    for (const [batch, code] of batches) {
      const result = applyOperations(document, batch, OPTIONS);
      expect(result.ok).toBe(false);
      expect(result.issues[0].code).toBe(code);
    }
    expect(applyOperations(document, [{ op: 'remove', path: '/app/itself' }], OPTIONS).ok).toBe(
      true,
    );
  });
});
