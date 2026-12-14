import Ajv2020 from 'ajv/dist/2020';
import type { ErrorObject, Logger } from 'ajv/dist/2020';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { decodeAppDocument } from '../lib/decode/decode-app-document';
import { readValidDocuments, readWrongDocuments } from '../lib/fixtures/fixtures.spec.utils';
import type { AppIssue } from '../lib/issues/app-issue';

const SCHEMA_ID = 'https://golemui.com/schemas/app.schema.json';
const DRAFT_2020_12 = 'https://json-schema.org/draft/2020-12/schema';
const SCHEMA_TEXT = readFileSync(join(__dirname, 'app.schema.json'), 'utf8');

const validDocuments = readValidDocuments();
const wrongDocuments = readWrongDocuments();

type OpenObject = { [key: string]: unknown };

/** A place in a wrong fixture where the schema and the decoder do not agree, and the reason. */
type KnownDifference = {
  /** The name of the wrong fixture. */
  name: string;
  /** The JSON Pointer of the place. */
  path: string;
  reason: string;
};

/**
 * The issues of the wrong fixtures that the schema cannot report at their path or at their
 * parent object. The list is empty because the schema reports every issue. A spec below fails
 * when a listed issue gets reported, so the list cannot keep an entry that is not needed.
 */
const ISSUES_WITH_NO_SCHEMA_ERROR: readonly KnownDifference[] = [];

/**
 * The places of the wrong fixtures where the schema has an error and the decoder has no issue.
 * The list is empty for the same reason, and the same spec rule holds for it.
 */
const SCHEMA_ERRORS_WITH_NO_ISSUE: readonly KnownDifference[] = [];

/** A logger that fails the compile on every message, so a warning of Ajv is an error too. */
const failingLogger: Logger = {
  log: (...args) => {
    throw new Error(`Ajv logged: ${args.join(' ')}`);
  },
  warn: (...args) => {
    throw new Error(`Ajv warned: ${args.join(' ')}`);
  },
  error: (...args) => {
    throw new Error(`Ajv logged an error: ${args.join(' ')}`);
  },
};

function compileSchema() {
  const ajv = new Ajv2020({ strict: true, allErrors: true, logger: failingLogger });
  return ajv.compile(JSON.parse(SCHEMA_TEXT));
}

const validate = compileSchema();

/** The errors of Ajv for a document, or the empty list when the schema accepts it. */
function schemaErrors(document: unknown): ErrorObject[] {
  return validate(document) ? [] : [...(validate.errors ?? [])];
}

/** The JSON Pointer of the object or array that holds a value, or `undefined` for the root. */
function parentPointer(pointer: string): string | undefined {
  return pointer === '' ? undefined : pointer.slice(0, pointer.lastIndexOf('/'));
}

/** The last key of a JSON Pointer, with `~1` and `~0` read back as `/` and `~`. */
function lastKey(pointer: string): string {
  const token = pointer.slice(pointer.lastIndexOf('/') + 1);
  return token.replaceAll('~1', '/').replaceAll('~0', '~');
}

/** The key that an error of Ajv names on the object that it reports: a missing or unknown key. */
function keyOfError(error: ErrorObject): unknown {
  const params: { [name: string]: unknown } = error.params;
  return params['missingProperty'] ?? params['additionalProperty'] ?? params['propertyName'];
}

/**
 * Says if an error of Ajv reports an issue of the decoder. The error is at the path of the issue,
 * or at its parent object. An error at the parent object must name the key of the issue, so that
 * an error about another key of the same object does not count.
 */
function reportsIssue(error: ErrorObject, issue: AppIssue): boolean {
  if (error.instancePath === issue.path) {
    return true;
  }
  return (
    error.instancePath === parentPointer(issue.path) && keyOfError(error) === lastKey(issue.path)
  );
}

/**
 * Says if an error of Ajv comes from one branch of `anyOf` or `oneOf`. Such a branch can fail
 * while the decoder reads the value with another branch. The error of the union itself stays.
 * Ajv starts the schema path again at a `$ref`, so the error of a branch that is a `$ref` also
 * stays. In this schema, such a branch has another JSON type than the other branch, so its error
 * is a type error at the path of the union.
 */
function isInUnionBranch(error: ErrorObject): boolean {
  return /\/(?:anyOf|oneOf)\/\d+\//.test(error.schemaPath);
}

