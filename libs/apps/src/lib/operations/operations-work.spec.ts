import { describe, expect, it } from 'vitest';
import type { AppPatchOperation } from './app-operation';
import { apply } from './apply-operations.spec.utils';
import { applyPatchOperation } from './apply-patch';
import { OperationFault } from './operation-fault';
import type { Json } from './operations.spec.utils';
import { deepFreeze, newDocument } from './operations.spec.utils';
import { MOST_PLACES, valueOfPart } from './walk-value';
import { newWorkingCopy } from './working-copy';

// A computer of a CI service can be slow.
const LARGE_BATCH_TIMEOUT = 60_000;

/** The places that a batch visits, which are the same on every computer. */
function placesOfBatch(document: Json, operations: AppPatchOperation[]): number {
  const copy = newWorkingCopy(deepFreeze(document));
  for (const operation of operations) {
    applyPatchOperation(copy, operation);
  }
  return copy.work.placeCount;
}

function times(count: number, operation: (index: number) => AppPatchOperation) {
  return Array.from({ length: count }, (_item, index) => operation(index));
}

const append = (index: number): AppPatchOperation => ({ op: 'add', path: '/list/-', value: index });

describe('the places that a batch visits', { timeout: LARGE_BATCH_TIMEOUT }, () => {
  it('grow with the number of the appends, and not with the length of the list', () => {
    // Each append counts the two parts of its path.
    expect(placesOfBatch({ list: [] }, times(1_000, append))).toBe(2_000);
    expect(placesOfBatch({ list: [] }, times(2_000, append))).toBe(4_000);
    expect(placesOfBatch({ list: new Array(5_000).fill(0) }, times(1_000, append))).toBe(2_000);
  });

  it('have each item that moves in a list', () => {
    const first = (index: number): AppPatchOperation => ({
      op: 'add',
      path: '/list/0',
      value: index,
    });
    const removeFirst = (): AppPatchOperation => ({ op: 'remove', path: '/list/0' });

    // The insert number n moves n items: 0 + 1 + ... + 999.
    expect(placesOfBatch({ list: [] }, times(1_000, first))).toBe(2_000 + 499_500);
    expect(placesOfBatch({ list: new Array(1_000).fill(0) }, times(1_000, removeFirst))).toBe(
      2_000 + 499_500,
    );
  });

  it('have no item before a removed one', () => {
    const list = new Array(1_000).fill(0);

    expect(placesOfBatch({ list }, [{ op: 'remove', path: '/list/999' }])).toBe(2);
  });

  it('have each part of a path', () => {
    let document: Json = 1;
    for (let level = 0; level < 100; level += 1) {
      document = { a: document };
    }
    const path = '/a'.repeat(100);

    expect(
      placesOfBatch(
        document,
        times(1_000, () => ({ op: 'replace', path, value: 1 })),
      ),
    ).toBe(100_000 + 1_000);
  });

  it('have each value that a `test` compares', () => {
    const value = new Array(500).fill(0);

    expect(
      placesOfBatch(
        { list: [...value] },
        times(1_000, () => ({ op: 'test', path: '/list', value })),
      ),
    ).toBe(1_000 * (1 + 501));
  });

  it('have each value and each character that a `copy` copies', () => {
    // 1 for the list, 1 + 3 for the text and 1 + 1 + 1 for the object with its key and its value.
    const places = 1 + 4 + 3;

    expect(
      placesOfBatch(
        { list: ['abc', { k: 1 }], map: {} },
        times(12, (index) => ({ op: 'copy', from: '/list', path: `/map/n${index}` })),
      ),
    ).toBe(12 * (1 + 2 + places));
  });
});

