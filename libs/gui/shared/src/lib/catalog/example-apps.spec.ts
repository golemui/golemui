import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import type { AppDocument, AppIssue, AppWidget, JsonValue } from '@golemui/apps';
import { decodeAppDocument } from '@golemui/apps';
import type { AppOperation } from '@golemui/apps/operations';
import { applyOperations } from '@golemui/apps/operations';
import { createAppRuntime } from '@golemui/apps/runtime';
import type { ValidateAppDocumentOptions } from '@golemui/apps/validator';
import { validateAppDocument } from '@golemui/apps/validator';
import { initValidators } from '@golemui/gui-validators';
import { describe, expect, it } from 'vitest';
import { cardRegions } from '../utils/card';
import { guiCatalog } from './gui-catalog.generated';

type JsonObject = { [key: string]: unknown };

/** What the host of an example app declares. */
type HostDeclarations = Required<
  Pick<ValidateAppDocumentOptions, 'requests' | 'validators' | 'functions' | 'hostEvents'>
>;

type ExampleApp = {
  /** The name of the fixture file with no extension. */
  name: string;
  host: HostDeclarations;
  /** One change that makes the document wrong. */
  mistake: {
    name: string;
    /** The JSON Pointer of the value that the change replaces. */
    pointer: string;
    value: unknown;
    /** The code and the JSON Pointer of each issue that the change causes. */
    issues: [code: AppIssue['code'], path: string][];
  };
};

// `@golemui/apps` holds the examples and knows no widget set, so this spec reads them by path.
const FIXTURES_DIRECTORY = join(__dirname, '../../../../../apps/src/lib/fixtures/valid');

// The test applies thousands of batches for one app, and a computer of a CI service can be slow.
const EVERY_PLACE_TIMEOUT = 60_000;

const ID_ARGS = {
  type: 'object',
  properties: { id: { type: 'string' } },
  required: ['id'],
};

const CUSTOMERS_HOST: HostDeclarations = {
  requests: {
    'customers.list': {},
    'customers.get': { args: ID_ARGS },
    'customers.update': {
      args: {
        type: 'object',
        properties: { id: { type: 'string' }, customer: { type: 'object' } },
        required: ['id', 'customer'],
      },
    },
    'customers.delete': { args: ID_ARGS },
  },
  validators: { string: { rules: ['required', 'format'] } },
  functions: {},
  hostEvents: {},
};

const PRODUCTS_HOST: HostDeclarations = {
  requests: {
    'products.list': {
      args: { type: 'object', properties: { category: { type: 'string' } } },
    },
    'products.get': { args: ID_ARGS },
    'products.update': {
      args: {
        type: 'object',
        properties: { id: { type: 'string' }, product: { type: 'object' } },
        required: ['id', 'product'],
      },
    },
    'products.adjustStock': {
      args: {
        type: 'object',
        properties: {
          id: { type: 'string' },
          change: { type: 'number' },
          reason: { type: 'string' },
        },
        required: ['id', 'change'],
      },
    },
  },
  validators: { string: { rules: ['required'] }, number: { rules: ['required', 'minimum'] } },
  functions: {},
  hostEvents: {},
};

const EXAMPLE_APPS: ExampleApp[] = [
  {
    name: 'example-customers',
    host: CUSTOMERS_HOST,
    mistake: {
      name: 'a column of the table with `title` in the place of `label`',
      pointer: '/pages/customers/body/3/props/columns/0',
      value: { key: 'name', title: 'Name' },
      issues: [
        ['UNKNOWN_KEY', '/pages/customers/body/3/props/columns/0/title'],
        ['MISSING_KEY', '/pages/customers/body/3/props/columns/0/label'],
      ],
    },
  },
  {
    name: 'example-customers-email-dialog',
    host: CUSTOMERS_HOST,
    mistake: {
      name: 'a rule that reads a result with an id that no step has',
      pointer: '/handlers/editEmail/1/when',
      value: '$results.editEmail !== null',
      issues: [['UNKNOWN_KEY', '/handlers/editEmail/1/when']],
    },
  },
  {
    name: 'example-customers-server',
    host: CUSTOMERS_HOST,
    mistake: {
      name: 'a source that does not keep the name, which two texts of the page read',
      pointer: '/sources/customer/pick',
      value: ['email', 'type', 'vat'],
      issues: [
        ['UNKNOWN_KEY', '/pages/customer/title'],
        ['UNKNOWN_KEY', '/pages/customer/body/0/props/text'],
      ],
    },
  },
  {
    name: 'example-products',
    host: PRODUCTS_HOST,
    mistake: {
      name: 'an arg of a request with another type',
      pointer: '/handlers/applyAdjust/1/args/change',
      value: 'five pieces',
      issues: [['INVALID_TYPE', '/handlers/applyAdjust/1/args/change']],
    },
  },
  {
    name: 'example-widgets',
    host: PRODUCTS_HOST,
    mistake: {
      name: 'an image of a server that the host does not list',
      pointer: '/pages/product/body/1/children/0/props/src',
      value: 'https://images.example.com/{{ $route.params.id }}.png',
      issues: [['ORIGIN_NOT_ALLOWED', '/pages/product/body/1/children/0/props/src']],
    },
  },
];