/** The JSON Pointer of the value of an error. For a missing or unknown key, the value of that key. */
function pointerOfError(error: ErrorObject): string {
  const key = keyOfError(error);
  if (typeof key !== 'string') {
    return error.instancePath;
  }
  return `${error.instancePath}/${key.replaceAll('~', '~0').replaceAll('/', '~1')}`;
}

/** Says if the decoder has an issue at a value or inside it. */
function hasIssueAtOrInside(pointer: string, issues: readonly AppIssue[]): boolean {
  return issues.some((issue) => issue.path === pointer || issue.path.startsWith(`${pointer}/`));
}

/** The paths of a list of known differences for one wrong fixture. */
function listedPaths(differences: readonly KnownDifference[], name: string): string[] {
  return differences
    .filter((difference) => difference.name === name)
    .map((difference) => difference.path);
}

/** Every text that joins at most `longestCount` parts, the empty text included. */
function textsOf(parts: readonly string[], longestCount: number): string[] {
  const texts = new Set(['']);
  let textsOfLastCount = [''];
  for (let count = 1; count <= longestCount; count += 1) {
    textsOfLastCount = textsOfLastCount.flatMap((text) => parts.map((part) => text + part));
    textsOfLastCount.forEach((text) => texts.add(text));
  }
  return [...texts];
}

/** The texts whose document the schema and the decoder judge in different ways. */
function disagreements(texts: readonly string[], documentOf: (text: string) => unknown): string[] {
  return texts.filter((text) => {
    const document = documentOf(text);
    return validate(document) !== decodeAppDocument(document).ok;
  });
}

/** A document with the required keys and the given keys at the root. */
function documentWith(rootKeys: OpenObject): OpenObject {
  return {
    formatVersion: 1,
    start: 'pages.home',
    pages: { home: { path: '/', body: [] } },
    ...rootKeys,
  };
}

/** A document with one widget as the body of its page. */
function documentWithWidget(widget: OpenObject): OpenObject {
  return documentWith({ pages: { home: { path: '/', body: [widget] } } });
}

/** A document with one handler of one step. */
function documentWithStep(step: OpenObject): OpenObject {
  return documentWith({ handlers: { open: [step] } });
}

describe('the file app.schema.json', () => {
  it('is JSON that declares the draft 2020-12 and has the address of the schema as its id', () => {
    const schema: OpenObject = JSON.parse(SCHEMA_TEXT);

    expect(schema['$schema']).toBe(DRAFT_2020_12);
    expect(schema['$id']).toBe(SCHEMA_ID);
  });

  it('compiles in the strict mode of Ajv with no warning', () => {
    expect(compileSchema).not.toThrow();
  });

  it('reads the fixture files', () => {
    expect(validDocuments.length).toBeGreaterThan(0);
    expect(wrongDocuments.length).toBeGreaterThan(0);
  });
});

describe('the schema and the decoder, for a valid fixture', () => {
  it.each(validDocuments)('both accept $name', ({ document }) => {
    expect(decodeAppDocument(document).ok).toBe(true);
    expect(schemaErrors(document)).toEqual([]);
  });
});

describe('the schema and the decoder, for a wrong fixture', () => {
  it.each(wrongDocuments)('both reject $name', ({ document }) => {
    expect(decodeAppDocument(document).ok).toBe(false);
    expect(validate(document)).toBe(false);
  });

  // One wrong document often has several wrong values. So a schema that knows only one of the
  // rules rejects it too, and this spec checks each issue on its own.
  it.each(wrongDocuments)(
    'the schema reports each issue of $name at its path or at its parent object',
    ({ name, document, issues }) => {
      const errors = schemaErrors(document);
      const unreportedPaths = issues
        .filter((issue) => !errors.some((error) => reportsIssue(error, issue)))
        .map((issue) => issue.path);

      expect(unreportedPaths).toEqual(listedPaths(ISSUES_WITH_NO_SCHEMA_ERROR, name));
    },
  );

  // The other direction: a schema with a rule that the decoder does not have still rejects a
  // wrong document, so this spec checks that each error of the schema has an issue.
  it.each(wrongDocuments)(
    'each error of the schema for $name is at an issue or above one',
    ({ name, document, issues }) => {
      const pointersWithNoIssue = schemaErrors(document)
        .filter((error) => !isInUnionBranch(error))
        .map(pointerOfError)
        .filter((pointer) => !hasIssueAtOrInside(pointer, issues));

      expect([...new Set(pointersWithNoIssue)]).toEqual(
        listedPaths(SCHEMA_ERRORS_WITH_NO_ISSUE, name),
      );
    },
  );

  it('lists as known differences only wrong fixtures, and only issues of them', () => {
    const wrongNames = wrongDocuments.map((fixture) => fixture.name);
    const unknownIssues = ISSUES_WITH_NO_SCHEMA_ERROR.filter(
      (difference) =>
        !wrongDocuments.some(
          (fixture) =>
            fixture.name === difference.name &&
            fixture.issues.some((issue) => issue.path === difference.path),
        ),
    );
    const unknownNames = SCHEMA_ERRORS_WITH_NO_ISSUE.filter(
      (difference) => !wrongNames.includes(difference.name),
    );

    expect(unknownIssues).toEqual([]);
    expect(unknownNames).toEqual([]);
  });
});