describe(
  'the work of many operations on one large object',
  { timeout: LARGE_BATCH_TIMEOUT },
  () => {
    it('is not in a `move` over an empty page: it does not list the keys of the moved page', () => {
      let listedCount = 0;
      const largePage = new Proxy<Json>(
        { path: '/', body: [] },
        {
          ownKeys(page) {
            listedCount += 1;
            return Reflect.ownKeys(page);
          },
        },
      );
      const copy = newWorkingCopy({ pages: { a: largePage } });
      const emptyPage = { body: [] };
      const operations: AppPatchOperation[] = [
        { op: 'add', path: '/pages/b', value: emptyPage },
        { op: 'move', from: '/pages/a', path: '/pages/b' },
        { op: 'add', path: '/pages/a', value: emptyPage },
        { op: 'move', from: '/pages/b', path: '/pages/a' },
      ];

      for (const operation of operations) {
        applyPatchOperation(copy, operation);
      }

      expect(valueOfPart(valueOfPart(copy.root.document, 'pages'), 'a')).toBe(largePage);
      expect(listedCount).toBe(0);
    });

    it('counts more for each removal of the same key, and not for the removal of other keys', () => {
      const removeAndAdd = (key: string): AppPatchOperation[] => [
        { op: 'remove', path: `/map/${key}` },
        { op: 'add', path: `/map/${key}`, value: 0 },
      ];
      const keys = Array.from({ length: 1_600 }, (_item, index) => `k${index}`);
      const map = Object.fromEntries(keys.map((key) => [key, 0]));
      const placesOfPaths = 1_600 * 2 * 2;

      expect(placesOfBatch({ map }, keys.flatMap(removeAndAdd))).toBe(placesOfPaths);
      // The removal number n of one key counts n / 16 more places: 16 * (0 + 1 + ... + 99).
      expect(
        placesOfBatch(
          { map },
          keys.flatMap(() => removeAndAdd('k0')),
        ),
      ).toBe(placesOfPaths + 16 * 4_950);
    });

    it('has every key of the object for a new key with the form of a position', () => {
      const add = (key: string): AppPatchOperation => ({
        op: 'add',
        path: `/map/${key}`,
        value: 0,
      });
      const map = Object.fromEntries(Array.from({ length: 1_000 }, (_item, key) => [key, 0]));

      // The path has two parts.
      expect(placesOfBatch({ map }, [add('5000')])).toBe(2 + 1_000);
      expect(placesOfBatch({ map }, [add('5000'), add('9000')])).toBe(2 + 1_000 + 2 + 1_001);
      for (const key of ['x5000', '05000', '-1', '1.5']) {
        expect(placesOfBatch({ map }, [add(key)])).toBe(2);
      }
      expect(placesOfBatch({ map }, [{ op: 'replace', path: '/map/7', value: 1 }])).toBe(2 + 1);
    });

    it('has the characters of a long path that many operations share', () => {
      const path = `/${'x'.repeat(25_600)}`;
      const document = { [path.slice(1)]: 0 };

      expect(
        placesOfBatch(
          document,
          times(10, () => ({ op: 'test', path, value: 0 })),
        ),
      ).toBe(10 * (100 + 1 + 1));
    });

    it('stops a batch that removes and adds one key very many times', () => {
      const removeAndAdd: Json[] = [
        { op: 'remove', path: '/app/key' },
        { op: 'add', path: '/app/key', value: 0 },
      ];
      const document = newDocument();
      document.app.key = 0;

      const { issues } = apply(document, new Array(20_000).fill(removeAndAdd).flat());

      expect(issues).toMatchObject([{ code: 'LIMIT_EXCEEDED' }]);
    });
  },
);

describe('the limit of a batch', { timeout: LARGE_BATCH_TIMEOUT }, () => {
  /** A batch that visits a number of places: a `test` of one list. */
  function batchWithPlaces(count: number): [Json, AppPatchOperation[]] {
    const value = new Array(count - 2).fill(0);
    return [{ list: [...value] }, [{ op: 'test', path: '/list', value }]];
  }

  it('accepts exactly 1,000,000 places, and refuses one more', () => {
    expect(placesOfBatch(...batchWithPlaces(MOST_PLACES))).toBe(MOST_PLACES);
    expect(() => placesOfBatch(...batchWithPlaces(MOST_PLACES + 1))).toThrow(OperationFault);
  });

  it('holds for all operations of a batch together', () => {
    const list = new Array(20_000).fill(0);
    const document = newDocument();
    document.app.list = list;
    const testList = { op: 'test', path: '/app/list', value: [0, ...list.slice(1)] };
    const testCopy = (): Json[] => [
      { op: 'copy', from: '/app/list', path: '/app/same' },
      { op: 'remove', path: '/app/same' },
    ];

    expect(apply(document, Array.from({ length: 24 }, testCopy).flat()).ok).toBe(true);
    expect(apply(document, [...Array.from({ length: 25 }, testCopy).flat(), testList]).ok).toBe(
      true,
    );
    expect(apply(document, Array.from({ length: 50 }, testCopy).flat()).issues).toMatchObject([
      { code: 'LIMIT_EXCEEDED' },
    ]);
  });
});

describe('the reads of the document from outside', () => {
  it('do not grow with the product of the number of appends and the length of the list', () => {
    /** The number of the reads of the document for a batch of appends. */
    function readsFor(appendCount: number, itemCount: number): number {
      let readCount = 0;
      const watched = (target: Json): Json =>
        typeof target === 'object' && target !== null
          ? new Proxy(target, {
              get(object, key, receiver) {
                readCount += 1;
                return watched(Reflect.get(object, key, receiver));
              },
            })
          : target;
      const document = watched({ list: new Array(itemCount).fill(0) });
      const copy = newWorkingCopy(document);
      for (const operation of times(appendCount, append)) {
        applyPatchOperation(copy, operation);
      }
      return readCount;
    }

    const reads = readsFor(10, 1_000);
    expect(reads).toBeGreaterThan(1_000);
    expect(readsFor(1_000, 1_000)).toBeLessThan(reads + 100);
    expect(readsFor(10, 2_000)).toBeLessThan(2 * reads + 100);
  });
});