function readExample(name: string): JsonObject {
  return JSON.parse(readFileSync(join(FIXTURES_DIRECTORY, `${name}.json`), 'utf8'));
}

/** Replaces the value at a JSON Pointer of a document. The value must be there already. */
function replaceAt(document: JsonObject, pointer: string, value: unknown): void {
  const keys = pointer.split('/').slice(1);
  const lastKey = keys.pop();
  let parent: JsonObject | undefined = document;
  for (const key of keys) {
    parent = parent?.[key] as JsonObject | undefined;
  }
  if (parent === undefined || lastKey === undefined || !Object.hasOwn(parent, lastKey)) {
    throw new Error(`The document has no value at "${pointer}".`);
  }
  parent[lastKey] = value;
}

function optionsFor(host: HostDeclarations): ValidateAppDocumentOptions {
  // The examples must pass for a host that allows images of no other server.
  return { catalog: guiCatalog, imageOrigins: [], ...host };
}

function validateExample(document: JsonObject, host: HostDeclarations) {
  return validateAppDocument(document, optionsFor(host));
}

/** The JSON Pointer of each place of a value with the value there. The keys need no escape. */
function placesIn(value: JsonValue, pointer = ''): [pointer: string, value: JsonValue][] {
  const isContainer = typeof value === 'object' && value !== null;
  const inside = isContainer ? Object.entries(value) : [];
  return [
    [pointer, value],
    ...inside.flatMap(([key, child]) => placesIn(child, `${pointer}/${key}`)),
  ];
}

/** The operations that the test applies at one place, with each kind one time or more. */
function operationsAt(pointer: string, value: JsonValue): AppOperation[] {
  const newPlace = Array.isArray(value) ? `${pointer}/-` : `${pointer}/newKey`;
  return [
    { op: 'test', path: pointer, value },
    { op: 'test', path: pointer, value: 'other text' },
    { op: 'remove', path: pointer },
    { op: 'replace', path: pointer, value: null },
    { op: 'replace', path: pointer, value: 'text' },
    { op: 'add', path: newPlace, value: 'text' },
    { op: 'copy', from: pointer, path: newPlace },
    Array.isArray(value)
      ? { op: 'move', from: `${pointer}/0`, path: newPlace }
      : { op: 'move', from: pointer, path: '/pages/newPage' },
  ];
}

/** The operations that the test applies to the widget at a place. Other places have none. */
function widgetOperationsAt(pointer: string, value: JsonValue): AppOperation[] {
  const [, collection, id] = pointer.split('/');
  const isInBody = /^\/(?:pages|dialogs)\/[^/]+\/body\/./.test(pointer);
  const widget = value as AppWidget;
  if (!isInBody || value === null || typeof value !== 'object' || widget.kind === undefined) {
    return [];
  }
  const name = widget.uid ?? (widget.kind === 'input' ? widget.path : undefined);
  if (name === undefined) {
    return [];
  }
  const surface: { page: `pages.${string}` } | { dialog: `dialogs.${string}` } =
    collection === 'pages' ? { page: `pages.${id}` } : { dialog: `dialogs.${id}` };
  const newWidget: AppWidget = {
    kind: 'display',
    type: 'heading',
    uid: 'newHeading',
    props: { text: 'New' },
  };
  return [
    { op: 'removeWidget', ...surface, uid: name },
    { op: 'setProps', ...surface, uid: name, props: {} },
    { op: 'setProps', ...surface, uid: name, props: { unknownProp: 'text' } },
    { op: 'upsertWidget', ...surface, widget },
    { op: 'upsertWidget', ...surface, widget: newWidget, after: name },
    { op: 'upsertWidget', ...surface, widget: newWidget, parent: name },
    { op: 'upsertWidget', ...surface, widget, after: name },
  ];
}

