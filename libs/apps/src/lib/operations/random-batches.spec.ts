import { describe, expect, it } from 'vitest';
import { validateAppDocument } from '../validate/validate-app-document';
import { apply } from './apply-operations.spec.utils';
import type { Json } from './operations.spec.utils';
import { newDocument, OPTIONS, placesOf } from './operations.spec.utils';

const BATCH_COUNT = 2_000;
const START_NUMBER = 20_261_223;
// A computer of a CI service can be slow.
const RANDOM_BATCHES_TIMEOUT = 60_000;

/** A generator of numbers from 0 to below 1 (mulberry32). The same start gives the same numbers. */
function randomNumbers(start: number): () => number {
  let state = start;
  return () => {
    state = (state + 0x6d2b79f5) | 0;
    let mixed = Math.imul(state ^ (state >>> 15), 1 | state);
    mixed = (mixed + Math.imul(mixed ^ (mixed >>> 7), 61 | mixed)) ^ mixed;
    return ((mixed ^ (mixed >>> 14)) >>> 0) / 4_294_967_296;
  };
}

/** A page that an `add`, a `move` and a `copy` can replace, because its `body` is empty. */
const EMPTY_PAGE_PATH = '/pages/empty';
const NEW_PAGE = { path: '/new', title: 'New', body: [{ kind: 'display', type: 'heading' }] };

const cloneOf = (value: Json): Json => (value === undefined ? undefined : structuredClone(value));

const isObject = (value: Json): boolean => typeof value === 'object' && value !== null;

/** The text of a value with its keys in the order of the alphabet. */
function sortedText(value: Json): string {
  return JSON.stringify(value, (_key, part) =>
    isObject(part) && !Array.isArray(part)
      ? Object.fromEntries(Object.entries(part).sort(([a], [b]) => (a < b ? -1 : 1)))
      : part,
  );
}

class PlainFault extends Error {}

/** A value above a path, and the last part of the path. */
function parentOf(document: Json, path: string): [Json, string] {
  const parts = path.split('/').slice(1);
  const last = parts.pop() ?? '';
  let parent = document;
  for (const part of parts) {
    const isInside = isObject(parent) && Object.hasOwn(parent, part) && part !== 'length';
    if (!isInside) {
      throw new PlainFault('UNKNOWN_PATH');
    }
    parent = parent[part];
  }
  if (!isObject(parent)) {
    throw new PlainFault('UNKNOWN_PATH');
  }
  return [parent, last];
}

function read(document: Json, path: string): Json {
  const [parent, last] = parentOf(document, path);
  if (!Object.hasOwn(parent, last) || last === 'length') {
    throw new PlainFault('UNKNOWN_PATH');
  }
  return parent[last];
}

function add(document: Json, path: string, value: Json): void {
  const [parent, last] = parentOf(document, path);
  if (Array.isArray(parent)) {
    const position = last === '-' ? parent.length : Number(last);
    if (
      last !== '-' &&
      (String(position) !== last || !(position >= 0 && position <= parent.length))
    ) {
      throw new PlainFault('UNKNOWN_PATH');
    }
    parent.splice(position, 0, value);
    return;
  }
  const isEmptyPage = /^\/pages\/[^/]*$/.test(path) && parent[last]?.body?.length === 0;
  if (Object.hasOwn(parent, last) && !isEmptyPage) {
    throw new PlainFault('EXISTING_PATH');
  }
  parent[last] = value;
}

function remove(document: Json, path: string): void {
  read(document, path);
  const [parent, last] = parentOf(document, path);
  if (Array.isArray(parent)) {
    parent.splice(Number(last), 1);
  } else {
    delete parent[last];
  }
}

function checkWritable(path: string): void {
  const isForbidden =
    path === '' ||
    path === '/$schema' ||
    path === '/formatVersion' ||
    /^\/(?:pages|dialogs)\/[^/]*\/body\/./.test(path);
  if (isForbidden) {
    throw new PlainFault('FORBIDDEN_PATH');
  }
}

/** Applies one operation to a separate copy of the document, in the most simple way. */
function applyPlainly(document: Json, { op, path, from, value }: Json): void {
  if (op === 'test') {
    if (sortedText(path === '' ? document : read(document, path)) !== sortedText(value)) {
      throw new PlainFault('TEST_FAILED');
    }
    return;
  }
  if (from !== undefined) {
    checkWritable(from);
  }
  checkWritable(path);
  if (op === 'add') {
    add(document, path, cloneOf(value));
  } else if (op === 'replace') {
    read(document, path);
    const [parent, last] = parentOf(document, path);
    parent[last] = cloneOf(value);
  } else if (op === 'remove') {
    remove(document, path);
  } else {
    const moved = cloneOf(read(document, from));
    if (op === 'move' && path !== from) {
      if (path.startsWith(`${from}/`)) {
        throw new PlainFault('INVALID_VALUE');
      }
      remove(document, from);
    }
    if (op === 'copy' || path !== from) {
      add(document, path, moved);
    }
  }
}