describe('a key __proto__ of a wrong fixture', () => {
  it('reaches Ajv as an own key, and the schema reports it at its path', () => {
    const fixture = wrongDocuments.find(
      (wrongDocument) =>
        wrongDocument.name === 'forbidden-keys: the key `__proto__` in the app state',
    );
    expect(fixture).toBeDefined();
    const document = fixture?.document as { app: object };

    // `JSON.parse` gives an own key. An object literal would set the prototype instead.
    expect(Object.hasOwn(document.app, '__proto__')).toBe(true);
    expect(schemaErrors(document).map((error) => error.instancePath)).toContain('/app/__proto__');
  });
});

// The fixtures hold a few texts for each pattern of the schema. These specs compare the schema
// with the decoder on every short text that is built from the characters that the rule reads.
describe('the schema and the decoder, for every short text in a place with a pattern', () => {
  it('agree on the texts that are exactly one {{ }}', () => {
    const texts = textsOf(['{', '}', 'a', '\n'], 6);
    const documentOf = (text: string) =>
      documentWithWidget({ kind: 'input', type: 'textinput', path: 'name', validator: text });

    expect(disagreements(texts, documentOf)).toEqual([]);
  });

  it.each([
    { prefix: 'pages', documentOf: (text: string) => documentWith({ start: text }) },
    {
      prefix: 'dialogs',
      documentOf: (text: string) => documentWithStep({ effect: 'openDialog', dialog: text }),
    },
    {
      prefix: 'sources',
      documentOf: (text: string) =>
        documentWith({ pages: { home: { path: '/', uses: [text], body: [] } } }),
    },
    {
      prefix: 'handlers',
      documentOf: (text: string) =>
        documentWith({ pages: { home: { path: '/', on: { submit: text }, body: [] } } }),
    },
    {
      prefix: 'requests',
      documentOf: (text: string) => documentWith({ sources: { a: { request: text } } }),
    },
    {
      prefix: 'app',
      documentOf: (text: string) => documentWithStep({ effect: 'set', path: text, value: 1 }),
    },
  ])('agree on the references with the prefix $prefix', ({ prefix, documentOf }) => {
    const prefixInUpperCase = `${prefix.charAt(0).toUpperCase()}${prefix.slice(1)}`;
    const texts = textsOf([prefix, prefixInUpperCase, '.', 'x', '\n'], 3);

    expect(disagreements(texts, documentOf)).toEqual([]);
  });

  it.each([
    { kind: 'display', stateKey: 'size', value: 6 },
    { kind: 'input', stateKey: 'label', value: 'Name' },
    { kind: 'action', stateKey: 'disabled', value: true },
  ])(
    'agree on the keys of a $kind widget with a $stateKey in a state',
    ({ kind, stateKey, value }) => {
      const keys = textsOf([stateKey, '.', 'a'], 4);
      const requiredKeys: OpenObject = kind === 'input' ? { path: 'name' } : {};
      const documentOf = (key: string) =>
        documentWithWidget({ kind, type: 'text', ...requiredKeys, [key]: value });

      expect(disagreements(keys, documentOf)).toEqual([]);
    },
  );

  it('agree on the keys of the props of a repeater', () => {
    const keys = textsOf(['template', '.', 'a'], 3);
    const rowTemplate = { kind: 'layout', type: 'grid', children: [] };
    const documentOf = (key: string) =>
      documentWithWidget({
        kind: 'input',
        type: 'repeater',
        path: 'lines',
        props: { template: rowTemplate, [key]: rowTemplate },
      });

    expect(disagreements(keys, documentOf)).toEqual([]);
  });
});