/** Each card of a value, at each depth. */
function cardsIn(value: unknown): JsonObject[] {
  if (typeof value !== 'object' || value === null) {
    return [];
  }
  const cardsInside = Object.values(value).flatMap(cardsIn);
  const node = value as JsonObject;
  return node['type'] === 'card' ? [node, ...cardsInside] : cardsInside;
}

describe('the example apps of @golemui/apps with guiCatalog', () => {
  it('checks each example file', () => {
    const exampleFiles = readdirSync(FIXTURES_DIRECTORY).filter((file) =>
      file.startsWith('example-'),
    );
    const checkedFiles = EXAMPLE_APPS.map((example) => `${example.name}.json`);

    expect(checkedFiles.sort()).toEqual(exampleFiles.sort());
  });

  describe.each(EXAMPLE_APPS)('$name', ({ name, host, mistake }) => {
    it('passes the decoder and the validator with no issue', () => {
      const document = readExample(name);

      expect(decodeAppDocument(document)).toEqual({ ok: true, value: document, issues: [] });
      expect(validateExample(document, host)).toEqual({ ok: true, value: document, issues: [] });
    });

    it(`gets an issue for ${mistake.name}`, () => {
      const document = readExample(name);
      replaceAt(document, mistake.pointer, mistake.value);

      const result = validateExample(document, host);

      expect(result.ok).toBe(false);
      expect(result.issues.map((issue) => [issue.code, issue.path])).toEqual(mistake.issues);
    });

    it(
      'stays valid after each accepted operation at each of its places',
      () => {
        const acceptedOperations = new Set<string>();
        const refusedOperations = new Set<string>();
        const document = readExample(name) as AppDocument;
        const operations = placesIn(document as JsonValue).flatMap(([pointer, value]) => [
          ...operationsAt(pointer, value),
          ...widgetOperationsAt(pointer, value),
        ]);

        for (const operation of operations) {
          const result = applyOperations(document, [operation], optionsFor(host));
          (result.ok ? acceptedOperations : refusedOperations).add(operation.op);
          if (result.ok) {
            const isValid = validateExample(result.value, host).ok;
            expect(isValid, JSON.stringify(operation)).toBe(true);
          }
        }

        expect(document).toEqual(readExample(name));
        const operationNames = [
          ...['add', 'copy', 'move', 'remove', 'removeWidget', 'replace', 'setProps', 'test'],
          'upsertWidget',
        ];
        expect([...acceptedOperations].sort()).toEqual(operationNames);
        // An example with no row template accepts each removal.
        const refusedNames = operationNames.filter((name) => name !== 'removeWidget');
        expect([...refusedOperations].sort()).toEqual(expect.arrayContaining(refusedNames));
      },
      EVERY_PLACE_TIMEOUT,
    );
  });

  // A card does not render a child that none of its regions names. The catalog cannot express that
  // rule, so the validator gives no issue for such a child. This test needs a written `uid` on the
  // card and on each child, and it does not read a region for one state, such as `body.compact`.
  it('names each child of a card in one region of the card', () => {
    const cards = EXAMPLE_APPS.flatMap((example) => cardsIn(readExample(example.name)));

    expect(cards.length).toBeGreaterThan(0);
    for (const card of cards) {
      const children = card['children'] as { uid: string }[];
      const regions = cardRegions(
        card['uid'] as string,
        card['props'] as JsonObject,
        children,
        children,
      );

      expect(regions.problems).toEqual([]);
    }
  });

  // No category is the `defaultValue` of the select.
  it.each(['tools', 'garden'])(
    'opens the page "products" with the category "%s" of the app in its select',
    (category) => {
      const document = readExample('example-products');
      replaceAt(document, '/app/category', category);
      const issues: unknown[] = [];

      const runtime = createAppRuntime(document, {
        catalog: guiCatalog,
        validator: initValidators(),
        requests: {
          'products.list': { readOnly: true, run: () => [] },
          'products.get': { readOnly: true, run: () => ({}) },
          'products.update': { run: () => undefined },
          'products.adjustStock': { run: () => undefined },
        },
        onIssue: (issue) => issues.push(issue),
      });
      // The host gets the issues of the creation at the start.
      runtime.start();

      expect(runtime.getData()).toEqual({ category });
      expect(issues).toEqual([]);
    },
  );
});