/** The result of the plain implementation: a value, or the code and the operation of a fault. */
function plainResultOf(document: Json, batch: Json[]): Json {
  const copy = cloneOf(document);
  for (const [operation, item] of batch.entries()) {
    try {
      applyPlainly(copy, item);
    } catch (error) {
      if (error instanceof PlainFault) {
        return { ok: false, faults: [[error.message, operation]] };
      }
      throw error;
    }
  }
  const result = validateAppDocument(copy, OPTIONS);
  return result.ok
    ? { ok: true, value: copy }
    : { ok: false, faults: result.issues.map((issue) => [issue.code, issue.path]) };
}

/** The code of each error, with its path in the document or with the operation of a fault. */
function faultsOf({ ok, issues }: Json): Json[] {
  return ok
    ? []
    : issues.map(({ code, pathIn, path, operation }: Json) => [
        code,
        pathIn === 'document' ? path : operation,
      ]);
}

/** Builds batches from the places of the document and from a few new ones. */
function batchesFrom(document: Json, random: () => number): () => Json[] {
  const places = placesOf(document).map(({ pointer }) => pointer);
  const placesOfApp = places.filter((pointer) => pointer.startsWith('/app/'));
  const newPlaces = [
    ...['/app/later', '/app/more', '/app/view/later', '/app/view/columns/-', '/app/view/columns/1'],
    ...['/app/recent/-', '/app/recent/0', '/app/recent/3', '/handlers/save/-', EMPTY_PAGE_PATH],
  ];
  const pick = (list: Json[]): Json => list[Math.floor(random() * list.length)];
  // A batch with random places of the whole document is almost never valid. So most operations get
  // a place in `app`, which takes every value, and most targets of an `add` are new.
  const anyPlace = (): string => pick(random() < 0.7 ? [...placesOfApp, ...newPlaces] : places);
  const placeThatExists = (): string => (random() < 0.8 ? pick(placesOfApp) : anyPlace());
  const placeForNewValue = (): string => (random() < 0.8 ? pick(newPlaces) : anyPlace());
  const anyValue = (): Json =>
    pick([
      ...[null, 1, 'text', [], {}, [1, { a: [2] }], { size: 'large', columns: [3] }],
      // The value of `/app/view` with another order of its keys.
      { columns: [1, 2], size: 'small' },
    ]);
  const newOperation = (): Json => {
    const op = pick(['add', 'add', 'replace', 'replace', 'remove', 'move', 'copy', 'test']);
    if (op === 'add') {
      const path = placeForNewValue();
      return { op, path, value: path === EMPTY_PAGE_PATH ? NEW_PAGE : anyValue() };
    }
    const place = placeThatExists();
    if (op === 'remove') {
      return { op, path: place };
    }
    if (op === 'move' || op === 'copy') {
      return { op, from: place, path: placeForNewValue() };
    }
    const isRightTest = op === 'test' && random() < 0.8 && places.includes(place);
    return {
      op,
      path: place,
      value: isRightTest ? read({ '': document }, `/${place}`) : anyValue(),
    };
  };
  return () => Array.from({ length: 1 + Math.floor(random() * 4) }, newOperation);
}

describe('applyOperations with random batches', () => {
  it(
    'gives the result of a plain implementation',
    () => {
      const document = newDocument();
      document.pages.empty = { path: '/empty', body: [] };
      const nextBatch = batchesFrom(document, randomNumbers(START_NUMBER));
      let acceptedCount = 0;
      let replacedPageCount = 0;

      for (let index = 0; index < BATCH_COUNT; index += 1) {
        const batch = nextBatch();
        const result = apply(document, batch);
        const expected = plainResultOf(document, batch);

        expect(
          { ok: result.ok, text: JSON.stringify(result.value), faults: faultsOf(result) },
          JSON.stringify(batch),
        ).toEqual({
          ok: expected.ok,
          text: JSON.stringify(expected.value),
          faults: expected.faults ?? [],
        });
        acceptedCount += result.ok ? 1 : 0;
        replacedPageCount += result.value?.pages.empty?.title === NEW_PAGE.title ? 1 : 0;
      }

      expect(acceptedCount).toBeGreaterThan(BATCH_COUNT / 3);
      expect(replacedPageCount).toBeGreaterThan(10);
    },
    RANDOM_BATCHES_TIMEOUT,
  );
});
