import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join, relative, sep } from 'node:path';

/** The draft of JSON Schema that the generator reads. In another draft, keywords differ. */
const schemaDraft = 'https://json-schema.org/draft/2020-12/schema';

/** A JSON object of a schema file. */
export type JsonObject = { readonly [key: string]: unknown };

/** One schema file: its `$id`, its path for messages and lookups, and its parsed content. */
export type SchemaDocument = {
  readonly id: string;
  readonly file: string;
  readonly content: JsonObject;
};

/** The schema files that a generator run can read, by `$id` and by path. */
export type SchemaDocuments = {
  readonly byId: ReadonlyMap<string, SchemaDocument>;
  readonly byFile: ReadonlyMap<string, SchemaDocument>;
};

/** A place in a schema file: the file and the JSON Pointer of a node in it. */
export type SchemaLocation = {
  readonly document: SchemaDocument;
  readonly pointer: string;
};

/**
 * Tells whether a value is a JSON object, and not an array or null.
 *
 * @param value - Any value.
 * @returns True for a plain JSON object.
 */
export function isJsonObject(value: unknown): value is JsonObject {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

/**
 * Collects schema files, each with an `$id`, so that a `$ref` can find its target.
 *
 * @param files - The path and the parsed content of each file.
 * @returns The files by `$id` and by path.
 * @example
 * const documents = createSchemaDocuments([
 *   { file: 'components/badge.schema.json', content: badgeSchema },
 *   { file: 'core/common.schema.json', content: commonSchema },
 * ]);
 */
export function createSchemaDocuments(
  files: readonly { readonly file: string; readonly content: unknown }[],
): SchemaDocuments {
  const byId = new Map<string, SchemaDocument>();
  const byFile = new Map<string, SchemaDocument>();
  for (const { file, content } of files) {
    if (!isJsonObject(content) || typeof content['$id'] !== 'string') {
      throw new Error(`${file}: a schema file needs an "$id" text.`);
    }
    const draft = content['$schema'];
    if (draft !== undefined && draft !== schemaDraft) {
      throw new Error(
        `${file}: "$schema" is ${JSON.stringify(draft)}, but the generator reads only ${schemaDraft}.`,
      );
    }
    const id = content['$id'];
    const sameId = byId.get(id);
    if (sameId !== undefined) {
      throw new Error(`${file}: the "$id" ${id} is also the "$id" of ${sameId.file}.`);
    }
    const document: SchemaDocument = { id, file, content };
    byId.set(id, document);
    byFile.set(file, document);
  }
  return { byId, byFile };
}

function listSchemaFiles(folder: string): string[] {
  const found: string[] = [];
  for (const name of readdirSync(folder).sort()) {
    const path = join(folder, name);
    if (statSync(path).isDirectory()) {
      found.push(...listSchemaFiles(path));
    } else if (name.endsWith('.schema.json')) {
      found.push(path);
    }
  }
  return found;
}

/**
 * Reads every `*.schema.json` file below a folder, by path.
 *
 * @param repositoryRoot - The root folder of the repository. The path of each file is relative
 *   to it, with `/` between the folders, so that a message names the same path on every computer.
 * @param schemasFolder - The folder to read, relative to the repository root.
 * @returns The files by `$id` and by path.
 */
export function readSchemaDocuments(
  repositoryRoot: string,
  schemasFolder: string,
): SchemaDocuments {
  const files = listSchemaFiles(join(repositoryRoot, schemasFolder)).map((path) => ({
    file: relative(repositoryRoot, path).split(sep).join('/'),
    content: JSON.parse(readFileSync(path, 'utf-8')) as unknown,
  }));
  return createSchemaDocuments(files);
}

/**
 * Adds keys to a JSON Pointer, escaped as RFC 6901 says.
 *
 * @param pointer - A JSON Pointer, `''` for the root.
 * @param keys - The keys to add, in order.
 * @returns The JSON Pointer of the child.
 */
export function childPointer(pointer: string, ...keys: readonly (string | number)[]): string {
  const escaped = keys.map((key) => String(key).replaceAll('~', '~0').replaceAll('/', '~1'));
  return [pointer, ...escaped].join('/');
}

/**
 * Names a place in a schema file for a message.
 *
 * @param location - The place.
 * @returns The path of the file and the JSON Pointer, as `<file>#<pointer>`.
 */
export function describeLocation(location: SchemaLocation): string {
  return `${location.document.file}#${location.pointer}`;
}

/**
 * Gives the node at a place in a schema file.
 *
 * @param location - The place.
 * @returns The node, or `undefined` when the file has no node there.
 */
export function nodeAt(location: SchemaLocation): unknown {
  let node: unknown = location.document.content;
  if (location.pointer === '') {
    return node;
  }
  for (const segment of location.pointer.slice(1).split('/')) {
    const key = segment.replaceAll('~1', '/').replaceAll('~0', '~');
    if (Array.isArray(node)) {
      // `Number` also reads a text that is no index of a JSON Pointer: the empty text and `01`.
      node = /^(?:0|[1-9][0-9]*)$/.test(key) ? node[Number(key)] : undefined;
    } else if (isJsonObject(node)) {
      // An inherited key is no key of the node.
      node = Object.hasOwn(node, key) ? node[key] : undefined;
    } else {
      return undefined;
    }
  }
  return node;
}

/**
 * Finds the target of a `$ref`. A relative reference resolves against the `$id` of the file that
 * holds it, as in JSON Schema.
 *
 * @param reference - The value of the `$ref`.
 * @param from - The place of the node that holds the `$ref`, for the base and for messages.
 * @param documents - The schema files of the run.
 * @returns The place of the target and the target node.
 */
export function resolveReference(
  reference: string,
  from: SchemaLocation,
  documents: SchemaDocuments,
): SchemaLocation & { readonly node: unknown } {
  // `new URL` removes a space at each end, and each tab and line break, so the text could name
  // another key.
  if (/\s/.test(reference)) {
    throw new Error(
      `${describeLocation(from)}: the "$ref" ${JSON.stringify(reference)} has a space, a tab or a ` +
        'line break, which a reference cannot have.',
    );
  }
  const url = new URL(reference, from.document.id);
  const pointer = decodeURIComponent(url.hash.replace(/^#/, ''));
  url.hash = '';
  const document = documents.byId.get(url.href);
  if (document === undefined) {
    throw new Error(
      `${describeLocation(from)}: the "$ref" ${reference} names ${url.href}, which is no schema file.`,
    );
  }
  if (pointer !== '' && !pointer.startsWith('/')) {
    throw new Error(
      `${describeLocation(from)}: the "$ref" ${reference} has no JSON Pointer after "#".`,
    );
  }
  const target = { document, pointer };
  const node = nodeAt(target);
  if (node === undefined) {
    throw new Error(
      `${describeLocation(from)}: the "$ref" ${reference} names no node of ${document.file}.`,
    );
  }
  checkNoIdBelowTheTop(target, from, reference);
  return { ...target, node };
}

/**
 * Stops when a node on the path from the root of a file to a target, the target included, has
 * its own `$id`. Such an `$id` changes the base of each `$ref` inside it, and the generator
 * resolves every `$ref` against the `$id` of the file.
 */
function checkNoIdBelowTheTop(
  target: SchemaLocation,
  from: SchemaLocation,
  reference: string,
): void {
  const segments = target.pointer.split('/').slice(1);
  for (let count = 1; count <= segments.length; count++) {
    const place = {
      document: target.document,
      pointer: ['', ...segments.slice(0, count)].join('/'),
    };
    const node = nodeAt(place);
    if (isJsonObject(node) && typeof node['$id'] === 'string') {
      throw new Error(
        `${describeLocation(from)}: the "$ref" ${reference} leads through ` +
          `${describeLocation(place)}, which has its own "$id". An "$id" below the top of a file ` +
          'changes the base of a reference, which the generator does not follow.',
      );
    }
  }
}
